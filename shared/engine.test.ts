import assert from "node:assert/strict";
import { test } from "node:test";
import { applyOp, audit, bookingSteps, diffTrips, fillLink, moments, promoteVersion, removeItem, route, selectHotel, stats, swapItem, toMin, totals, withAffiliate } from "./engine.ts";
import { sampleRoute } from "./sampleRoute.ts";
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

test("the booking list runs from leaving home to getting back, and every step has a link", () => {
  const steps = bookingSteps(trip);
  assert.deepEqual(steps.map((s) => s.id), ["leg-out", "stay-1", "d2-monastery", "d3-pena", "leg-back"]);
  assert.ok(steps.every((s) => s.url.startsWith("https://")));
  assert.match(steps[1].url, /checkin=2027-04-16/);
});

test("affiliate ids tag only their own partner's links", () => {
  const ids = { booking: "123", agoda: "456" };
  assert.match(withAffiliate("https://www.booking.com/hotel/pt/x.html", ids), /aid=123/);
  assert.match(withAffiliate("https://www.agoda.com/x?y=1", ids), /y=1&cid=456/);
  assert.equal(withAffiliate("https://evilbooking.com/x", ids), "https://evilbooking.com/x");
  assert.ok(bookingSteps(trip, ids).find((s) => s.id === "stay-1")!.url.includes("aid=123"));
});

test("with partner ids, every booking earns: own links are kept as a second option", () => {
  const t = clone(trip);
  t.legs[0].fromCode = "LON";
  t.legs[0].toCode = "LIS";
  t.stays[0].options[0].bookUrl = "https://www.google.com/travel/hotels/x";
  t.days[1].items[1].bookUrl = "https://tickets.example.org/jeronimos";
  const steps = bookingSteps(t, { booking: "1", getyourguide: "2", travelpayouts: "3" });
  const by = (id: string) => steps.find((s) => s.id === id)!;
  assert.equal(by("leg-out").url, "https://www.aviasales.com/search/LON1604LIS2?marker=3");
  assert.match(by("stay-1").url, /booking\.com.*aid=1/);
  assert.equal(by("stay-1").ownUrl, "https://www.google.com/travel/hotels/x");
  assert.match(by("d2-monastery").url, /getyourguide\.com\/s\/\?q=.*partner_id=2/);
  assert.equal(by("d2-monastery").ownUrl, "https://tickets.example.org/jeronimos");
  assert.ok(!by("leg-back").url.includes("aviasales")); // no airport codes, so no guessed route
});

test("flight searches carry the whole family and the cabin", () => {
  const t = clone(trip);
  Object.assign(t.legs[0], { fromCode: "LON", toCode: "LIS" });
  const flight = () => bookingSteps(t, { travelpayouts: "3" })[0].url;
  t.party = { adults: 2, children: 1 };
  assert.equal(flight(), "https://www.aviasales.com/search/LON1604LIS21?marker=3");
  t.legs[0].options[0].travelClass = "Business";
  assert.equal(flight(), "https://www.aviasales.com/search/LON1604LISc21?marker=3");
  t.party = { adults: 8, children: 4 }; // one search holds nine people
  assert.match(flight(), /LISc81\?/);
  assert.match(new URL(bookingSteps(t)[0].url).searchParams.get("q")!, /8 adults 4 children/);
});

test("an operator's own booking links come first, and fall back when a booking lacks a detail", () => {
  const t = clone(trip);
  t.party = { adults: 2, children: 1 };
  t.stays[0].options[0].name = "Bed & Breakfast?cid=9#x"; // must stay a value, never become part of the address
  t.stays[0].options[0].bookUrl = "https://hotel.example/own";
  const links = {
    stay: "https://agency.example/hotels?hotel={name}&in={checkIn}&out={checkOut}&pax={adults}-{children}",
    flight: "https://agency.example/air/{fromCode}-{toCode}/{date}",
  };
  const by = (id: string) => bookingSteps(t, { booking: "1" }, links).find((s) => s.id === id)!;
  const stay = new URL(by("stay-1").url);
  assert.equal(stay.searchParams.get("hotel"), "Bed & Breakfast?cid=9#x");
  assert.equal(stay.searchParams.get("pax"), "2-1");
  assert.equal(stay.searchParams.has("cid"), false);
  assert.equal(by("stay-1").ownUrl, "https://hotel.example/own");
  assert.match(by("leg-out").url, /google\.com\/travel\/flights/, "no airport codes, so no half-filled agency link");
  Object.assign(t.legs[0], { fromCode: "LON", toCode: "LIS" });
  assert.equal(by("leg-out").url, "https://agency.example/air/LON-LIS/2027-04-16");
});

test("a partner link that wraps the real address survives being unwrapped", () => {
  const url = fillLink("https://tp.example/r?marker=1&u=https%3A%2F%2Ftrains.example%2Fsearch%3Ffrom%3D{from}%26to%3D{to}&x={date}", { from: "São Bento & Porto", to: "Lisbon", date: "2027-04-19" })!;
  const outer = new URL(url);
  assert.equal(outer.searchParams.get("x"), "2027-04-19");
  const inner = new URL(outer.searchParams.get("u")!);
  assert.equal(inner.host, "trains.example");
  assert.equal(inner.searchParams.get("from"), "São Bento & Porto");
  assert.equal(inner.searchParams.get("to"), "Lisbon");
});

test("the Lisbon to Porto demo is a plan I'd stand behind: no clashes, a bed every night, in budget, however you swap it", () => {
  assert.deepEqual(audit(sampleRoute), []);
  assert.deepEqual(route(sampleRoute).map((r) => [r.city, r.nights]), [["Lisbon", 3], ["Porto", 2]]);
  assert.deepEqual(bookingSteps(sampleRoute).map((s) => s.id), ["leg-out", "stay-1", "d2-monastery", "d3-pena", "leg-north", "stay-2", "d5-lello", "leg-home"]);
  for (const day of sampleRoute.days) {
    for (const item of day.items) {
      for (const alt of item.alternatives) {
        const next = applyOp(sampleRoute, { op: "swap", dayId: day.id, itemId: item.id, altId: alt.id }).trip;
        const errors = audit(next).filter((i) => i.severity === "error").map((i) => i.message);
        assert.deepEqual(errors, [], `${item.title} → ${alt.title}`);
      }
    }
  }
});

test("a highlight goes when its stop does", () => {
  assert.equal(moments(trip).length, 3);
  const without = removeItem(trip, "day-3", "d3-pena").trip;
  assert.deepEqual(moments(without).map((m) => m.itemId), ["d2-breakfast", "d3-regaleira"]);
});

test("without partner ids, nothing changes", () => {
  const t = clone(trip);
  t.stays[0].options[0].bookUrl = "https://www.google.com/travel/hotels/x";
  const stay = bookingSteps(t).find((s) => s.id === "stay-1")!;
  assert.equal(stay.url, "https://www.google.com/travel/hotels/x");
  assert.equal(stay.ownUrl, undefined);
});

test("a stop overlapping a journey between cities is caught", () => {
  const t = clone(trip);
  t.legs.splice(1, 0, {
    id: "leg-mid", from: "Lisbon", to: "Sintra", selectedId: "m",
    options: [{ id: "m", mode: "train", carrier: "CP", travelClass: "2nd", depart: "2027-04-18T12:00", arrive: "2027-04-18T13:00", stops: 0, price: 10, priceBasis: "estimate", why: "" }],
  });
  const flagged = audit(t).filter((i) => i.severity === "error").map((i) => i.itemId);
  assert.ok(flagged.includes("d3-pena")); // 10:30 to 13:00 runs into the 11:15 cut-off
  assert.ok(!flagged.includes("d3-lunch")); // starts after the train arrives
  assert.ok(!flagged.includes("d3-train")); // ends before the margin starts
});

test("a night with no bed is flagged", () => {
  const t = clone(trip);
  t.stays[0].checkOut = "2027-04-18";
  assert.ok(audit(t).some((i) => i.message.includes("Nowhere to sleep on the night of 2027-04-18")));
});

test("moving a stop to another day slots it in by time and the source day closes up", () => {
  const { trip: next, change } = applyOp(trip, { op: "move", dayId: "day-1", itemId: "d1-fado", toDayId: "day-4" });
  assert.ok(!next.days[0].items.some((i) => i.id === "d1-fado"));
  const day4 = next.days[3].items.map((i) => i.id);
  assert.equal(day4.at(-1), "d1-fado");
  assert.ok(change?.summary.includes("moved to"));
  assert.ok(audit(next).some((i) => i.itemId === "d1-fado")); // 17:30 is after the airport transfer: flagged, not hidden
});

test("pins mark must-sees without touching anything else", () => {
  const { trip: next } = applyOp(trip, { op: "pin", dayId: "day-3", itemId: "d3-pena", pinned: true });
  assert.equal(next.days[2].items[1].pinned, true);
  assert.equal(applyOp(next, { op: "pin", dayId: "day-3", itemId: "d3-pena", pinned: false }).trip.days[2].items[1].pinned, undefined);
});

test("promoting a version swaps the plans but keeps the shared link on the main one", () => {
  const main = { ...clone(trip), id: "main" };
  const alt = { ...selectHotel(main, "stay-1", "h3").trip, id: "alt", versionOf: "main", label: "Cheaper" };
  const [newMain, newAlt] = promoteVersion(main, alt);
  assert.equal(newMain.id, "main");
  assert.equal(newMain.versionOf, undefined);
  assert.equal(newMain.stays[0].selectedId, "h3");
  assert.equal(newAlt.versionOf, "main");
  assert.equal(newAlt.stays[0].selectedId, "h1");
  assert.equal(newAlt.label, "First plan");
});

test("stats sum up a version for comparing", () => {
  const s = stats(trip);
  assert.equal(s.total, totals(trip).total);
  assert.deepEqual(route(trip), [{ stayId: "stay-1", city: "Lisbon", nights: 3 }]);
  assert.ok(s.transitHours > 0 && s.longestDayHours > 0);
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
