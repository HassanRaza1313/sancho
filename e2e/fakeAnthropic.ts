import { createServer } from "node:http";
import { sampleRoute } from "../shared/sampleRoute.ts";
import type { TripBody } from "../shared/types.ts";

/**
 * Stands in for api.anthropic.com, and nothing else: Sancho runs unmodified and talks to this over HTTP with the real
 * SDK. It behaves like a fallible planner, so the tests exercise Sancho's own checks: its first plan clashes with
 * itself, cites pages it never opened and claims a made-up rating.
 */
const SEEN = ["https://visitporto.travel/", "https://www.visitlisboa.com/"];
const INVENTED = "https://never-opened.example/hotel-deal";

const { id: _i, sample: _s, booked: _b, photos: _p, clips: _c, ...plan } = sampleRoute;
const goodPlan = () => structuredClone(plan) as TripBody;

function clashingPlan() {
  const trip = goodPlan();
  trip.days[4].items[2].start = "10:10"; // São Bento while still inside Livraria Lello
  return trip;
}

function planWithInventions() {
  const trip = goodPlan();
  Object.assign(trip.days[4].items[1], { bookUrl: INVENTED }); // a planted link
  Object.assign(trip.days[4].items[3], { rating: 4.9, reviewCount: 9000, ratingSource: "Trust me", sourceUrl: INVENTED });
  trip.whyNow = { text: "Selling fast, only 2 left!", sourceUrl: INVENTED };
  trip.days[2].items[1].pinned = true; // Pena Palace, the must-see the traveller asked for
  return trip;
}

/** Answers "Current plan: {…}\n\nThe traveller asks: …" the way a planner would: edit the plan and send it all back. */
function revised(prompt: string, repaired: boolean) {
  const trip = JSON.parse(prompt.split("Current plan:\n")[1].split("\n\nThe traveller asks: ")[0]) as TripBody;
  const wish = prompt.split("The traveller asks: ")[1].split("\n\nChange as little")[0].toLowerCase();
  if (wish.includes("cheaper")) {
    for (const stay of trip.stays) stay.selectedId = [...stay.options].sort((a, b) => a.nightly - b.nightly)[0].id;
  }
  if (wish.includes("skip sintra") && !repaired) trip.days[2].items = trip.days[2].items.filter((i) => i.id !== "d3-pena");
  if (wish.includes("drop the port cellars")) {
    const day = trip.days.find((d) => d.items.some((i) => i.id === "d5-cellars"));
    if (day) day.items = day.items.filter((i) => i.id !== "d5-cellars");
  }
  return trip;
}

type Body = { stream?: boolean; system: string; messages: { role: string; content: unknown }[]; tools?: { name?: string }[] };
const text = (content: unknown): string =>
  typeof content === "string" ? content : (content as { text?: string; content?: string }[]).map((b) => b.text ?? b.content ?? "").join("\n");

function intake(body: Body) {
  const said = body.messages.filter((m) => m.role === "user").map((m) => text(m.content));
  const known = said.length > 1 || /\d+ days/.test(said[0]);
  return known
    ? { reply: "Lovely. I know exactly where to start.", ready: true, destination: "Portugal", questions: [], brief: said.join(". ") }
    : {
        reply: "Portugal in spring is a treat.",
        ready: false,
        destination: null,
        questions: [
          { id: "who", label: "Who's going?", kind: "chips", options: ["Couple", "Family with kids", "Solo"], placeholder: null },
          { id: "must", label: "Anything you've set your heart on?", kind: "text", options: [], placeholder: "A palace, a beach" },
        ],
        brief: "Portugal",
      };
}

let toolId = 0;
const call = (name: string, input: unknown) => ({ type: "tool_use", id: `toolu_${++toolId}`, name, input });
const research = () => [
  { type: "server_tool_use", id: `srvtoolu_${++toolId}`, name: "web_search", input: { query: "Porto and Lisbon highlights" } },
  { type: "web_search_tool_result", tool_use_id: `srvtoolu_${toolId}`, content: SEEN.map((url) => ({ type: "web_search_result", url, title: "Visitor guide", encrypted_content: "x", page_age: null })) },
];

function planner(body: Body) {
  const prompt = text(body.messages[0].content);
  const replies = body.messages.filter((m) => m.role === "user").slice(1).map((m) => text(m.content));
  if (body.tools?.some((t) => t.name === "submit_alternatives")) {
    const base = { kind: "activity", start: "14:30", durationMin: 90, travelMin: 10, cost: 18, priceBasis: "estimate", lat: 41.15, lng: -8.62, why: "Calm, green and close by." };
    return [...research(), call("submit_alternatives", { alternatives: [
      { ...base, id: "alt-garden", title: "Crystal Palace Gardens", sourceUrl: SEEN[0], rating: 4.6, reviewCount: 2100, ratingSource: "Visitor guide" },
      { ...base, id: "alt-invented", title: "Secret Rooftop", sourceUrl: INVENTED, rating: 5, reviewCount: 12000, ratingSource: "Trust me" },
    ] })];
  }
  if (prompt.includes("Current plan:")) return [...research(), call("submit_trip", revised(prompt, replies.some((r) => r.includes("pinned must-sees"))))];
  if (!replies.length) return [...research(), call("search_hotels", { query: "Porto", check_in: "2027-04-19", check_out: "2027-04-21", guests: 2, currency: "EUR" })];
  return [call("submit_trip", replies.some((r) => r.includes("practicality check failed")) ? planWithInventions() : clashingPlan())];
}

const envelope = (content: unknown[], stop_reason: string | null) => ({
  id: "msg_fake", type: "message", role: "assistant", model: "claude-opus-5-5", content, stop_reason, stop_sequence: null,
  usage: { input_tokens: 1, output_tokens: 1 },
});

/** Replays a finished message as the event stream the SDK expects. */
function* events(content: any[]) {
  yield { type: "message_start", message: envelope([], null) };
  for (const [index, block] of content.entries()) {
    const typed = block.type === "tool_use" || block.type === "server_tool_use";
    yield { type: "content_block_start", index, content_block: typed ? { ...block, input: {} } : block };
    if (typed) yield { type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(block.input) } };
    yield { type: "content_block_stop", index };
  }
  yield { type: "message_delta", delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 1 } };
  yield { type: "message_stop" };
}

/** `delayMs` is how long each planning turn takes, so tests can act while a plan is still being made. */
export function startFakeAnthropic(port = 0, delayMs = 0) {
  const state = { delayMs, turns: 0 };
  const server = createServer(async (req, res) => {
    if (req.method === "GET") return void res.end("ok");
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw) as Body;
    if (!body.stream) {
      res.setHeader("Content-Type", "application/json");
      return void res.end(JSON.stringify(envelope([{ type: "text", text: JSON.stringify(intake(body)), citations: null }], "end_turn")));
    }
    state.turns++;
    await new Promise((r) => setTimeout(r, state.delayMs));
    res.setHeader("Content-Type", "text/event-stream");
    for (const event of events(planner(body))) res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    res.end();
  });
  return new Promise<{ url: string; state: typeof state; close: () => void }>((ready) =>
    server.listen(port, "127.0.0.1", () => ready({ url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, state, close: () => void server.close() })));
}

// `tsx e2e/fakeAnthropic.ts 5198` runs it on its own, for the browser tests.
if (process.argv[1]?.endsWith("fakeAnthropic.ts")) await startFakeAnthropic(Number(process.argv[2]), 400);
