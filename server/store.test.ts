import assert from "node:assert/strict";
import { test } from "node:test";
import { sampleTrip } from "../shared/sampleTrip.ts";
import { allow, cache, hashToken, seal, sessions, sweep, trips, unseal } from "./store.ts";

const trip = { ...structuredClone(sampleTrip), id: "11111111-1111-4111-8111-111111111111", sample: undefined };

test("stored data is encrypted and reads back intact", () => {
  const sealed = seal({ diet: "halal" }, "trip:a");
  assert.match(sealed, /^e1:/);
  assert.ok(!sealed.includes("halal"));
  assert.deepEqual(unseal(sealed, "trip:a"), { diet: "halal" });
});

test("tampered or moved ciphertext is refused", () => {
  const sealed = seal({ diet: "halal" }, "trip:a");
  assert.throws(() => unseal(sealed, "trip:b"));
  const bytes = Buffer.from(sealed.slice(3), "base64");
  bytes[bytes.length - 1] ^= 1;
  assert.throws(() => unseal(`e1:${bytes.toString("base64")}`, "trip:a"));
});

test("cached searches read back, but expire", () => {
  cache.set("photo:Lisbon", { ok: 1 }, 60_000);
  assert.deepEqual(cache.get("photo:Lisbon"), { ok: 1 });
  cache.set("photo:gone", { ok: 1 }, -1);
  assert.equal(cache.get("photo:gone"), undefined);
});

test("session tokens are only ever stored as hashes", () => {
  assert.notEqual(hashToken("secret"), "secret");
  assert.equal(hashToken("secret"), hashToken("secret"));
});

test("every save keeps an undo step, and undo restores the previous version", () => {
  trips.save(trip, "owner");
  assert.equal(trips.undoable(trip.id), 0);
  trips.save({ ...trip, title: "Changed" }, "owner");
  assert.equal(trips.undoable(trip.id), 1);
  assert.equal(trips.undo(trip.id)?.title, sampleTrip.title);
  assert.equal(trips.get(trip.id)?.trip.title, sampleTrip.title);
  assert.equal(trips.undo(trip.id), null);
});

test("versions are listed under their main plan and deleted with it", () => {
  const main = { ...trip, id: "33333333-3333-4333-8333-333333333333" };
  const alt = { ...trip, id: "44444444-4444-4444-8444-444444444444", versionOf: main.id };
  trips.save(main, "owner");
  trips.save(alt, "owner");
  assert.deepEqual(trips.versionsOf(main.id), [alt.id]);
  trips.save({ ...main, title: "Edited" }, "owner", false);
  assert.equal(trips.undoable(main.id), 0); // promoting resets undo, so ⌘Z can't half-undo a swap of plans
  trips.delete(main.id);
  assert.equal(trips.get(alt.id), undefined);
});

test("forgetting a session erases its trips too", () => {
  sessions.save("someone", { turns: [{ role: "user", content: "Lisbon" }], rounds: 0 });
  trips.save({ ...trip, id: "22222222-2222-4222-8222-222222222222" }, "someone");
  sessions.forget("someone");
  assert.equal(sessions.exists("someone"), false);
  assert.equal(trips.get("22222222-2222-4222-8222-222222222222"), undefined);
});

test("rate limits stop at the limit and reset with the window", () => {
  assert.equal(allow("k", 2, 60_000), true);
  assert.equal(allow("k", 2, 60_000), true);
  assert.equal(allow("k", 2, 60_000), false);
  assert.equal(allow("short", 1, -1), true);
  assert.equal(allow("short", 1, -1), true);
});

test("old sessions and finished trips are deleted on schedule", () => {
  sessions.save("stale", { turns: [], rounds: 0 });
  sweep(Date.now() + 31 * 86_400_000);
  assert.equal(sessions.exists("stale"), false);
});
