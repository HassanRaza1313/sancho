import { z } from "zod";

const number = (fallback: number) => z.coerce.number().int().positive().default(fallback);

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
    row(Boolean(config.DATA_KEY), "Encryption at rest", "run npm run setup"),
  ].join("\n");
}
