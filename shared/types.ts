import { z } from "zod";

const webUrl = z.url({ protocol: /^https?$/ });
const time = z.string().regex(/^\d{2}:\d{2}$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const dateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);

export const Photo = z.object({
  url: webUrl,
  alt: z.string(),
  credit: z.string(),
  creditUrl: webUrl,
  source: z.enum(["Unsplash", "Pexels"]),
});
export type Photo = z.infer<typeof Photo>;

/** "quote" came from a live search; "estimate" is the agent's best guess. */
const PriceBasis = z.enum(["quote", "estimate"]);

const Place = z.object({
  id: z.string(),
  title: z.string(),
  why: z.string().describe("One sentence on why this suits this traveller"),
  kind: z.enum(["activity", "meal", "transfer", "rest"]),
  meal: z.enum(["breakfast", "lunch", "dinner"]).optional(),
  start: time,
  durationMin: z.number().int().positive(),
  travelMin: z.number().int().min(0).describe("Minutes to get here from the previous stop"),
  cost: z.number().min(0).describe("Total for the whole party, in the trip currency"),
  priceBasis: PriceBasis,
  lat: z.number(),
  lng: z.number(),
  fixed: z.boolean().optional().describe("True for timed tickets that cannot move"),
  pinned: z.boolean().optional().describe("True for a must-see the traveller asked for. Keep it in every revision"),
  openFrom: time.optional(),
  openTo: time.optional(),
  dietary: z.array(z.string()).optional().describe("Diets this restaurant serves, e.g. vegetarian, halal"),
  rating: z.number().min(0).max(5).optional(),
  reviewCount: z.number().int().min(0).optional(),
  ratingSource: z.string().optional(),
  sourceUrl: webUrl.optional(),
  bookUrl: webUrl.optional(),
  imageQuery: z.string().optional().describe('Photo search for exactly this place, e.g. "Pena Palace Sintra"'),
});

export const Item = Place.extend({
  alternatives: z.array(Place).default([]),
});

export const Hotel = z.object({
  id: z.string(),
  name: z.string(),
  area: z.string(),
  why: z.string(),
  nightly: z.number().min(0).describe("Whole party per night, in the trip currency"),
  priceBasis: PriceBasis,
  rating: z.number().min(0).max(5),
  reviewCount: z.number().int().min(0),
  ratingSource: z.string(),
  sourceUrl: webUrl,
  bookUrl: webUrl.optional(),
  imageUrl: webUrl.optional().describe("This hotel's own photo from search_hotels. Never a stock image"),
  lat: z.number(),
  lng: z.number(),
});

export const TransportOption = z.object({
  id: z.string(),
  mode: z.enum(["flight", "train", "bus", "car", "ferry"]),
  carrier: z.string(),
  travelClass: z.string(),
  depart: dateTime,
  arrive: dateTime,
  stops: z.number().int().min(0),
  price: z.number().min(0).describe("Whole party, in the trip currency"),
  priceBasis: PriceBasis,
  why: z.string(),
  sourceUrl: webUrl.optional(),
  bookUrl: webUrl.optional(),
});

const Leg = z.object({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  fromCode: z.string().regex(/^[A-Z]{3}$/).optional().describe("IATA city or airport code of from, for flights, e.g. LON"),
  toCode: z.string().regex(/^[A-Z]{3}$/).optional().describe("IATA city or airport code of to, for flights, e.g. LIS"),
  selectedId: z.string(),
  options: z.array(TransportOption).min(1),
});

const Stay = z.object({
  id: z.string(),
  city: z.string(),
  checkIn: date,
  checkOut: date,
  selectedId: z.string(),
  options: z.array(Hotel).min(1).max(5),
});

const Day = z.object({
  id: z.string(),
  date,
  city: z.string().optional().describe("Where the traveller sleeps that night, or where they end up on a travel day"),
  title: z.string(),
  weather: z.string().optional(),
  items: z.array(Item),
});

const Prefs = z.object({
  vibes: z.array(z.string()),
  pace: z.enum(["relaxed", "balanced", "packed"]),
  dietary: z.array(z.string()),
});

const Party = z.object({
  adults: z.number().int().min(1),
  children: z.number().int().min(0),
});

export const TripBody = z.object({
  title: z.string(),
  destination: z.string(),
  summary: z.string(),
  heroQuery: z.string().describe('Photo search for the whole trip, e.g. "Lisbon rooftops golden hour"'),
  highlights: z
    .array(
      z.object({
        itemId: z.string().describe("The stop this moment happens at"),
        moment: z.string().describe('One vivid line in second person, present tense: "You watch the fog lift off the palace"'),
        when: z.string().describe('For example "Day 3, 9am"'),
      }),
    )
    .min(1)
    .max(3),
  whyNow: z
    .object({ text: z.string(), sourceUrl: webUrl })
    .optional()
    .describe("One true, dated reason this timing is special, from a page you retrieved. Omit if there is none"),
  startDate: date,
  endDate: date,
  currency: z.string().length(3),
  budget: z.number().positive().describe("Total for the whole trip and party"),
  party: Party,
  prefs: Prefs,
  assumptions: z.array(z.string()).describe("Everything you decided on the traveller's behalf"),
  beforeYouGo: z.array(z.string()).describe("Visas, vaccinations, seasonal closures, local customs"),
  legs: z.array(Leg),
  stays: z.array(Stay),
  days: z.array(Day).min(1),
});

/** A short looping video of a place, linked from Pexels like the photos. */
export const Clip = z.object({
  sd: webUrl,
  hd: webUrl,
  poster: webUrl,
  credit: z.string(),
  creditUrl: webUrl,
});
export type Clip = z.infer<typeof Clip>;

export const Trip = TripBody.extend({
  id: z.string(),
  sample: z.boolean().optional(),
  booked: z.array(z.string()).default([]),
  photos: z.record(z.string(), Photo).default({}),
  clips: z.record(z.string(), Clip).default({}),
  pricedAt: z.iso.datetime().optional(),
  /** Versions: an alternative plan points back at the main one, whose link never changes. */
  label: z.string().max(60).optional(),
  versionOf: z.string().optional(),
});

export type Item = z.infer<typeof Item>;
export type Hotel = z.infer<typeof Hotel>;
export type TransportOption = z.infer<typeof TransportOption>;
export type Trip = z.infer<typeof Trip>;
export type TripBody = z.infer<typeof TripBody>;
export type Day = Trip["days"][number];
export type Alternative = Item["alternatives"][number];

export const Question = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(["chips", "multi", "text"]),
  options: z.array(z.string()).describe("Three to five short tap targets. Empty for kind text"),
  placeholder: z.string().nullable(),
});
export type Question = z.infer<typeof Question>;

/** Server-sent events on /api/chat. */
export type ChatEvent =
  | { type: "reply"; text: string }
  | { type: "questions"; questions: Question[] }
  | { type: "destination"; name: string; photo: Photo | null }
  | { type: "status"; text: string }
  | { type: "trip"; trip: Trip; undoable: number }
  | { type: "version"; trip: Trip }
  | { type: "error"; text: string }
  | { type: "done" };

/** Every edit the traveller can make. The server re-applies these itself, so it never stores a trip the browser made up. */
export const Op = z.discriminatedUnion("op", [
  z.object({ op: z.literal("swap"), dayId: z.string(), itemId: z.string(), altId: z.string() }),
  z.object({ op: z.literal("remove"), dayId: z.string(), itemId: z.string() }),
  z.object({ op: z.literal("hotel"), stayId: z.string(), optionId: z.string() }),
  z.object({ op: z.literal("transport"), legId: z.string(), optionId: z.string() }),
  z.object({ op: z.literal("booked"), id: z.string(), done: z.boolean() }),
  z.object({ op: z.literal("pin"), dayId: z.string(), itemId: z.string(), pinned: z.boolean() }),
  z.object({ op: z.literal("move"), dayId: z.string(), itemId: z.string(), toDayId: z.string() }),
]);
export type Op = z.infer<typeof Op>;
