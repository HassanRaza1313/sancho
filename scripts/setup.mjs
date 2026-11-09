// One-time setup: creates .env from the example and fills in a fresh encryption key.
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

if (!existsSync(".env")) copyFileSync(".env.example", ".env");
const env = readFileSync(".env", "utf8");

if (/^DATA_KEY=\S+/m.test(env)) {
  console.log("✓ .env already has an encryption key. Nothing changed.");
} else {
  const key = randomBytes(32).toString("base64");
  writeFileSync(".env", /^DATA_KEY=.*$/m.test(env) ? env.replace(/^DATA_KEY=.*$/m, `DATA_KEY=${key}`) : `${env}\nDATA_KEY=${key}\n`);
  console.log("✓ Created .env with a new encryption key. Keep it safe: trips can't be read without it.");
}
console.log("Next: add your ANTHROPIC_API_KEY to .env, then run npm run dev");
