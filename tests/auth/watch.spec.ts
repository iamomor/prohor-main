import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import type { ManualEntry } from "../../src/features/jibonrekha/daily-view";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext } from "@playwright/test";

const accounts = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
const enabled = process.env.NEXT_PUBLIC_JIBONREKHA_WATCH_TEST !== "false";
const phoneEnabled = process.env.PROHOR_WATCH_TEST_PHONE === "true";
const configured = process.env.PROHOR_WATCH_TEST_GOOGLE === "true";
const health = "/app/jibonrekha?area=wellbeing&googleHealth=cancelled#google-health";
const cardName = /^(Connect smartwatch|স্মার্টওয়াচ সংযোগ করুন)$/;
const watchShortcut = /^(Bluetooth smartwatch|ব্লুটুথ স্মার্টওয়াচ)$/;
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
    fixture.listen(Number(process.env.PROHOR_WATCH_FIXTURE_PORT ?? "54327"), "127.0.0.1", resolve);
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
    const activation: boolean[] = [];
    let finishRequest: (() => void) | undefined;
    const bluetooth = Object.assign(new EventTarget(), {
      requestDevice(options: unknown) {
        calls.push(options);
        activation.push(navigator.userActivation?.isActive ?? false);
        if (mode("pending")) return new Promise(resolve => { finishRequest = () => resolve(device); });
        const error = mode("error");
        if (error) return Promise.reject(new DOMException(error, "NotFoundError"));
        return Promise.resolve(device);
      },
      async getAvailability() { return mode("off") !== "true"; },
    });
    Object.defineProperty(window, "testWatchCalls", { value: calls });
    Object.defineProperty(window, "testWatchActivation", { value: activation });
    Object.defineProperty(window, "finishWatchRequest", { value: () => finishRequest?.() });
    Object.defineProperty(navigator, "bluetooth", { value: bluetooth });
  });
});

test("Jibonrekha accessibility entry keeps its label visible in the themed header", async ({ page }) => {
  await page.goto("/app/jibonrekha");
  const entry = page.locator(".jr-shell-pills > [data-pro-access-entry]");
  await expect(entry).toBeVisible();
  await expect(entry).toContainText(/Accessibility|সহজে ব্যবহার/);

  const colors = await entry.evaluate((element) => {
    const expected = document.createElement("span");
    expected.style.color = "var(--pro-on-primary)";
    expected.style.backgroundColor = "var(--pro-primary)";
    document.body.append(expected);
    const expectedStyle = getComputedStyle(expected);
    const actualStyle = getComputedStyle(element);
    const result = {
      color: actualStyle.color,
      background: actualStyle.backgroundColor,
      expectedColor: expectedStyle.color,
      expectedBackground: expectedStyle.backgroundColor,
      minHeight: actualStyle.minHeight,
    };
    expected.remove();
    return result;
  });
  expect(colors.color).toBe(colors.expectedColor);
  expect(colors.background).toBe(colors.expectedBackground);
  expect(Number.parseFloat(colors.minHeight)).toBeGreaterThanOrEqual(44);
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
  // The daily tracker now lives in Health history; connections retain the source cards.
  await expect(page.locator("#jr-daily-tracker")).toHaveCount(0);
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
    // The watch has its own card even when the phone sync card is present.
    const siblings = await page.evaluate(() => document.querySelector("#google-health")?.parentElement === document.querySelector("#smartwatch")?.parentElement);
    expect(siblings).toBe(true);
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
  const glimpse = page.getByRole("region", { name: "Connected Health" });
  if (!enabled) { await expect(page.locator("[data-smartwatch-glimpse]")).toHaveCount(0); return; }
  const entry = glimpse.getByRole("button", { name: /Bluetooth smartwatch/ });
  await expect(entry).toContainText("For compatible watches");
  await expect(glimpse.getByRole("button", { name: "Sync from Android" })).toHaveCount(phoneEnabled ? 1 : 0);
  // Never claims a connection from the home page.
  await expect(glimpse.getByText(/Connected|সংযুক্ত/)).toHaveCount(0);
  await entry.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/area=wellbeing/);
  await expect(page.locator("#smartwatch")).toBeInViewport();
  await expect(page.locator("[data-smartwatch-glimpse]")).toHaveCount(0);
  expect(await page.evaluate(() => Reflect.get(window, "testWatchCalls"))).toEqual([]);
});

test("Health exposes a Bluetooth shortcut without opening management or starting a scan", async ({ page }) => {
  await page.goto("/app/jibonrekha?area=wellbeing");
  const shortcut = page.getByRole("button", { name: watchShortcut });
  await expect(shortcut).toHaveCount(enabled ? 1 : 0);
  await expect(page.getByRole("button", { name: /Manage connections|সংযোগ পরিচালনা/ })).toHaveCount(phoneEnabled ? 1 : 0);
  if (!enabled) return;

  const card = page.locator("#smartwatch");
  await expect(card).toBeHidden();
  await shortcut.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/area=wellbeing#smartwatch$/);
  await expect(card.getByRole("heading", { name: cardName })).toBeFocused();
  await expect(card.getByRole("button", { name: cardName })).toBeVisible();
  await page.locator("summary").filter({ hasText: /Connected Health and privacy|সংযুক্ত স্বাস্থ্য ও গোপনীয়তা/ }).click();
  await expect(card).toBeHidden();
  await shortcut.focus();
  await page.keyboard.press("Enter");
  await expect(card.getByRole("heading", { name: cardName })).toBeFocused();
  await page.reload();
  await expect(card.getByRole("button", { name: cardName })).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(window, "testWatchCalls"))).toEqual([]);
});

test("visible health history reacts only to changed phone import metadata", async ({ page }) => {
  test.skip(!phoneEnabled, "Requires phone sync enabled");
  await page.clock.install();
  let stamp = "2026-12-21T05:00:00Z";
  let reads = 0;
  await page.route("**/api/jibonrekha/phone-sync", route =>
    route.fulfill({ json: { configured: true, connection: { state: "linked", lastSavedAt: stamp } } }));
  await page.route("**/api/jibonrekha/health-history?*", route => {
    reads++;
    const date = new URL(route.request().url()).searchParams.get("to")!;
    return route.fulfill({ json: { days: [{
      date, metric: "steps", alternatives: [],
      primary: [{ date, metric: "steps", source: "phone", value: stamp.includes("05:00") ? 100 : 200, synthetic: true }],
    }], today: date, unavailable: [], synthetic: true } });
  });
  await page.goto("/app/jibonrekha?area=wellbeing");
  await english(page);
  const history = page.locator("#maternal-health-history");
  await history.getByRole("button", { name: "3 days", exact: true }).press("Enter");
  const card = history.getByRole("button", { name: /^Steps/ });
  await expect(card.locator(".jr-history-reading")).toHaveText("100");
  const baseline = reads;
  await page.clock.runFor(21_000);
  await expect(card.locator(".jr-history-reading")).toHaveText("100");
  expect(reads).toBe(baseline);
  stamp = "2026-12-21T05:01:00Z";
  await page.clock.runFor(21_000);
  await expect(card.locator(".jr-history-reading")).toHaveText("200");
  await expect(history.getByRole("button", { name: "3 days", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(reads).toBe(baseline + 1);
});

test("prototype health views, keyboard navigation and reduced-motion pulse", async ({ page }, testInfo) => {
  test.skip(!enabled, "Requires the watch flag");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const date = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const dailyEntries: ManualEntry[] = [];
  let visualScenario = "pregnancy";
  const dailyWrites: {date:string;metric:string;value:number;correction?:boolean}[] = [];
  await page.route("**/api/jibonrekha/daily**", route => {
    if (route.request().method() !== "PUT") return route.fulfill({json:{entries:dailyEntries}});
    const body = route.request().postDataJSON();
    dailyWrites.push(body);
    const entry: ManualEntry = {local_date:body.date,metric:body.metric,value:body.value,revision:dailyWrites.length,updated_at:new Date().toISOString()};
    dailyEntries.push(entry);
    return route.fulfill({json:{entry}});
  });
  await page.route("**/api/jibonrekha", route => route.fulfill({ json: {
    pregnancies: [{ id: accounts[0], label: "Synthetic pregnancy", estimated_due_date: date(96), last_menstrual_period_date: null }],
    babies: [], corrections: [], conditions: [], visits: [],
    observations: [["weight", "62", "kg"], ["hemoglobin", "11.4", "g/dL"], ["glucose", "92", "mg/dL"],
      ["systolic_blood_pressure", "112", "mm[Hg]"], ["diastolic_blood_pressure", "72", "mm[Hg]"]].map(([kind, value, unit]) => ({
      id: kind, kind, value, unit, observed_at: date(-1), subject: "mother", pregnancy_id: accounts[0], source: "self_reported", verification: "unverified",
    })),
    symptomNotes: ["নমুনা নোট এক", "নমুনা নোট দুই", "নমুনা নোট তিন"].map((note, index) => ({
      id: String(index), note, occurred_at: date(-index), pregnancy_id: accounts[0],
    })),
  } }));
  await page.addInitScript(() => {
    const key = "prohor-access-preferences-v1";
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? "{}"), theme: "morning-mist" }));
  });
  await page.route("**/api/jibonrekha/health-history?*", route => {
    const day = new URL(route.request().url()).searchParams.get("to")!;
    if (visualScenario === "pre") return route.fulfill({json:{days:[],today:day,unavailable:[],synthetic:true}});
    return route.fulfill({ json: { days: Array.from({length: 7}, (_, index) => {
      const recorded = date(index - 6);
      return [["sleep", [390, 432, 348, 0, 414, 444, 366][index]], ["steps", [3200, 4100, 2800, 5200, 0, 4600, 3400][index]]]
        .filter(([, value]) => value !== 0).map(([metric, value]) => ({
          date: recorded, metric, alternatives: [], primary: [{ date: recorded, metric, value, source: "google", synthetic: true }],
        }));
    }).flat(), today: day, unavailable: [], synthetic: true } });
  });
  await page.goto("/app/jibonrekha?area=wellbeing");
  const subject = page.locator(".jr-health-subject").first();
  await expect(page.locator(".jr-watch-off")).toBeVisible();
  await expect(page.locator(".jr-watch-live [data-watch-pulse]")).toHaveCount(0);
  await expect(page.locator(".jr-health-sources button").first()).toHaveAttribute("data-connected","false");
  await expect(page.locator(".jr-health-sources button").last()).toHaveAttribute("data-connected","true");
  const views = page.locator(".jr-health-switch");
  const trends = page.locator("#maternal-health-history");
  if (process.env.PROHOR_HEALTH_VISUAL_ONLY === "true") {
    const source = process.env.PROHOR_HEALTH_PROTOTYPE_PATH;
    if (!source) throw new Error("Set PROHOR_HEALTH_PROTOTYPE_PATH to the supplied HTML.");
    const html = await readFile(source, "utf8");
    const reference = await page.context().newPage();
    await reference.setViewportSize({ width: 1440, height: 1000 });
    await reference.route("**/__health-reference", route => route.fulfill({ contentType: "text/html; charset=utf-8", body: html }));
    await reference.goto("/__health-reference");
    await reference.locator("#pW").selectOption("off");
    await reference.locator("#pGh").selectOption("unset");
    await reference.addStyleTag({content: ".proto{display:none!important}"});
    const capture = async (target: typeof page, name: string) => {
      await target.evaluate(() => window.scrollTo(0,0));
      await target.screenshot({path:testInfo.outputPath(name + ".png"),fullPage:true,animations:"disabled"});
    };
    await expect(trends.locator(".jr-health-chart-card").first()).toBeVisible();
    await capture(page,"app-mother");
    await capture(reference,"reference-mother");
    for (const [name, target, selectors] of [["app", page, ["html", "main", ".jr-health-masthead", ".jr-health-masthead h1", ".jr-health-sources", ".jr-health-viewbar", ".jr-health-area", ".jr-history-dashboard", ".jr-health-chart-card", ".jr-health-journal", ".jr-health-notes", ".jr-health-note"]], ["reference", reference, ["html", "main", ".hhead", ".hhead h1", ".hsrc", ".hwho", ".jgrid", ".mcard", ".hlist"]]] as const) {
      const geometry = await target.evaluate(selectors => selectors.map(selector => { const el = document.querySelector(selector); if (!el) return {selector}; const r = el.getBoundingClientRect(), s = getComputedStyle(el); return {selector, x:r.x,y:r.y,w:r.width,h:r.height,font:s.fontSize,line:s.lineHeight,margin:s.margin,padding:s.padding,gap:s.gap,grid:s.gridTemplateColumns,display:s.display}; }), [...selectors]);
      await testInfo.attach(name + "-geometry",{body:JSON.stringify(geometry,null,2),contentType:"application/json"});
    }
    const noteWidth = await page.locator(".jr-health-notes").evaluate(el => el.getBoundingClientRect().width);
    expect(noteWidth).toBeCloseTo(await trends.evaluate(el => el.getBoundingClientRect().width),1);
    const frame = await page.locator("main").boundingBox();
    const referenceFrame = await reference.locator("main").boundingBox();
    expect(frame!.x).toBeCloseTo(referenceFrame!.x,1);
    expect(frame!.width).toBeCloseTo(referenceFrame!.width,1);
    expect(await subject.evaluate(el => getComputedStyle(el).backgroundColor)).toBe(await reference.locator(".hwho").evaluate(el => getComputedStyle(el).backgroundColor));
    await subject.getByRole("button").last().click();
    await reference.locator('[data-who="b"]').click();
    await capture(page,"app-baby");
    await capture(reference,"reference-baby");
    await views.getByRole("link").nth(1).click();
    await reference.locator('[data-hv="his"]').first().click();
    await expect(page.locator(".jr-day-history")).toBeVisible();
    await capture(page,"app-history");
    await capture(reference,"reference-history");
    await views.getByRole("link").last().click();
    await reference.locator('[data-hv="con"]').first().click();
    await expect(page.locator("#google-health")).toBeVisible();
    await capture(page,"app-connections");
    await capture(reference,"reference-connections");
    await subject.getByRole("button").first().click();
    await views.getByRole("link").first().click();
    await reference.locator('[data-who="m"]').click();
    await reference.locator('[data-hv="sum"]').first().click();
    await trends.locator(".jr-health-chart-card").first().getByRole("button", {name:/বিস্তারিত$/}).click();
    await reference.locator('[data-detail="sleep"]').first().click();
    await page.locator("dialog.jr-health-trend-dialog[open]").screenshot({path:testInfo.outputPath("app-detail.png"),animations:"disabled"});
    await reference.locator(".sheet").screenshot({path:testInfo.outputPath("reference-detail.png"),animations:"disabled"});
    await page.keyboard.press("Escape");
    await reference.locator(".sheet .x").click();
    for (const width of [768,375]) {
      await page.setViewportSize({width,height:1000});
      await reference.setViewportSize({width,height:1000});
      await page.evaluate(() => window.scrollTo(0,0));
      await reference.evaluate(() => window.scrollTo(0,0));
      await capture(page,`app-mother-${width}`);
      await capture(reference,`reference-mother-${width}`);
      expect(await page.locator(".jr-prototype").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    }
    await page.setViewportSize({width:1440,height:1000});
    await reference.setViewportSize({width:1440,height:1000});
    for (const scenario of ["pre","post"] as const) {
      visualScenario = scenario;
      await page.route("**/api/jibonrekha",route => route.fulfill({json:{
        pregnancies:[],babies:scenario === "post" ? [{id:accounts[0],label:"Synthetic baby",birth_date:date(-12),pregnancy_id:null}] : [],
        observations:[],corrections:[],conditions:[],visits:[],symptomNotes:[],
      }}));
      await page.goto("/app/jibonrekha?area=wellbeing");
      await reference.locator("#pScen").selectOption(scenario,{force:true});
      await reference.locator('[data-who="m"]').click();
      await reference.locator('[data-hv="sum"]').first().click();
      await expect(page.locator(".jr-health-viewbar")).toBeVisible();
      await capture(page,"app-mother-" + scenario);
      await capture(reference,"reference-mother-" + scenario);
      await page.locator(".jr-health-viewbar .jr-health-subject").getByRole("button").last().click();
      await reference.locator('[data-who="b"]').click();
      if (scenario === "post") {
        await expect(page.locator(".jr-health-baby .jr-baby-age")).toBeVisible();
        await expect(page.locator(".jr-health-baby > .jr-health-subject")).toHaveCount(0);
      }
      await capture(page,"app-baby-" + scenario);
      await capture(reference,"reference-baby-" + scenario);
    }
    await reference.close();
    return;
  }
  await page.locator(".jr-health-rail").getByRole("button", { name: /^ঘুম/ }).click();
  const dailyEditor = page.locator("dialog.jr-health-entry-dialog[open]");
  await expect(dailyEditor.locator(".jr-tracker-editor-only input[inputmode=decimal]")).toBeVisible();
  await dailyEditor.screenshot({path: testInfo.outputPath("manual-entry-dialog.png")});
  const earlierDate = date(-2);
  await dailyEditor.locator("input[type=date]").fill(earlierDate);
  await expect(dailyEditor.locator("input[type=date]")).toHaveValue(earlierDate);
  const sleepInput = dailyEditor.locator("input[inputmode=decimal]");
  await sleepInput.fill("99999");
  await expect(sleepInput).toHaveAttribute("aria-invalid", "true");
  await sleepInput.fill("7.5");
  await dailyEditor.getByRole("button",{name:"রাখুন",exact:true}).click();
  await expect.poll(() => dailyWrites.length).toBeGreaterThan(0);
  expect(dailyWrites.at(-1)).toMatchObject({date:earlierDate,metric:"sleep_minutes",value:450,correction:true});
  await expect(dailyEditor.locator(".jr-track-editor [role=status]")).toHaveText("সংরক্ষিত");
  await expect(page.locator(".jr-health-manual-log")).toHaveCount(0);
  await expect(dailyEditor.getByText("কখন লিখবেন ও দিনের জন্য বাদ দেওয়া", {exact:true})).toHaveCount(0);
  await page.keyboard.press("Escape");
  const guide = page.locator(".jr-health-guide");
  await guide.press("Enter");
  const guideDialog = page.getByRole("dialog", { name: "সপ্তাহভিত্তিক যত্নের পথ" });
  await expect(guideDialog).toBeVisible();
  const guideWeek = await guideDialog.getByRole("status").innerText();
  await guideDialog.getByRole("button", { name: "পরের সপ্তাহ", exact: true }).click();
  await expect(guideDialog.getByRole("status")).not.toHaveText(guideWeek);
  await page.keyboard.press("Escape");
  await expect(guide).toBeFocused();
  await expect(trends.locator(".jr-health-chart-card")).toHaveCount(2);
  const details = trends.locator(".jr-health-chart-card button").first();
  await details.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  const detailWidth = await page.locator("dialog[open]").evaluate(element => element.getBoundingClientRect().width);
  expect(detailWidth).toBeGreaterThanOrEqual(600);
  expect(detailWidth).toBeLessThanOrEqual(660);
  expect(await page.locator("dialog[open] .jr-health-detail").evaluate(element => element.getBoundingClientRect().width)).toBeGreaterThan(550);
  await page.locator("dialog[open]").screenshot({path: testInfo.outputPath("measurement-detail-dialog.png")});
  await page.keyboard.press("Escape");
  await expect(details).toBeFocused();
  await details.press("Enter");
  await page.locator("dialog.jr-health-trend-dialog[open]").getByRole("button", {name: "মাপ লিখুন", exact: true}).click();
  await expect(page.locator("dialog.jr-health-entry-dialog[open] .jr-tracker-editor-only")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trends.getByRole("button", {name: "সব ২২টি মাপ", exact: true})).toBeFocused();
  const filters = trends.getByRole("button", {name: /Dates and sources|সময় ও উৎস/});
  await filters.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  const filterDialog = page.getByRole("dialog");
  await filterDialog.getByRole("button", { name: "পছন্দের তারিখ", exact: true }).click();
  await expect(filterDialog.locator("input[type=date]")).toHaveCount(2);
  await expect(filterDialog.locator("input[type=date]").first()).toBeVisible();
  await filterDialog.getByRole("button", { name: "Google Health", exact: true }).click();
  await expect(filterDialog.getByRole("button", { name: "Google Health", exact: true })).toHaveAttribute("aria-pressed", "true");
  await filterDialog.getByRole("button", { name: "৭ দিন", exact: true }).click();
  await expect(filterDialog.locator("input[type=date]").first()).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(filters).toBeFocused();

  await subject.getByRole("button").last().press("Enter");
  await expect(page.locator(".jr-health-baby")).toBeVisible();
  await page.locator(".jr-health-baby .jr-health-subject button").last().press("Enter");
  await expect(page.locator(".jr-health-preview-list")).toBeVisible();
  await page.locator(".jr-health-baby").getByRole("button", {name: "শিশু জন্মেছে? জন্মতারিখ লিখুন", exact: true}).click();
  const babyEditor = page.locator("dialog.jr-health-entry-dialog[open]");
  await expect(babyEditor.locator("input[name=label]")).toBeVisible();
  await babyEditor.screenshot({path: testInfo.outputPath("baby-profile-dialog.png")});
  await expect(page.locator(".jr-health-viewbar")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.screenshot({ path: testInfo.outputPath("baby-overview.png"), fullPage: true });

  await views.getByRole("link").nth(1).press("Enter");
  await expect(page.locator(".jr-day-history")).toBeVisible();
  await expect(page.locator(".jr-health-record-tabs [role=group]")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("history.png"), fullPage: true });

  await subject.getByRole("button").first().press("Enter");
  await views.getByRole("link").last().press("Enter");
  const card = page.locator("#smartwatch");
  await expect(card).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("connections.png"), fullPage: true });
  await card.getByRole("button", { name: cardName }).press("Enter");
  await page.getByRole("dialog").getByRole("button", { name: searchName }).press("Enter");
  await expect(page.getByRole("dialog").getByText(pulseText)).toBeVisible();
  await page.keyboard.press("Escape");
  await views.getByRole("link").first().press("Enter");
  const trace = page.locator(".jr-watch-trace path");
  await expect(page.locator(".jr-watch-live [data-watch-pulse]")).toHaveText(pulseText);
  await expect(page.locator(".jr-health-sources button").first()).toHaveAttribute("data-connected","true");
  await expect(trace).toHaveCSS("animation-duration", "3s");
  await trace.evaluate(path => {
    const beat = path.getAnimations()[0];
    beat.pause();
    beat.currentTime = 2750;
  });
  await page.screenshot({ path: testInfo.outputPath("mother-overview.png"), fullPage: true });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(trace).toHaveCSS("animation-name", "none");

  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 850 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 320, height: 850 });
  await page.screenshot({ path: testInfo.outputPath("mother-overview-320.png"), fullPage: true });
  const results = await new AxeBuilder({ page }).include(".jr-health-destination")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
});

test("prototype health rail keeps a twin’s entries and visits with the selected child", async ({ page }, testInfo) => {
  const day = new Date().toISOString().slice(0, 10);
  const babies = ["Twin A", "Twin B"].map((label, index) => ({
    id: accounts[index], label, birth_date: day, pregnancy_id: null,
  }));
  const posts: {record: {destination: {subject: string; babyId: string}}}[] = [];
  await page.route("**/api/jibonrekha", route => {
    if (route.request().method() === "POST") {
      posts.push(route.request().postDataJSON());
      return route.fulfill({ json: { saved: true, id: "synthetic" } });
    }
    return route.fulfill({ json: {
      babies, pregnancies: [{id: accounts[0], label: "Current synthetic pregnancy", estimated_due_date: new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)}],
      observations: babies.flatMap(baby => ([ ["weight","3.4","kg"], ["length","51","cm"], ["head_circumference","35","cm"] ] as const).map(([kind,value,unit]) => ({id:baby.id + kind,subject:"baby",baby_id:baby.id,kind,value,unit,observed_at:day + "T00:00:00+06:00",source:"self_reported",verification:"unverified"}))),
      corrections: [], conditions: [], symptomNotes: [],
      visits: babies.map(baby => ({ id: baby.id, subject: "baby", baby_id: baby.id, occurred_at: day, place_note: baby.label + " clinic" })),
    } });
  });
  await page.goto("/app/jibonrekha?area=wellbeing");
  await english(page);
  const rail = page.locator(".jr-health-rail");
  await expect(rail.getByRole("button", { name: /Blood pressure/ })).toBeVisible();
  await page.locator(".jr-health-viewbar").getByRole("button", { name: "Baby’s health" }).press("Enter");
  await page.locator(".jr-health-baby").getByRole("button", { name: "After birth", exact: true }).press("Enter");
  await page.getByRole("button", { name: "Twin B", exact: true }).press("Enter");
  await expect(rail.getByRole("button", { name: /Blood pressure/ })).toHaveCount(0);
  await rail.getByRole("button", { name: /Vaccination card/ }).press("Enter");
  await expect(page.locator(".jr-health-baby .jr-baby-tab[aria-current=page]")).toHaveText("Vaccines");
  await rail.getByRole("button", { name: /Feeding/ }).press("Enter");
  const form = page.locator("dialog.jr-health-entry-dialog[open] form.jr-baby-entry");
  await expect(form.getByRole("heading")).toContainText("Twin B");
  await form.locator("input[name=value]").fill("12");
  await form.getByRole("button", { name: "Save to baby's record" }).press("Enter");
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].record.destination).toEqual({ subject: "baby", babyId: babies[1].id });
  await page.screenshot({path: testInfo.outputPath("selected-baby.png"), fullPage: true});
  const babyArea = page.locator(".jr-health-baby");
  for (const [index, name] of ["Today","Growth","Vaccines","Milestones","Visits"].entries()) {
    await babyArea.locator(".jr-baby-tab").nth(index).click();
    await expect(babyArea.locator('.jr-baby-tab[aria-current="page"]')).toHaveCount(1);
    await babyArea.screenshot({path:testInfo.outputPath("baby-" + name.toLowerCase() + ".png"),animations:"disabled"});
    if (index === 1) await expect(babyArea.locator(".jr-health-growth-card")).toHaveCount(3);
    const action = ["", "Add a measurement", "Add a vaccine entry", "Add a milestone"][index];
    if (action) {
      await babyArea.getByRole("button",{name:action,exact:true}).click();
      const entry = page.locator("dialog.jr-health-entry-dialog[open]");
      await expect(entry).toBeVisible();
      await entry.screenshot({path:testInfo.outputPath("baby-" + name.toLowerCase() + "-entry.png"),animations:"disabled"});
      await page.keyboard.press("Escape");
      await expect(entry).toHaveCount(0);
    }
  }
  await page.locator(".jr-health-switch").getByRole("link", {name: "History"}).press("Enter");
  await page.locator(".jr-health-record-tabs button").nth(2).press("Enter");
  await expect(page.locator(".jr-history-visits")).toContainText("Twin B clinic");
  await expect(page.locator(".jr-history-visits")).not.toContainText("Twin A clinic");
  await rail.getByRole("button", {name: /Baby’s visit/}).click();
  const visitDialog = page.locator("dialog.jr-health-entry-dialog[open]");
  await expect(visitDialog).toBeVisible();
  await expect(visitDialog.locator("select").last()).toHaveValue(babies[1].id);
  await visitDialog.locator("input[name=place]").fill("Synthetic Twin B follow-up");
  await visitDialog.getByRole("button", {name: "ভিজিট সংরক্ষণ করুন", exact: true}).click();
  await expect.poll(() => posts.length).toBe(2);
  expect(posts[1]).toMatchObject({type: "visit", record: {subject: "baby", parentId: babies[1].id}});
  await expect(visitDialog).toHaveCount(0);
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

test("one real click starts a chooser; abandoning it prevents a late link and keeps retry explicit", async ({ page }) => {
  test.skip(!enabled, "Requires the watch flag");
  await page.setViewportSize({ width: 320, height: 850 });
  await page.goto(health);
  await english(page);
  const card = page.locator("#smartwatch");
  const opener = card.getByRole("button", { name: "Connect smartwatch" });
  await opener.click();
  const dialog = page.getByRole("dialog");
  await page.evaluate(() => localStorage.setItem("test-watch-pending", "true"));
  await page.clock.install();
  const search = dialog.getByRole("button", { name: "Search for devices" });
  await search.dblclick();
  expect(await page.evaluate(() => Reflect.get(window, "testWatchActivation"))).toEqual([true]);
  expect(await page.evaluate(() => Reflect.get(window, "testWatchCalls"))).toEqual([
    { acceptAllDevices: true, optionalServices: [0x180d, 0x180f] },
  ]);
  await page.clock.fastForward(15_000);
  await expect(dialog.getByRole("status")).toContainText("Still waiting for the browser");
  await expect(dialog.getByRole("button", { name: "Stop waiting" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  await opener.click();
  const retry = dialog.getByRole("button", { name: "Search again" });
  await expect(dialog.getByRole("status")).toContainText("An earlier device request may still be open");
  await retry.click();
  expect(await page.evaluate(() => Reflect.get(window, "testWatchCalls"))).toHaveLength(1);
  await page.evaluate(() => {
    localStorage.removeItem("test-watch-pending");
    Reflect.get(window, "finishWatchRequest")();
  });
  await expect(card.locator("[data-watch-status]")).toHaveText("Not connected");
  await retry.click();
  await expect(dialog.getByRole("status")).toHaveText("Connected with live pulse.");
  expect(await page.evaluate(() => Reflect.get(window, "testWatchCalls"))).toHaveLength(2);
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
  await expect(dialog.getByText("Pulse was unavailable in this connection.").first()).toBeVisible();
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
  await page.getByRole("button", { name: watchShortcut }).click();
  await expect(card.getByText(/^(Not connected|সংযুক্ত নয়)$/)).toBeVisible();
  await card.getByRole("button", { name: cardName }).click();
  await dialog.getByRole("button", { name: searchName }).click();
  await expect(dialog.getByText(pulseText)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.evaluate(() => sessionStorage.removeItem("test-watch-cleanup"));
  await signIn(context, 1);
  await page.reload();
  await expect(page.getByRole("link", { name: /Second synthetic watch tester/ }).first()).toBeVisible();
  await expect(card.getByText(/^(Not connected|সংযুক্ত নয়)$/)).toBeVisible();
  await expect(card.getByText(pulseText)).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("test-watch-cleanup"))).toBe("disconnected");
});

test("onboarding explains the screenshot date, preserves Back, and saves synthetic setup once", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T06:00:00Z"));
  let saves = 0;
  let pregnancy: Record<string, string | null> | undefined;
  await page.route("**/api/jibonrekha", async route => {
    if (route.request().method() === "POST") {
      const { record } = route.request().postDataJSON();
      saves += 1;
      pregnancy = {
        id: "33333333-3333-4333-8333-333333333333", label: record.label, status: "active",
        estimated_due_date: record.estimatedDueDate, last_menstrual_period_date: record.lastMenstrualPeriodDate,
      };
      return route.fulfill({ status: 201, json: { saved: true, id: pregnancy.id } });
    }
    return route.fulfill({ json: {
      pregnancies: pregnancy ? [pregnancy] : [], babies: [], observations: [], visits: [],
      conditions: [], symptomNotes: [], corrections: [],
    } });
  });

  await page.goto("/app/jibonrekha");
  await page.getByRole("button", { name: /আমি গর্ভবতী/ }).click();
  const date = page.locator(".jr-pregnancy-wizard input[type=date]");
  await date.fill("2027-12-24");
  await expect(date).toHaveAttribute("aria-invalid", "true");
  await expect(date).toHaveAccessibleDescription(/২৮০ দিনের মধ্যে/);
  await expect(page.getByRole("button", { name: /এগিয়ে যান/ })).toBeDisabled();
  await date.fill("2027-04-24");
  await page.getByRole("button", { name: /এগিয়ে যান/ }).click();
  await page.getByRole("button", { name: /^পেছনে$/ }).click();
  await expect(date).toHaveValue("2027-04-24");
  await page.getByText("শেষ মাসিকের তারিখ", { exact: true }).click();
  await date.fill("2026-12-19");
  await expect(date).toHaveAccessibleDescription(/শেষ মাসিকের প্রথম দিন/);
  await page.getByText("ঠিক জানি না", { exact: true }).click();
  await page.getByRole("button", { name: "৩ মাস" }).click();
  await page.getByRole("button", { name: /এগিয়ে যান/ }).click();

  const google = page.getByRole("button", { name: /হ্যাঁ, Google Health যুক্ত করুন/ });
  await google.click();
  if (configured) {
    await expect(page.getByRole("form", { name: /What should PROHOR read|প্রহর কোন তথ্য পড়বে/ })).toBeVisible();
  } else {
    await expect(page.getByText(/Google Health এখন যুক্ত করা যাচ্ছে না। ঘুম/)).toBeVisible();
  }
  const smartwatch = page.getByRole("button", { name: cardName });
  await expect(smartwatch).toHaveCount(enabled ? 1 : 0);
  if (enabled) {
    await smartwatch.evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
    await expect(page).toHaveURL(/area=wellbeing#smartwatch$/);
    await expect(page.locator("#smartwatch h2")).toBeFocused();
  } else {
    await page.getByRole("button", { name: /এখন না, নিজে লিখব/ }).click();
    const finish = page.getByRole("button", { name: /শুরু করুন/ });
    await finish.evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
    await expect(page).toHaveURL(/area=today$/);
  }
  await page.reload();
  await expect(page.locator(".jr-setup")).toHaveCount(0);
  expect(saves).toBe(1);
});

test("a Google navigation action reveals and focuses the actual Health card and supports Back", async ({ page }) => {
  await page.goto("/app/jibonrekha");
  await page.getByRole("button", { name: /এখন বলতে চাই না/ }).click();
  const rail = page.locator('section[aria-label="Google Health"]');
  await rail.getByRole("button").click();
  await expect(page).toHaveURL(/area=wellbeing#google-health$/);
  if (!configured) await expect(page.locator("#google-health")).toBeFocused();
  await page.goBack();
  await expect(rail.getByRole("button")).toBeVisible();
  await rail.getByRole("button").click();
  await expect(page).toHaveURL(/area=wellbeing#google-health$/);
});

test("configured setup opens Google with the selected scopes and resumes after cancellation", async ({ page }) => {
  test.skip(!configured, "Requires the configured Google fixture");
  const callback = "/app/jibonrekha?googleHealth=cancelled#google-health";
  let starts = 0;
  await page.route("**/api/google-health/connection", async route => {
    if (route.request().method() !== "POST") return route.fulfill({ json: { configured: true, connection: null } });
    starts += 1;
    expect(route.request().postDataJSON()).toEqual({ consent: true, categories: ["sleep", "activity"] });
    return route.fulfill({ json: { authorize: "https://accounts.google.com/o/oauth2/v2/auth?state=synthetic-review" } });
  });
  await page.route("https://accounts.google.com/o/oauth2/v2/auth?state=synthetic-review", route =>
    route.fulfill({ status: 302, headers: { location: new URL(callback, "http://127.0.0.1:3019").href } }));
  await page.goto("/app/jibonrekha");
  await page.getByRole("button", { name: /শিশু নেওয়ার কথা ভাবছি/ }).click();
  await page.getByRole("button", { name: /হ্যাঁ, Google Health যুক্ত করুন/ }).click();
  const consent = page.getByRole("form", { name: /What should PROHOR read|প্রহর কোন তথ্য পড়বে/ });
  await expect(consent).toBeFocused();
  await consent.getByRole("checkbox").check();
  await consent.getByRole("button", { name: /Connect Google Health|Google Health যুক্ত করুন/ }).click();
  await expect(page).toHaveURL(/googleHealth=cancelled#google-health$/);
  await expect(page.locator(".jr-setup")).toBeVisible();
  await expect(page.getByText(/Google authorization was cancelled|Google-এর অনুমতি বাতিল হয়েছে/)).toBeVisible();
  await page.getByRole("button", { name: /এগিয়ে যান/ }).click();
  await page.getByRole("button", { name: /শুরু করুন/ }).click();
  await expect(page).toHaveURL(/area=today$/);
  expect(starts).toBe(1);

  // Real callback handler rejects an invalid state before making a provider request.
  const expired = await page.request.get("/api/google-health/callback?state=invalid", { maxRedirects: 0 });
  expect(expired.status()).toBe(307);
  expect(expired.headers().location).toMatch(/googleHealth=expired#google-health$/);
});
