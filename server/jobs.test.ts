import assert from "node:assert/strict";
import { test } from "node:test";
import type { ChatEvent } from "../shared/types.ts";
import { busy, closeInterrupted, startJob, watch } from "./jobs.ts";
import { jobs } from "./store.ts";

const collect = (id: string, after = 0) => {
  const seen: [number, ChatEvent][] = [];
  const stop = watch(id, after, (seq, event) => seen.push([seq, event]));
  return { seen, stop };
};
const until = async (check: () => boolean) => {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 10));
};

test("a job's events are stored, so a browser that reconnects replays only what it missed", async () => {
  const id = startJob("me", async (emit) => emit({ type: "status", text: "Working" }), () => "failed");
  await until(() => busy() === 0);
  const all = collect(id);
  assert.deepEqual(all.seen.map(([, e]) => e.type), ["status", "done"]);
  const missed = collect(id, 1);
  assert.deepEqual(missed.seen.map(([, e]) => e.type), ["done"]);
});

test("a failure becomes a friendly error, never an unhandled crash", async () => {
  const id = startJob("me", async () => {
    throw new Error("secret internals");
  }, () => "Please try again.");
  await until(() => busy() === 0);
  const { seen } = collect(id);
  assert.deepEqual(seen[0][1], { type: "error", text: "Please try again." });
});

test("past the concurrency limit, work waits its turn instead of all running at once", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const ids = Array.from({ length: 6 }, () => startJob("me", () => gate, () => "failed"));
  assert.equal(busy(), 6);
  const queued = collect(ids[5]);
  assert.match(String((queued.seen[0][1] as { text?: string }).text), /next in line/);
  release();
  await until(() => busy() === 0);
});

test("work cut off by a restart is closed cleanly", () => {
  jobs.create("orphan", "me");
  closeInterrupted();
  const { seen } = collect("orphan");
  assert.deepEqual(seen.map(([, e]) => e.type), ["error", "done"]);
  assert.equal(jobs.active("me"), undefined);
});
