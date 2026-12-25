import { z } from "zod";
import { LINK_FIELDS, type LinkTemplates } from "../shared/engine.ts";

const number = (fallback: number) => z.coerce.number().int().positive().default(fallback);

/** A web address with {placeholders} after its host, so a trip's details can never choose which site a link opens. */
const link = (kind: keyof LinkTemplates) =>
  z.string().superRefine((value, ctx) => {
    const fields = LINK_FIELDS[kind] as readonly string[];
    if (!/^https:\/\/[^/?#{}]+[/?]/.test(value)) ctx.addIssue("must start with https:// and a fixed site name, followed by / or ?");
    const unknown = [...value.matchAll(/\{(\w*)\}/g)].map((m) => m[1]).filter((name) => !fields.includes(name));
    if (unknown.length) ctx.addIssue(`uses {${unknown.join("}, {")}}, but this link can only use {${fields.join("}, {")}}`);
  }).optional();

const Env = z.object({
  PORT: number(5180),
  HOST: z.string().default("127.0.0.1"),
  DATA_DIR: z.string().default("data"),
  // 32 random bytes, base64. `npm run setup` writes one. Encrypts chats and trips at rest.
  DATA_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 bytes, base64 encoded. Run npm run setup")
    .optional(),
  PUBLIC_ORIGIN: z.url().optional(),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  MAX_CONCURRENT_PLANS: number(4),
  MESSAGES_PER_HOUR: number(30),
  MESSAGES_PER_DAY: number(1000),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_AUTH_TOKEN: z.string().optional(),
  SERPAPI_KEY: z.string().optional(),
  GEOAPIFY_KEY: z.string().optional(),
  UNSPLASH_ACCESS_KEY: z.string().optional(),
  PEXELS_API_KEY: z.string().optional(),
  // White-label: an agency or company running its own copy sets these. Nothing else needs changing.
  BRAND_NAME: z.string().max(40).default("Sancho"),
  BRAND_ACCENT: z.string().regex(/^#[0-9a-fA-F]{6}$/, "must be a hex colour like #ffb800").optional(),
  WORKSPACE: z.string().regex(/^[\w-]{1,40}$/).default("default"),
  // Partner ids for commission on bookings. They never change what gets recommended.
  BOOKING_AFFILIATE_ID: z.string().regex(/^\w+$/).optional(),
  AGODA_AFFILIATE_ID: z.string().regex(/^\w+$/).optional(),
  GETYOURGUIDE_PARTNER_ID: z.string().regex(/^\w+$/).optional(),
  TRAVELPAYOUTS_MARKER: z.string().regex(/^\d+$/, "is the number at the top right of your Travelpayouts account").optional(),
  // The operator's own booking links, for an agency's booking system or any partner without a built-in id.
  LINK_FLIGHT: link("flight"),
  LINK_TRAIN: link("train"),
  LINK_BUS: link("bus"),
  LINK_STAY: link("stay"),
  LINK_TICKET: link("ticket"),
  // Opens /admin, a list of this workspace's trips for the people running it. Off unless set.
  ADMIN_TOKEN: z.string().min(24, "must be at least 24 characters. Use a password manager to make one").optional(),
});

// A blank line in .env, like `PUBLIC_ORIGIN=`, means "not set", not "set to nothing".
export const parseEnv = (env: NodeJS.ProcessEnv) => Env.safeParse(Object.fromEntries(Object.entries(env).filter(([, v]) => v !== "")));

const parsed = parseEnv(process.env);
if (!parsed.success) {
  console.error(`Sancho can't start. Fix these settings in .env:\n${z.prettifyError(parsed.error)}`);
  process.exit(1);
}

export const config = { ...parsed.data, production: process.argv.includes("--prod") };
export const canPlan = Boolean(config.ANTHROPIC_API_KEY || config.ANTHROPIC_AUTH_TOKEN);

/** What the browser needs to know about this deployment. All of it is public. */
export const publicConfig = {
  live: canPlan,
  brand: { name: config.BRAND_NAME, accent: config.BRAND_ACCENT ?? null },
  affiliates: { booking: config.BOOKING_AFFILIATE_ID, agoda: config.AGODA_AFFILIATE_ID, getyourguide: config.GETYOURGUIDE_PARTNER_ID, travelpayouts: config.TRAVELPAYOUTS_MARKER },
  links: { flight: config.LINK_FLIGHT, train: config.LINK_TRAIN, bus: config.LINK_BUS, stay: config.LINK_STAY, ticket: config.LINK_TICKET } satisfies LinkTemplates,
  /** Travellers are told in the privacy sheet when the people running this copy can list trips. */
  operatorView: Boolean(config.ADMIN_TOKEN),
};

/** Production must never run without its safeguards. Returns what's missing, in plain words. */
export function productionProblems() {
  if (!config.production) return [];
  const problems: string[] = [];
  if (!config.DATA_KEY) problems.push("DATA_KEY is required, so stored trips and chats are encrypted. Run npm run setup.");
  if (!config.PUBLIC_ORIGIN) problems.push("PUBLIC_ORIGIN is required, e.g. https://sancho.example.com, so requests from other sites are refused.");
  return problems;
}

export function checklist() {
  const row = (ok: boolean, label: string, hint: string) => `  ${ok ? "✓" : "–"} ${label}${ok ? "" : `  (${hint})`}`;
  return [
    row(canPlan, "Live planning", "add ANTHROPIC_API_KEY"),
    row(Boolean(config.SERPAPI_KEY), "Live fares, hotel ratings and photos", "add SERPAPI_KEY, free"),
    row(Boolean(config.GEOAPIFY_KEY), "Real travel times", "add GEOAPIFY_KEY, free"),
    row(Boolean(config.UNSPLASH_ACCESS_KEY || config.PEXELS_API_KEY), "Destination photos", "add UNSPLASH_ACCESS_KEY or PEXELS_API_KEY, free"),
    row(Boolean(config.PEXELS_API_KEY), "Trip trailer video clips", "add PEXELS_API_KEY, free"),
    row([publicConfig.affiliates, publicConfig.links].some((s) => Object.values(s).some(Boolean)), "Booking commission", "add a partner id or booking link, see .env.example"),
    row(Boolean(config.ADMIN_TOKEN), "Operator page at /admin", "optional, add ADMIN_TOKEN"),
    row(Boolean(config.DATA_KEY), "Encryption at rest", "run npm run setup"),
  ].join("\n");
}
