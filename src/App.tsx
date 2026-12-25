import { CalendarDays, MessageCircle, Ticket, WifiOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { applyOp, promoteVersion, type Change } from "../shared/engine.ts";
import type { ChatEvent, Op, Photo, Question, Trip } from "../shared/types.ts";
import * as api from "./api.ts";
import { Chat, Welcome, type Message } from "./Chat.tsx";
import { JoinPrompt } from "./Handover.tsx";
import { Plan, type PlanTab } from "./Plan.tsx";

type Destination = { name: string; photo: Photo | null };

const joinCode = () => /^#join=([\w-]+)$/.exec(location.hash)?.[1] ?? null;

export function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [status, setStatus] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [canEdit, setCanEdit] = useState(true);
  const [undoable, setUndoable] = useState(0);
  const [sampleHistory, setSampleHistory] = useState<Trip[]>([]);
  const [lastChange, setLastChange] = useState<Change | null>(null);
  const [notice, setNotice] = useState("");
  const [live, setLive] = useState(true);
  const [online, setOnline] = useState(navigator.onLine);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<"chat" | "plan">("chat");
  const [planTab, setPlanTab] = useState<PlanTab>("itinerary");
  const [destination, setDestination] = useState<Destination | null>(null);
  const [family, setFamily] = useState<Trip[]>([]);
  const [trying, setTrying] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [joining, setJoining] = useState(joinCode);
  const queue = useRef(Promise.resolve());
  const waiting = useRef(0);
  const stopFollowing = useRef<() => void>(() => {});

  const say = (text: string) => setMessages((m) => [...m, { role: "agent", text }]);

  const show = (loaded: api.Loaded) => {
    setTrip(loaded.trip);
    setCanEdit(loaded.canEdit);
    setUndoable(loaded.undoable);
    history.replaceState(null, "", `?trip=${loaded.trip.id}`);
  };

  const loadFamily = async (id: string) => {
    try {
      setFamily((await api.getVersions(id)).trips);
    } catch {
      setFamily([]); // versions are a bonus; the trip itself is already showing
    }
  };

  // A handover link pasted into an open tab only changes the part after the #, which doesn't reload the page.
  useEffect(() => {
    const onHash = () => setJoining(joinCode());
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  // Edits made to the trip on screen show up in the compare view too.
  useEffect(() => {
    if (trip) setFamily((f) => f.map((t) => (t.id === trip.id ? trip : t)));
  }, [trip]);

  const onEvent = (event: ChatEvent) => {
    if (event.type === "reply") say(event.text);
    if (event.type === "questions") setQuestions(event.questions);
    if (event.type === "status") setStatus((s) => (s.at(-1) === event.text ? s : [...s, event.text]));
    if (event.type === "error") say(event.text);
    if (event.type === "destination") {
      setDestination(event);
      setView("plan"); // the wait is the first taste of the trip, so show it rather than a chat log
    }
    if (event.type === "version") {
      void loadFamily(event.trip.versionOf!).then(() => setComparing(true));
      say(`Your idea is ready: "${event.trip.label}". Here's how it compares.`);
    }
    if (event.type === "trip") {
      show({ trip: event.trip, canEdit: true, undoable: event.undoable });
      setFamily((f) => (f.some((t) => t.id === event.trip.id) ? f : [event.trip]));
      setLastChange(null);
      setDestination(null);
      setView("plan");
      setPlanTab("itinerary");
    }
    if (event.type === "done") {
      setBusy(false);
      setTrying(false);
      setStatus([]);
    }
  };

  const follow = (jobId: string) => {
    setBusy(true);
    stopFollowing.current();
    stopFollowing.current = api.followJob(jobId, onEvent, () => {
      setBusy(false);
      say("I lost track of that request. Please send it again.");
    });
  };

  // Restore exactly where the traveller left off: their chat, their trip, and any plan still being built.
  useEffect(() => {
    const onLine = () => setOnline(navigator.onLine);
    addEventListener("online", onLine);
    addEventListener("offline", onLine);
    const linked = new URLSearchParams(location.search).get("trip");
    (async () => {
      const [status, session] = await Promise.all([
        api.getStatus().catch(() => ({ live: false })),
        api.getSession().catch(() => null),
      ]);
      setLive(status.live);
      document.title = api.site.brand.name;
      // Set through the CSSOM, which the strict Content-Security-Policy allows.
      if (api.site.brand.accent) document.documentElement.style.setProperty("--sun", api.site.brand.accent);
      if (session) {
        setMessages(session.messages);
        if (session.activeJob) follow(session.activeJob);
      }
      const id = linked ?? session?.tripId;
      if (id) {
        try {
          const loaded = await api.getTrip(id);
          show(loaded);
          void loadFamily(loaded.trip.versionOf ?? loaded.trip.id);
          setView("plan");
        } catch (err) {
          if (linked) setNotice((err as Error).message);
        }
      }
      setReady(true);
    })();
    return () => {
      removeEventListener("online", onLine);
      removeEventListener("offline", onLine);
      stopFollowing.current();
    };
  }, []);

  const send = async (message: string) => {
    if (busy) return;
    setMessages((m) => [...m, { role: "user", text: message }]);
    setQuestions([]);
    setStatus([]);
    setView("chat");
    try {
      const { jobId } = await api.sendMessage(message, trip && !trip.sample && canEdit ? trip.id : undefined);
      follow(jobId);
    } catch (err) {
      say((err as Error).message);
    }
  };

  /**
   * Edits reach the server one at a time, in order. Its answer is shown only once nothing newer is waiting, so a
   * slow reply can't undo what the traveller has done since. If one is refused, the server's copy is the truth.
   */
  const persist = (id: string, op: Op | { undo: true }) => {
    waiting.current++;
    const showIfCurrent = (saved: api.Loaded) => {
      setTrip((t) => (t?.id === id ? saved.trip : t));
      setUndoable(saved.undoable);
    };
    queue.current = queue.current.then(async () => {
      try {
        const saved = await api.applyChange(id, op);
        if (waiting.current === 1) showIfCurrent(saved);
      } catch (err) {
        setLastChange(null);
        setNotice((err as Error).message);
        await api.getTrip(id).then(showIfCurrent, () => {});
      } finally {
        waiting.current--;
      }
    });
    return queue.current;
  };

  /** Applies an edit instantly with the shared engine, then lets the server confirm it. */
  const change = async (op: Op) => {
    if (!trip) return;
    const { trip: next, change } = applyOp(trip, op);
    setTrip(next);
    setLastChange(change);
    if (trip.sample) return setSampleHistory((h) => [...h, trip]);
    await persist(trip.id, op);
  };

  const undo = async () => {
    if (!trip) return;
    setLastChange(null);
    if (trip.sample) {
      const previous = sampleHistory.at(-1);
      if (previous) setTrip(previous);
      return setSampleHistory((h) => h.slice(0, -1));
    }
    if (undoable || waiting.current) await persist(trip.id, { undo: true });
  };

  // ⌘Z / Ctrl+Z, like every Mac app. Text fields keep their own undo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input, textarea, [contenteditable]");
      if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.shiftKey && !typing && canEdit) {
        e.preventDefault();
        void undo();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  const openSample = async () => {
    setNotice("");
    const loaded = await api.getTrip("sample");
    show(loaded);
    // One ready-made idea, so the demo shows comparing without live planning.
    const cheaper = applyOp(loaded.trip, { op: "hotel", stayId: "stay-1", optionId: "h3" }).trip;
    const surf = applyOp(cheaper, { op: "swap", dayId: "day-2", itemId: "d2-maat", altId: "d2-surf" }).trip;
    setFamily([loaded.trip, { ...surf, id: "sample-idea", versionOf: "sample", label: "Cheaper stay, surf day" }]);
    setSampleHistory([]);
    setMessages([{ role: "agent", text: `Hi, I'm ${api.site.brand.name}. This is a sample plan. Swap a stop, compare the ready-made idea, or watch the trailer.` }]);
    setView("plan");
  };

  const selectVersion = async (next: Trip) => {
    setLastChange(null);
    if (next.sample) {
      setTrip(next);
      return setSampleHistory([]);
    }
    try {
      show(await api.getTrip(next.id));
    } catch (err) {
      setNotice((err as Error).message);
    }
  };

  const tryIdea = async (wish: string) => {
    if (!trip) return;
    try {
      const { jobId } = await api.tryIdea(trip.id, wish);
      setTrying(true);
      follow(jobId);
    } catch (err) {
      setNotice((err as Error).message);
    }
  };

  const promote = async (alt: Trip) => {
    const main = family.find((t) => !t.versionOf);
    if (!main) return;
    setLastChange(null);
    const done = `Done. "${alt.label}" is your plan now, and your old plan is kept as an idea.`;
    if (alt.sample) {
      const [newMain, newAlt] = promoteVersion(main, alt);
      setFamily((f) => f.map((t) => (t.id === newMain.id ? newMain : t.id === newAlt.id ? newAlt : t)));
      setTrip(newMain);
      setSampleHistory([]);
      return say(done);
    }
    try {
      show(await api.promote(main.id, alt.id));
      await loadFamily(main.id);
      say(done);
    } catch (err) {
      setNotice((err as Error).message);
    }
  };

  const deleteVersion = async (alt: Trip) => {
    const main = family.find((t) => !t.versionOf);
    if (!alt.sample) {
      try {
        await api.deleteTrip(alt.id);
      } catch (err) {
        return setNotice((err as Error).message);
      }
    }
    const rest = family.filter((t) => t.id !== alt.id);
    setFamily(rest);
    if (rest.length < 2) setComparing(false);
    if (trip?.id === alt.id && main) await selectVersion(main);
  };

  const makeMine = async () => {
    if (!trip) return;
    try {
      const { id } = await api.copyTrip(trip.id);
      const copy = await api.getTrip(id);
      show(copy);
      setFamily([copy.trip]);
      say("It's yours now. Change anything you like.");
    } catch (err) {
      setNotice((err as Error).message);
    }
  };

  const startOver = async () => {
    await api.resetSession().catch(() => {});
    history.replaceState(null, "", location.pathname);
    setTrip(null);
    setMessages([]);
    setQuestions([]);
    setLastChange(null);
    setDestination(null);
    setFamily([]);
    setComparing(false);
    setView("chat");
    setPlanTab("itinerary");
  };

  const removeTrip = async () => {
    if (!trip) return;
    if (trip.versionOf) return deleteVersion(trip);
    if (!trip.sample) {
      try {
        await api.deleteTrip(trip.id);
      } catch (err) {
        return setNotice((err as Error).message);
      }
    }
    await startOver();
  };

  const forget = async () => {
    await api.forgetMe().catch(() => {});
    await startOver();
    setNotice("Done. Everything you told me and every trip you made has been erased.");
  };

  if (joining && ready) {
    // Start again from a clean address: a reload loads the shared session exactly as a normal visit would.
    const leave = () => location.replace(location.pathname);
    return <JoinPrompt code={joining} onJoined={leave} onCancel={() => { history.replaceState(null, "", location.pathname); setJoining(null); }} />;
  }
  if (!ready) return <main className="welcome" aria-busy="true" />;

  const banners = (
    <>
      {!online && <p className="banner banner-bad" role="status"><WifiOff aria-hidden /> You're offline. I'll pick up where we left off when you're back.</p>}
      {notice && (
        <p className="banner" role="alert">
          {notice} <button onClick={() => setNotice("")}>Dismiss</button>
        </p>
      )}
    </>
  );

  if (!trip && !messages.length) {
    return (
      <>
        {banners}
        <Welcome onSend={send} onSample={openSample} live={live} />
      </>
    );
  }

  return (
    <div className="app" data-view={view}>
      {banners}
      <Chat
        messages={messages}
        questions={questions}
        status={status}
        busy={busy}
        hasTrip={Boolean(trip)}
        live={live}
        readOnly={Boolean(trip) && !canEdit}
        canHandOver={live && !trip?.sample && (canEdit || messages.length > 0)}
        onSend={send}
        onNew={startOver}
        onForget={forget}
        onSeePlan={() => setView("plan")}
      />
      <Plan
        trip={trip}
        canEdit={canEdit}
        busy={busy}
        status={status}
        destination={destination}
        tab={planTab}
        onTab={setPlanTab}
        lastChange={lastChange}
        canUndo={trip?.sample ? sampleHistory.length > 0 : undoable > 0}
        live={live}
        onChange={change}
        onReplace={(next, count) => {
          setTrip(next);
          setUndoable(count);
        }}
        onUndo={undo}
        onAsk={send}
        onMakeMine={makeMine}
        onDelete={removeTrip}
        family={family}
        trying={trying ? status.at(-1) ?? "Trying out your idea" : null}
        comparing={comparing}
        onComparing={setComparing}
        onSelectVersion={selectVersion}
        onTryIdea={tryIdea}
        onPromote={promote}
        onDeleteVersion={deleteVersion}
      />
      <nav className="bottom-nav" aria-label="Main">
        <button aria-current={view === "chat" ? "page" : undefined} onClick={() => setView("chat")}>
          <MessageCircle aria-hidden /> Chat
        </button>
        <button
          aria-current={view === "plan" && planTab !== "book" ? "page" : undefined}
          onClick={() => {
            setView("plan");
            setPlanTab("itinerary");
          }}
        >
          <CalendarDays aria-hidden /> Trip
        </button>
        <button
          aria-current={view === "plan" && planTab === "book" ? "page" : undefined}
          onClick={() => {
            setView("plan");
            setPlanTab("book");
          }}
        >
          <Ticket aria-hidden /> Book
        </button>
      </nav>
    </div>
  );
}
