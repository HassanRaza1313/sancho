import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

// Browser journeys against the built app and the real server in production mode, so the strict security policy
// applies too. Only Anthropic's API is stood in for. Needs `npm run build` first; `npm run test:e2e` does both.
const PORT = 5197;
const FAKE = 5198;
const origin = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.spec.ts",
  fullyParallel: true,
  workers: 3,
  timeout: 45_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: origin, actionTimeout: 10_000, trace: "retain-on-failure", permissions: ["clipboard-read", "clipboard-write"] },
  projects: [
    { name: "laptop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    { command: `npx tsx e2e/fakeAnthropic.ts ${FAKE}`, url: `http://127.0.0.1:${FAKE}` },
    {
      command: "npx tsx --disable-warning=ExperimentalWarning server/index.ts --prod",
      url: `${origin}/healthz`,
      env: {
        PORT: String(PORT), DATA_DIR: ":memory:", DATA_KEY: randomBytes(32).toString("base64"), PUBLIC_ORIGIN: origin,
        ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: `http://127.0.0.1:${FAKE}`, MESSAGES_PER_HOUR: "1000",
        ADMIN_TOKEN: "an-admin-token-for-tests-only", TRAVELPAYOUTS_MARKER: "1234",
        LINK_TRAIN: "https://tp.example/r?marker=1&u=https%3A%2F%2Ftrains.example%2F%3Ffrom%3D{from}%26to%3D{to}%26on%3D{date}",
      },
    },
  ],
});
