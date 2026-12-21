import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests', testMatch: 'bondhon-consult-entry.spec.ts', workers: 1, fullyParallel: false,
  timeout: 90_000, expect: { timeout: 20_000 }, reporter: 'list',
  use: { baseURL: process.env.PROHOR_TEST_URL || 'http://127.0.0.1:3017',
    ...(process.env.BONDHON_BROWSER_CHANNEL ? { channel: process.env.BONDHON_BROWSER_CHANNEL } : {}),
    viewport: { width: 1280, height: 900 }, headless: true, trace: 'off' },
});
