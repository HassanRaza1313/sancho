import { ArrowRight, ArrowUp, LoaderCircle, Plus } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Question } from "../shared/types.ts";
import { site } from "./api.ts";
import { Handover } from "./Handover.tsx";
import { Picture } from "./Picture.tsx";
import { Privacy } from "./Privacy.tsx";

export type Message = { role: "user" | "agent"; text: string };

const unsplash = (id: string, alt: string) => ({
  url: `https://images.unsplash.com/photo-${id}`,
  alt,
  credit: "",
  creditUrl: "https://unsplash.com/",
  source: "Unsplash" as const,
});

const MOODS = [
  { title: "Stand on top of something", text: "A hiking trip with big mountain views, a week for two", label: "stay", photo: unsplash("1778661908605-b563352f1c55", "Friends on a peak at sunrise"), by: "wangoth" },
  { title: "Eat your way through a city", text: "A food-first city break with the best street food, four days for two", label: "food", photo: unsplash("1671597728634-7a8fc32f3051", "People around a glowing food cart at night"), by: "yosshie217" },
  { title: "Run into the sea with the kids", text: "A relaxed family beach week with two kids, on a sensible budget", label: "sight", photo: unsplash("1757873888963-084a4dc8e4ee", "A father and son running into a calm sea"), by: "lupan_g" },
  { title: "Dance until the sun's up", text: "A long party weekend by the beach with four friends", label: "travel", photo: unsplash("1507539989371-99615e449486", "Four people dancing on the sand at sunset"), by: "soymeraki" },
  { title: "Drive until the road runs out", text: "A road trip with friends, ten days, open to ideas on where", label: "stay", photo: unsplash("1587874335393-6a96e44c28a9", "Friends riding in an open car, hands in the air"), by: "markmialik" },
  { title: "Get wonderfully lost in Japan", text: "Two weeks in Japan for two in spring, temples, trains and food", label: "food", photo: unsplash("1772183095553-fd145c037e87", "A couple walking a tree-lined path in Japan"), by: "sachaaa_c" },
];

export function Welcome(props: { onSend: (m: string) => void; onSample: () => void; live: boolean }) {
  const [text, setText] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) props.onSend(text.trim());
  };
  return (
    <main className="welcome">
      <div className="welcome-intro">
        <p className="brand">{site.brand.name}</p>
        <h1>Where do you want to wake up next?</h1>
        {props.live ? (
          <form className="welcome-form" onSubmit={submit}>
            <label className="sr-only" htmlFor="wish">Describe your trip</label>
            <input
              id="wish"
              value={text}
              maxLength={2000}
              autoComplete="off"
              placeholder="A week in Japan in spring for two"
              onChange={(e) => setText(e.target.value)}
            />
            <button className="button button-sun" disabled={!text.trim()}>Plan it <ArrowRight aria-hidden /></button>
          </form>
        ) : (
          <button className="button button-sun" onClick={props.onSample}>See a finished trip <ArrowRight aria-hidden /></button>
        )}
        <p className="welcome-lead">I'm {site.brand.name}, your AI travel buddy. Tell me what you're dreaming of and I'll plan every day of it. No sign-up, and you book only when you're ready.</p>
      </div>

      <section aria-label="Or start with a feeling">
        <h2 className="sr-only">Or start with a feeling</h2>
        <ul className="moods">
          {MOODS.map((m, i) => (
            <li key={m.title}>
              <button className="mood" onClick={() => (props.live ? props.onSend(m.text) : props.onSample())}>
                <Picture photo={m.photo} alt="" sizes="(max-width: 899px) 50vw, 360px" eager={i < 2} fallback={<span className={`poster poster-${m.label}`} />} />
                <span className="mood-title">{m.title}</span>
              </button>
              <a className="mood-credit" href={`https://unsplash.com/@${m.by}?utm_source=sancho&utm_medium=referral`} target="_blank" rel="noreferrer">
                {m.by} / Unsplash
              </a>
            </li>
          ))}
        </ul>
      </section>

      <footer className="welcome-foot">
        <Privacy />
        {props.live && <button className="link-button" onClick={props.onSample}>Or see a finished plan first</button>}
        {!props.live && <p>This demo shows a sample trip. Run me with your own API key and I'll plan real ones.</p>}
      </footer>
    </main>
  );
}

function QuestionCard({ questions, onSend }: { questions: Question[]; onSend: (m: string) => void }) {
  const [answers, setAnswers] = useState<Record<string, string[]>>({});

  const toggle = (q: Question, option: string) =>
    setAnswers((a) => {
      const current = a[q.id] ?? [];
      if (q.kind === "chips") return { ...a, [q.id]: current[0] === option ? [] : [option] };
      return { ...a, [q.id]: current.includes(option) ? current.filter((o) => o !== option) : [...current, option] };
    });

  const finish = () =>
    onSend(questions.map((q) => `${q.label} ${(answers[q.id] ?? []).join(", ").trim() || "You choose"}`).join("\n"));

  return (
    <section className="question-card" aria-label="A few quick questions">
      {questions.map((q) => (
        <div key={q.id} className="question">
          {q.kind === "text" ? (
            <>
              <label htmlFor={q.id}>{q.label}</label>
              <input
                id={q.id}
                placeholder={q.placeholder ?? ""}
                value={answers[q.id]?.[0] ?? ""}
                onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: [e.target.value] }))}
              />
            </>
          ) : (
            <>
              <p id={`${q.id}-label`}>{q.label}</p>
              <div className="chips" role="group" aria-labelledby={`${q.id}-label`}>
                {q.options.map((option) => (
                  <button
                    key={option}
                    className="chip"
                    aria-pressed={answers[q.id]?.includes(option) ?? false}
                    onClick={() => toggle(q, option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      ))}
      <button className="button button-sun" onClick={finish}>
        Build my trip <ArrowRight aria-hidden />
      </button>
      <p className="question-hint">Skip anything you like. I'll pick for you, and you can change it later.</p>
    </section>
  );
}

export function Chat(props: {
  messages: Message[];
  questions: Question[];
  status: string[];
  busy: boolean;
  hasTrip: boolean;
  live: boolean;
  readOnly: boolean;
  canHandOver: boolean;
  onSend: (m: string) => void;
  onNew: () => void;
  onForget: () => void;
  onSeePlan: () => void;
}) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [props.messages, props.questions, props.status]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || props.busy) return;
    props.onSend(text.trim());
    setText("");
  };

  return (
    <aside className="rail">
      <header className="rail-head">
        <span className="brand">{site.brand.name}</span>
        <button className="new-trip" disabled={props.busy} onClick={props.onNew}><Plus aria-hidden /> New trip</button>
      </header>
      <div className="thread" role="log" aria-live="polite">
        {props.hasTrip && !props.messages.length && (
          <p className="bubble bubble-agent">
            {props.live ? "Welcome back! Want to change anything? Just ask." : "I built this sample to show how a plan works. Try swapping a stop."}
          </p>
        )}
        {props.messages.map((m, i) => (
          <p key={i} className={`bubble bubble-${m.role}`}>{m.text}</p>
        ))}
        {props.questions.length > 0 && <QuestionCard questions={props.questions} onSend={props.onSend} />}
        {props.busy && (
          <p className="working">
            <LoaderCircle className="spin" aria-hidden /> {props.status.at(-1) ?? "One moment"}
          </p>
        )}
        {props.hasTrip && !props.busy && (
          <button className="see-plan button button-sun" onClick={props.onSeePlan}>See your trip <ArrowRight aria-hidden /></button>
        )}
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={submit}>
        <label className="sr-only" htmlFor="message">Message {site.brand.name}</label>
        <input
          id="message"
          value={text}
          maxLength={2000}
          autoComplete="off"
          disabled={!props.live || props.readOnly}
          placeholder={props.readOnly ? "Make this trip yours to ask for changes" : !props.live ? "Chat is off in this demo" : props.hasTrip ? `Ask ${site.brand.name}: make it cheaper, add a beach day…` : `Tell ${site.brand.name} more`}
          onChange={(e) => setText(e.target.value)}
        />
        <button aria-label="Send" disabled={props.busy || !text.trim()}>
          <ArrowUp aria-hidden />
        </button>
      </form>
      <footer className="rail-foot">
        {props.canHandOver && <Handover className="rail-link" />}
        <Privacy onForget={props.onForget} className="rail-link" />
      </footer>
    </aside>
  );
}
