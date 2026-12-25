import type { Alternative, Day, Hotel, Item, Op, TransportOption, Trip } from "./types.ts";

export type Issue = {
  severity: "error" | "warning" | "info";
  message: string;
  dayId?: string;
  itemId?: string;
};

export type Change = {
  costDelta: number;
  moved: { id: string; title: string; byMin: number }[];
  freedMin: number;
  summary: string;
  startsAt?: string;
};

export const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
export const toTime = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
export const endMin = (i: { start: string; durationMin: number }) => toMin(i.start) + i.durationMin;

type Point = { lat: number; lng: number };

/** shortcut: straight-line estimate for instant swaps, use a routing API call when a swap needs street-accurate time. */
export function estimateTravelMin(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  const km = 2 * 6371 * Math.asin(Math.sqrt(h)) * 1.3; // streets are not straight
  return km <= 1.2 ? Math.ceil((km / 5) * 60) : Math.ceil(10 + (km / 20) * 60); // walk, else wait plus transit
}

export const selectedHotel = (s: Trip["stays"][number]) => s.options.find((o) => o.id === s.selectedId) ?? s.options[0];
export const selectedOption = (l: Trip["legs"][number]) => l.options.find((o) => o.id === l.selectedId) ?? l.options[0];

const nights = (s: { checkIn: string; checkOut: string }) =>
  Math.round((Date.parse(s.checkOut) - Date.parse(s.checkIn)) / 86_400_000);

export function totals(trip: Trip) {
  const transport = trip.legs.reduce((sum, l) => sum + selectedOption(l).price, 0);
  const stays = trip.stays.reduce((sum, s) => sum + selectedHotel(s).nightly * nights(s), 0);
  const items = trip.days.flatMap((d) => d.items);
  const sum = (kind: Item["kind"]) => items.filter((i) => i.kind === kind).reduce((n, i) => n + i.cost, 0);
  const food = sum("meal");
  const activities = sum("activity");
  const local = sum("transfer");
  return { transport, stays, food, activities, local, total: transport + stays + food + activities + local };
}

/** First stop to last, meals included. */
const PACE_HOURS = { relaxed: 10, balanced: 12, packed: 14 };

export function audit(trip: Trip): Issue[] {
  const issues: Issue[] = [];
  const { total } = totals(trip);
  if (total > trip.budget) {
    issues.push({
      severity: "error",
      message: `${money(total - trip.budget, trip.currency)} over budget`,
    });
  }

  trip.days.forEach((day) => {
    const items = day.items;
    items.forEach((item, i) => {
      const at = { dayId: day.id, itemId: item.id };
      const prev = items[i - 1];
      if (prev && toMin(item.start) < endMin(prev) + item.travelMin) {
        issues.push({ severity: "error", ...at, message: `Not enough time to reach ${item.title} from ${prev.title}` });
      }
      if (item.openFrom && toMin(item.start) < toMin(item.openFrom)) {
        issues.push({ severity: "error", ...at, message: `${item.title} opens at ${item.openFrom}` });
      }
      if (item.openTo && endMin(item) > toMin(item.openTo)) {
        issues.push({ severity: "error", ...at, message: `${item.title} closes at ${item.openTo}` });
      }
      if (item.kind === "meal" && trip.prefs.dietary.length) {
        const served = (item.dietary ?? []).map((d) => d.toLowerCase());
        const missing = trip.prefs.dietary.filter((d) => !served.includes(d.toLowerCase()));
        if (missing.length) {
          issues.push({ severity: "warning", ...at, message: `${item.title} is not confirmed ${missing.join(", ")}` });
        }
      }
      if ((item.kind === "activity" || item.kind === "meal") && !item.sourceUrl && !trip.sample) {
        issues.push({ severity: "info", ...at, message: `${item.title} has no source yet` });
      }
    });

    if (!items.length) return;
    const first = toMin(items[0].start);
    const last = endMin(items[items.length - 1]);
    const meals = items.filter((i) => i.kind === "meal").map((i) => i.meal);
    if (first <= 12 * 60 && last >= 14 * 60 && !meals.includes("lunch")) {
      issues.push({ severity: "warning", dayId: day.id, message: `No lunch planned on ${day.title}` });
    }
    if (first <= 19 * 60 && last >= 21 * 60 && !meals.includes("dinner")) {
      issues.push({ severity: "warning", dayId: day.id, message: `No dinner planned on ${day.title}` });
    }
    if ((last - first) / 60 > PACE_HOURS[trip.prefs.pace]) {
      issues.push({ severity: "warning", dayId: day.id, message: `${day.title} is long for a ${trip.prefs.pace} pace` });
    }
    if (trip.party.children > 0 && last > 21 * 60) {
      issues.push({ severity: "warning", dayId: day.id, message: `${day.title} runs late for children` });
    }

  });

  // Long journeys: nothing may overlap the trip itself, or the margin before it leaves.
  for (const leg of trip.legs) {
    const option = selectedOption(leg);
    const leaves = Date.parse(option.depart) - (option.mode === "flight" ? 150 : 45) * 60_000;
    const arrives = Date.parse(option.arrive);
    for (const day of trip.days) {
      for (const item of day.items) {
        const start = Date.parse(`${day.date}T${item.start}`);
        if (start >= arrives || start + item.durationMin * 60_000 <= leaves) continue;
        const message = start < Date.parse(option.depart)
          ? `${item.title} ends too close to your departure to ${leg.to}`
          : `${item.title} starts before you arrive in ${leg.to}`;
        issues.push({ severity: "error", dayId: day.id, itemId: item.id, message });
      }
    }
  }

  // Every night needs a bed, or a journey that runs through it.
  for (let night = trip.startDate; night < trip.endDate; night = nextDate(night)) {
    const bed = trip.stays.some((s) => s.checkIn <= night && night < s.checkOut);
    const travelling = trip.legs.some((l) => selectedOption(l).depart.slice(0, 10) <= night && night < selectedOption(l).arrive.slice(0, 10));
    if (!bed && !travelling) issues.push({ severity: "error", message: `Nowhere to sleep on the night of ${night}` });
  }
  return issues;
}

const nextDate = (date: string) => new Date(Date.parse(`${date}T00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** The cities in visiting order with their nights, for the route strip and the compare view. */
export const route = (trip: Trip) =>
  [...trip.stays].sort((a, b) => a.checkIn.localeCompare(b.checkIn)).map((s) => ({ stayId: s.id, city: s.city, nights: nights(s) }));

/** Where a day happens: the planner's label, else the city whose hotel you sleep in that night. */
export const cityOf = (trip: Trip, day: Day) =>
  day.city ?? trip.stays.find((s) => s.checkIn <= day.date && day.date < s.checkOut)?.city ?? trip.stays.at(-1)?.city ?? trip.destination;

/** The highlights still in the plan, each with its stop. One whose stop was swapped or removed no longer happens. */
export const moments = (trip: Trip) =>
  trip.highlights.flatMap((h) => {
    const item = trip.days.flatMap((d) => d.items).find((i) => i.id === h.itemId);
    return item ? [{ ...h, item }] : [];
  });

/** The numbers that tell two versions of a trip apart. */
export function stats(trip: Trip) {
  const legMin = trip.legs.reduce((n, l) => {
    const o = selectedOption(l);
    return n + Math.max(0, (Date.parse(o.arrive) - Date.parse(o.depart)) / 60_000);
  }, 0);
  const localMin = trip.days.reduce((n, d) => n + d.items.reduce((m, i) => m + i.travelMin, 0), 0);
  const dayHours = trip.days.map((d) => (d.items.length ? (endMin(d.items.at(-1)!) - toMin(d.items[0].start)) / 60 : 0));
  return {
    total: totals(trip).total,
    transitHours: Math.round((legMin + localMin) / 60),
    longestDayHours: Math.round(Math.max(0, ...dayHours)),
    stops: trip.days.reduce((n, d) => n + d.items.filter((i) => i.kind === "activity").length, 0),
    route: route(trip),
  };
}

/** Makes `alt` the main plan. Ids stay put, so the shared link always shows whichever plan was chosen. */
export function promoteVersion(main: Trip, alt: Trip): [Trip, Trip] {
  const keep = (t: Trip) => ({ id: t.id, versionOf: t.versionOf });
  const ticks = (plan: Trip, other: Trip) => [...new Set([...plan.booked, ...stillBooked(other, plan)])];
  return [
    { ...alt, ...keep(main), booked: ticks(alt, main), label: alt.label },
    { ...main, ...keep(alt), booked: ticks(main, alt), label: main.label ?? "First plan" },
  ];
}

export const daysUntil = (date: string, from = new Date()) =>
  Math.ceil((Date.parse(`${date}T00:00`) - from.getTime()) / 86_400_000);

export function money(amount: number, currency: string) {
  return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
}

const updateDay = (trip: Trip, day: Day): Trip => ({
  ...trip,
  days: trip.days.map((d) => (d.id === day.id ? day : d)),
});

function describe(trip: Trip, title: string, costDelta: number, moved: Change["moved"], freedMin: number) {
  const parts = [title];
  if (costDelta) parts.push(`${costDelta > 0 ? "+" : "-"}${money(Math.abs(costDelta), trip.currency)}`);
  if (moved.length) parts.push(`${moved.length} ${moved.length === 1 ? "stop" : "stops"} moved`);
  else parts.push("nothing else moved");
  if (freedMin > 0) parts.push(`${freedMin} min freed`);
  return parts.join(" · ");
}

/** Puts `next` in the slot at `index` and pushes later stops only as far as the new timing forces. */
function fitInSlot(trip: Trip, day: Day, index: number, next: Item, label: string) {
  const items = day.items.map((i) => ({ ...i }));
  const old = items[index];
  const prev = items[index - 1];
  const from = prev ?? selectedHotelFor(trip, day.date);
  const travelMin = from ? estimateTravelMin(from, next) : next.travelMin;
  let start = toMin(old.start);
  if (prev) start = Math.max(start, endMin(prev) + travelMin);
  if (next.openFrom) start = Math.max(start, toMin(next.openFrom));
  items[index] = { ...next, start: toTime(start), travelMin };

  const after = items[index + 1];
  if (after) after.travelMin = estimateTravelMin(next, after);

  const moved: Change["moved"] = [];
  let cursor = endMin(items[index]);
  for (let i = index + 1; i < items.length; i++) {
    const item = items[i];
    const earliest = cursor + item.travelMin;
    if (toMin(item.start) >= earliest || item.fixed) break; // slack absorbed it, or audit flags the clash
    moved.push({ id: item.id, title: item.title, byMin: earliest - toMin(item.start) });
    item.start = toTime(earliest);
    cursor = endMin(item);
  }

  const costDelta = next.cost - old.cost;
  const freedMin = after ? Math.max(0, toMin(after.start) - endMin(items[index]) - after.travelMin) : 0;
  const change: Change = {
    costDelta,
    moved,
    freedMin: moved.length ? 0 : freedMin,
    summary: describe(trip, label, costDelta, moved, moved.length ? 0 : freedMin),
    startsAt: items[index].start === old.start ? undefined : items[index].start,
  };
  return { trip: updateDay(trip, { ...day, items }), change };
}

function selectedHotelFor(trip: Trip, date: string): Hotel | undefined {
  const stay = trip.stays.find((s) => s.checkIn <= date && date < s.checkOut);
  return stay && selectedHotel(stay);
}

const withoutAlternatives = ({ alternatives: _dropped, ...place }: Item): Alternative => place;

function locate(trip: Trip, dayId: string, itemId: string) {
  const day = trip.days.find((d) => d.id === dayId);
  const index = day?.items.findIndex((i) => i.id === itemId) ?? -1;
  if (!day || index < 0) throw new Error(`No item ${itemId} on day ${dayId}`);
  return { day, index, item: day.items[index] };
}

/** Swaps a stop for one of its alternatives. The old stop stays offered, so every swap can be reversed. */
export function swapItem(trip: Trip, dayId: string, itemId: string, altId: string) {
  const { day, index, item } = locate(trip, dayId, itemId);
  const alt = item.alternatives.find((a) => a.id === altId);
  if (!alt) throw new Error(`No alternative ${altId} on ${itemId}`);
  const others = item.alternatives.filter((a) => a.id !== altId);
  const next: Item = { ...alt, alternatives: [withoutAlternatives(item), ...others] };
  return fitInSlot(trip, day, index, next, `${item.title} → ${alt.title}`);
}

/** Adds freshly found options to a stop without changing the plan. */
export function addAlternatives(trip: Trip, dayId: string, itemId: string, found: Alternative[]) {
  const { day, item } = locate(trip, dayId, itemId);
  const items = day.items.map((i) => (i.id === item.id ? { ...i, alternatives: [...found, ...i.alternatives] } : i));
  return updateDay(trip, { ...day, items });
}

export function removeItem(trip: Trip, dayId: string, itemId: string) {
  const { day, index, item } = locate(trip, dayId, itemId);
  const items = day.items.filter((i) => i.id !== itemId).map((i) => ({ ...i }));
  const after = items[index];
  const prev = items[index - 1];
  if (after && prev) after.travelMin = estimateTravelMin(prev, after);
  const change: Change = { costDelta: -item.cost, moved: [], freedMin: item.durationMin, summary: "" };
  change.summary = describe(trip, `Removed ${item.title}`, change.costDelta, [], item.durationMin);
  return { trip: updateDay(trip, { ...day, items }), change };
}

/** Moves a stop to another day, slotted in by its time, pushing later stops only as far as it must. */
export function moveItem(trip: Trip, dayId: string, itemId: string, toDayId: string) {
  const { item } = locate(trip, dayId, itemId);
  const target = trip.days.find((d) => d.id === toDayId);
  if (!target || toDayId === dayId) throw new Error(`Can't move ${itemId} to ${toDayId}`);
  const without = removeItem(trip, dayId, itemId).trip;
  const dest = without.days.find((d) => d.id === toDayId)!;
  const index = dest.items.filter((i) => toMin(i.start) <= toMin(item.start)).length;
  const placed = { ...dest, items: [...dest.items.slice(0, index), item, ...dest.items.slice(index)] };
  return fitInSlot(without, placed, index, item, `${item.title} moved to ${target.title}`);
}

export function selectHotel(trip: Trip, stayId: string, optionId: string) {
  const stay = trip.stays.find((s) => s.id === stayId);
  const option = stay?.options.find((o) => o.id === optionId);
  if (!stay || !option) throw new Error(`No hotel ${optionId} in ${stayId}`);
  const costDelta = (option.nightly - selectedHotel(stay).nightly) * nights(stay);
  const updated: Trip = {
    ...trip,
    stays: trip.stays.map((s) => (s.id === stayId ? { ...s, selectedId: optionId } : s)),
    days: trip.days.map((d) => {
      if (d.date < stay.checkIn || d.date >= stay.checkOut || !d.items.length) return d;
      const [first, ...rest] = d.items;
      return { ...d, items: [{ ...first, travelMin: estimateTravelMin(option, first) }, ...rest] };
    }),
  };
  const change: Change = { costDelta, moved: [], freedMin: 0, summary: "" };
  change.summary = describe(trip, `Staying at ${option.name}`, costDelta, [], 0);
  return { trip: updated, change };
}

export function selectTransport(trip: Trip, legId: string, optionId: string) {
  const leg = trip.legs.find((l) => l.id === legId);
  const option = leg?.options.find((o) => o.id === optionId);
  if (!leg || !option) throw new Error(`No option ${optionId} on ${legId}`);
  const costDelta = option.price - selectedOption(leg).price;
  const updated: Trip = {
    ...trip,
    legs: trip.legs.map((l) => (l.id === legId ? { ...l, selectedId: optionId } : l)),
  };
  const change: Change = { costDelta, moved: [], freedMin: 0, summary: "" };
  change.summary = describe(trip, `${option.carrier} ${option.mode} selected`, costDelta, [], 0);
  return { trip: updated, change };
}

/** Plain-language list of what a chat-driven replan changed, so it is never a silent rewrite. */
export function diffTrips(before: Trip, after: Trip) {
  const changes: string[] = [];
  const delta = totals(after).total - totals(before).total;
  for (const stay of after.stays) {
    const was = before.stays.find((s) => s.city === stay.city);
    if (!was) changes.push(`Added ${stay.city}`);
    else if (selectedHotel(was).name !== selectedHotel(stay).name) changes.push(`Staying at ${selectedHotel(stay).name} in ${stay.city}`);
  }
  for (const stay of before.stays) {
    if (!after.stays.some((s) => s.city === stay.city)) changes.push(`Dropped ${stay.city}`);
  }
  for (const day of after.days) {
    const old = before.days.find((d) => d.date === day.date);
    if (!old) {
      changes.push(`Added ${day.title}`);
      continue;
    }
    for (const item of day.items) {
      const was = old.items.find((i) => i.id === item.id);
      if (!was) changes.push(`Added ${item.title}`);
      else if (was.start !== item.start) changes.push(`${item.title} now at ${item.start}`);
    }
    for (const item of old.items) {
      if (!day.items.some((i) => i.id === item.id)) changes.push(`Removed ${item.title}`);
    }
  }
  if (delta) changes.push(`Total ${delta > 0 ? "up" : "down"} ${money(Math.abs(delta), after.currency)}`);
  return changes;
}

export type BookingStep = {
  id: string;
  kind: "transport" | "stay" | "ticket";
  mode?: TransportOption["mode"];
  title: string;
  detail: string;
  when: string;
  cost: number;
  url: string;
  /** The provider's own page, when the main link goes through a partner instead. */
  ownUrl?: string;
  basis: "quote" | "estimate";
};

/** Partner ids a deployment earns commission with. They never change which options are recommended. */
export type AffiliateIds = { booking?: string; agoda?: string; getyourguide?: string; travelpayouts?: string };

const AFFILIATE_PARAMS: [host: string, key: keyof AffiliateIds, param: string][] = [
  ["booking.com", "booking", "aid"],
  ["agoda.com", "agoda", "cid"],
  ["getyourguide.com", "getyourguide", "partner_id"],
  ["aviasales.com", "travelpayouts", "marker"],
];

const partnerFor = (raw: string, ids: AffiliateIds) => {
  const host = new URL(raw).hostname.replace(/^www\./, "");
  return AFFILIATE_PARAMS.find(([domain, key]) => ids[key] && (host === domain || host.endsWith(`.${domain}`)));
};

export function withAffiliate(raw: string, ids: AffiliateIds) {
  const partner = partnerFor(raw, ids);
  if (!partner) return raw;
  const url = new URL(raw);
  url.searchParams.set(partner[2], ids[partner[1]]!);
  return url.toString();
}

/**
 * The link that earns commission when one exists, else the best plain link. A provider link that no partner
 * covers is kept as `ownUrl`, so the traveller can still use it.
 */
function pick(found: string | undefined, partner: string | undefined, fallback: string, ids: AffiliateIds) {
  if (found && partnerFor(found, ids)) return { url: withAffiliate(found, ids) };
  if (partner) return { url: withAffiliate(partner, ids), ownUrl: found };
  return { url: found ?? fallback };
}

/**
 * An operator's own booking links, such as an agency's booking system or a train partner's deep link. Each is a web
 * address with {placeholders}. They come first when set, because the operator chose them.
 */
export const LINK_FIELDS = {
  flight: ["from", "to", "fromCode", "toCode", "date", "adults", "children"],
  train: ["from", "to", "date", "adults", "children"],
  bus: ["from", "to", "date", "adults", "children"],
  stay: ["name", "city", "checkIn", "checkOut", "adults", "children"],
  ticket: ["name", "city", "date", "adults", "children"],
} as const;
export type LinkTemplates = { [K in keyof typeof LINK_FIELDS]?: string };

/** Fills a template, or returns undefined when this booking lacks something it needs, so the usual link is used. */
export function fillLink(template: string | undefined, values: Record<string, string | number | undefined>) {
  if (!template) return;
  let missing = false;
  const url = template.replace(/\{(\w+)\}/g, (_all, name: string, at: number) => {
    const value = values[name];
    if (value === undefined || value === "") missing = true;
    const encoded = encodeURIComponent(String(value));
    // Partner links often carry the real address inside a parameter, already encoded once, so it needs encoding again.
    const parameter = template.slice(0, at).split(/[?&]/).at(-1)!;
    return /=https?%3A%2F%2F/i.test(parameter) ? encodeURIComponent(encoded) : encoded;
  });
  return missing ? undefined : url;
}

/** Aviasales search code: route, day and month, cabin letter, then adults and children as single digits. */
function aviasalesSearch(leg: Trip["legs"][number], option: TransportOption, party: Trip["party"]) {
  if (option.mode !== "flight" || !leg.fromCode || !leg.toCode) return;
  const cabin = /business/i.test(option.travelClass) ? "c" : /first/i.test(option.travelClass) ? "f" : "";
  const adults = Math.min(9, party.adults);
  const children = Math.min(6, 9 - adults, party.children);
  return `https://www.aviasales.com/search/${leg.fromCode}${ddmm(option.depart)}${leg.toCode}${cabin}${adults}${children || ""}`;
}

const TIMED = "Timed entry";
const ddmm = (date: string) => date.slice(8, 10) + date.slice(5, 7);

/** Every booking from leaving home to getting back, in the order they happen. */
export function bookingSteps(trip: Trip, ids: AffiliateIds = {}, links: LinkTemplates = {}): BookingStep[] {
  const { adults, children } = trip.party;
  const party = `${adults} ${adults === 1 ? "adult" : "adults"}${children ? ` ${children} ${children === 1 ? "child" : "children"}` : ""}`;
  /** The operator's own link first, with the provider's page kept beside it. */
  const best = (template: string | undefined, values: Parameters<typeof fillLink>[1], found: string | undefined, usual: () => ReturnType<typeof pick>) => {
    const own = fillLink(template, { ...values, adults, children });
    return own ? { url: own, ownUrl: found } : usual();
  };
  const search = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
  const steps: BookingStep[] = [
    ...trip.legs.map((l): BookingStep => {
      const o = selectedOption(l);
      const day = o.depart.slice(0, 10);
      const aviasales = ids.travelpayouts ? aviasalesSearch(l, o, trip.party) : undefined;
      const template = o.mode === "flight" || o.mode === "train" || o.mode === "bus" ? links[o.mode] : undefined;
      const fallback = o.mode === "flight"
        ? `https://www.google.com/travel/flights?q=${encodeURIComponent(`flights ${l.from} to ${l.to} ${day} ${party}`)}`
        : search(`${o.carrier} ${o.mode} ${l.from} to ${l.to} ${day} tickets`);
      return {
        id: l.id,
        kind: "transport",
        mode: o.mode,
        title: `${l.from} → ${l.to}`,
        detail: `${o.carrier} ${o.mode}, ${o.travelClass}`,
        when: o.depart,
        cost: o.price,
        ...best(template, { from: l.from, to: l.to, fromCode: l.fromCode, toCode: l.toCode, date: day }, o.bookUrl, () => pick(o.bookUrl, aviasales, fallback, ids)),
        basis: o.priceBasis,
      };
    }),
    ...trip.stays.map((s): BookingStep => {
      const h = selectedHotel(s);
      const params = new URLSearchParams({ ss: `${h.name}, ${s.city}`, checkin: s.checkIn, checkout: s.checkOut, group_adults: String(trip.party.adults), group_children: String(trip.party.children) });
      const booking = `https://www.booking.com/searchresults.html?${params}`;
      return {
        id: s.id,
        kind: "stay",
        title: h.name,
        detail: `${nights(s)} ${nights(s) === 1 ? "night" : "nights"} in ${s.city}`,
        when: [`${s.checkIn}T15:00`, ...trip.legs.map((l) => selectedOption(l).arrive).filter((a) => a.startsWith(s.checkIn))].sort().at(-1)!, // after the journey there
        cost: h.nightly * nights(s),
        ...best(links.stay, { name: h.name, city: s.city, checkIn: s.checkIn, checkOut: s.checkOut }, h.bookUrl, () => pick(h.bookUrl, ids.booking ? booking : undefined, booking, ids)),
        basis: h.priceBasis,
      };
    }),
    ...trip.days.flatMap((d) =>
      d.items
        .filter((i) => i.kind === "activity" && (i.fixed || i.bookUrl))
        .map((i): BookingStep => {
          const gyg = ids.getyourguide ? `https://www.getyourguide.com/s/?q=${encodeURIComponent(`${i.title} ${cityOf(trip, d)}`)}` : undefined;
          return {
            id: i.id,
            kind: "ticket",
            title: i.title,
            detail: i.fixed ? TIMED : "Tickets",
            when: `${d.date}T${i.start}`,
            cost: i.cost,
            ...best(links.ticket, { name: i.title, city: cityOf(trip, d), date: d.date }, i.bookUrl, () => pick(i.bookUrl, gyg, i.sourceUrl ?? search(`${i.title} tickets`), ids)),
            basis: i.priceBasis,
          };
        }),
    ),
  ];
  return steps.sort((a, b) => a.when.localeCompare(b.when));
}

/** Which of `before`'s bookings are the very same booking in `after`: same hotel and nights, same journey, same ticket. */
export function stillBooked(before: Trip, after: Trip) {
  const keys = (trip: Trip) =>
    new Map(bookingSteps(trip).map((s) => [s.id, [s.title, s.detail, s.kind === "transport" || s.detail === TIMED ? s.when : s.when.slice(0, 10)].join("|")]));
  const [was, now] = [keys(before), keys(after)];
  return before.booked.filter((id) => was.has(id) && was.get(id) === now.get(id));
}

/** One entry point for every edit, shared by the browser (instant feedback) and the server (the source of truth). */
export function applyOp(trip: Trip, op: Op): { trip: Trip; change: Change | null } {
  const result = applyEdit(trip, op);
  return op.op === "booked" ? result : { ...result, trip: { ...result.trip, booked: stillBooked(trip, result.trip) } };
}

function applyEdit(trip: Trip, op: Op): { trip: Trip; change: Change | null } {
  switch (op.op) {
    case "swap":
      return swapItem(trip, op.dayId, op.itemId, op.altId);
    case "remove":
      return removeItem(trip, op.dayId, op.itemId);
    case "hotel":
      return selectHotel(trip, op.stayId, op.optionId);
    case "transport":
      return selectTransport(trip, op.legId, op.optionId);
    case "move":
      return moveItem(trip, op.dayId, op.itemId, op.toDayId);
    case "pin": {
      const { day, item } = locate(trip, op.dayId, op.itemId);
      const items = day.items.map((i) => (i.id === item.id ? { ...i, pinned: op.pinned || undefined } : i));
      return { trip: updateDay(trip, { ...day, items }), change: null };
    }
    case "booked": {
      if (!bookingSteps(trip).some((s) => s.id === op.id)) throw new Error(`No booking step ${op.id}`);
      const booked = op.done ? [...new Set([...trip.booked, op.id])] : trip.booked.filter((b) => b !== op.id);
      return { trip: { ...trip, booked }, change: null };
    }
  }
}
