import assert from "node:assert/strict";
import { test } from "node:test";
import { parseEnv } from "./config.ts";

test("the untouched example .env starts cleanly: blank values mean not set", () => {
  const result = parseEnv({ PUBLIC_ORIGIN: "", DATA_KEY: "", ANTHROPIC_API_KEY: "", TRUST_PROXY: "0" });
  assert.equal(result.success, true);
  assert.equal(result.data?.PUBLIC_ORIGIN, undefined);
});

test("a malformed encryption key is refused with a helpful message", () => {
  const result = parseEnv({ DATA_KEY: "too-short" });
  assert.equal(result.success, false);
  assert.match(String(result.error), /npm run setup/);
});
