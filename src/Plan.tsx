import { AlertTriangle, BedDouble, Bus, CalendarClock, Car, Check, CheckCircle2, CloudSun, Copy, ExternalLink, Pin, Plane, Play, Send, Ship, Star, Ticket, TrainFront, Trash2, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  audit,
  bookingSteps,
  cityOf,
  daysUntil,
  moments,
  money,
  selectHotel,
  route,
  selectTransport,
  totals,
  type Change,
  type Issue,
} from "../shared/engine.ts";
import type { Day, Item, Op, Photo, Trip } from "../shared/types.ts";
import { site } from "./api.ts";
import { Credit, Picture } from "./Picture.tsx";
import { SwapSheet } from "./SwapSheet.tsx";
import { Trailer } from "./Trailer.tsx";
import { CompareSheet, IdeaSheet, VersionBar } from "./Versions.tsx";

export type PlanTab = "itinerary" | "stays" | "transport" | "book";

const TABS: { id: PlanTab; label: string }[] = [
  { id: "itinerary", label: "Your days" },
  { id: "stays", label: "Stays" },
  { id: "transport", label: "Travel" },
  { id: "book", label: "Book" },
];

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const dayName = (date: string) => new Date(`${date}T12:00`).toLocaleDateString("en", { weekday: "short", day: "numeric", month: "short" });
const city = (trip: Trip) => trip.destination.split(",")[0];
/** The site a link ends up on. Partner links pass through a tracking address and carry the real one inside. */
const hostOf = (raw: string): string => {
  const url = new URL(raw);
  const inner = [...url.searchParams.values()].find((v) => /^https?:\/\//.test(v) && URL.canParse(v));
  return inner ? hostOf(inner) : url.hostname.replace(/^www\./, "");
};

const ago = (iso: string) => {
  const hours = Math.round((Date.now() - Date.parse(iso)) / 3_600_000);
  if (hours < 1) return "in the last hour";
  if (hours < 48) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  return `${Math.round(hours / 24)} days ago`;
};

export function labelFor(item: Pick<Item, "kind" | "meal">) {
  if (item.kind === "meal") return { kind: "food", text: item.meal ?? "Food" };
  if (item.kind === "transfer") return { kind: "travel", text: "Travel" };
  if (item.kind === "rest") return { kind: "stay", text: "Rest" };
  return { kind: "sight", text: "See" };
}

export function Rating(props: { rating?: number; reviews?: number; source?: string; url?: string }) {
  if (props.rating === undefined) return null;
  const text = `${props.rating.toFixed(1)}${props.reviews ? ` · ${props.reviews.toLocaleString()} reviews` : ""}`;
  return (
    <span className="rating">
      <Star aria-hidden />
      {text}
      {props.source && (props.url ? <a href={props.url} target="_blank" rel="noreferrer">{props.source}</a> : ` ${props.source}`)}
    </span>
  );
}

export function Price({ amount, currency, basis }: { amount: number; currency: string; basis: string }) {
  return <span className="price">{basis === "estimate" && "≈ "}{money(amount, currency)}</span>;
}

function Hero({ trip, onWatch }: { trip: Trip; onWatch: () => void }) {
  const photo = trip.photos.hero;
  return (
    <header className="hero">
      <Picture photo={photo} sizes="100vw" eager fallback={<span className="poster poster-travel" />} />
      <div className="hero-text">
        {trip.whyNow && (
          <a className="why-now" href={trip.whyNow.sourceUrl} target="_blank" rel="noreferrer">{trip.whyNow.text}</a>
        )}
        <h1>{trip.title}</h1>
        <p>{trip.summary}</p>
        <p className="hero-meta">
          {dayName(trip.startDate)} to {dayName(trip.endDate)} · {trip.party.adults} {trip.party.adults === 1 ? "adult" : "adults"}
          {trip.party.children > 0 && `, ${trip.party.children} ${trip.party.children === 1 ? "child" : "children"}`}
        </p>
        <button className="button button-sun watch" onClick={onWatch}><Play aria-hidden /> Watch your trip</button>
        <Credit photo={photo} />
      </div>
    </header>
  );
}

function Moments({ trip }: { trip: Trip }) {
  const best = moments(trip);
  if (!best.length) return null;
  return (
    <section className="moments-wrap" aria-label="The best bits">
      <ul className="moments">
        {best.map((h) => {
          const photo = trip.photos[h.itemId];
          return (
            <li key={h.itemId} className="moment">
              <Picture photo={photo} sizes="(max-width: 899px) 78vw, 320px" eager fallback={<span className={`poster poster-${labelFor(h.item).kind}`} />} />
              <div>
                <p className="moment-line">{h.moment}</p>
                <p className="moment-when">{h.when} · {h.item.title}</p>
                <Credit photo={photo} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function BudgetMeter({ trip }: { trip: Trip }) {
  const t = totals(trip);
  const over = t.total > trip.budget;
  const base = Math.max(t.total, trip.budget);
  const parts = [
    { key: "stay", label: "Stays", value: t.stays },
    { key: "travel", label: "Transport", value: t.transport + t.local },
    { key: "food", label: "Food", value: t.food },
    { key: "sight", label: "Things to do", value: t.activities },
  ];
  let x = 0;
  return (
    <div className="budget">
      <p className="budget-total">
        <strong>{money(t.total, trip.currency)}</strong> of your {money(trip.budget, trip.currency)}
        {over ? <span className="over"> · {money(t.total - trip.budget, trip.currency)} over</span> : <span> · {money(trip.budget - t.total, trip.currency)} to spare</span>}
      </p>
      {/* SVG rather than inline widths, so the strict Content-Security-Policy needs no exceptions. */}
      <svg className="meter" viewBox="0 0 100 4" preserveAspectRatio="none" role="img" aria-label={parts.map((p) => `${p.label} ${money(p.value, trip.currency)}`).join(", ")}>
        {parts.map((p) => {
          const width = (p.value / base) * 100;
          const rect = <rect key={p.key} className={`meter-${p.key}`} x={x} width={width} height="4" />;
          x += width;
          return rect;
        })}
      </svg>
      <ul className="legend">
        {parts.map((p) => (
          <li key={p.key}><i className={`meter-${p.key}`} />{p.label} {money(p.value, trip.currency)}</li>
        ))}
      </ul>
    </div>
  );
}

function Checks({ issues, onJump }: { issues: Issue[]; onJump: (dayId: string) => void }) {
  const open = issues.filter((i) => i.severity !== "info");
  if (!open.length) {
    return <p className="checks checks-ok"><CheckCircle2 aria-hidden /> {site.brand.name} checked it: everything fits</p>;
  }
  return (
    <details className="checks checks-open">
      <summary><AlertTriangle aria-hidden /> {open.length} {open.length === 1 ? "thing needs" : "things need"} a look</summary>
      <ul>
        {open.map((issue, i) => (
          <li key={i}>
            {issue.dayId ? <button onClick={() => onJump(issue.dayId!)}>{issue.message}</button> : issue.message}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The cities in order, so a multi-city trip reads at a glance. Tap one to jump to its first day. */
function RouteStrip({ trip, onJump }: { trip: Trip; onJump: (dayId: string) => void }) {
  const stops = route(trip);
  if (stops.length < 2) return null;
  return (
    <ol className="route" aria-label="Your route">
      {stops.map((r) => {
        const first = trip.days.find((d) => cityOf(trip, d) === r.city);
        return (
          <li key={r.stayId}>
            <button onClick={() => first && onJump(first.id)}>
              <strong>{r.city}</strong> {r.nights} {r.nights === 1 ? "night" : "nights"}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Stop(props: {
  item: Item;
  currency: string;
  photo?: Photo;
  issues: Issue[];
  movedBy?: number;
  landed: boolean;
  peeling: boolean;
  canEdit: boolean;
  onSwap: () => void;
}) {
  const { item, currency, photo } = props;
  const label = labelFor(item);
  return (
    <li className="stop-wrap">
      {item.travelMin > 0 && <p className="hop">{item.travelMin} min to get there</p>}
      <article className={`stop${props.peeling ? " peeling" : ""}${props.landed ? " landed" : ""}`}>
        <time className="stop-time">{item.start}</time>
        <span className={`label label-${label.kind}`}>{label.text}</span>
        <div className="stop-body">
          <h3>{item.title}</h3>
          <p className="stop-why">{item.why}</p>
          <p className="stop-meta">
            {item.pinned && <span className="must"><Pin aria-hidden /> Must-see</span>}
            <span>{item.durationMin} min</span>
            <Price amount={item.cost} currency={currency} basis={item.priceBasis} />
            <Rating rating={item.rating} reviews={item.reviewCount} source={item.ratingSource} url={item.sourceUrl} />
            {item.fixed && <span>Timed entry</span>}
            {props.movedBy !== undefined && <span className="moved">Moved {props.movedBy} min</span>}
          </p>
          <Credit photo={photo} />
          {props.issues.map((issue, i) => (
            <p key={i} className={`stop-issue stop-issue-${issue.severity}`}>
              {issue.severity !== "info" && <AlertTriangle aria-hidden />} {issue.message}
            </p>
          ))}
        </div>
        <div className="stop-side">
          {photo && <div className="stop-photo"><Picture photo={photo} sizes="(max-width: 899px) 100vw, 130px" /></div>}
          {props.canEdit && <button className="button button-quiet" onClick={props.onSwap} aria-label={`Swap ${item.title}`}>Swap</button>}
        </div>
      </article>
    </li>
  );
}

function Itinerary(props: {
  trip: Trip;
  dayId: string;
  onDay: (id: string) => void;
  issues: Issue[];
  lastChange: Change | null;
  landedId: string | null;
  peelingId: string | null;
  canEdit: boolean;
  onSwap: (day: Day, item: Item) => void;
}) {
  const { trip } = props;
  const day = trip.days.find((d) => d.id === props.dayId) ?? trip.days[0];
  const multiCity = route(trip).length > 1;
  return (
    <>
      <div className="days" role="group" aria-label="Choose a day">
        {trip.days.map((d) => (
          <button key={d.id} aria-pressed={d.id === day.id} onClick={() => props.onDay(d.id)}>
            {dayName(d.date)}
            {multiCity && <small>{cityOf(trip, d)}</small>}
            {props.issues.some((i) => i.dayId === d.id && i.severity !== "info") && <i className="dot" aria-label="needs a look" />}
          </button>
        ))}
      </div>
      <header className="day-head">
        <h2>{day.title}{multiCity && <span className="day-city"> · {cityOf(trip, day)}</span>}</h2>
        {day.weather && <p><CloudSun aria-hidden /> {day.weather}</p>}
      </header>
      <ol className="stops">
        {day.items.map((item) => (
          <Stop
            key={item.id}
            item={item}
            currency={trip.currency}
            photo={trip.photos[item.id]}
            issues={props.issues.filter((i) => i.itemId === item.id)}
            movedBy={props.lastChange?.moved.find((m) => m.id === item.id)?.byMin}
            landed={props.landedId === item.id}
            peeling={props.peelingId === item.id}
            canEdit={props.canEdit}
            onSwap={() => props.onSwap(day, item)}
          />
        ))}
      </ol>
    </>
  );
}

const delta = (value: number, currency: string) => `${value > 0 ? "+" : "-"}${money(Math.abs(value), currency)}`;
const clock = (stamp: string) => `${dayName(stamp.slice(0, 10))}, ${stamp.slice(11)}`;
const hours = (o: { depart: string; arrive: string }) => {
  const min = Math.round((Date.parse(o.arrive) - Date.parse(o.depart)) / 60000);
  return min > 0 ? `${Math.floor(min / 60)}h ${min % 60}m` : "";
};

type Edit = { trip: Trip; canEdit: boolean; onChange: (op: Op) => void };

function Stays({ trip, canEdit, onChange }: Edit) {
  return (
    <>
      {trip.stays.map((stay) => (
        <section key={stay.id} className="choices">
          <h2>Where you'll stay in {stay.city}</h2>
          <p className="choices-note">{dayName(stay.checkIn)} to {dayName(stay.checkOut)}. My shortlist, best match first.</p>
          <ol>
            {stay.options.map((h, i) => {
              const chosen = h.id === stay.selectedId;
              const cost = selectHotel(trip, stay.id, h.id).change.costDelta;
              return (
                <li key={h.id} className={chosen ? "choice chosen" : "choice"}>
                  {/* Only the hotel's own photo: a lookalike stock shot would mislead. */}
                  <div className="choice-photo">
                    <Picture src={h.imageUrl} alt={h.name} sizes="148px" fallback={<span className="poster poster-stay"><span>{h.area}</span></span>} />
                    <span className="rank">{i + 1}</span>
                  </div>
                  <div className="choice-body">
                    <h3>{h.name}</h3>
                    <p className="stop-why">{h.why}</p>
                    <p className="stop-meta">
                      <Rating rating={h.rating} reviews={h.reviewCount} source={h.ratingSource} url={h.sourceUrl} />
                      <span><Price amount={h.nightly} currency={trip.currency} basis={h.priceBasis} /> a night</span>
                    </p>
                  </div>
                  {chosen ? (
                    <span className="label label-stay">Your stay</span>
                  ) : (
                    canEdit && (
                      <button className="button button-quiet" onClick={() => onChange({ op: "hotel", stayId: stay.id, optionId: h.id })}>
                        Choose{cost ? ` (${delta(cost, trip.currency)})` : ""}
                      </button>
                    )
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </>
  );
}

function Transport({ trip, canEdit, onChange }: Edit) {
  if (!trip.legs.length) return <p className="empty">No long journeys on this one.</p>;
  return (
    <>
      {trip.legs.map((leg) => (
        <section key={leg.id} className="choices">
          <h2>{leg.from} to {leg.to}</h2>
          <ol>
            {leg.options.map((o) => {
              const chosen = o.id === leg.selectedId;
              const cost = selectTransport(trip, leg.id, o.id).change.costDelta;
              return (
                <li key={o.id} className={chosen ? "choice choice-plain chosen" : "choice choice-plain"}>
                  <span className="label label-travel">{o.mode}</span>
                  <div className="choice-body">
                    <h3>{o.carrier}, {o.travelClass}</h3>
                    <p className="stop-why">{o.why}</p>
                    <p className="stop-meta">
                      <span>{clock(o.depart)}</span>
                      <span>{hours(o)}</span>
                      <span>{o.stops ? `${o.stops} ${o.stops === 1 ? "stop" : "stops"}` : "Direct"}</span>
                      <Price amount={o.price} currency={trip.currency} basis={o.priceBasis} />
                    </p>
                  </div>
                  {chosen ? (
                    <span className="selected"><Check aria-hidden /> Your pick</span>
                  ) : (
                    canEdit && (
                      <button className="button button-quiet" onClick={() => onChange({ op: "transport", legId: leg.id, optionId: o.id })}>
                        Choose{cost ? ` (${delta(cost, trip.currency)})` : ""}
                      </button>
                    )
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </>
  );
}

const KIND_ICON = { transport: Plane, stay: BedDouble, ticket: Ticket };
const MODE_ICON = { flight: Plane, train: TrainFront, bus: Bus, car: Car, ferry: Ship };

function Book({ trip, canEdit, onChange }: Edit) {
  const steps = bookingSteps(trip, site.affiliates, site.links);
  const left = steps.filter((s) => !trip.booked.includes(s.id));
  const all = steps.reduce((n, s) => n + s.cost, 0);
  const estimated = steps.some((s) => s.basis === "estimate");
  const booked = steps.length - left.length;
  const earns = [site.affiliates, site.links].some((s) => Object.values(s).some(Boolean));
  const heading = !left.length
    ? `You're going to ${city(trip)}!`
    : booked
      ? `${left.length} more and it's all yours`
      : `${steps.length} ${steps.length === 1 ? "booking" : "bookings"}, home and back`;
  return (
    <section className="choices">
      <h2>{heading}</h2>
      <p className="book-progress">
        <span>{booked} of {steps.length} booked</span>
        <span>{estimated && "≈ "}{money(all, trip.currency)} in all</span>
      </p>
      <svg className="meter" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden>
        <rect className="meter-sight" width={steps.length ? (booked / steps.length) * 100 : 0} height="4" />
      </svg>
      <p className="choices-note">
        Everything you need, in the order it happens. Fares move fastest, so start with the journeys. Each link opens with your dates filled in, and you pay each provider directly.
        {trip.pricedAt && ` Prices last checked ${ago(trip.pricedAt)}.`}
      </p>
      <ol className="book-list">
        {steps.map((s) => {
          const done = trip.booked.includes(s.id);
          const Icon = s.mode ? MODE_ICON[s.mode] : KIND_ICON[s.kind];
          return (
            <li key={s.id} className={done ? "book done" : "book"}>
              <label>
                <input type="checkbox" checked={done} disabled={!canEdit} onChange={() => onChange({ op: "booked", id: s.id, done: !done })} />
                <Icon aria-hidden className={`book-kind book-${s.kind}`} />
                <span>
                  <strong>{s.title}</strong>
                  <small>{dayName(s.when.slice(0, 10))} · {s.detail} · <Price amount={s.cost} currency={trip.currency} basis={s.basis} /></small>
                  {s.ownUrl && <small><a href={s.ownUrl} target="_blank" rel="noreferrer noopener">Or book on {hostOf(s.ownUrl)}</a></small>}
                </span>
              </label>
              {/* One bright button at a time: the next thing to book. */}
              <a className={s.id === left[0]?.id ? "button button-sun" : "button button-quiet"} href={s.url} target="_blank" rel="noreferrer noopener">
                {done ? "View" : "Book"} on {hostOf(s.url)} <ExternalLink aria-hidden /><span className="sr-only"> (opens in a new tab)</span>
              </a>
            </li>
          );
        })}
      </ol>
      {earns && <p className="choices-note disclosure">Some of these links earn {site.brand.name} a small commission from the provider. It never changes what I recommend or the price you pay.</p>}
      {trip.beforeYouGo.length > 0 && (
        <>
          <h2 className="before">Good to know before you go</h2>
          <ul className="notes">
            {trip.beforeYouGo.map((note) => <li key={note}>{note}</li>)}
          </ul>
        </>
      )}
    </section>
  );
}

function Waiting(props: { busy: boolean; status: string[]; destination: { name: string; photo: Photo | null } | null }) {
  const { destination, status } = props;
  return (
    <main className="plan plan-waiting">
      <Picture photo={destination?.photo ?? undefined} sizes="100vw" eager />
      <div className="waiting-text">
        <h2>{destination ? `${destination.name} is coming together` : props.busy ? "Getting started" : "Your trip will land here"}</h2>
        {status.length > 0 && (
          <ul className="progress" aria-live="polite">
            {status.map((s, i) => (
              <li key={s}>{i < status.length - 1 ? <Check aria-hidden /> : <span className="pulse" aria-hidden />} {s}</li>
            ))}
          </ul>
        )}
        {props.busy && destination && <p>A minute or two, because I'm checking real fares, ratings and timings. You can lock your phone; I'll keep going.</p>}
        <Credit photo={destination?.photo ?? undefined} />
      </div>
    </main>
  );
}

export function Plan(props: {
  trip: Trip | null;
  canEdit: boolean;
  busy: boolean;
  status: string[];
  destination: { name: string; photo: Photo | null } | null;
  tab: PlanTab;
  onTab: (t: PlanTab) => void;
  lastChange: Change | null;
  canUndo: boolean;
  live: boolean;
  onChange: (op: Op) => void;
  onReplace: (trip: Trip, undoable: number) => void;
  onUndo: () => void;
  onAsk: (m: string) => void;
  onMakeMine: () => void;
  onDelete: () => void;
  family: Trip[];
  trying: string | null;
  comparing: boolean;
  onComparing: (open: boolean) => void;
  onSelectVersion: (t: Trip) => void;
  onTryIdea: (wish: string) => void;
  onPromote: (t: Trip) => void;
  onDeleteVersion: (t: Trip) => void;
}) {
  const { trip } = props;
  const [watching, setWatching] = useState(false);
  const [ideaOpen, setIdeaOpen] = useState(false);
  const [dayId, setDayId] = useState("");
  const [swapping, setSwapping] = useState<{ dayId: string; itemId: string } | null>(null);
  const [peelingId, setPeelingId] = useState<string | null>(null);
  const [landedId, setLandedId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState("");
  const deleteDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    setToast(props.lastChange?.summary ?? "");
    if (!props.lastChange) return;
    const timer = setTimeout(() => setToast(""), 9000);
    return () => clearTimeout(timer);
  }, [props.lastChange]);

  const lastTab = useRef(props.tab);
  useEffect(() => {
    if (lastTab.current === props.tab) return; // opening a trip must start at the hero, not the tabs
    lastTab.current = props.tab;
    document.querySelector(".tabs")?.scrollIntoView({ block: "start" });
  }, [props.tab]);

  if (!trip) return <Waiting busy={props.busy} status={props.status} destination={props.destination} />;

  const issues = audit(trip);
  const countdown = trip.booked.length ? daysUntil(trip.startDate) : 0;
  const day = swapping && trip.days.find((d) => d.id === swapping.dayId);
  const item = day?.items.find((i) => i.id === swapping?.itemId);

  // The label peels off first, then the plan changes underneath it.
  const swap = (itemId: string, altId: string) => {
    if (!day) return;
    setSwapping(null);
    const land = () => {
      props.onChange({ op: "swap", dayId: day.id, itemId, altId });
      setPeelingId(null);
      setLandedId(altId);
    };
    if (reducedMotion()) return land();
    setPeelingId(itemId);
    setTimeout(land, 180);
  };

  const share = async () => {
    const url = `${location.origin}${location.pathname}?trip=${trip.id}`;
    const invite = { title: trip.title, text: `Look at this: ${trip.title}`, url };
    if (navigator.canShare?.(invite)) return navigator.share(invite).catch(() => {});
    await navigator.clipboard?.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <main className="plan">
      {trip.sample && <p className="sample-note">Sample trip: the hotels, prices and ratings are invented. The photos and places are real.</p>}
      {!props.canEdit && (
        <p className="shared-note">
          Someone shared this trip with you. You can look around; to change it, make your own copy.
          <button className="button button-sun" onClick={props.onMakeMine}><Copy aria-hidden /> Make it mine</button>
        </p>
      )}
      <Hero trip={trip} onWatch={() => setWatching(true)} />
      <Moments trip={trip} />

      <div className="plan-head">
        <VersionBar
          family={props.family}
          current={trip}
          canTry={props.canEdit && !trip.versionOf && !props.busy}
          trying={props.trying}
          onSelect={props.onSelectVersion}
          onCompare={() => props.onComparing(true)}
          onTry={() => setIdeaOpen(true)}
        />
        {trip.versionOf && (
          <p className="idea-note">
            This is an idea. Your plan is unchanged until you choose.
            {props.canEdit && <button className="button button-sun" onClick={() => props.onPromote(trip)}><Check aria-hidden /> Make this the plan</button>}
          </p>
        )}
        <RouteStrip trip={trip} onJump={(id) => { setDayId(id); props.onTab("itinerary"); }} />
        <div className="plan-actions">
          <button className="button button-sun" onClick={share}><Send aria-hidden /> {copied ? "Link copied" : "Send to your group"}</button>
          {props.canEdit && (
            <>
              <button className="button button-quiet" onClick={props.onUndo} disabled={!props.canUndo} title="Undo (⌘Z)"><Undo2 aria-hidden /> Undo</button>
              <button className="button button-quiet" onClick={() => deleteDialog.current?.showModal()}><Trash2 aria-hidden /> {trip.versionOf ? "Delete idea" : "Delete trip"}</button>
            </>
          )}
        </div>
        {countdown > 0 && (
          <p className="countdown"><CalendarClock aria-hidden /> {countdown} {countdown === 1 ? "day" : "days"} to {city(trip)}</p>
        )}
        <BudgetMeter trip={trip} />
        <Checks issues={issues} onJump={(id) => { setDayId(id); props.onTab("itinerary"); }} />
        {trip.assumptions.length > 0 && (
          <details className="assumptions">
            <summary>I guessed {trip.assumptions.length} things. Change any?</summary>
            <div>
              {trip.assumptions.map((a) => (
                <button key={a} className="chip chip-small" disabled={!props.live || !props.canEdit || trip.sample || props.busy} onClick={() => props.onAsk(`Change this: ${a}`)} title="Change this">
                  {a}
                </button>
              ))}
            </div>
          </details>
        )}
      </div>

      <nav className="tabs" aria-label="Trip sections">
        {TABS.map((t) => (
          <button key={t.id} aria-current={props.tab === t.id ? "page" : undefined} onClick={() => props.onTab(t.id)}>{t.label}</button>
        ))}
      </nav>

      <div className="tab-panel">
        {props.tab === "itinerary" && (
          <Itinerary
            trip={trip}
            dayId={dayId}
            onDay={setDayId}
            issues={issues}
            lastChange={props.lastChange}
            landedId={landedId}
            peelingId={peelingId}
            canEdit={props.canEdit}
            onSwap={(d, i) => setSwapping({ dayId: d.id, itemId: i.id })}
          />
        )}
        {props.tab === "stays" && <Stays trip={trip} canEdit={props.canEdit} onChange={props.onChange} />}
        {props.tab === "transport" && <Transport trip={trip} canEdit={props.canEdit} onChange={props.onChange} />}
        {props.tab === "book" && <Book trip={trip} canEdit={props.canEdit} onChange={props.onChange} />}
      </div>

      {toast && (
        <div className="toast" role="status">
          <span>{toast}</span>
          <button onClick={props.onUndo}>Undo</button>
        </div>
      )}

      {day && item && (
        <SwapSheet
          trip={trip}
          day={day}
          item={item}
          live={props.live}
          onClose={() => setSwapping(null)}
          onFound={props.onReplace}
          onChoose={(altId) => swap(item.id, altId)}
          onRemove={() => {
            setSwapping(null);
            props.onChange({ op: "remove", dayId: day.id, itemId: item.id });
          }}
          onPin={(pinned) => props.onChange({ op: "pin", dayId: day.id, itemId: item.id, pinned })}
          onMove={(toDayId) => {
            setSwapping(null);
            props.onChange({ op: "move", dayId: day.id, itemId: item.id, toDayId });
            setDayId(toDayId);
          }}
        />
      )}

      {watching && (
        <Trailer
          trip={trip}
          onClose={() => setWatching(false)}
          onBook={() => {
            setWatching(false);
            props.onTab("book");
          }}
        />
      )}
      {ideaOpen && (
        <IdeaSheet
          trip={trip}
          live={props.live}
          onClose={() => setIdeaOpen(false)}
          onTry={(wish) => {
            setIdeaOpen(false);
            props.onTryIdea(wish);
          }}
        />
      )}
      {props.comparing && props.family.length > 1 && (
        <CompareSheet
          family={props.family}
          canEdit={props.canEdit}
          onClose={() => props.onComparing(false)}
          onOpen={(t) => {
            props.onComparing(false);
            props.onSelectVersion(t);
          }}
          onPromote={(t) => {
            props.onComparing(false);
            props.onPromote(t);
          }}
          onDelete={props.onDeleteVersion}
        />
      )}

      <dialog ref={deleteDialog} className="confirm" aria-labelledby="delete-title">
        <h2 id="delete-title">{trip.versionOf ? "Delete this idea?" : "Delete this trip?"}</h2>
        <p>{trip.versionOf
          ? "Your plan stays as it is. This can't be undone."
          : "It's erased for good, with its ideas, including for anyone you shared it with. This can't be undone."}</p>
        <div className="confirm-actions">
          <button className="button button-quiet" autoFocus onClick={() => deleteDialog.current?.close()}>Keep it</button>
          <button
            className="button button-destructive"
            onClick={() => {
              deleteDialog.current?.close();
              props.onDelete();
            }}
          >
            Delete
          </button>
        </div>
      </dialog>
    </main>
  );
}
