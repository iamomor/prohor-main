import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext } from "@playwright/test";

const accounts = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
const enabled = process.env.NEXT_PUBLIC_JIBONREKHA_WATCH_TEST === "true";
const configured = process.env.PROHOR_WATCH_TEST_GOOGLE === "true";
const health = "/app/jibonrekha?area=wellbeing&googleHealth=cancelled#google-health";
const cardName = /^(Connect smartwatch|স্মার্টওয়াচ সংযোগ করুন)$/;
const searchName = /^(Search for devices|ডিভাইস খুঁজুন|Search again|আবার খুঁজুন)$/;
const legacyName = /Test a watch|ঘড়ি পরীক্ষা করুন/;
const pulseText = /(?:259|২৫৯) (?:bpm|বিপিএম)/;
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
  // Browser-level Web Bluetooth test double. Behaviour is chosen per test through localStorage keys.
  await context.addInitScript(() => {
    const mode = (key: string) => localStorage.getItem(`test-watch-${key}`);
    // Chromium on Windows and macOS ships real Web Bluetooth, so "unsupported" must remove it explicitly.
    if (mode("unsupported")) { Object.defineProperty(Navigator.prototype, "bluetooth", { configurable: true, get: () => undefined }); return; }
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
          if (id === 0x180d && mode("no-hr")) throw new DOMException("No Services matching UUID found in Device.", "NotFoundError");
          return { getCharacteristic: async () => id === 0x180d ? pulse : battery };
        },
      },
    });
    const calls: unknown[] = [];
    const bluetooth = Object.assign(new EventTarget(), {
      requestDevice(options: unknown) {
        calls.push(options);
        const error = mode("error");
        if (error) return Promise.reject(new DOMException(error, "NotFoundError"));
        return Promise.resolve(device);
      },
      async getAvailability() { return mode("off") !== "true"; },
    });
    Object.defineProperty(window, "testWatchCalls", { value: calls });
    Object.defineProperty(navigator, "bluetooth", { value: bluetooth });
  });
});

async function english(page: import("@playwright/test").Page) {
  await page.evaluate(() => {
    const key = "prohor-access-preferences-v1";
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? "{}"), language: "en" }));
    window.dispatchEvent(new Event("prohor-preferences-change"));
  });
}

test("keeps the Google card and manual log; the smartwatch card is a flag-controlled sibling", async ({ page }, testInfo) => {
  const response = await page.goto(health);
  expect(response?.status()).toBe(200);
  expect(response?.headers()["permissions-policy"] ?? "").not.toMatch(/bluetooth\s*=\s*\(\s*\)/i);
  const google = page.locator("#google-health");
  await expect(google.getByRole("heading", { name: "Google Health", exact: true })).toBeVisible();
  await expect(page.locator("#jr-daily-tracker")).toBeVisible();
  await expect(page).toHaveURL(/googleHealth=cancelled#google-health$/);
  if (configured) await expect(google.getByText(/Google authorization was cancelled|Google-এর অনুমতি বাতিল হয়েছে/)).toBeVisible();
  await expect(google.locator("#smartwatch")).toHaveCount(0);
  await expect(page.getByText(legacyName)).toHaveCount(0);
  const card = page.locator("#smartwatch");
  await expect(card).toHaveCount(enabled ? 1 : 0);
  if (enabled) {
    await expect(card.getByRole("heading", { name: cardName })).toBeVisible();
    await expect(card.getByRole("button", { name: cardName })).toBeVisible();
    await expect(card.getByText(/^(Not connected|সংযুক্ত নয়)$/)).toBeVisible();
    // Sibling directly after the Google card, with the same card treatment.
    expect(await page.evaluate(() => document.querySelector("#google-health")?.nextElementSibling?.id)).toBe("smartwatch");
    const [a, b] = await Promise.all([google, card].map(node => node.evaluate(el => {
      const style = getComputedStyle(el);
      return [style.borderRadius, style.borderTopWidth, style.paddingLeft].join(" ");
    })));
    expect(b).toBe(a);
  }
  expect(await page.evaluate(() => Reflect.get(window, "testWatchCalls"))).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath(`health-flag-${enabled ? "on" : "off"}.png`), fullPage: true });
});

test("the side rail shows a smartwatch entry only with the flag, and it opens the card by keyboard", async ({ page }) => {
  // The synthetic account has no pregnancy, so Today shows setup; History carries the same side rail.
  await page.goto("/app/jibonrekha?area=history");
  await english(page);
  const glimpse = page.getByRole("region", { name: "Smartwatch" });
  if (!enabled) { await expect(page.locator("[data-smartwatch-glimpse]")).toHaveCount(0); return; }
  const entry = glimpse.getByRole("button", { name: /Smartwatch/ });
  await expect(entry).toContainText("nothing saved");
  // Never claims a connection from the home page.
  await expect(glimpse.getByText(/Connected|সংযুক্ত/)).toHaveCount(0);
  await entry.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/area=wellbeing/);
  await expect(page.locator("#smartwatch")).toBeInViewport();
  await expect(page.locator("[data-smartwatch-glimpse]")).toHaveCount(0);
  expect(await page.evaluate(() => Reflect.get(window, "testWatchCalls"))).toEqual([]);
});

test("keeps the Health page behind the mother workspace guard", async ({ page, context }) => {
  await context.clearCookies();
  await page.goto(health);
  await expect(page).toHaveURL(/\/sign-in\?/);
  await expect(page.locator("#smartwatch")).toHaveCount(0);
});

for (const width of [320, 390, 768, 1440]) {
  test(`card and panel fit ${width}px and restore keyboard focus`, async ({ page }, testInfo) => {
    test.skip(!enabled, "Requires the watch flag");
    await page.setViewportSize({ width, height: 900 });
    await page.goto(health);
    if (width >= 768) await english(page);
    const card = page.locator("#smartwatch");
    expect(await card.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    await card.screenshot({ path: testInfo.outputPath(`card-${width}.png`) });
    const trigger = card.getByRole("button", { name: width >= 768 ? "Connect smartwatch" : "স্মার্টওয়াচ সংযোগ করুন" });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: cardName });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: cardName })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: searchName })).toBeFocused();
    expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    if (width === 320) {
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
      expect(await card.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    }
    if (width === 390 || width === 1440) {
      await dialog.screenshot({ path: testInfo.outputPath(`panel-${width}.png`) });
      const result = await new AxeBuilder({ page }).include("dialog[open]").analyze();
      expect(result.violations.map(item => ({ id: item.id, nodes: item.nodes.map(node => node.target) }))).toEqual([]);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
}

test("Bluetooth-off guidance, recheck, and an explicit cancel", async ({ page }, testInfo) => {
  test.skip(!enabled, "Requires the watch flag");
  await page.goto(health);
  await page.evaluate(() => { localStorage.setItem("test-watch-off", "true"); localStorage.setItem("test-watch-error", "User cancelled the requestDevice() chooser."); });
  await page.reload();
  await english(page);
  await page.locator("#smartwatch").getByRole("button", { name: "Connect smartwatch" }).click();
  const dialog = page.getByRole("dialog", { name: cardName });
  await expect(dialog.getByText("Turn on Bluetooth on your device")).toBeVisible();
  await dialog.screenshot({ path: testInfo.outputPath("panel-bluetooth-off.png") });
  await page.evaluate(() => localStorage.removeItem("test-watch-off"));
  await dialog.getByRole("button", { name: "I've turned it on" }).click();
  await expect(dialog.getByText("Turn on Bluetooth on your device")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Search for devices" }).click();
  await expect(dialog.getByRole("status")).toHaveText(/closed without choosing a watch/);
  await expect(dialog.getByRole("button", { name: "Search again" })).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(window, "testWatchCalls"))).toEqual([{ acceptAllDevices: true, optionalServices: [0x180d, 0x180f] }]);
});

test("ambiguous no-device result does not claim a cause", async ({ page }) => {
  test.skip(!enabled, "Requires the watch flag");
  await page.goto(health);
  await page.evaluate(() => localStorage.setItem("test-watch-error", " "));
  await page.reload();
  await english(page);
  await page.locator("#smartwatch").getByRole("button", { name: "Connect smartwatch" }).click();
  const dialog = page.getByRole("dialog", { name: cardName });
  await dialog.getByRole("button", { name: "Search for devices" }).click();
  await expect(dialog.getByRole("status")).toHaveText("No device selected or found. Make sure Bluetooth is on, keep the watch nearby and search again.");
});

test("a watch without the heart-rate service connects with limited data", async ({ page }) => {
  test.skip(!enabled, "Requires the watch flag");
  await page.goto(health);
  await page.evaluate(() => localStorage.setItem("test-watch-no-hr", "true"));
  await page.reload();
  await english(page);
  await page.locator("#smartwatch").getByRole("button", { name: "Connect smartwatch" }).click();
  const dialog = page.getByRole("dialog", { name: cardName });
  await dialog.getByRole("button", { name: "Search for devices" }).click();
  await expect(dialog.getByText("Connected · limited data")).toBeVisible();
  await expect(dialog.getByText("This watch does not offer the standard heart-rate service to browsers.").first()).toBeVisible();
  await expect(dialog.getByText(pulseText)).toHaveCount(0);
});

test("unsupported browser shows a specific next step and no chooser", async ({ page }) => {
  test.skip(!enabled, "Requires the watch flag");
  await page.goto(health);
  await page.evaluate(() => localStorage.setItem("test-watch-unsupported", "true"));
  await page.reload();
  await english(page);
  const card = page.locator("#smartwatch");
  await card.getByRole("button", { name: "Connect smartwatch" }).click();
  const dialog = page.getByRole("dialog", { name: cardName });
  await expect(dialog.getByText(/Use Chrome or Edge on Android, Windows, macOS or ChromeOS/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: searchName })).toHaveCount(0);
});

test("connect, live data, disconnect, reconnect and cleanup on navigation and account change", async ({ page, context }, testInfo) => {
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
  const card = page.locator("#smartwatch");
  const dialog = page.getByRole("dialog", { name: cardName });
  await card.getByRole("button", { name: cardName }).click();
  await dialog.getByRole("button", { name: searchName }).click();
  await expect(dialog.getByText(pulseText)).toBeVisible();
  await expect(dialog.getByText(/^(0%|০%)$/)).toBeVisible();
  await expect(dialog.getByRole("status")).toHaveText(/Connected with live pulse|সংযুক্ত, নাড়ির চলতি মান আসছে/);
  await dialog.screenshot({ path: testInfo.outputPath("panel-connected.png") });
  await page.keyboard.press("Escape");
  await expect(card.getByText(pulseText)).toBeVisible();
  await expect(card.getByText(/^(Connected|সংযুক্ত)$/)).toBeVisible();
  await expect(card.getByRole("button", { name: /Manage connection|সংযোগ পরিচালনা করুন/ })).toBeFocused();
  await card.screenshot({ path: testInfo.outputPath("card-connected.png") });

  await card.getByRole("button", { name: /^(Disconnect|সংযোগ বিচ্ছিন্ন করুন)$/ }).click();
  await expect(card.getByText(pulseText)).toHaveCount(0);
  await expect(card.getByText(/^(Not connected|সংযুক্ত নয়)$/)).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("test-watch-cleanup"))).toBe("disconnected");
  expect([requests, consoleLines, await page.evaluate(() => [Object.entries(localStorage), Object.entries(sessionStorage)])].flat(Infinity).join("\n"))
    .not.toMatch(/TEST_WATCH_PRIVATE_NAME|259 bpm|২৫৯ বিপিএম|"bpm"\s*:\s*259/);
  expect(mutations).toEqual([]);

  await card.getByRole("button", { name: cardName }).click();
  await dialog.getByRole("button", { name: /Reconnect|আবার সংযোগ করুন/ }).click();
  await expect(dialog.getByText(pulseText)).toBeVisible();
  expect(await page.evaluate(() => (Reflect.get(window, "testWatchCalls") as unknown[]).length)).toBe(1);
  await page.keyboard.press("Escape");

  await page.evaluate(() => sessionStorage.removeItem("test-watch-cleanup"));
  // Client-side unmount while connected.
  await page.locator('.jr-areas a[href="?area=care"]').evaluate(link => (link as HTMLAnchorElement).click());
  await expect(card).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("test-watch-cleanup"))).toBe("disconnected");
  await page.locator('.jr-areas a[href="?area=wellbeing"]').click();
  await expect(card.getByText(/^(Not connected|সংযুক্ত নয়)$/)).toBeVisible();
  await card.getByRole("button", { name: cardName }).click();
  await dialog.getByRole("button", { name: searchName }).click();
  await expect(dialog.getByText(pulseText)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.evaluate(() => sessionStorage.removeItem("test-watch-cleanup"));
  await signIn(context, 1);
  await page.reload();
  await expect(page.getByRole("link", { name: /Second synthetic watch tester/ })).toBeVisible();
  await expect(card.getByText(/^(Not connected|সংযুক্ত নয়)$/)).toBeVisible();
  await expect(card.getByText(pulseText)).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("test-watch-cleanup"))).toBe("disconnected");
});
