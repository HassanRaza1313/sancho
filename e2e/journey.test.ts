import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { audit, selectedHotel } from "../shared/engine.ts";
import type { ChatEvent, Op, Trip } from "../shared/types.ts";
import { startFakeAnthropic } from "./fakeAnthropic.ts";

// Whole journeys through the real server process, over HTTP, in production mode. Only Anthropic's API is stood in for.

type Fake = Awaited<ReturnType<typeof startFakeAnthropic>>;
const ADMIN = "an-admin-token-for-tests-only";
let fake: Fake;
let server: ChildProcess;
let base: string;
let dir: string;

const freePort = () => new Promise<number>((ready) => {
  const probe = createServer().listen(0, "127.0.0.1", () => {
    const { port } = probe.address() as { port: number };
    probe.close(() => ready(port));
  });
});

before(async () => {
  fake = await startFakeAnthropic();
  dir = mkdtempSync(path.join(tmpdir(), "sancho-journey-"));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["--import", "tsx", "--disable-warning=ExperimentalWarning", "server/index.ts", "--prod"], {
    env: {
      ...process.env,
      PORT: String(port), DATA_DIR: dir, DATA_KEY: randomBytes(32).toString("base64"), PUBLIC_ORIGIN: base,
      ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: fake.url, MESSAGES_PER_HOUR: "200", ADMIN_TOKEN: ADMIN,
      SERPAPI_KEY: "", GEOAPIFY_KEY: "", UNSPLASH_ACCESS_KEY: "", PEXELS_API_KEY: "",
    },
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${base}/healthz`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Sancho didn't start");
});

after(async () => {
  if (server.exitCode === null) await new Promise((done) => (server.once("exit", done), server.kill()));
  fake.close();
  rmSync(dir, { recursive: true, force: true });
});

/** A browser as far as the server can tell: it keeps its cookie and sends the site's origin. */
class Traveller {
  cookie = "";
  async request(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(base + url, {
      method,
      headers: { origin: base, ...(this.cookie && { cookie: this.cookie }), ...(body !== undefined && { "content-type": "application/json" }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) this.cookie = c.includes("Max-Age=0") ? "" : c.split(";")[0];
    const raw = await res.text();
    return { status: res.status, body: raw ? JSON.parse(raw) : undefined };
  }
  /** Follows a job's live events until it says it's done, as EventSource does. */
  async follow(jobId: string): Promise<ChatEvent[]> {
    const res = await fetch(`${base}/api/jobs/${jobId}/events`, { headers: { cookie: this.cookie }, signal: AbortSignal.timeout(20_000) });
    assert.equal(res.status, 200);
    return (await res.text()).split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));
  }
  async say(message: string, tripId?: string) {
    const { status, body } = await this.request("POST", "/api/messages", { message, tripId });
    assert.equal(status, 202, JSON.stringify(body));
    return this.follow(body.jobId);
  }
  async plan() {
    const events = await this.say("10 days in Portugal, we must see Pena Palace");
    const trip = events.find((e) => e.type === "trip")?.trip;
    assert.ok(trip, `no trip in ${JSON.stringify(events)}`);
    return trip;
  }
  edit = (trip: Trip, op: Op | { undo: true }) => this.request("POST", `/api/trips/${trip.id}/ops`, op);
}

const allItems = (t: Trip) => t.days.flatMap((d) => d.items);
const settled = async (check: () => Promise<boolean>) => {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.fail("never settled");
};
const idle = () => settled(async () => (await fetch(`${base}/healthz`).then((r) => r.json())).busy === 0);

test("a vague wish becomes a checked plan: one question card, then a trip with every false claim removed", async () => {
  const t = new Traveller();
  const first = await t.say("Somewhere warm in Portugal");
  assert.equal(first.find((e) => e.type === "questions")?.questions.length, 2);
  assert.ok(!first.some((e) => e.type === "trip"));

  const second = await t.say("Who's going: Couple. Must see: Pena Palace");
  const statuses = second.flatMap((e) => (e.type === "status" ? [e.text] : []));
  assert.ok(statuses.includes("Tightening up the timings"), "the clashing first draft must be sent back");
  const trip = second.find((e) => e.type === "trip")!.trip;
  assert.deepEqual(audit(trip).filter((i) => i.severity === "error"), []);

  const find = (id: string) => allItems(trip).find((i) => i.id === id)!;
  assert.equal(find("d5-lello").bookUrl, undefined, "a link to a page never opened");
  assert.equal(find("d5-lunch").rating, undefined, "a rating from a page never opened");
  assert.equal(trip.whyNow, undefined, "invented urgency");
  assert.ok(!JSON.stringify(trip).includes("never-opened.example"));
  assert.equal(find("d3-pena").pinned, true);

  // A reload brings back the same chat and trip.
  const { body } = await t.request("GET", "/api/session");
  assert.equal(body.tripId, trip.id);
  assert.equal(body.messages.filter((m: { role: string }) => m.role === "user").length, 2);
});

test("a dropped connection picks up exactly where it stopped", async () => {
  const t = new Traveller();
  const { body } = await t.request("POST", "/api/messages", { message: "10 days in Portugal" });
  const all = await t.follow(body.jobId);
  const res = await fetch(`${base}/api/jobs/${body.jobId}/events`, { headers: { cookie: t.cookie, "last-event-id": "2" } });
  const replayed = (await res.text()).split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));
  assert.deepEqual(replayed, all.slice(2));
  assert.equal((await new Traveller().request("GET", `/api/jobs/${body.jobId}/events`)).status, 404, "a stranger can't listen in");
});

test("edit, ask in chat, undo: must-sees survive a replan that tries to drop them", async () => {
  const t = new Traveller();
  const trip = await t.plan();
  const swapped = (await t.edit(trip, { op: "swap", dayId: "day-5", itemId: "d5-cellars", altId: "d5-foz" })).body.trip as Trip;
  assert.ok(allItems(swapped).some((i) => i.id === "d5-foz"));

  const events = await t.say("Skip Sintra crowds", trip.id);
  const after = events.find((e) => e.type === "trip")?.trip;
  assert.ok(after, JSON.stringify(events));
  assert.ok(allItems(after).some((i) => i.id === "d3-pena"), "the pinned palace stays");
  assert.ok(allItems(after).some((i) => i.id === "d5-foz"), "the earlier swap stays");

  await t.edit(trip, { undo: true });
  const back = (await t.edit(trip, { undo: true })).body.trip as Trip;
  assert.ok(allItems(back).some((i) => i.id === "d5-cellars"));
  assert.equal((await t.edit(trip, { undo: true })).status, 409);
});

test("something else: found options are offered, and an invented rating never is", async () => {
  const t = new Traveller();
  const trip = await t.plan();
  const { status, body } = await t.request("POST", `/api/trips/${trip.id}/alternatives`, { dayId: "day-5", itemId: "d5-cellars", request: "somewhere green" });
  assert.equal(status, 200);
  const alts = allItems(body.trip).find((i) => i.id === "d5-cellars")!.alternatives;
  assert.equal(alts.find((a) => a.id === "alt-garden")?.rating, 4.6);
  assert.equal(alts.find((a) => a.id === "alt-invented")?.rating, undefined);
  assert.equal(alts.length, 4);
});

test("try an idea, compare, promote, delete", async () => {
  const t = new Traveller();
  const trip = await t.plan();
  const idea = async (wish: string) => {
    const { status, body } = await t.request("POST", `/api/trips/${trip.id}/versions`, { wish });
    return status === 202 ? (await t.follow(body.jobId)).find((e) => e.type === "version")!.trip : status;
  };
  const cheaper = (await idea("Make it cheaper")) as Trip;
  assert.equal(selectedHotel(cheaper.stays[0]).id, "h3");
  await idea("Drop the port cellars");
  assert.equal(await idea("A third idea"), 409);
  assert.equal((await t.request("GET", `/api/trips/${trip.id}/versions`)).body.trips.length, 3);

  const { body } = await t.request("POST", `/api/trips/${trip.id}/promote`, { versionId: cheaper.id });
  assert.equal(body.trip.id, trip.id, "the shared link stays the same");
  assert.equal(selectedHotel(body.trip.stays[0]).id, "h3");
  const old = (await t.request("GET", `/api/trips/${cheaper.id}`)).body.trip as Trip;
  assert.equal(selectedHotel(old.stays[0]).id, "h1", "the first plan is kept as an idea");

  await t.request("DELETE", `/api/trips/${trip.id}`);
  assert.equal((await t.request("GET", `/api/trips/${cheaper.id}`)).status, 404, "ideas go with their plan");
});

test("a booked tick belongs to the booking, not the slot", async () => {
  const t = new Traveller();
  const trip = await t.plan();
  await t.edit(trip, { op: "booked", id: "stay-1", done: true });
  await t.edit(trip, { op: "booked", id: "leg-out", done: true });
  const changed = (await t.edit(trip, { op: "hotel", stayId: "stay-1", optionId: "h2" })).body.trip as Trip;
  assert.deepEqual(changed.booked, ["leg-out"], "the new hotel isn't booked; the flight still is");
  assert.deepEqual(((await t.edit(trip, { undo: true })).body.trip as Trip).booked.sort(), ["leg-out", "stay-1"]);

  const { body } = await t.request("POST", `/api/trips/${trip.id}/versions`, { wish: "Make it cheaper" });
  const cheaper = (await t.follow(body.jobId)).find((e) => e.type === "version")!.trip;
  const promoted = (await t.request("POST", `/api/trips/${trip.id}/promote`, { versionId: cheaper.id })).body.trip as Trip;
  assert.deepEqual(promoted.booked, ["leg-out"], "promoting must not claim the cheaper hotel is booked");
  const old = (await t.request("GET", `/api/trips/${cheaper.id}`)).body.trip as Trip;
  assert.deepEqual([...old.booked].sort(), ["leg-out", "stay-1"], "the first plan remembers what was booked");
});

test("friends can look and copy, but only the owner can change", async () => {
  const [ana, ben] = [new Traveller(), new Traveller()];
  const trip = await ana.plan();
  const seen = (await ben.request("GET", `/api/trips/${trip.id}`)).body;
  assert.equal(seen.canEdit, false);
  assert.equal((await ben.edit(trip, { op: "remove", dayId: "day-5", itemId: "d5-cellars" })).status, 403);
  assert.equal((await ben.request("DELETE", `/api/trips/${trip.id}`)).status, 403);
  const { body: copy } = await ben.request("POST", `/api/trips/${trip.id}/copy`, {});
  assert.equal((await ben.edit({ ...trip, id: copy.id }, { op: "remove", dayId: "day-5", itemId: "d5-cellars" })).status, 200);
  const original = (await ana.request("GET", `/api/trips/${trip.id}`)).body.trip as Trip;
  assert.ok(allItems(original).some((i) => i.id === "d5-cellars"));
  assert.equal((await ana.request("POST", `/api/trips/${trip.id}/ops`, { undo: true }, { origin: "https://evil.example" })).status, 403);
});

test("erasing everything while a plan is being made leaves nothing behind, and the server carries on", async () => {
  const t = new Traveller();
  fake.state.delayMs = 400;
  try {
    const { body } = await t.request("POST", "/api/messages", { message: "10 days in Portugal, a secret honeymoon" });
    const cookie = t.cookie;
    await settled(async () => fake.state.turns > 0 && (await t.request("GET", "/api/session")).body.activeJob === body.jobId);
    assert.equal((await t.request("DELETE", "/api/session")).status, 204);
    await idle();
    t.cookie = cookie;
    const session = (await t.request("GET", "/api/session")).body;
    assert.deepEqual(session, { messages: [], activeJob: null, tripId: null });
  } finally {
    fake.state.delayMs = 0;
  }
  assert.equal(server.exitCode, null, "the server must survive");
  assert.ok(await new Traveller().plan(), "and still plan for the next person");
});

test("changes made while I'm replanning are refused, never silently lost", async () => {
  const t = new Traveller();
  const trip = await t.plan();
  fake.state.delayMs = 500;
  try {
    const { body } = await t.request("POST", "/api/messages", { message: "Drop the port cellars", tripId: trip.id });
    await settled(async () => (await t.edit(trip, { op: "booked", id: "leg-out", done: true })).status === 409);
    await t.follow(body.jobId);
  } finally {
    fake.state.delayMs = 0;
  }
  await idle();
  assert.equal((await t.edit(trip, { op: "booked", id: "leg-out", done: true })).status, 200);
});

test("carry on on another device with a one-time link", async () => {
  const [phone, laptop, thief] = [new Traveller(), new Traveller(), new Traveller()];
  assert.equal((await phone.request("POST", "/api/session/handover", {})).status, 409, "nothing to take yet");
  const trip = await phone.plan();
  const stale = (await phone.request("POST", "/api/session/handover", {})).body.code;
  const { code } = (await phone.request("POST", "/api/session/handover", {})).body;
  assert.equal((await thief.request("POST", "/api/session/join", { code: stale })).status, 410, "a newer link replaces the old one");

  assert.equal((await laptop.request("POST", "/api/session/join", { code })).status, 204);
  assert.notEqual(laptop.cookie, phone.cookie);
  assert.equal((await laptop.request("GET", "/api/session")).body.tripId, trip.id);
  assert.equal((await laptop.edit(trip, { op: "booked", id: "leg-out", done: true })).status, 200);
  assert.deepEqual((await phone.request("GET", `/api/trips/${trip.id}`)).body.trip.booked, ["leg-out"], "both see the change");
  assert.equal((await thief.request("POST", "/api/session/join", { code })).status, 410, "it works once");
  assert.equal((await thief.edit(trip, { op: "booked", id: "leg-out", done: false })).status, 403);

  // Erasing on one device erases for both.
  await laptop.request("DELETE", "/api/session");
  assert.equal((await phone.request("GET", `/api/trips/${trip.id}`)).status, 404);
  assert.deepEqual((await phone.request("GET", "/api/session")).body.messages, []);
});

test("joining never buries trips this device already has", async () => {
  const [a, b] = [new Traveller(), new Traveller()];
  await a.plan();
  const mine = await b.plan();
  const { code } = (await a.request("POST", "/api/session/handover", {})).body;
  assert.equal((await b.request("POST", "/api/session/join", { code })).status, 409);
  assert.equal((await b.request("GET", `/api/trips/${mine.id}`)).body.canEdit, true);
  assert.equal((await a.request("POST", "/api/session/join", { code })).status, 204, "opening your own link changes nothing");
  assert.equal((await a.request("GET", "/api/session")).body.messages.length > 0, true);
});

test("the operator sees what's planned, never what was said", async () => {
  const t = new Traveller();
  const trip = await t.plan();
  await t.edit(trip, { op: "booked", id: "leg-out", done: true });
  const { body: idea } = await t.request("POST", `/api/trips/${trip.id}/versions`, { wish: "Make it cheaper" });
  const ideaId = (await t.follow(idea.jobId)).find((e) => e.type === "version")!.trip.id;
  const { status, body } = await t.request("GET", "/api/admin/trips", undefined, { authorization: `Bearer ${ADMIN}` });
  assert.equal(status, 200);
  const row = body.trips.find((r: { id: string }) => r.id === trip.id);
  assert.deepEqual([row.travellers, row.booked, row.bookings, row.total], [2, 1, 8, 1987]);
  assert.ok(!body.trips.some((r: { id: string }) => r.id === ideaId), "ideas aren't extra trips");
  for (const hidden of ["vegetarian", "must see", "assumptions"]) assert.ok(!JSON.stringify(body).includes(hidden), hidden);

  for (let i = 0; i < 10; i++) assert.equal((await t.request("GET", "/api/admin/trips", undefined, { authorization: "Bearer wrong" })).status, 401);
  assert.equal((await t.request("GET", "/api/admin/trips")).status, 429, "guessing is cut off");
  assert.equal((await t.request("GET", "/api/admin/trips", undefined, { authorization: `Bearer ${ADMIN}` })).status, 200, "without locking the operator out");
});

test("nothing personal is readable in the database files", async () => {
  await new Traveller().say("10 days in Portugal for our xylophone festival");
  const raw = readdirSync(dir).map((f) => readFileSync(path.join(dir, f)).toString("latin1")).join("");
  assert.ok(raw.length > 10_000);
  for (const secret of ["xylophone", "Livraria Lello", "Pena Palace"]) assert.ok(!raw.includes(secret), `${secret} is stored in the clear`);
});
