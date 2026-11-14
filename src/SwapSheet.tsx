import { LoaderCircle, Pin, PinOff, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { money, swapItem } from "../shared/engine.ts";
import type { Day, Item, Trip } from "../shared/types.ts";
import { findAlternatives } from "./api.ts";
import { Credit, Picture } from "./Picture.tsx";
import { labelFor, Price, Rating } from "./Plan.tsx";

export function SwapSheet(props: {
  trip: Trip;
  day: Day;
  item: Item;
  live: boolean;
  onClose: () => void;
  onChoose: (altId: string) => void;
  onFound: (trip: Trip, undoable: number) => void;
  onRemove: () => void;
  onPin: (pinned: boolean) => void;
  onMove: (toDayId: string) => void;
}) {
  const { trip, day, item } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const [request, setRequest] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (!request.trim() || searching) return;
    setSearching(true);
    setError("");
    try {
      const saved = await findAlternatives(trip.id, day.id, item.id, request.trim());
      props.onFound(saved.trip, saved.undoable);
      setRequest("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSearching(false);
    }
  };

  const canSearch = props.live && !trip.sample;

  return (
    <dialog ref={dialog} className="sheet" onClose={props.onClose} aria-labelledby="swap-title">
      <header className="sheet-head">
        <h2 id="swap-title">Swap {item.title}?</h2>
        <button className="icon-button" aria-label="Close" onClick={props.onClose}><X aria-hidden /></button>
      </header>
      <p className="sheet-note">{item.start} on {day.title}. I'll leave the rest of your day alone wherever I can.</p>

      {item.alternatives.length > 0 ? (
        <ul className="alts">
          {item.alternatives.map((alt) => {
            const preview = swapItem(trip, day.id, item.id, alt.id).change;
            const label = labelFor(alt);
            const photo = trip.photos[alt.id];
            return (
              <li key={alt.id} className="alt">
                {photo && <div className="alt-photo"><Picture photo={photo} sizes="(max-width: 899px) 100vw, 480px" /></div>}
                <div className="alt-body">
                  <h3>{alt.title}</h3>
                  <p className="stop-why">{alt.why}</p>
                  <p className="stop-meta">
                    <span className={`label label-small label-${label.kind}`}>{label.text}</span>
                    <span>{alt.durationMin} min</span>
                    <Price amount={alt.cost} currency={trip.currency} basis={alt.priceBasis} />
                    <Rating rating={alt.rating} reviews={alt.reviewCount} source={alt.ratingSource} url={alt.sourceUrl} />
                  </p>
                  <p className="impact">
                    {preview.startsAt && `Starts at ${preview.startsAt}. `}
                    {preview.costDelta !== 0 && `${preview.costDelta > 0 ? "+" : "-"}${money(Math.abs(preview.costDelta), trip.currency)}. `}
                    {preview.moved.length
                      ? preview.moved.map((m) => `${m.title} moves ${m.byMin} min later`).join(". ")
                      : "Nothing else moves"}
                    {preview.freedMin > 0 && `, ${preview.freedMin} min free after`}.
                  </p>
                  <Credit photo={photo} />
                </div>
                <button className="button button-sun" onClick={() => props.onChoose(alt.id)}>Swap to this</button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="empty">Nothing else lined up for this stop yet. Tell me what you'd prefer.</p>
      )}

      <form className="ask" onSubmit={search}>
        <label htmlFor="ask">Fancy something else?</label>
        <div>
          <input
            id="ask"
            value={request}
            maxLength={500}
            autoComplete="off"
            disabled={!canSearch || searching}
            placeholder={canSearch ? "Something outdoors, cheaper, good for kids…" : "Not available on the sample trip"}
            onChange={(e) => setRequest(e.target.value)}
          />
          <button className="button button-sun" disabled={!canSearch || searching || !request.trim()}>
            {searching ? <><LoaderCircle className="spin" aria-hidden /> Looking</> : "Find options"}
          </button>
        </div>
        {error && <p className="stop-issue stop-issue-error" role="alert">{error}</p>}
      </form>

      <div className="sheet-more">
        <button className="button button-quiet" onClick={() => props.onPin(!item.pinned)} aria-pressed={Boolean(item.pinned)}>
          {item.pinned ? <><PinOff aria-hidden /> Not a must-see</> : <><Pin aria-hidden /> Must-see</>}
        </button>
        {trip.days.length > 1 && (
          <label className="move">
            <span>Move to</span>
            <select value="" onChange={(e) => e.target.value && props.onMove(e.target.value)}>
              <option value="">Another day…</option>
              {trip.days.filter((d) => d.id !== day.id).map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
            </select>
          </label>
        )}
        <button className="button button-danger" onClick={props.onRemove}><Trash2 aria-hidden /> Remove this stop</button>
      </div>
      <p className="sheet-note">Must-sees stay in every new version and idea I plan for you.</p>
    </dialog>
  );
}
