import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import express, { type Request, type Response } from "express";
import { z } from "zod";
import { addAlternatives, applyOp, audit, bookingSteps, promoteVersion, totals } from "../shared/engine.ts";
import { Op, type Trip } from "../shared/types.ts";
import { PlanningError, findAlternatives, planTrip, revisePlan } from "./agent.ts";
import { canPlan, checklist, config, productionProblems, publicConfig } from "./config.ts";
import { runIntake } from "./intake.ts";
import { busy, closeInterrupted, startJob, watch, type Emit } from "./jobs.ts";
import { collectMedia, findPhoto, photosForPlaces } from "./photos.ts";
import { clearSession, isOperator, newDevice, sameOriginWrites, securityHeaders, sessionOf } from "./security.ts";
import { allow, close, devices, durable, jobs, sessions, sweep, trips } from "./store.ts";

const problems = productionProblems();
if (problems.length) {
  console.error(`Sancho won't start in production yet:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}

const HOUR = 3_600_000;

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** Structured logs with no request bodies or chat text, so personal data never lands in them. */
function log(level: "info" | "error", detail: unknown) {
  const entry: Record<string, unknown> = { time: new Date().toISOString(), level };
  if (detail instanceof Error) {
    entry.message = detail.message;
    if (level === "error") entry.stack = detail.stack?.split("\n").slice(0, 5).join(" | ");
  } else entry.message = String(detail);
  (level === "error" ? console.error : console.log)(JSON.stringify(entry));
}

/** Only messages written for travellers reach them; internal errors are logged, never shown. */
function friendly(err: unknown) {
  if (err instanceof PlanningError || err instanceof HttpError) return err.message;
  log("error", err);
  if (err instanceof Anthropic.AuthenticationError) return "The planning service isn't set up correctly. The site owner has been told.";
  if (err instanceof Anthropic.RateLimitError) return "I'm very busy right now. Please try again in a minute.";
  if (err instanceof Anthropic.APIConnectionError) return "I couldn't reach my planning service. Please try again.";
  return "Something went wrong on my side. Please try again.";
}

const tripId = (req: Request) => {
  const id = z.uuid().safeParse(req.params.id);
  if (!id.success) throw new HttpError(404, "I couldn't find that trip.");
  return id.data;
};

/** Loads a trip and proves the caller owns it. */
function owned(req: Request, res: Response) {
  const id = tripId(req);
  const found = trips.get(id);
  if (!found) throw new HttpError(404, "I couldn't find that trip.");
  const owner = sessionOf(req, res, false);
  if (found.owner !== owner) throw new HttpError(403, "Only the person who made this trip can change it.");
  return { id, owner, trip: found.trip };
}

function limit(key: string, max: number, windowMs: number, message: string) {
  if (!allow(key, max, windowMs)) throw new HttpError(429, message);
}

/** Trips being replanned from chat right now. Other edits wait, so neither change overwrites the other. */
const replanning = new Set<string>();
const notReplanning = (id: string) => {
  if (replanning.has(id)) throw new HttpError(409, "I'm changing this trip right now. Try that again in a moment.");
};

/** One message from the traveller: intake questions, a fresh plan, or an edit to their current plan. */
async function converse(owner: string, message: string, editingId: string | undefined, emit: Emit) {
  const client = new Anthropic();
  const session = sessions.get(owner);
  const onStatus = (text: string) => emit({ type: "status", text });
  const say = (text: string) => {
    session.turns.push({ role: "assistant", content: text });
    emit({ type: "reply", text });
  };
  // Erasing or restarting while I plan wins: nothing from this job may be saved afterwards.
  const abandoned = () => !sessions.exists(owner) || !sessions.get(owner).turns.length;
  session.turns.push({ role: "user", content: message });
  sessions.save(owner, session);
  let editing: string | undefined;

  try {
    const current = (editingId ?? session.tripId) ? trips.get((editingId ?? session.tripId)!) : undefined;
    if (current && current.owner === owner) {
      replanning.add((editing = current.trip.id));
      const { trip, changes } = await revisePlan(client, current.trip, message, onStatus);
      Object.assign(trip, await collectMedia(trip));
      if (abandoned()) return;
      if (!trips.get(trip.id)) throw new HttpError(404, "That trip was deleted, so I stopped.");
      trips.save(trip, owner);
      emit({ type: "trip", trip, undoable: trips.undoable(trip.id) });
      say(changes.length ? `Done. ${changes.join(". ")}.` : "Done. Nothing else needed to change.");
      return;
    }

    const intake = await runIntake(client, session.turns, session.rounds);
    say(intake.reply);
    if (!intake.ready) {
      session.rounds++;
      emit({ type: "questions", questions: intake.questions });
      return;
    }
    if (intake.destination) {
      emit({ type: "destination", name: intake.destination, photo: await findPhoto(`${intake.destination} travel`) });
    }
    onStatus("Sketching out your days");
    const trip = await planTrip(client, intake.brief, randomUUID(), onStatus);
    onStatus("Picking the photos");
    Object.assign(trip, await collectMedia(trip));
    if (abandoned()) return;
    trips.save(trip, owner);
    session.tripId = trip.id;
    session.rounds = 0;
    emit({ type: "trip", trip, undoable: 0 });
    const open = audit(trip).filter((i) => i.severity !== "info").length;
    const checked = open ? `${open} ${open === 1 ? "thing needs" : "things need"} a quick look.` : "I've checked it and everything fits.";
    say(`Here it is. ${checked} See anything you'd swap?`);
  } finally {
    if (editing) replanning.delete(editing);
    if (!abandoned()) sessions.save(owner, session);
  }
}

const MAX_VERSIONS = 2; // plus the main plan: three to compare, never a pile

/** A "what if" version: the same trip re-planned around one change, saved beside the main plan. */
async function makeVersion(owner: string, main: Trip, wish: string, emit: Emit) {
  const onStatus = (text: string) => emit({ type: "status", text });
  onStatus("Trying out your idea");
  const { trip } = await revisePlan(new Anthropic(), main, wish, onStatus, randomUUID());
  const version: Trip = { ...trip, versionOf: main.id, label: wish.length > 40 ? `${wish.slice(0, 39)}…` : wish };
  Object.assign(version, await collectMedia(version));
  if (trips.get(main.id)?.owner !== owner) throw new HttpError(404, "That trip was deleted, so I stopped.");
  trips.save(version, owner);
  emit({ type: "version", trip: version });
}

const MessageBody = z.object({ message: z.string().trim().min(1).max(2000), tripId: z.uuid().optional() });
const AltBody = z.object({ dayId: z.string().max(100), itemId: z.string().max(100), request: z.string().trim().min(1).max(500) });
const OpBody = z.union([z.object({ undo: z.literal(true) }), Op]);
const VersionBody = z.object({ wish: z.string().trim().min(1).max(300) });
const JoinBody = z.object({ code: z.string().regex(/^[\w-]{43}$/) });
const PromoteBody = z.object({ versionId: z.uuid() });

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", config.TRUST_PROXY);
app.use(securityHeaders);
app.use("/api", express.json({ limit: "100kb" }), sameOriginWrites, (_req, res, next) => {
  res.set("Cache-Control", "private, no-store"); // trips and chats must never sit in a shared cache
  next();
});

app.get("/healthz", (_req, res) => void res.json({ ok: true, busy: busy() }));

app.get("/api/status", (_req, res) => void res.json(publicConfig));

/** Restores the conversation after a reload, including a plan still being built. */
app.get("/api/session", (req, res) => {
  const owner = sessionOf(req, res, false);
  if (!owner) return void res.json({ messages: [], activeJob: null, tripId: null });
  const session = sessions.get(owner);
  res.json({
    messages: session.turns.map((t) => ({ role: t.role === "user" ? "user" : "agent", text: t.content })),
    activeJob: jobs.active(owner) ?? null,
    tripId: session.tripId ?? null,
  });
});

/** Starts a new conversation. Saved trips stay. */
app.post("/api/session/reset", (req, res) => {
  const owner = sessionOf(req, res, false);
  if (owner) sessions.save(owner, { turns: [], rounds: 0 });
  res.status(204).end();
});

/** Erases the session, its chat and every trip it made. */
app.delete("/api/session", (req, res) => {
  const owner = sessionOf(req, res, false);
  if (owner) sessions.forget(owner);
  clearSession(res);
  res.status(204).end();
});

const HANDOVER_MS = 10 * 60_000;

/** A one-time code that lets the traveller's other device into this session, instead of an account and a password. */
app.post("/api/session/handover", (req, res) => {
  const owner = sessionOf(req, res, false);
  if (!owner) throw new HttpError(409, "There's nothing to take with you yet. Start a trip first.");
  limit(`handover:${owner}`, 10, HOUR, "That's a lot of links. Please try again later.");
  const code = randomBytes(32).toString("base64url");
  devices.offer(owner, code, HANDOVER_MS);
  res.status(201).json({ code, minutes: HANDOVER_MS / 60_000 });
});

app.post("/api/session/join", (req, res) => {
  const body = JoinBody.safeParse(req.body);
  const expired = "That link has expired or was already used. Make a new one on your other device.";
  if (!body.success) throw new HttpError(410, expired);
  limit(`join-ip:${req.ip}`, 30, HOUR, "Too many tries. Please wait a while.");
  const from = devices.offeredBy(body.data.code);
  if (!from) throw new HttpError(410, expired);
  const current = sessionOf(req, res, false);
  if (current === from) return void res.status(204).end(); // opened on the device that made it
  if (current && trips.owns(current)) throw new HttpError(409, "This device already has trips of its own. Delete them here first, or open the link in another browser.");
  if (current) sessions.forget(current);
  devices.join(body.data.code, newDevice(res));
  res.status(204).end();
});

/** For the people running this copy: what's being planned, without chats, diets or notes. */
app.get("/api/admin/trips", (req, res) => {
  if (!config.ADMIN_TOKEN) throw new HttpError(404, "There's nothing here.");
  if (!isOperator(req)) {
    limit(`admin-ip:${req.ip}`, 10, HOUR, "Too many wrong tries. Please wait an hour.");
    throw new HttpError(401, "That token isn't right.");
  }
  res.json({
    workspace: config.WORKSPACE,
    trips: trips.recent(config.WORKSPACE, 200).map((t) => ({
      id: t.id,
      title: t.title,
      destination: t.destination,
      startDate: t.startDate,
      endDate: t.endDate,
      travellers: t.party.adults + t.party.children,
      total: totals(t).total,
      currency: t.currency,
      booked: t.booked.length,
      bookings: bookingSteps(t).length,
    })),
  });
});

app.post("/api/messages", (req, res) => {
  const body = MessageBody.safeParse(req.body);
  if (!body.success) throw new HttpError(400, "Please send a message of up to 2,000 characters.");
  if (!canPlan) throw new HttpError(503, "Live planning isn't set up on this server yet.");
  const owner = sessionOf(req, res, true)!;
  if (jobs.active(owner)) throw new HttpError(409, "I'm still working on your last message. One moment.");
  const slow = "You've sent a lot of messages. Please take a breather and try again in a little while.";
  limit(`msg:${owner}`, config.MESSAGES_PER_HOUR, HOUR, slow);
  limit(`msg-ip:${req.ip}`, config.MESSAGES_PER_HOUR * 3, HOUR, slow);
  limit("msg-day", config.MESSAGES_PER_DAY, 24 * HOUR, "Sancho is fully booked for today. Please come back tomorrow.");
  const jobId = startJob(owner, (emit) => converse(owner, body.data.message, body.data.tripId, emit), friendly);
  res.status(202).json({ jobId });
});

/** Server-sent events. EventSource reconnects by itself and sends Last-Event-ID, so nothing is missed. */
app.get("/api/jobs/:id/events", (req, res) => {
  const owner = sessionOf(req, res, false);
  if (!owner || jobs.owner(String(req.params.id)) !== owner) throw new HttpError(404, "That conversation has ended.");
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no", // stops nginx-style proxies holding events back
  });
  res.write("retry: 2000\n\n");
  let stop: (() => void) | undefined;
  let open = true;
  const end = () => {
    if (!open) return;
    open = false;
    clearInterval(beat);
    stop?.();
    res.end();
  };
  const beat = setInterval(() => res.write(": still here\n\n"), 25_000);
  req.on("close", end);
  stop = watch(String(req.params.id), Number(req.get("last-event-id")) || 0, (seq, event) => {
    if (!open) return;
    res.write(`id: ${seq}\ndata: ${JSON.stringify(event)}\n\n`);
    if (event.type === "done") setImmediate(end);
  });
  if (!open) stop();
});

/** Anyone with the link can view a trip; only its owner can change it. */
app.get("/api/trips/:id", (req, res) => {
  const found = trips.get(tripId(req));
  if (!found) throw new HttpError(404, "I couldn't find that trip. It may have been deleted.");
  const canEdit = found.owner === sessionOf(req, res, false);
  res.json({ trip: found.trip, canEdit, undoable: canEdit ? trips.undoable(found.trip.id) : 0 });
});

app.post("/api/trips/:id/ops", (req, res) => {
  const body = OpBody.safeParse(req.body);
  if (!body.success) throw new HttpError(400, "That change wasn't valid.");
  const { id, owner, trip } = owned(req, res);
  notReplanning(id);
  if ("undo" in body.data) {
    const restored = trips.undo(id);
    if (!restored) throw new HttpError(409, "There's nothing left to undo.");
    return void res.json({ trip: restored, undoable: trips.undoable(id) });
  }
  let next;
  try {
    next = applyOp(trip, body.data).trip;
  } catch {
    throw new HttpError(409, "That part of the trip has changed. Refresh to see the latest.");
  }
  trips.save(next, owner);
  res.json({ trip: next, undoable: trips.undoable(id) });
});

app.post("/api/trips/:id/alternatives", async (req, res) => {
  const body = AltBody.safeParse(req.body);
  if (!body.success) throw new HttpError(400, "Tell me what you'd like instead.");
  if (!canPlan) throw new HttpError(503, "Live planning isn't set up on this server yet.");
  const { id, owner, trip } = owned(req, res);
  limit(`alt:${owner}`, 20, HOUR, "That's a lot of searching. Please try again in a little while.");
  notReplanning(id);
  const { dayId, itemId, request } = body.data;
  let found;
  let photos;
  try {
    found = await findAlternatives(new Anthropic(), trip, dayId, itemId, request, () => {});
    photos = await photosForPlaces(found);
  } catch (err) {
    throw new HttpError(502, friendly(err));
  }
  // The search takes a while, so add what it found to the trip as it is now, not as it was when it started.
  const latest = trips.get(id)?.trip;
  if (!latest) throw new HttpError(404, "That trip was deleted, so I stopped.");
  notReplanning(id);
  if (!latest.days.some((d) => d.id === dayId && d.items.some((i) => i.id === itemId))) throw new HttpError(409, "That stop is no longer in the plan.");
  const next = { ...addAlternatives(latest, dayId, itemId, found), photos: { ...latest.photos, ...photos } };
  trips.save(next, owner);
  res.json({ trip: next, undoable: trips.undoable(id) });
});

/** Lets someone a trip was shared with make their own editable copy. */
app.post("/api/trips/:id/copy", (req, res) => {
  const found = trips.get(tripId(req));
  if (!found) throw new HttpError(404, "I couldn't find that trip.");
  const owner = sessionOf(req, res, true)!;
  limit(`copy:${owner}`, 20, HOUR, "That's a lot of copies. Please try again later.");
  const { versionOf: _v, label: _l, ...plan } = found.trip;
  const copy = { ...plan, id: randomUUID(), booked: [] };
  trips.save(copy, owner);
  const session = sessions.get(owner);
  sessions.save(owner, { ...session, tripId: copy.id });
  res.status(201).json({ id: copy.id });
});

/** The main plan and its versions, so they can be compared side by side. */
app.get("/api/trips/:id/versions", (req, res) => {
  const found = trips.get(tripId(req));
  if (!found) throw new HttpError(404, "I couldn't find that trip.");
  const mainId = found.trip.versionOf ?? found.trip.id;
  const family = [mainId, ...trips.versionsOf(mainId)].flatMap((id) => trips.get(id)?.trip ?? []);
  res.json({ trips: family });
});

app.post("/api/trips/:id/versions", (req, res) => {
  const body = VersionBody.safeParse(req.body);
  if (!body.success) throw new HttpError(400, "Tell me what you'd like to try, in up to 300 characters.");
  if (!canPlan) throw new HttpError(503, "Live planning isn't set up on this server yet.");
  const { owner, trip } = owned(req, res);
  if (trip.versionOf) throw new HttpError(409, "Try ideas from your main plan.");
  if (trips.versionsOf(trip.id).length >= MAX_VERSIONS) throw new HttpError(409, "You have two ideas already. Delete one to try another.");
  if (jobs.active(owner)) throw new HttpError(409, "I'm still working on your last request. One moment.");
  limit(`msg:${owner}`, config.MESSAGES_PER_HOUR, HOUR, "You've tried a lot of ideas. Please take a breather and try again in a little while.");
  limit("msg-day", config.MESSAGES_PER_DAY, 24 * HOUR, "Planning is fully booked for today. Please come back tomorrow.");
  const jobId = startJob(owner, (emit) => makeVersion(owner, trip, body.data.wish, emit), friendly);
  res.status(202).json({ jobId });
});

/** Makes a version the main plan. The old main plan becomes a version, so nothing is lost. */
app.post("/api/trips/:id/promote", (req, res) => {
  const body = PromoteBody.safeParse(req.body);
  if (!body.success) throw new HttpError(400, "That change wasn't valid.");
  const { id, owner, trip } = owned(req, res);
  notReplanning(id);
  notReplanning(body.data.versionId);
  const alt = trips.get(body.data.versionId);
  if (!alt || alt.owner !== owner || alt.trip.versionOf !== id) throw new HttpError(409, "That version has changed. Refresh to see the latest.");
  const [main, old] = promoteVersion(trip, alt.trip);
  durable(() => {
    trips.save(main, owner, false);
    trips.save(old, owner, false);
  });
  res.json({ trip: main, canEdit: true, undoable: 0 });
});

app.delete("/api/trips/:id", (req, res) => {
  const { id, owner } = owned(req, res);
  trips.delete(id);
  const session = sessions.get(owner);
  if (session.tripId === id) sessions.save(owner, { ...session, tripId: undefined });
  res.status(204).end();
});

app.use("/api", ((err, _req, res, _next) => {
  if (err instanceof HttpError) return void res.status(err.status).json({ error: err.message });
  const status = (err as { status?: number }).status;
  if (status && status >= 400 && status < 500) return void res.status(status).json({ error: "That request wasn't valid." });
  log("error", err);
  res.status(500).json({ error: "Something went wrong on my side. Please try again." });
}) as express.ErrorRequestHandler);

if (config.production && existsSync("dist")) {
  app.use("/assets", express.static("dist/assets", { immutable: true, maxAge: "1y" })); // file names carry a content hash
  app.use(express.static("dist", { index: false }));
  app.get(/^\/(?!api).*/, (_req, res) => {
    res.set("Cache-Control", "no-cache");
    res.sendFile(path.resolve("dist/index.html"));
  });
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({ server: { middlewareMode: true }, appType: "spa" });
  app.use(vite.middlewares);
}

closeInterrupted();
sweep();
setInterval(sweep, HOUR).unref();

const server = app.listen(config.PORT, config.HOST, () => {
  console.log(`Sancho is running at http://localhost:${config.PORT}\n${checklist()}`);
});

function shutdown() {
  log("info", "Shutting down: finishing plans already in progress");
  server.close();
  const deadline = Date.now() + 25_000;
  const wait = setInterval(() => {
    if (busy() && Date.now() < deadline) return;
    clearInterval(wait);
    close();
    process.exit(0);
  }, 250);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
