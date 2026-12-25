import assert from "node:assert/strict";
import { test } from "node:test";
import { parseEnv } from "./config.ts";

test("the untouched example .env starts cleanly: blank values mean not set", () => {
  const result = parseEnv({ PUBLIC_ORIGIN: "", DATA_KEY: "", ANTHROPIC_API_KEY: "", TRUST_PROXY: "0" });
  assert.equal(result.success, true);
  assert.equal(result.data?.PUBLIC_ORIGIN, undefined);
});

test("booking links must name a fixed https site and only use details that kind of booking has", () => {
  const why = (env: Record<string, string>) => String(parseEnv(env).error ?? "");
  assert.equal(parseEnv({ LINK_TRAIN: "https://rail.example/?from={from}&to={to}&on={date}" }).success, true);
  assert.match(why({ LINK_TRAIN: "https://{city}.example/" }), /fixed site name/);
  assert.match(why({ LINK_STAY: "https://good.example{name}/x" }), /fixed site name/);
  assert.match(why({ LINK_STAY: "javascript:alert(1)" }), /https/);
  assert.match(why({ LINK_TRAIN: "https://rail.example/?x={checkIn}" }), /\{checkIn\}.*can only use/);
});

test("a guessable operator token is refused", () => {
  assert.match(String(parseEnv({ ADMIN_TOKEN: "admin123" }).error), /24 characters/);
});

test("a malformed encryption key is refused with a helpful message", () => {
  const result = parseEnv({ DATA_KEY: "too-short" });
  assert.equal(result.success, false);
  assert.match(String(result.error), /npm run setup/);
});
