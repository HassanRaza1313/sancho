import assert from "node:assert/strict";
import { test } from "node:test";
import { audit } from "../shared/engine.ts";
import { sampleTrip } from "../shared/sampleTrip.ts";
import { Provenance, findAlternatives, planTrip, stripUnverified } from "./agent.ts";

const SOURCE = "https://www.visitlisboa.com/";
const { id: _id, sample: _sample, booked: _booked, photos: _photos, ...body } = sampleTrip;

/** Scripts the model's turns, so the loop's rules can be tested without a key or network. */
function fakeClient(turns: { content: any[]; stop_reason: string }[]) {
  const requests: any[] = [];
  const client = {
    beta: {
      messages: {
        stream(params: any) {
          requests.push(structuredClone(params));
          const turn = turns.shift();
          if (!turn) throw new Error("Ran out of scripted turns");
          return { on() {}, finalMessage: async () => turn };
        },
      },
    },
  };
  return { client: client as never, requests };
}

const searched = { type: "web_search_tool_result", content: [{ url: SOURCE }] };
const submit = (input: unknown, id = "t1") => ({
  content: [searched, { type: "tool_use", id, name: "submit_trip", input }],
  stop_reason: "tool_use",
});

test("a plan that passes its checks is delivered", async () => {
  const { client } = fakeClient([submit(body)]);
  const trip = await planTrip(client, "brief", "abc", () => {});
  assert.equal(trip.id, "abc");
  assert.deepEqual(audit({ ...trip, sample: true }), []);
});

test("an impossible plan goes back to the model with what's wrong", async () => {
  const broken = structuredClone(body);
  broken.days[0].items[3].start = "14:30";
  const { client, requests } = fakeClient([submit(broken), submit(body, "t2")]);
  const trip = await planTrip(client, "brief", "abc", () => {});
  assert.equal(trip.days[0].items[3].start, "17:30");
  const result = requests[1].messages.at(-1).content[0];
  assert.equal(result.is_error, true);
  assert.match(result.content, /Not enough time to reach Fado/);
});

test("repeated failure stops rather than shipping a broken plan", async () => {
  const broken = structuredClone(body);
  broken.days[0].items[3].start = "14:30";
  const { client } = fakeClient([submit(broken), submit(broken, "t2"), submit(broken, "t3")]);
  await assert.rejects(planTrip(client, "brief", "abc", () => {}), /failed its checks/);
});

test("a hotel citing a page the agent never saw is refused", async () => {
  const invented = structuredClone(body);
  invented.stays[0].options[0].sourceUrl = "https://invented.example/hotel";
  const { client, requests } = fakeClient([submit(invented), submit(body, "t2")]);
  await planTrip(client, "brief", "abc", () => {});
  assert.match(requests[1].messages.at(-1).content[0].content, /never retrieved/);
});

test("urgency and hotel photos only survive with a traceable source", async () => {
  const claim = structuredClone(body);
  claim.whyNow = { text: "Selling out fast", sourceUrl: "https://invented.example/hype" };
  claim.stays[0].options[0].imageUrl = "https://invented.example/lobby.jpg";
  const { client } = fakeClient([submit(claim)]);
  const trip = await planTrip(client, "brief", "abc", () => {});
  assert.equal(trip.whyNow, undefined);
  assert.equal(trip.stays[0].options[0].imageUrl, undefined);

  const backed = structuredClone(body);
  const { client: second } = fakeClient([submit(backed)]);
  assert.equal((await planTrip(second, "brief", "abc", () => {})).whyNow?.sourceUrl, SOURCE);
});

test("highlights must be stops that are really in the plan: strays are dropped, and a plan with none goes back", async () => {
  const dreamy = structuredClone(body);
  dreamy.highlights[0].itemId = "made-up-stop";
  const kept = await planTrip(fakeClient([submit(dreamy)]).client, "brief", "abc", () => {});
  assert.deepEqual(kept.highlights, body.highlights.slice(1));

  for (const h of dreamy.highlights) h.itemId = "made-up-stop";
  const { client, requests } = fakeClient([submit(dreamy), submit(body, "t2")]);
  await planTrip(client, "brief", "abc", () => {});
  assert.match(requests[1].messages.at(-1).content[0].content, /must use the id of a stop/);
});

test("a stop's rating is removed when its source can't be traced", () => {
  const known = new Provenance();
  known.record({ url: SOURCE });
  const stop = { rating: 4.9, reviewCount: 900, ratingSource: "Memory", sourceUrl: "https://invented.example/x", priceBasis: "quote" as const };
  const stripped = stripUnverified(stop, known);
  assert.equal(stripped.rating, undefined);
  assert.equal(stripped.sourceUrl, undefined);
  assert.equal(stripped.priceBasis, "estimate");
  assert.equal(stripUnverified({ ...stop, sourceUrl: `${SOURCE}?ref=x` }, known).rating, 4.9);
});

test("paused turns resume, and a data tool failure doesn't end the run", async () => {
  const { client, requests } = fakeClient([
    { content: [searched], stop_reason: "pause_turn" },
    { content: [{ type: "tool_use", id: "w", name: "search_flights", input: { bad: true } }], stop_reason: "tool_use" },
    submit(body),
  ]);
  await planTrip(client, "brief", "abc", () => {});
  assert.equal(requests.length, 3);
  assert.equal(requests[2].messages.at(-1).content[0].is_error, true);
});

test("the agent is reminded to deliver if it stops with only text", async () => {
  const { client, requests } = fakeClient([
    { content: [{ type: "text", text: "Here is your trip" }], stop_reason: "end_turn" },
    submit(body),
  ]);
  await planTrip(client, "brief", "abc", () => {});
  assert.match(requests[1].messages.at(-1).content, /submit_trip/);
});

test("new alternatives carry only traceable ratings", async () => {
  const { alternatives: _a, ...stop } = sampleTrip.days[0].items[2];
  const { client } = fakeClient([
    {
      content: [searched, { type: "tool_use", id: "a", name: "submit_alternatives", input: { alternatives: [{ ...stop, id: "n1", rating: 4.2, sourceUrl: "https://invented.example/y" }] } }],
      stop_reason: "tool_use",
    },
  ]);
  const found = await findAlternatives(client, sampleTrip, "day-1", "d1-castle", "something outdoors", () => {});
  assert.equal(found![0].id, "n1");
  assert.equal(found![0].rating, undefined);
});
