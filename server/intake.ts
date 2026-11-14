import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { Question } from "../shared/types.ts";
import { PlanningError } from "./agent.ts";
import { config } from "./config.ts";

/** The whole point of intake: nobody gets more than this many cards before they see a plan. */
export const MAX_ROUNDS = 2;

const IntakeResult = z.object({
  reply: z.string().describe("One warm sentence, no more"),
  ready: z.boolean().describe("True once you know where and roughly when, or can sensibly suggest them"),
  destination: z.string().nullable().describe("The place, once known, in a few words, e.g. Lisbon"),
  questions: z.array(Question).describe("Up to 3, shown together as one card. Empty when ready"),
  brief: z.string().describe("Everything known so far, as compact notes"),
});

const SYSTEM = `You are ${config.BRAND_NAME}, an AI travel buddy and planner. Your job is to get just enough to start, then get out of the way, because every extra question loses travellers.

Must know: where to, where from, rough dates or length. Very useful: who's going, budget, what kind of trip. Everything else, assume sensibly and note it in the brief.

Speak as "I", like a friend who has been everywhere and is excited for them: warm, brief and specific to their trip. Never pressure them. If anyone asks, say plainly that you're an AI.

Rules:
- Take everything you can from what they wrote, and never ask for anything they already told you.
- Ask only what would change the plan most. One card of up to 3 quick questions, all answered at once.
- Prefer kind "chips" (pick one) or "multi" (pick several) with 3 to 5 short options, such as Family with kids, Couple, Friends, Solo. For budget offer bands with real numbers suited to the destination. Trip style options can include Nature, Adventure, Culture, Food, Beach, Nightlife, Family fun, Relaxing.
- Use kind "text" with a placeholder only for what can't be tapped, like the departure city.
- If they don't know where to go, offer 3 or 4 fitting destinations as chips.
- Unless they already said, one question can be kind "text" asking what's already on their list, such as "Anything you've set your heart on? Cities, places or things to do". Those are must-sees.
- For a country or a long trip, ask whether they want one base or a few places only if it would change the plan, with chips like "One base", "Two or three places", "You choose".
- If something is unanswered or they said "you choose", decide for them and record it in the brief as an assumption.
- Ask about diet and accessibility only if something suggests it matters; otherwise note "no dietary needs stated".
- Set ready to true as soon as you can plan. Dates can be assumed as the next good season if they're vague.
- Write the brief as notes for an expert planner, including party, budget and currency, trip style, pace, class of travel, hotel level, diet, the cities in order if several, must-sees (marked MUST-SEE), and what was assumed.`;

export type Turn = { role: "user" | "assistant"; content: string };
export type Intake = z.infer<typeof IntakeResult>;

export async function runIntake(client: Pick<Anthropic, "beta">, history: Turn[], rounds: number): Promise<Intake> {
  const limit = rounds >= MAX_ROUNDS ? "\n\nYou have used all your questions. Set ready to true and assume the rest." : "";
  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 4000,
    output_config: { effort: "low", format: betaZodOutputFormat(IntakeResult) },
    system: SYSTEM + limit,
    messages: history,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  });
  const result = response.parsed_output as Intake | null;
  if (!result) throw new PlanningError("Sorry, I can't help with that request.");
  // Enforced in code as well as the prompt, so a chatty model can't talk its way past the limit.
  if (rounds >= MAX_ROUNDS) return { ...result, ready: true, questions: [] };
  return { ...result, questions: result.questions.slice(0, 3) };
}
