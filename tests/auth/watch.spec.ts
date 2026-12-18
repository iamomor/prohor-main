import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext } from "@playwright/test";

const accounts = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
const enabled = process.env.NEXT_PUBLIC_JIBONREKHA_WATCH_TEST === "true";
const configured = process.env.PROHOR_WATCH_TEST_GOOGLE === "true";
const health = "/app/jibonrekha?area=wellbeing&googleHealth=cancelled#google-health";
const triggerName = /^(Test a watch|ঘড়ি পরীক্ষা করুন)$/;
const chooseName = /^(Choose a watch|ঘড়ি বেছে নিন)$/;
const sessions = new Map<string, ReturnType<typeof sessionFor>>();
let fixture: Server;

function sessionFor(id: string) {
  const json = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const expires_at = Math.floor(Date.now() / 1000) + 3600;
  const token = `${json({ alg: "HS256", typ: "JWT" })}.${json({ sub: id, exp: expires_at, session_id: id })}`;
  const signature = createHmac("sha256", "loopback-watch-test").update(token).digest("base64url");
  return { access_token: `${token}.${signature}`, refresh_token: "fixture-refresh", expires_at };
}

async function signIn(context: BrowserContext, index = 0) {
  const session = sessionFor(accounts[index]);
  sessions.set(accounts[index], session);
  await context.addCookies([{
    name: "sb-127-auth-token",
    value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`,
    url: "http://127.0.0.1:3019",
    httpOnly: true,
  }]);
}

test.beforeAll(async () => {
  // Isolated Supabase responses. Next's proxy and workspace guard run normally.
  fixture = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    const user = accounts.find(id => request.headers.authorization === `Bearer ${sessions.get(id)?.access_token}`);
    const profile = {
      user_id: user,
      display_name: user === accounts[1] ? "Second synthetic watch tester" : "Synthetic watch tester",
      role: "mother",
    };
    const reply = (value: unknown, status = 200) => {
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(value));
    };
    if (path === "/auth/v1/user") {
      return user ? reply({ id: user, email: "watch@example.test", email_confirmed_at: "2026-01-01T00:00:00Z", aud: "authenticated" })
        : reply({ message: "Invalid fixture session" }, 401);
    }
    if (path === "/rest/v1/profiles") return user ? reply([profile]) : reply([], 401);
    if (path === "/rest/v1/rpc/prohor_account_access") return user ? reply({
      userId: user, displayName: profile.display_name, activeRole: "mother", onboarded: true,
      roles: [{ role: "mother", status: "approved" }], provider: null,
    }) : reply({ message: "No fixture session" }, 401);
    if (path.startsWith("/rest/v1/")) return reply([]);
    return reply({ message: "Unexpected fixture request" }, 404);
  });
  await new Promise<void>((resolve, reject) => {
    fixture.once("error", reject);
    fixture.listen(54327, "127.0.0.1", resolve);
  });
});

test.afterAll(async () => {
  if (!fixture?.listening) return;
  fixture.closeAllConnections();
  await new Promise<void>((resolve, reject) => fixture.close(error => error ? reject(error) : resolve()));
});

test.beforeEach(async ({ context }) => {
  await signIn(context);
  await context.addInitScript(() => {
    const updates = new EventTarget();
    const pulse = Object.assign(updates, {
      value: new DataView(Uint8Array.of(1, 3, 1).buffer),
      async startNotifications() { updates.dispatchEvent(new Event("characteristicvaluechanged")); },
      async stopNotifications() { sessionStorage.setItem("test-watch-cleanup", "unsubscribed"); },
    });
    const battery = { readValue: async () => new DataView(Uint8Array.of(0).buffer) };
    const device = Object.assign(new EventTarget(), {
      name: "TEST_WATCH_PRIVATE_NAME",
      gatt: {
        connected: false,
        async connect() { this.connected = true; return this; },
        disconnect() { this.connected = false; sessionStorage.setItem("test-watch-cleanup", "disconnected"); },
        async getPrimaryService(id: number) {
          return { getCharacteristic: async () => id === 0x180d ? pulse : battery };
        },
      },
    });
    const calls: unknown[] = [];
    Object.defineProperty(window, "testWatchCalls", { value: calls });
    Object.defineProperty(navigator, "bluetooth", { value: {
      async requestDevice(options: unknown) { calls.push(options); return device; },
    } });
  });
});

test("keeps the Google anchor and manual log, with the action controlled by the flag", async ({ page }, testInfo) => {
  const response = await page.goto(health);
  expect(response?.status()).toBe(200);
  expect(response?.headers()["permissions-policy"] ?? "").not.toMatch(/bluetooth\s*=\s*\(\s*\)/i);
  const google = page.locator("#google-health");
  await expect(google.getByRole("heading", { name: "Google Health", exact: true })).toBeVisible();
  await expect(page.locator("#jr-daily-tracker")).toBeVisible();
  await expect(page).toHaveURL(/googleHealth=cancelled#google-health$/);
  if (configured) await expect(google.getByText(/Google authorization was cancelled|Google-এর অনুমতি বাতিল হয়েছে/)).toBeVisible();
  await expect(google.getByRole("button", { name: triggerName })).toHaveCount(0);
  await expect(page.getByRole("button", { name: triggerName })).toHaveCount(enabled ? 1 : 0);
  expect(await page.evaluate(() => Reflect.get(window, "testWatchCalls"))).toEqual([]);
  if (!enabled) await page.screenshot({ path: testInfo.outputPath("health-flag-off.png"), fullPage: true });
});

test("keeps the Health page behind the mother workspace guard", async ({ page, context }) => {
  await context.clearCookies();
  await page.goto(health);
  await expect(page).toHaveURL(/\/sign-in\?/);
  await expect(page.getByRole("button", { name: triggerName })).toHaveCount(0);
});

for (const width of [320, 390, 768, 1440]) {
  test(`dialog fits ${width}px and restores keyboard focus`, async ({ page }, testInfo) => {
    test.skip(!enabled, "Requires the watch flag");
    await page.setViewportSize({ width, height: 900 });
    await page.goto(health);
    if (width >= 768) await page.evaluate(() => {
      const key = "prohor-access-preferences-v1";
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? "{}"), language: "en" }));
      window.dispatchEvent(new Event("prohor-preferences-change"));
    });
    const trigger = page.getByRole("button", { name: width >= 768 ? "Test a watch" : "ঘড়ি পরীক্ষা করুন" });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: triggerName });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: triggerName })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: chooseName })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: /Stop & clear|বন্ধ করে মুছুন/ })).toBeFocused();
    expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    if (width === 320) {
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    }
    if (width === 390 || width === 1440) {
      const path = testInfo.outputPath("watch-dialog.png");
      await dialog.screenshot({ path });
      await testInfo.attach("watch-dialog", { path, contentType: "image/png" });
      const result = await new AxeBuilder({ page }).include("dialog[open]").analyze();
      expect(result.violations.map(item => ({ id: item.id, nodes: item.nodes.map(node => node.target) }))).toEqual([]);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
}

test("readings stay in the dialog and clear on stop, retry and account navigation", async ({ page, context }) => {
  test.skip(!enabled, "Requires the watch flag");
  await page.goto(health);
  const requests: string[] = [];
  const mutations: string[] = [];
  const consoleLines: string[] = [];
  page.on("request", request => {
    requests.push(`${request.url()} ${request.postData() ?? ""}`);
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) mutations.push(request.url());
  });
  page.on("console", message => consoleLines.push(message.text()));
  const trigger = page.getByRole("button", { name: triggerName });
  const dialog = page.getByRole("dialog", { name: triggerName });
  await trigger.click();
  await dialog.getByRole("button", { name: chooseName }).click();
  await expect(dialog.getByText(/(?:259|২৫৯) (?:beats|স্পন্দন)/)).toBeVisible();
  await expect(dialog.getByText(/^(0%|০%)$/)).toBeVisible();
  await expect(dialog.getByText("TEST_WATCH_PRIVATE_NAME")).toHaveCount(0);
  await dialog.getByRole("button", { name: /Stop & clear|বন্ধ করে মুছুন/ }).click();
  await expect(dialog.getByText(/(?:259|২৫৯) (?:beats|স্পন্দন)/)).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("test-watch-cleanup"))).toBe("disconnected");
  expect([requests, consoleLines, await page.evaluate(() => [Object.entries(localStorage), Object.entries(sessionStorage)])].flat(Infinity).join("\n"))
    .not.toMatch(/TEST_WATCH_PRIVATE_NAME|259 beats|২৫৯ স্পন্দন|"bpm"\s*:\s*259/);
  expect(mutations).toEqual([]);

  await dialog.getByRole("button", { name: /Try again|আবার চেষ্টা করুন/ }).click();
  await expect(dialog.getByText(/(?:259|২৫৯) (?:beats|স্পন্দন)/)).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("test-watch-cleanup"));
  // Exercise client-side unmount while the dialog is active.
  await page.locator('.jr-areas a[href="?area=care"]').evaluate(link => (link as HTMLAnchorElement).click());
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("test-watch-cleanup"))).toBe("disconnected");
  await page.locator('.jr-areas a[href="?area=wellbeing"]').click();
  await trigger.click();
  await dialog.getByRole("button", { name: chooseName }).click();
  await expect(dialog.getByText(/(?:259|২৫৯) (?:beats|স্পন্দন)/)).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("test-watch-cleanup"));
  await signIn(context, 1);
  await page.reload();
  await expect(page.getByRole("link", { name: /Second synthetic watch tester/ })).toBeVisible();
  await expect(trigger).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("test-watch-cleanup"))).toBe("disconnected");
});
