import { defineConfig } from "@playwright/test";

const site = "http://127.0.0.1:3019";
const watchFlag = process.env.NEXT_PUBLIC_JIBONREKHA_WATCH_TEST;
const enabled = watchFlag !== "false";
const configured = process.env.PROHOR_WATCH_TEST_GOOGLE === "true";

export default defineConfig({
  testDir: "./tests/auth",
  testMatch: "watch.spec.ts",
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  outputDir: `test-results/watch-${enabled ? configured ? "google" : "enabled" : "disabled"}`,
  use: { baseURL: site, channel: process.env.PLAYWRIGHT_CHANNEL, screenshot: "only-on-failure" },
  webServer: {
    command: `npm run dev -- --hostname 127.0.0.1 --port 3019${process.env.PROHOR_WATCH_TEST_WEBPACK === "true" ? " --webpack" : ""}`,
    url: `${site}/sign-in`,
    reuseExistingServer: false,
    timeout: 240_000,
    env: {
      NEXT_PUBLIC_SITE_URL: site,
      NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${process.env.PROHOR_WATCH_FIXTURE_PORT ?? "54327"}`,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_watch_fixture",
      NEXT_PUBLIC_JIBONREKHA_WATCH_TEST: watchFlag ?? "",
      PROHOR_WEARABLE_ENABLED: process.env.PROHOR_WATCH_TEST_PHONE ?? "false",
      GOOGLE_HEALTH_ENABLED: String(configured),
      GOOGLE_HEALTH_CLIENT_ID: "fixture-client",
      GOOGLE_HEALTH_CLIENT_SECRET: "fixture-secret",
      GOOGLE_HEALTH_SUPABASE_SERVICE_KEY: "fixture-key",
      GOOGLE_HEALTH_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64url"),
    },
  },
});
