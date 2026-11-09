import assert from "node:assert/strict";
import { test } from "node:test";
import { applyOp, audit, bookingSteps, diffTrips, removeItem, selectHotel, swapItem, toMin, totals } from "./engine.ts";
import { sampleTrip as trip } from "./sampleTrip.ts";
import type { Trip } from "./types.ts";

const day1 = (t: Trip) => t.days[0].items;
const clone = (t: Trip): Trip => structuredClone(t);

test("the sample trip passes every practicality check", () => {
  assert.deepEqual(audit(trip), []);
});

test("totals add up across all categories", () => {
  const t = totals(trip);
  assert.equal(t.transport, 420);
  assert.equal(t.stays, 435);
  assert.equal(t.total, t.transport + t.stays + t.food + t.activities + t.local);
});

test("a shorter swap moves nothing and reports the freed time", () => {
  const { trip: next, change } = swapItem(trip, "day-1", "d1-castle", "d1-tiles");
  assert.equal(change.moved.length, 0);
  assert.ok(change.freedMin > 0);
  assert.equal(change.costDelta, -14);
  assert.equal(day1(next)[3].start, day1(trip)[3].start);
  assert.deepEqual(next.days.slice(1), trip.days.slice(1));
});

test("a longer swap pushes only the stops it must, by the least amount", () => {
  const t = clone(trip);
  t.days[1].items[3].alternatives[1].durationMin = 300;
  const { trip: next, change } = swapItem(t, "day-2", "d2-maat", "d2-surf");
  const dinner = next.days[1].items[4];
  assert.equal(change.moved.length, 1);
  assert.equal(change.moved[0].id, "d2-dinner");
  assert.equal(toMin(dinner.start), toMin(next.days[1].items[3].start) + 300 + dinner.travelMin);
  assert.deepEqual(next.days[1].items.slice(0, 3), trip.days[1].items.slice(0, 3));
});

test("a far-away swap starts late enough to get there, and stays practical", () => {
  const { trip: next, change } = swapItem(trip, "day-2", "d2-maat", "d2-surf");
  const [lunch, surf] = next.days[1].items.slice(2, 4);
  assert.equal(toMin(surf.start), toMin(lunch.start) + lunch.durationMin + surf.travelMin);
  assert.equal(change.startsAt, surf.start);
  assert.deepEqual(change.moved.map((m) => m.id), ["d2-dinner"]);
  assert.deepEqual(audit(next), []);
});

test("a swap can be reversed through the old stop", () => {
  const { trip: swapped } = swapItem(trip, "day-1", "d1-castle", "d1-tiles");
  const offered = day1(swapped)[2].alternatives.map((a) => a.id);
  assert.ok(offered.includes("d1-castle"));
  const { trip: back } = swapItem(swapped, "day-1", "d1-tiles", "d1-castle");
  assert.equal(day1(back)[2].title, "São Jorge Castle");
});

test("fixed tickets never move and the clash is flagged instead", () => {
  const t = clone(trip);
  t.days[1].items[0].alternatives = [{ ...t.days[1].items[0], id: "long", alternatives: undefined, durationMin: 200 } as never];
  const { trip: next, change } = swapItem(t, "day-2", "d2-breakfast", "long");
  assert.equal(next.days[1].items[1].start, "10:30");
  assert.equal(change.moved.length, 0);
  assert.ok(audit(next).some((i) => i.severity === "error" && i.itemId === "d2-monastery"));
});

test("audit catches closed venues, missing meals, overspend and tight departures", () => {
  const t = clone(trip);
  t.budget = 100;
  t.days[0].items[2].start = "06:00";
  t.days[1].items.splice(2, 1);
  t.days[3].items[3].start = "18:30";
  const messages = audit(t).map((i) => i.message);
  assert.ok(messages.some((m) => m.includes("over budget")));
  assert.ok(messages.some((m) => m.includes("opens at 09:00")));
  assert.ok(messages.some((m) => m.includes("No lunch planned")));
  assert.ok(messages.some((m) => m.includes("close to your departure")));
});

test("audit flags meals that do not fit the traveller's diet", () => {
  const t = clone(trip);
  t.days[0].items[1].dietary = [];
  assert.ok(audit(t).some((i) => i.message.includes("not confirmed vegetarian")));
});

test("children flag late evenings", () => {
  const t = clone(trip);
  t.party.children = 2;
  assert.ok(audit(t).some((i) => i.message.includes("runs late for children")));
});

test("changing hotel updates cost and keeps the day's timing", () => {
  const { trip: next, change } = selectHotel(trip, "stay-1", "h3");
  assert.equal(change.costDelta, -105);
  assert.equal(day1(next)[0].start, day1(trip)[0].start);
});

test("removing a stop frees its time and cost", () => {
  const { trip: next, change } = removeItem(trip, "day-1", "d1-fado");
  assert.equal(day1(next).length, 4);
  assert.equal(change.costDelta, -50);
});

test("replans are described in plain language", () => {
  const { trip: next } = removeItem(trip, "day-1", "d1-fado");
  const changes = diffTrips(trip, next);
  assert.ok(changes.includes("Removed Fado evening in Alfama"));
  assert.ok(changes.some((c) => c.startsWith("Total down")));
});

test("booking checklist puts fares first and every step has a link", () => {
  const steps = bookingSteps(trip);
  assert.equal(steps[0].id, "leg-out");
  assert.equal(steps[2].id, "stay-1");
  assert.ok(steps.every((s) => s.url.startsWith("https://")));
});

test("every edit goes through one entry point, and unknown targets are refused", () => {
  const swapped = applyOp(trip, { op: "swap", dayId: "day-1", itemId: "d1-castle", altId: "d1-tiles" });
  assert.equal(swapped.trip.days[0].items[2].id, "d1-tiles");
  const booked = applyOp(trip, { op: "booked", id: "leg-out", done: true });
  assert.deepEqual(booked.trip.booked, ["leg-out"]);
  assert.deepEqual(applyOp(booked.trip, { op: "booked", id: "leg-out", done: true }).trip.booked, ["leg-out"]);
  assert.throws(() => applyOp(trip, { op: "booked", id: "made-up", done: true }));
  assert.throws(() => applyOp(trip, { op: "swap", dayId: "day-1", itemId: "nope", altId: "nope" }));
});
