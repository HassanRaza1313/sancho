import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { sampleTrip } from "../shared/sampleTrip.ts";
import { collectClips, collectPhotos, findClip, findPhoto } from "./photos.ts";

const realFetch = globalThis.fetch;

function stubFetch(handler: (url: string) => { status?: number; body?: unknown }) {
  const calls: string[] = [];
  globalThis.fetch = (async (url: string) => {
    calls.push(String(url));
    const { status = 200, body = {} } = handler(String(url));
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return calls;
}

const pexelsHit = { photos: [{ src: { original: "https://images.pexels.com/1.jpeg" }, alt: "A hill", photographer: "Ana", url: "https://www.pexels.com/photo/1/" }] };

afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.UNSPLASH_ACCESS_KEY;
  delete process.env.PEXELS_API_KEY;
});

test("no keys means no photos and no network calls", async () => {
  const calls = stubFetch(() => ({}));
  assert.equal(await findPhoto("no keys here"), null);
  assert.equal(calls.length, 0);
});

test("when Unsplash's hourly limit runs out, Pexels takes over", async () => {
  process.env.UNSPLASH_ACCESS_KEY = "u";
  process.env.PEXELS_API_KEY = "p";
  stubFetch((url) => (url.includes("unsplash") ? { status: 403 } : { body: pexelsHit }));
  const photo = await findPhoto("rate limited hill");
  assert.equal(photo?.source, "Pexels");
  assert.equal(photo?.credit, "Ana");
});

test("Unsplash photos keep their own URL and credit the photographer with a referral", async () => {
  process.env.UNSPLASH_ACCESS_KEY = "u";
  stubFetch(() => ({
    body: { results: [{ urls: { raw: "https://images.unsplash.com/photo-1?ixid=abc" }, alt_description: null, user: { name: "Jo", links: { html: "https://unsplash.com/@jo" } } }] },
  }));
  const photo = await findPhoto("beach kept");
  assert.equal(photo?.url, "https://images.unsplash.com/photo-1?ixid=abc");
  assert.equal(photo?.alt, "beach kept");
  assert.match(photo!.creditUrl, /utm_source=sancho/);
});

test("the same search is only paid for once", async () => {
  process.env.PEXELS_API_KEY = "p";
  const calls = stubFetch(() => ({ body: pexelsHit }));
  await findPhoto("cached hill");
  await findPhoto("cached hill");
  assert.equal(calls.length, 1);
});

test("a failed lookup doesn't fail the plan", async () => {
  process.env.PEXELS_API_KEY = "p";
  stubFetch(() => ({ status: 500 }));
  assert.equal(await findPhoto("broken hill"), null);
});

test("a trip spends its lookups on the most visible places first, within the limit", async () => {
  process.env.PEXELS_API_KEY = "p";
  const queries: string[] = [];
  stubFetch((url) => {
    queries.push(new URL(url).searchParams.get("query")!);
    return { body: pexelsHit };
  });
  const trip = structuredClone(sampleTrip);
  trip.photos = {};
  const firstHighlight = trip.days.flatMap((d) => d.items).find((i) => i.id === trip.highlights[0].itemId)!;
  firstHighlight.imageQuery = "first highlight query";
  for (const [i, item] of trip.days.flatMap((d) => d.items).entries()) item.imageQuery ??= `stop ${i}`;
  await collectPhotos(trip);
  assert.equal(queries[0], trip.heroQuery);
  assert.equal(queries[1], "first highlight query");
  assert.ok(queries.length <= 16);
});

const file = (width: number, host = "videos.pexels.com") => ({ file_type: "video/mp4", width, link: `https://${host}/video-files/1/1-${width}.mp4` });
const video = (duration: number, files: unknown[]) => ({ duration, image: "https://images.pexels.com/videos/1/p.jpeg", url: "https://www.pexels.com/video/1/", user: { name: "Rui" }, video_files: files });

test("clips pick a light file for phones and a sharper one for big screens, from Pexels' own CDN only", async () => {
  process.env.PEXELS_API_KEY = "p";
  stubFetch(() => ({ body: { videos: [
    video(120, [file(640), file(1280)]), // too long: a reel, not a moment
    video(12, [file(640, "player.vimeo.com"), file(426), file(640), file(1280), file(3840)]),
  ] } }));
  const clip = await findClip("lisbon tram clip test");
  assert.match(clip!.sd, /1-640\.mp4$/);
  assert.match(clip!.hd, /1-1280\.mp4$/);
  assert.equal(clip!.credit, "Rui");
});

test("the trailer asks for at most the hero and three moments", async () => {
  process.env.PEXELS_API_KEY = "p";
  const calls = stubFetch(() => ({ body: { videos: [] } }));
  const days = sampleTrip.days.map((d) => ({ ...d, items: d.items.map((i) => ({ ...i, imageQuery: i.title })) }));
  await collectClips({ ...sampleTrip, days, clips: {} });
  assert.equal(calls.filter((c) => c.includes("/videos/search")).length, 4);
});
