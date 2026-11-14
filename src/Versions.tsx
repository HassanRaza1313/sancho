import { Check, GitCompare, LoaderCircle, Sparkles, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { diffTrips, money, route, stats } from "../shared/engine.ts";
import type { Trip } from "../shared/types.ts";

export const MAX_FAMILY = 3;
export const nameOf = (t: Trip) => (t.versionOf ? t.label ?? "Idea" : "Your plan");

/** Plan · Idea · Idea, like a segmented control. Only shown once there's something to switch between or try. */
export function VersionBar(props: {
  family: Trip[];
  current: Trip;
  canTry: boolean;
  trying: string | null;
  onSelect: (t: Trip) => void;
  onCompare: () => void;
  onTry: () => void;
}) {
  const { family, current } = props;
  if (family.length < 2 && !props.canTry && !props.trying) return null;
  return (
    <div className="versions">
      {family.length > 1 && (
        <div className="segmented" role="group" aria-label="Versions of this trip">
          {family.map((t) => (
            <button key={t.id} aria-pressed={t.id === current.id} onClick={() => props.onSelect(t)}>
              {nameOf(t)}
            </button>
          ))}
        </div>
      )}
      {props.trying ? (
        <p className="trying" role="status"><LoaderCircle className="spin" aria-hidden /> {props.trying}</p>
      ) : (
        <>
          {family.length > 1 && <button className="button button-quiet" onClick={props.onCompare}><GitCompare aria-hidden /> Compare</button>}
          {props.canTry && family.length < MAX_FAMILY && (
            <button className="button button-quiet" onClick={props.onTry}><Sparkles aria-hidden /> Try an idea</button>
          )}
        </>
      )}
    </div>
  );
}

function Sheet(props: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog ref={dialog} className={props.wide ? "sheet sheet-wide" : "sheet"} onClose={props.onClose} aria-labelledby="sheet-title">
      <header className="sheet-head">
        <h2 id="sheet-title">{props.title}</h2>
        <button className="icon-button" aria-label="Close" onClick={props.onClose}><X aria-hidden /></button>
      </header>
      {props.children}
    </dialog>
  );
}

/** One wish becomes a whole alternative trip, so the traveller can weigh it against their plan. */
export function IdeaSheet(props: { trip: Trip; live: boolean; onTry: (wish: string) => void; onClose: () => void }) {
  const [wish, setWish] = useState("");
  const cities = route(props.trip).map((r) => r.city);
  const ideas = [
    "More adventure",
    "Make it more luxurious",
    "Make it cheaper",
    "A slower pace",
    ...cities.slice(0, 2).map((c) => `One more night in ${c}`),
  ];
  const can = props.live && !props.trip.sample;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (wish.trim()) props.onTry(wish.trim());
  };
  return (
    <Sheet title="Try an idea" onClose={props.onClose}>
      <p className="sheet-note">I'll re-plan a copy around your idea and keep your must-sees. Your plan stays exactly as it is until you choose.</p>
      <div className="chips">
        {ideas.map((idea) => (
          <button key={idea} className="chip chip-small" disabled={!can} onClick={() => props.onTry(idea)}>{idea}</button>
        ))}
      </div>
      <form className="ask" onSubmit={submit}>
        <label htmlFor="idea">Or in your own words</label>
        <div>
          <input
            id="idea"
            value={wish}
            maxLength={300}
            autoComplete="off"
            disabled={!can}
            placeholder={can ? "Swap Kyoto for Osaka, add fine dining…" : "Ideas need live planning, so they're off in this demo"}
            onChange={(e) => setWish(e.target.value)}
          />
          <button className="button button-sun" disabled={!can || !wish.trim()}>Try it</button>
        </div>
      </form>
    </Sheet>
  );
}

/** Numbers only, side by side: no extra photos, so choosing stays calm. */
export function CompareSheet(props: {
  family: Trip[];
  canEdit: boolean;
  onOpen: (t: Trip) => void;
  onPromote: (t: Trip) => void;
  onDelete: (t: Trip) => void;
  onClose: () => void;
}) {
  const { family } = props;
  const main = family[0];
  const all = family.map((t) => ({ trip: t, s: stats(t) }));
  // Only a clear winner gets a tag: a tie tells the traveller nothing.
  const lowest = (pick: (s: ReturnType<typeof stats>) => number) => {
    const values = all.map((a) => pick(a.s));
    const min = Math.min(...values);
    return values.filter((v) => v === min).length === 1 ? min : NaN;
  };
  const best = { total: lowest((s) => s.total), transit: lowest((s) => s.transitHours), day: lowest((s) => s.longestDayHours) };

  const rows: { label: string; value: (a: (typeof all)[number]) => ReactNode }[] = [
    {
      label: "Total",
      value: ({ trip, s }) => (
        <>
          <strong>{money(s.total, trip.currency)}</strong>
          {s.total === best.total && <span className="best">Lowest</span>}
          <small className={s.total > trip.budget ? "over" : undefined}>
            {s.total > trip.budget ? `${money(s.total - trip.budget, trip.currency)} over` : `${money(trip.budget - s.total, trip.currency)} to spare`}
          </small>
        </>
      ),
    },
    { label: "Route", value: ({ s }) => s.route.map((r) => `${r.city} ${r.nights}n`).join(" → ") },
    { label: "Travelling", value: ({ s }) => <>{s.transitHours} h{s.transitHours === best.transit && <span className="best">Least</span>}</> },
    { label: "Longest day", value: ({ s }) => <>{s.longestDayHours} h{s.longestDayHours === best.day && <span className="best">Easiest</span>}</> },
    { label: "Things to do", value: ({ s }) => String(s.stops) },
    {
      label: "What's different",
      value: ({ trip }) => {
        if (trip.id === main.id) return <small>The plan the others are measured against</small>;
        const changes = diffTrips(main, trip).filter((c) => !c.includes(" now at ")).slice(0, 4);
        return changes.length ? <ul className="diff">{changes.map((c) => <li key={c}>{c}</li>)}</ul> : <small>Only small timing changes</small>;
      },
    },
  ];

  return (
    <Sheet title="Compare versions" onClose={props.onClose} wide>
      <div className="compare" data-count={family.length}>
        <div className="compare-row compare-names">
          <span />
          {all.map(({ trip }) => <h3 key={trip.id}>{nameOf(trip)}</h3>)}
        </div>
        {rows.map((row) => (
          <div key={row.label} className="compare-row">
            <span className="compare-label">{row.label}</span>
            {all.map((a) => <div key={a.trip.id} className="compare-cell">{row.value(a)}</div>)}
          </div>
        ))}
        <div className="compare-row compare-actions">
          <span />
          {all.map(({ trip }) => (
            <div key={trip.id} className="compare-cell">
              <button className="button button-quiet" onClick={() => props.onOpen(trip)}>Open</button>
              {props.canEdit && trip.versionOf && (
                <>
                  <button className="button button-sun" onClick={() => props.onPromote(trip)}><Check aria-hidden /> Make this the plan</button>
                  <button className="button button-danger" onClick={() => props.onDelete(trip)}><Trash2 aria-hidden /> Delete idea</button>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
