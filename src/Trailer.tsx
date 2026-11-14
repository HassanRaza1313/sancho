import { Pause, Play, Ticket, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { daysUntil } from "../shared/engine.ts";
import type { Clip, Photo, Trip } from "../shared/types.ts";
import { Credit, Picture } from "./Picture.tsx";

const SLIDE_MS = 4500;

type Slide = { id: string; line: string; sub: string; photo?: Photo; clip?: Clip };

/**
 * Video only where it helps: never when the traveller asked for less motion or less data.
 * Phones get the 360p file (about 1 MB); only large screens get 720p.
 */
function clipSource(clip?: Clip) {
  if (!clip || matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (connection?.saveData || /2g/.test(connection?.effectiveType ?? "")) return null;
  return matchMedia("(min-width: 900px)").matches ? clip.hd : clip.sd;
}

/** A 20-second preview of the traveller's own trip, built only from their real stops. */
export function Trailer({ trip, onClose, onBook }: { trip: Trip; onClose: () => void; onBook: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const items = trip.days.flatMap((d) => d.items);
  const slides: Slide[] = [
    { id: "hero", line: trip.title, sub: trip.summary, photo: trip.photos.hero, clip: trip.clips.hero },
    ...trip.highlights.map((h) => ({
      id: h.itemId,
      line: h.moment,
      sub: `${h.when} · ${items.find((i) => i.id === h.itemId)?.title ?? ""}`,
      photo: trip.photos[h.itemId],
      clip: trip.clips[h.itemId],
    })),
  ];
  const days = daysUntil(trip.startDate);
  const last = index === slides.length; // the closing card
  const slide = slides[index];

  useEffect(() => dialog.current?.showModal(), []);
  useEffect(() => {
    if (paused || last) return;
    const timer = setTimeout(() => setIndex((i) => i + 1), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [index, paused, last]);

  const go = (step: number) => setIndex((i) => Math.min(slides.length, Math.max(0, i + step)));
  const source = clipSource(slide?.clip);

  return (
    <dialog ref={dialog} className="trailer" onClose={onClose} aria-label={`Preview of ${trip.title}`}>
      <ol className="trailer-bars" aria-hidden>
        {[...slides, null].map((_, i) => (
          <li key={i} className={i < index || last ? "done" : i === index ? (paused ? "now paused" : "now") : undefined} />
        ))}
      </ol>

      {last ? (
        <div className="trailer-end">
          <p className="trailer-count">{days > 0 ? `This is you in ${days} ${days === 1 ? "day" : "days"}.` : "This could be you."}</p>
          <p>{trip.title}</p>
          <button className="button button-sun" onClick={onBook}><Ticket aria-hidden /> See what to book</button>
          <button className="link-button" onClick={() => setIndex(0)}>Watch again</button>
        </div>
      ) : (
        <div className="trailer-slide" key={slide.id}>
          {source ? (
            <video className="picture" src={source} poster={slide.clip!.poster} autoPlay muted loop playsInline preload="auto" aria-hidden />
          ) : (
            <div className="kenburns"><Picture photo={slide.photo} sizes="100vw" eager fallback={<span className="poster poster-travel" />} /></div>
          )}
          <div className="trailer-text">
            <p className="trailer-line">{slide.line}</p>
            <p>{slide.sub}</p>
            {source ? (
              <span className="credit">Video: <a href={slide.clip!.creditUrl} target="_blank" rel="noreferrer">{slide.clip!.credit}</a> on Pexels</span>
            ) : (
              <Credit photo={slide.photo} />
            )}
          </div>
        </div>
      )}

      {/* Tap the left or right of the picture to step back or on, like stories on a phone. */}
      {!last && (
        <>
          <button className="trailer-tap trailer-back" aria-label="Previous" onClick={() => go(-1)} />
          <button className="trailer-tap trailer-next" aria-label="Next" onClick={() => go(1)} />
        </>
      )}
      <div className="trailer-controls">
        {!last && (
          <button className="icon-button" aria-label={paused ? "Play" : "Pause"} onClick={() => setPaused((p) => !p)}>
            {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
          </button>
        )}
        <button className="icon-button" aria-label="Close" onClick={onClose}><X aria-hidden /></button>
      </div>
    </dialog>
  );
}
