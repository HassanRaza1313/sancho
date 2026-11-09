import { z } from "zod";
import { cache } from "./store.ts";

/** Free-tier data sources. Each tool works without its key by telling the agent to fall back to web search. */
const unavailable = (what: string) => ({
  unavailable: true,
  hint: `${what} is not configured. Use web_search instead and set priceBasis to "estimate".`,
});

async function getJson(url: string | URL) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${new URL(url).host} returned ${res.status}`);
  return res.json();
}

// SerpApi's free plan is small, so a search is never paid for twice while its fares are still fresh.
const FARE_TTL = 6 * 3_600_000;

async function serpApi(params: Record<string, string | number>) {
  const key = `serp:${JSON.stringify(params)}`;
  const cached = cache.get<any>(key);
  if (cached) return cached;
  const url = new URL("https://serpapi.com/search.json");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  url.searchParams.set("api_key", process.env.SERPAPI_KEY!);
  const data = await getJson(url);
  cache.set(key, data, FARE_TTL);
  return data;
}

const CABINS = { economy: 1, premium_economy: 2, business: 3, first: 4 };

export const SearchFlights = z.object({
  from: z.string().length(3).describe("IATA airport or city code"),
  to: z.string().length(3),
  outbound_date: z.iso.date(),
  return_date: z.iso.date().optional().describe("Omit for one way"),
  adults: z.number().int().min(1),
  children: z.number().int().min(0),
  cabin: z.enum(["economy", "premium_economy", "business", "first"]),
  currency: z.string().length(3),
});

async function searchFlights(i: z.infer<typeof SearchFlights>) {
  if (!process.env.SERPAPI_KEY) return unavailable("Live flight search");
  const data = await serpApi({
    engine: "google_flights",
    departure_id: i.from,
    arrival_id: i.to,
    outbound_date: i.outbound_date,
    ...(i.return_date ? { return_date: i.return_date, type: 1 } : { type: 2 }),
    adults: i.adults,
    children: i.children,
    travel_class: CABINS[i.cabin],
    currency: i.currency,
  });
  const flights = [...(data.best_flights ?? []), ...(data.other_flights ?? [])].slice(0, 6);
  return {
    source: data.search_metadata?.google_flights_url,
    note: "price is the total for the whole party",
    flights: flights.map((f: any) => ({
      price: f.price,
      totalMinutes: f.total_duration,
      stops: f.flights.length - 1,
      segments: f.flights.map((s: any) => ({
        airline: s.airline,
        number: s.flight_number,
        from: s.departure_airport.id,
        departs: s.departure_airport.time,
        to: s.arrival_airport.id,
        arrives: s.arrival_airport.time,
        class: s.travel_class,
      })),
    })),
  };
}

export const SearchHotels = z.object({
  query: z.string().describe('Place plus any style, e.g. "family hotels in Alfama, Lisbon"'),
  check_in: z.iso.date(),
  check_out: z.iso.date(),
  guests: z.number().int().min(1),
  currency: z.string().length(3),
});

async function searchHotels(i: z.infer<typeof SearchHotels>) {
  if (!process.env.SERPAPI_KEY) return unavailable("Live hotel search");
  const data = await serpApi({
    engine: "google_hotels",
    q: i.query,
    check_in_date: i.check_in,
    check_out_date: i.check_out,
    adults: i.guests, // shortcut: children count as adults, because SerpApi needs each child's age for family rates
    currency: i.currency,
  });
  return {
    ratingSource: "Google",
    hotels: (data.properties ?? [])
      .filter((p: any) => p.overall_rating >= 4 && p.reviews >= 50 && p.rate_per_night)
      .sort((a: any, b: any) => b.overall_rating - a.overall_rating || b.reviews - a.reviews)
      .slice(0, 10)
      .map((p: any) => ({
        name: p.name,
        nightly: p.rate_per_night.extracted_lowest,
        rating: p.overall_rating,
        reviews: p.reviews,
        hotelClass: p.hotel_class,
        lat: p.gps_coordinates?.latitude,
        lng: p.gps_coordinates?.longitude,
        link: p.link ?? data.search_metadata?.google_hotels_url,
        imageUrl: p.images?.[0]?.original_image ?? p.images?.[0]?.thumbnail,
        amenities: p.amenities?.slice(0, 8),
      })),
  };
}

export const Geocode = z.object({
  places: z.array(z.string()).min(1).max(20).describe("Include the city in each, e.g. Pena Palace, Sintra"),
});

async function geocode({ places }: z.infer<typeof Geocode>) {
  const key = process.env.GEOAPIFY_KEY;
  if (!key) return unavailable("Geocoding");
  const results = await Promise.all(
    places.map(async (place) => {
      const url = new URL("https://api.geoapify.com/v1/geocode/search");
      url.search = new URLSearchParams({ text: place, limit: "1", format: "json", apiKey: key }).toString();
      const hit = (await getJson(url)).results?.[0];
      return { place, lat: hit?.lat ?? null, lng: hit?.lon ?? null, address: hit?.formatted ?? null };
    }),
  );
  return { results };
}

const LatLng = z.object({ lat: z.number(), lng: z.number() });
export const TravelTime = z.object({
  from: LatLng,
  to: LatLng,
  mode: z.enum(["walk", "transit", "drive"]),
});

async function travelTime(i: z.infer<typeof TravelTime>) {
  const key = process.env.GEOAPIFY_KEY;
  if (!key) return unavailable("Routing");
  const url = new URL("https://api.geoapify.com/v1/routing");
  url.search = new URLSearchParams({
    waypoints: `${i.from.lat},${i.from.lng}|${i.to.lat},${i.to.lng}`,
    mode: i.mode,
    format: "json",
    apiKey: key,
  }).toString();
  const route = (await getJson(url)).results?.[0];
  if (!route) return { error: "No route found" };
  return { minutes: Math.ceil(route.time / 60), km: Math.round(route.distance / 100) / 10 };
}

export const Weather = z.object({
  lat: z.number(),
  lng: z.number(),
  start: z.iso.date(),
  end: z.iso.date(),
});

/** Forecasts reach about two weeks out. Past that, the same dates last year are the honest guide. */
async function weather(i: z.infer<typeof Weather>) {
  const outlook = Date.parse(i.end) - Date.now() > 15 * 86_400_000;
  const lastYear = (d: string) => `${Number(d.slice(0, 4)) - 1}${d.slice(4)}`;
  const url = new URL(outlook ? "https://archive-api.open-meteo.com/v1/archive" : "https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(i.lat),
    longitude: String(i.lng),
    start_date: outlook ? lastYear(i.start) : i.start,
    end_date: outlook ? lastYear(i.end) : i.end,
    daily: "temperature_2m_max,temperature_2m_min,precipitation_sum",
    timezone: "auto",
  }).toString();
  const data = await getJson(url);
  return { basis: outlook ? "same dates last year, not a forecast" : "forecast", daily: data.daily };
}

export const ConvertCurrency = z.object({
  amount: z.number(),
  from: z.string().length(3),
  to: z.string().length(3),
});

async function convertCurrency(i: z.infer<typeof ConvertCurrency>) {
  const url = new URL("https://api.frankfurter.dev/v1/latest");
  url.search = new URLSearchParams({ base: i.from, symbols: i.to }).toString();
  const rate = (await getJson(url)).rates?.[i.to];
  if (!rate) return { error: `No ECB rate for ${i.from} to ${i.to}` };
  return { rate, converted: Math.round(i.amount * rate * 100) / 100 };
}

export const DATA_TOOLS = [
  { name: "search_flights", description: "Live Google Flights fares. Call once per route. Quota is small, so don't repeat a search.", schema: SearchFlights, run: searchFlights },
  { name: "search_hotels", description: "Live Google Hotels results with real ratings and review counts, best rated first. Quota is small, so don't repeat a search.", schema: SearchHotels, run: searchHotels },
  { name: "geocode", description: "Coordinates for up to 20 places in one call.", schema: Geocode, run: geocode },
  { name: "travel_time", description: "Real routing time between two points.", schema: TravelTime, run: travelTime },
  { name: "weather", description: "Daily weather for a location and date range.", schema: Weather, run: weather },
  { name: "convert_currency", description: "Convert using daily European Central Bank rates.", schema: ConvertCurrency, run: convertCurrency },
];
