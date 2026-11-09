import { CalendarDays, MessageCircle, Ticket, WifiOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { applyOp, type Change } from "../shared/engine.ts";
import type { ChatEvent, Op, Photo, Question, Trip } from "../shared/types.ts";
import * as api from "./api.ts";
import { Chat, Welcome, type Message } from "./Chat.tsx";
import { Plan, type PlanTab } from "./Plan.tsx";

type Destination = { name: string; photo: Photo | null };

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
  const stopFollowing = useRef<() => void>(() => {});

  const say = (text: string) => setMessages((m) => [...m, { role: "agent", text }]);

  const show = (loaded: api.Loaded) => {
    setTrip(loaded.trip);
    setCanEdit(loaded.canEdit);
    setUndoable(loaded.undoable);
    history.replaceState(null, "", `?trip=${loaded.trip.id}`);
  };

  const onEvent = (event: ChatEvent) => {
    if (event.type === "reply") say(event.text);
    if (event.type === "questions") setQuestions(event.questions);
    if (event.type === "status") setStatus((s) => (s.at(-1) === event.text ? s : [...s, event.text]));
    if (event.type === "error") say(event.text);
    if (event.type === "destination") {
      setDestination(event);
      setView("plan"); // the wait is the first taste of the trip, so show it rather than a chat log
    }
    if (event.type === "trip") {
      show({ trip: event.trip, canEdit: true, undoable: event.undoable });
      setLastChange(null);
      setDestination(null);
      setView("plan");
      setPlanTab("itinerary");
    }
    if (event.type === "done") {
      setBusy(false);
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
      if (session) {
        setMessages(session.messages);
        if (session.activeJob) follow(session.activeJob);
      }
      const id = linked ?? session?.tripId;
      if (id) {
        try {
          show(await api.getTrip(id));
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

  /** Applies an edit instantly with the shared engine, then lets the server confirm it. */
  const change = async (op: Op) => {
    if (!trip) return;
    const { trip: next, change } = applyOp(trip, op);
    setTrip(next);
    setLastChange(change);
    if (trip.sample) return setSampleHistory((h) => [...h, trip]);
    try {
      const saved = await api.applyChange(trip.id, op);
      setTrip(saved.trip);
      setUndoable(saved.undoable);
    } catch (err) {
      setTrip(trip); // put it back exactly as it was
      setLastChange(null);
      setNotice((err as Error).message);
    }
  };

  const undo = async () => {
    if (!trip) return;
    setLastChange(null);
    if (trip.sample) {
      const previous = sampleHistory.at(-1);
      if (previous) setTrip(previous);
      return setSampleHistory((h) => h.slice(0, -1));
    }
    if (!undoable) return;
    try {
      const restored = await api.applyChange(trip.id, { undo: true });
      setTrip(restored.trip);
      setUndoable(restored.undoable);
    } catch (err) {
      setNotice((err as Error).message);
    }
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
    show(await api.getTrip("sample"));
    setSampleHistory([]);
    setMessages([{ role: "agent", text: "Hi, I'm Sancho. This is a sample plan. Try swapping a stop and watch what changes." }]);
    setView("plan");
  };

  const makeMine = async () => {
    if (!trip) return;
    try {
      const { id } = await api.copyTrip(trip.id);
      show(await api.getTrip(id));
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
    setView("chat");
    setPlanTab("itinerary");
  };

  const removeTrip = async () => {
    if (!trip) return;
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
