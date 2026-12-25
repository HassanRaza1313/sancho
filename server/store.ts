import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Trip } from "../shared/types.ts";
import { config } from "./config.ts";
import type { Turn } from "./intake.ts";

/**
 * One SQLite file in WAL mode: zero setup, and comfortably thousands of travellers on one server.
 * shortcut: single machine only; move these functions to Postgres when one box isn't enough.
 */
const file = config.DATA_DIR === ":memory:" ? ":memory:" : path.join(config.DATA_DIR, "sancho.db");
if (file !== ":memory:") mkdirSync(config.DATA_DIR, { recursive: true });
const db = new DatabaseSync(file);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL; -- see durable()
  PRAGMA busy_timeout = 5000;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, data TEXT NOT NULL, seen INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS trips (id TEXT PRIMARY KEY, owner TEXT NOT NULL, data TEXT NOT NULL, expires INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS trips_owner ON trips (owner);
  CREATE TABLE IF NOT EXISTS versions (
    trip TEXT NOT NULL REFERENCES trips (id) ON DELETE CASCADE, seq INTEGER NOT NULL, data TEXT NOT NULL,
    PRIMARY KEY (trip, seq));
  CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, owner TEXT NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS events (
    job TEXT NOT NULL REFERENCES jobs (id) ON DELETE CASCADE, seq INTEGER NOT NULL, data TEXT NOT NULL,
    PRIMARY KEY (job, seq));
  CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES sessions (id) ON DELETE CASCADE);
  CREATE TABLE IF NOT EXISTS handovers (code TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES sessions (id) ON DELETE CASCADE, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS hits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, resets INTEGER NOT NULL);
`);
// workspace: which business a trip belongs to, so one server can later host several agencies without a migration.
// version_of: links "what if" versions to their main plan. Ids only, nothing personal.
const columns = (db.prepare("PRAGMA table_info(trips)").all() as { name: string }[]).map((c) => c.name);
if (!columns.includes("workspace")) db.exec("ALTER TABLE trips ADD COLUMN workspace TEXT NOT NULL DEFAULT 'default'");
if (!columns.includes("version_of")) db.exec("ALTER TABLE trips ADD COLUMN version_of TEXT");
db.exec("CREATE INDEX IF NOT EXISTS trips_version_of ON trips (version_of)");

const DAY = 86_400_000;
const KEEP_VERSIONS = 20;

// AES-256-GCM. The row's own id is bound in as associated data, so a ciphertext can't be moved to another row.
const key = config.DATA_KEY ? Buffer.from(config.DATA_KEY, "base64") : null;

export function seal(value: unknown, binding: string) {
  const json = JSON.stringify(value);
  if (!key) return `p:${json}`; // development without a key; production refuses to start this way
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(binding));
  const body = Buffer.concat([cipher.update(json, "utf8"), cipher.final()]);
  return `e1:${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64")}`;
}

export function unseal<T>(text: string, binding: string): T {
  if (text.startsWith("p:")) return JSON.parse(text.slice(2));
  if (!key) throw new Error("Stored data is encrypted. Set the DATA_KEY it was written with.");
  const raw = Buffer.from(text.slice(3), "base64");
  const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12)).setAAD(Buffer.from(binding));
  decipher.setAuthTag(raw.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8"));
}

/** Session cookies are stored only as hashes, so a copy of the database can't be used to take over a session. */
export const hashToken = (token: string) => createHash("sha256").update(token).digest("base64url");

let depth = 0;
/** One transaction. Nested calls join the outer one, so saves can be grouped. */
export function tx<T>(work: () => T): T {
  if (depth) return work();
  depth++;
  try {
    return outermost(work);
  } finally {
    depth--;
  }
}

/**
 * A transaction that is on disk before it returns, for anything a traveller would miss after a power cut. Everything
 * else (progress events, counters, "last seen") commits without waiting for the disk, because each wait holds up
 * every other traveller. A power cut can lose the last of those, but can't damage the database either way.
 */
export function durable<T>(work: () => T): T {
  if (depth) return work();
  db.exec("PRAGMA synchronous = FULL");
  try {
    return tx(work);
  } finally {
    db.exec("PRAGMA synchronous = NORMAL");
  }
}

function outermost<T>(work: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export type SessionData = { turns: Turn[]; rounds: number; tripId?: string };
const blankSession = (): SessionData => ({ turns: [], rounds: 0 });

export const sessions = {
  exists: (id: string) => Boolean(db.prepare("SELECT 1 FROM sessions WHERE id = ?").get(id)),
  get(id: string): SessionData {
    const row = db.prepare("SELECT data FROM sessions WHERE id = ?").get(id) as { data: string } | undefined;
    return row ? unseal<SessionData>(row.data, `session:${id}`) : blankSession();
  },
  save(id: string, data: SessionData) {
    const trimmed = { ...data, turns: data.turns.slice(-40) }; // enough to remember the conversation, no more
    db.prepare("INSERT INTO sessions (id, data, seen) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data, seen = excluded.seen")
      .run(id, seal(trimmed, `session:${id}`), Date.now());
  },
  touch: (id: string) => db.prepare("UPDATE sessions SET seen = ? WHERE id = ?").run(Date.now(), id),
  /** Erases the session and every trip it owns. */
  forget: (id: string) =>
    durable(() => {
      db.prepare("DELETE FROM trips WHERE owner = ?").run(id);
      db.prepare("DELETE FROM jobs WHERE owner = ?").run(id);
      db.prepare("DELETE FROM sessions WHERE id = ?").run(id);
    }),
};

/** Other devices that share a session. Each keeps its own cookie; codes and cookies are stored only as hashes. */
export const devices = {
  owner: (id: string) => (db.prepare("SELECT owner FROM devices WHERE id = ?").get(id) as { owner: string } | undefined)?.owner,
  offer: (owner: string, code: string, ttlMs: number) =>
    tx(() => {
      db.prepare("DELETE FROM handovers WHERE owner = ?").run(owner); // only the newest link works
      db.prepare("INSERT INTO handovers (code, owner, expires) VALUES (?, ?, ?)").run(hashToken(code), owner, Date.now() + ttlMs);
    }),
  /** Who a code would join, without using it up. */
  offeredBy: (code: string) =>
    (db.prepare("SELECT owner FROM handovers WHERE code = ? AND expires > ?").get(hashToken(code), Date.now()) as { owner: string } | undefined)?.owner,
  /** Uses up a code and lets the device with this id into its session. */
  join: (code: string, id: string) =>
    tx(() => {
      const owner = devices.offeredBy(code);
      if (!owner) return false;
      db.prepare("DELETE FROM handovers WHERE code = ?").run(hashToken(code));
      db.prepare("INSERT INTO devices (id, owner) VALUES (?, ?)").run(id, owner);
      return true;
    }),
};

// Kept for a month after the trip ends, then deleted.
const expiresFor = (trip: Trip) => Math.max(Date.parse(trip.endDate) + 30 * DAY, Date.now() + 30 * DAY);

export const trips = {
  get(id: string) {
    const row = db.prepare("SELECT owner, data FROM trips WHERE id = ?").get(id) as { owner: string; data: string } | undefined;
    return row && { owner: row.owner, trip: Trip.parse(unseal(row.data, `trip:${id}`)) };
  },
  /** Saves a new version, keeping the previous one so the change can be undone. */
  save(trip: Trip, owner: string, history = true) {
    durable(() => {
      const previous = db.prepare("SELECT data FROM trips WHERE id = ?").get(trip.id) as { data: string } | undefined;
      if (!history) db.prepare("DELETE FROM versions WHERE trip = ?").run(trip.id);
      else if (previous) {
        const { next } = db.prepare("SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM versions WHERE trip = ?").get(trip.id) as { next: number };
        db.prepare("INSERT INTO versions (trip, seq, data) VALUES (?, ?, ?)").run(trip.id, next, previous.data);
        db.prepare("DELETE FROM versions WHERE trip = ? AND seq <= ?").run(trip.id, next - KEEP_VERSIONS);
      }
      db.prepare("INSERT INTO trips (id, owner, data, expires, workspace, version_of) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data, expires = excluded.expires")
        .run(trip.id, owner, seal(trip, `trip:${trip.id}`), expiresFor(trip), config.WORKSPACE, trip.versionOf ?? null);
    });
  },
  owns: (owner: string) => Boolean(db.prepare("SELECT 1 FROM trips WHERE owner = ? LIMIT 1").get(owner)),
  /** The newest main plans in this workspace, for the people running it. */
  recent: (workspace: string, limit: number) =>
    (db.prepare("SELECT id, data FROM trips WHERE workspace = ? AND version_of IS NULL ORDER BY rowid DESC LIMIT ?").all(workspace, limit) as { id: string; data: string }[])
      .map((r) => Trip.parse(unseal(r.data, `trip:${r.id}`))),
  undoable: (id: string) => (db.prepare("SELECT COUNT(*) AS n FROM versions WHERE trip = ?").get(id) as { n: number }).n,
  /** Restores the version before the last change, or returns null when there's nothing to undo. */
  undo(id: string) {
    return durable(() => {
      const last = db.prepare("SELECT seq, data FROM versions WHERE trip = ? ORDER BY seq DESC LIMIT 1").get(id) as { seq: number; data: string } | undefined;
      if (!last) return null;
      db.prepare("UPDATE trips SET data = ? WHERE id = ?").run(last.data, id);
      db.prepare("DELETE FROM versions WHERE trip = ? AND seq = ?").run(id, last.seq);
      return Trip.parse(unseal(last.data, `trip:${id}`));
    });
  },
  /** The "what if" versions of a main plan, oldest first. */
  versionsOf: (id: string) => (db.prepare("SELECT id FROM trips WHERE version_of = ? ORDER BY rowid").all(id) as { id: string }[]).map((r) => r.id),
  /** Deleting a main plan takes its versions with it. */
  delete: (id: string) => durable(() => db.prepare("DELETE FROM trips WHERE id = ? OR version_of = ?").run(id, id)),
};

export const jobs = {
  create: (id: string, owner: string) =>
    db.prepare("INSERT INTO jobs (id, owner, status, created) VALUES (?, ?, 'queued', ?)").run(id, owner, Date.now()),
  owner: (id: string) => (db.prepare("SELECT owner FROM jobs WHERE id = ?").get(id) as { owner: string } | undefined)?.owner,
  status: (id: string, status: "running" | "done") => db.prepare("UPDATE jobs SET status = ? WHERE id = ?").run(status, id),
  active: (owner: string) =>
    (db.prepare("SELECT id FROM jobs WHERE owner = ? AND status != 'done' ORDER BY created DESC LIMIT 1").get(owner) as { id: string } | undefined)?.id,
  unfinished: () => (db.prepare("SELECT id FROM jobs WHERE status != 'done'").all() as { id: string }[]).map((r) => r.id),
  /** Returns null once the job has been erased, so work still running for it knows to stop. */
  append(job: string, event: unknown) {
    if (!jobs.owner(job)) return null;
    const { next } = db.prepare("SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM events WHERE job = ?").get(job) as { next: number };
    db.prepare("INSERT INTO events (job, seq, data) VALUES (?, ?, ?)").run(job, next, seal(event, `event:${job}:${next}`));
    return next;
  },
  events: (job: string, after: number) =>
    (db.prepare("SELECT seq, data FROM events WHERE job = ? AND seq > ? ORDER BY seq").all(job, after) as { seq: number; data: string }[])
      .map((r) => ({ seq: r.seq, event: unseal(r.data, `event:${job}:${r.seq}`) })),
};

// Search terms reveal destinations and dates, so cache keys are hashed and values encrypted like everything else.
export const cache = {
  get<T>(key: string): T | undefined {
    const id = hashToken(key);
    const row = db.prepare("SELECT value FROM cache WHERE key = ? AND expires > ?").get(id, Date.now()) as { value: string } | undefined;
    return row ? unseal<T>(row.value, `cache:${id}`) : undefined;
  },
  set(key: string, value: unknown, ttlMs: number) {
    const id = hashToken(key);
    db.prepare("INSERT OR REPLACE INTO cache (key, value, expires) VALUES (?, ?, ?)").run(id, seal(value, `cache:${id}`), Date.now() + ttlMs);
  },
};

/** Fixed-window counter. Returns false once `limit` is used up for this window. */
export function allow(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  return tx(() => {
    const row = db.prepare("SELECT count, resets FROM hits WHERE key = ?").get(key) as { count: number; resets: number } | undefined;
    if (!row || row.resets <= now) {
      db.prepare("INSERT OR REPLACE INTO hits (key, count, resets) VALUES (?, 1, ?)").run(key, now + windowMs);
      return true;
    }
    if (row.count >= limit) return false;
    db.prepare("UPDATE hits SET count = count + 1 WHERE key = ?").run(key);
    return true;
  });
}

/** Deletes everything past its retention period. Runs hourly. */
export function sweep(now = Date.now()) {
  db.prepare("DELETE FROM sessions WHERE seen < ?").run(now - 30 * DAY);
  db.prepare("DELETE FROM trips WHERE expires < ?").run(now);
  db.prepare("DELETE FROM jobs WHERE created < ? AND status = 'done'").run(now - DAY);
  db.prepare("DELETE FROM cache WHERE expires < ?").run(now);
  db.prepare("DELETE FROM hits WHERE resets < ?").run(now);
  db.prepare("DELETE FROM handovers WHERE expires < ?").run(now);
}

export const close = () => db.close();
