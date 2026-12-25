import { randomUUID } from "node:crypto";
import type { ChatEvent } from "../shared/types.ts";
import { config } from "./config.ts";
import { jobs } from "./store.ts";

type Listener = (seq: number, event: ChatEvent) => void;
export type Emit = (event: ChatEvent) => void;

const listeners = new Map<string, Set<Listener>>();
const waiting: (() => void)[] = [];
let running = 0;

/** Thrown into work whose traveller has erased their data, so it stops at once and saves nothing. */
class Erased extends Error {}

/**
 * Runs `work` in the background so a plan survives a locked phone or a reload.
 * Every event is stored, so a reconnecting browser replays what it missed.
 * shortcut: one process runs the queue; add a worker queue (e.g. Postgres or Redis) to run several servers.
 */
export function startJob(owner: string, work: (emit: Emit) => Promise<void>, onError: (err: unknown) => string) {
  const id = randomUUID();
  jobs.create(id, owner);
  const emit: Emit = (event) => {
    const seq = jobs.append(id, event);
    if (seq === null) throw new Erased();
    for (const listener of listeners.get(id) ?? []) listener(seq, event);
  };
  const run = async () => {
    running++;
    jobs.status(id, "running");
    try {
      try {
        await work(emit);
      } catch (err) {
        if (!(err instanceof Erased) && jobs.owner(id)) emit({ type: "error", text: onError(err) });
      }
      if (jobs.owner(id)) emit({ type: "done" });
      else for (const listener of listeners.get(id) ?? []) listener(0, { type: "done" }); // another tab may still be watching
      jobs.status(id, "done");
    } finally {
      running--;
      waiting.shift()?.();
    }
  };
  if (running < config.MAX_CONCURRENT_PLANS) void run();
  else {
    emit({ type: "status", text: "Lots of trips being planned right now. Yours is next in line" });
    waiting.push(run);
  }
  return id;
}

/** Replays stored events after `after`, then streams new ones. Returns the unsubscribe function. */
export function watch(id: string, after: number, listener: Listener) {
  for (const { seq, event } of jobs.events(id, after)) listener(seq, event as ChatEvent);
  const set = listeners.get(id) ?? new Set();
  set.add(listener);
  listeners.set(id, set);
  return () => {
    set.delete(listener);
    if (!set.size) listeners.delete(id);
  };
}

export const busy = () => running + waiting.length;

/** A restart interrupts work in progress; close those jobs cleanly so browsers stop waiting. */
export function closeInterrupted() {
  for (const id of jobs.unfinished()) {
    jobs.append(id, { type: "error", text: "Sancho was restarted while planning. Please send your message again." });
    jobs.append(id, { type: "done" });
    jobs.status(id, "done");
  }
}
