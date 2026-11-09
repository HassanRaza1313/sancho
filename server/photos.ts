import type { Alternative, Photo, Trip } from "../shared/types.ts";
import { cache } from "./store.ts";

/** Unsplash's free tier is 50 lookups an hour, so a single plan can't be allowed to spend them all. */
const MAX_PER_TRIP = 16;
const REFERRAL = "utm_source=sancho&utm_medium=referral";

const PHOTO_TTL = 30 * 86_400_000;

async function getJson(url: string, authorization: string) {
  const res = await fetch(url, { headers: { Authorization: authorization }, signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`${new URL(url).host} returned ${res.status}`);
  return res.json();
}

async function fromUnsplash(query: string): Promise<Photo | null> {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key) return null;
  const params = new URLSearchParams({ query, per_page: "1", orientation: "landscape", content_filter: "high" });
  const hit = (await getJson(`https://api.unsplash.com/search/photos?${params}`, `Client-ID ${key}`)).results?.[0];
  if (!hit) return null;
  return {
    url: hit.urls.raw, // the terms require linking to Unsplash directly, keeping its tracking parameters
    alt: hit.alt_description ?? query,
    credit: hit.user.name,
    creditUrl: `${hit.user.links.html}?${REFERRAL}`,
    source: "Unsplash",
  };
}

async function fromPexels(query: string): Promise<Photo | null> {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return null;
  const params = new URLSearchParams({ query, per_page: "1", orientation: "landscape" });
  const hit = (await getJson(`https://api.pexels.com/v1/search?${params}`, key)).photos?.[0];
  if (!hit) return null;
  return { url: hit.src.original, alt: hit.alt || query, credit: hit.photographer, creditUrl: hit.url, source: "Pexels" };
}

/** Best photo for a search, or null. Photos are a bonus: a failed lookup must never fail a plan. */
export async function findPhoto(query: string): Promise<Photo | null> {
  const cached = cache.get<{ photo: Photo | null }>(`photo:${query}`);
  if (cached) return cached.photo;
  let photo: Photo | null = null;
  for (const provider of [fromUnsplash, fromPexels]) {
    try {
      photo = await provider(query);
    } catch (err) {
      console.warn((err as Error).message);
    }
    if (photo) break;
  }
  cache.set(`photo:${query}`, { photo }, PHOTO_TTL);
  return photo;
}

async function lookup(wanted: [string, string][]) {
  const found = await Promise.all(wanted.map(async ([id, query]) => [id, await findPhoto(query)] as const));
  return Object.fromEntries(found.filter((entry): entry is [string, Photo] => entry[1] !== null));
}

/** Photos for a trip, most visible first, so a tight quota still covers what people see. */
export function collectPhotos(trip: Trip) {
  const items = trip.days.flatMap((d) => d.items);
  const highlighted = trip.highlights.flatMap((h) => items.filter((i) => i.id === h.itemId));
  const places = [...highlighted, ...items, ...items.flatMap((i) => i.alternatives)];
  const wanted = new Map<string, string>([["hero", trip.heroQuery]]);
  for (const place of places) {
    if (place.imageQuery && !wanted.has(place.id)) wanted.set(place.id, place.imageQuery);
  }
  const missing = [...wanted].filter(([id]) => !trip.photos[id]).slice(0, MAX_PER_TRIP);
  return lookup(missing);
}

export const photosForPlaces = (places: Alternative[]) =>
  lookup(places.flatMap((p) => (p.imageQuery ? [[p.id, p.imageQuery] as [string, string]] : [])));
