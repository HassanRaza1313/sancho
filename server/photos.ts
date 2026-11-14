import { Clip, type Alternative, type Photo, type Trip } from "../shared/types.ts";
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

type PexelsFile = { file_type: string; width: number; link: string };

/**
 * A short landscape clip for a place, or null. Measured on Pexels' CDN: 360p files are 0.6 to 1.3 MB and start
 * in under a second, so phones get those and only big screens get 720p.
 */
export async function findClip(query: string): Promise<Clip | null> {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return null;
  const cached = cache.get<{ clip: Clip | null }>(`clip:${query}`);
  if (cached) return cached.clip;
  let clip: Clip | null = null;
  try {
    const params = new URLSearchParams({ query, per_page: "3", orientation: "landscape", size: "medium" });
    const hits = (await getJson(`https://api.pexels.com/videos/search?${params}`, key)).videos ?? [];
    for (const hit of hits) {
      if (hit.duration > 40) continue; // long clips are mostly footage reels, not a moment
      const files = (hit.video_files as PexelsFile[])
        .filter((f) => f.file_type === "video/mp4" && new URL(f.link).hostname === "videos.pexels.com")
        .sort((a, b) => a.width - b.width);
      const sd = files.find((f) => f.width >= 540);
      const hd = files.find((f) => f.width >= 1200 && f.width <= 1920) ?? sd;
      const parsed = sd && hd && Clip.safeParse({ sd: sd.link, hd: hd.link, poster: hit.image, credit: hit.user?.name, creditUrl: hit.url });
      if (parsed && parsed.success) {
        clip = parsed.data;
        break;
      }
    }
  } catch (err) {
    console.warn((err as Error).message);
  }
  cache.set(`clip:${query}`, { clip }, PHOTO_TTL);
  return clip;
}

/** Clips for the trailer only: the trip and its three best moments. Four lookups, run alongside the photos. */
export async function collectClips(trip: Trip) {
  const items = trip.days.flatMap((d) => d.items);
  const wanted: [string, string][] = [["hero", trip.heroQuery]];
  for (const h of trip.highlights) {
    const query = items.find((i) => i.id === h.itemId)?.imageQuery;
    if (query) wanted.push([h.itemId, query]);
  }
  const found = await Promise.all(wanted.filter(([id]) => !trip.clips[id]).map(async ([id, q]) => [id, await findClip(q)] as const));
  return Object.fromEntries(found.filter((entry): entry is [string, Clip] => entry[1] !== null));
}

/** Everything visual for a trip, fetched in parallel so the trailer never adds to the wait. */
export async function collectMedia(trip: Trip) {
  const [photos, clips] = await Promise.all([collectPhotos(trip), collectClips(trip)]);
  return { photos: { ...trip.photos, ...photos }, clips: { ...trip.clips, ...clips } };
}
