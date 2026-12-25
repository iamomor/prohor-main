// Runs against a local Next server configured to use the fixture on port 54329.
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, writeFile, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { chromium } from "playwright";
import { asMembershipUser, createMembershipDatabase } from "./database/membership-fixtures.mjs";

const origin = "http://127.0.0.1:3105";
const dir = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (dir) await mkdir(dir, { recursive: true });
const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const { db, ids } = await createMembershipDatabase({
  doctor: { role: "provider", enrolled: true }, mother: { enrolled: true },
}, "20261225063000_doctor_templates.sql");

const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const tokens = new Map();
function cookie(name) {
  const expires_at = Math.floor(Date.now() / 1000) + 3600;
  const token = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: ids[name], exp: expires_at, session_id: randomUUID() })}`;
  const access_token = `${token}.${createHmac("sha256", "loopback-membership-fixture").update(token).digest("base64url")}`;
  tokens.set(access_token, name);
  return { name: "sb-127-auth-token", value: `base64-${encode({ access_token, expires_at, refresh_token: "fixture" })}`, url: origin, httpOnly: true };
}

const fixture = createServer(async (request, response) => {
  const reply = (value, code = 200) => response.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(value));
  const { pathname } = new URL(request.url, origin);
  const name = tokens.get(request.headers.authorization?.replace(/^Bearer /, ""));
  if (!name) return reply({ message: "No fixture session" }, 401);
  const id = ids[name];
  const query = (sql, params = []) => asMembershipUser(db, id, async tx => (await tx.query(sql, params)).rows);
  try {
    if (pathname === "/auth/v1/user") return reply({
      id, email: `${name}@example.invalid`, email_confirmed_at: "2026-12-01T00:00:00Z", aud: "authenticated",
    });
    if (pathname === "/rest/v1/profiles") return reply(await query("select user_id, display_name, role from public.profiles where user_id=$1", [id]));
    if (pathname === "/rest/v1/rpc/prohor_account_access") return reply((await query("select public.prohor_account_access() as data"))[0].data);
    if (pathname === "/rest/v1/rpc/prohor_membership") {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const args = JSON.parse(Buffer.concat(chunks));
      return reply((await query("select public.prohor_membership($1,$2,$3,$4) as data",
        [args.p_audience,args.p_operation,args.p_plan ?? null,args.p_confirmed ?? false]))[0].data);
    }
    return reply([]);
  } catch (error) {
    return reply({ code: error.code ?? "unavailable" }, error.code === "42501" ? 403 : 400);
  }
});

await new Promise((resolve, reject) => {
  fixture.once("error", reject);
  fixture.listen(54329, "127.0.0.1", resolve);
});
const browser = await chromium.launch();

async function open(name, { width = 1440, language = "en", href = "/gift-of-care" } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: "reduce" });
  await context.addCookies([...(name ? [cookie(name)] : []), { name: "prohor-language", value: language, url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(45000);
  await page.addInitScript(language => localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ language })), language);
  await page.goto(origin + href, { waitUntil: "domcontentloaded", timeout: 180000 });
  return { page, context };
}
async function visible(locator) { await locator.waitFor({ state: "visible" }); }
async function snap(locator, name) {
  if (!dir) return;
  await locator.page().evaluate(() => Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 1500))]));
  await locator.scrollIntoViewIfNeeded();
  await locator.screenshot({
    path: path.join(dir, `${name}.png`),
    caret: "initial",
    style: ".auth-header, .pro-shell-header, nextjs-portal, .prohor-voice-fab, .prohor-voice-skip, .voice-bottom-bar {opacity:0!important}",
    timeout: 60000,
  });
}
async function axe(page, selector) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(selector => window.axe.run(selector, {
    runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
  }).then(result => result.violations.map(item => [item.id, item.nodes.map(node => node.target)])), selector);
}

const disclaimer = "Illustrative gift proposal. Not purchased, funded or redeemable.";
const selector = 'section[aria-labelledby="gift-setup"]';
const membershipUrl = audience => origin + `/api/membership?audience=${audience}`;

try {
  const { page, context } = await open(null, { href: "/#plans" });
  const plans = page.locator("#plans");
  assert.equal(await plans.count(), 1);
  assert.deepEqual(await plans.evaluate(el => [el.previousElementSibling.id, el.nextElementSibling.getAttribute("aria-labelledby")]),
    ["responsible-ai", "team-title"]);
  const entry = plans.locator("#gift-of-care-entry");
  await snap(entry, "pricing-gift-entry");
  await entry.getByRole("link", { name: "Explore Gift of Care" }).press("Enter");
  await page.waitForURL("**/gift-of-care", { waitUntil: "domcontentloaded" });
  const planner = page.locator(selector);
  const plan = planner.getByRole("combobox", { name: "Proposed membership" });
  const packageInfo = page.locator('section[aria-labelledby="gift-package"]');
  await visible(page.getByRole("heading", { name: "Gift of Care" }));
  assert.deepEqual(await plan.locator("option").allTextContents(), ["Mother Plus", "Care Pass", "Motherhood Pass"]);
  assert.equal(await plan.inputValue(), "mother_plus");
  const blocked = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (/\/api\/(membership|doctor-invitations|care-|consents|jibonrekha|reports|poth|payment|gift)/.test(request.url()) ||
      (url.origin === origin && url.pathname !== "/__nextjs_original-stack-frames" && !["GET", "HEAD"].includes(request.method())) ||
      /Synthetic Recipient|Synthetic Sponsor|Thinking of you/.test(request.postData() ?? "")) blocked.push(request.url());
  });
  await snap(page.locator("main > div"), "public-planner");
  await snap(packageInfo, "mother-plus-package");
  for (const [id, cost, duration, savings] of [
    ["care_pass", "BDT 799", "6 months", "BDT 95"],
    ["motherhood_pass", "BDT 1,499", "12 months", "BDT 289"],
  ]) {
    await plan.selectOption(id);
    await visible(packageInfo.getByText(cost, { exact: true }));
    await visible(packageInfo.getByText(duration, { exact: true }));
    await visible(packageInfo.getByText(savings, { exact: false }));
    await snap(packageInfo, id);
  }
  const recipient = planner.getByRole("textbox", { name: "Recipient display name" });
  const sponsor = planner.getByRole("textbox", { name: "Sponsor display name" });
  const message = planner.getByRole("textbox", { name: "Personal message" });
  const relation = planner.getByRole("combobox", { name: "Your relationship" });
  const create = planner.getByRole("button", { name: "Create gift proposal" });
  assert.equal(await recipient.getAttribute("maxlength"), "60");
  assert.equal(await sponsor.getAttribute("maxlength"), "60");
  assert.equal(await message.getAttribute("maxlength"), "240");
  await recipient.fill("Synthetic Recipient");
  await sponsor.fill("Synthetic Sponsor");
  await relation.selectOption("family");
  await message.fill("Thinking of you and wishing you well.");
  await create.press("Enter");
  const preview = page.getByRole("dialog", { name: "Gift of Care", exact: true });
  await visible(preview.getByText(disclaimer, { exact: true }));
  for (const text of ["Synthetic Recipient", "Synthetic Sponsor", "Family member", "BDT 1,499", "12 months"])
    await visible(preview.getByText(text, { exact: true }));
  await snap(preview, "personalized-proposal");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await preview.getByRole("button", { name: "Copy proposal" }).press("Enter");
  await visible(preview.getByText("Proposal copied.", { exact: true }));
  const copied = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
  for (const text of [disclaimer, "Synthetic Recipient", "Synthetic Sponsor", "Family member", "Motherhood Pass", "12 months", "BDT 1,499", "Thinking of you"])
    assert.ok(copied.includes(text), text);
  await snap(preview, "copy-feedback");
  const [download] = await Promise.all([page.waitForEvent("download"), preview.getByRole("button", { name: "Download proposal" }).press("Enter")]);
  assert.equal(download.suggestedFilename(), "prohor-gift-of-care-proposal.txt");
  assert.equal(await readFile(await download.path(), "utf8"), copied);
  await visible(preview.getByText("Proposal download started.", { exact: true }));
  await snap(preview, "download-feedback");
  await page.evaluate(() => Object.defineProperty(navigator.clipboard, "writeText", {
    configurable: true, value: async () => { throw new Error("Fixture clipboard unavailable"); },
  }));
  await preview.getByRole("button", { name: "Copy proposal" }).click();
  assert.equal(await preview.getByRole("textbox", { name: "Proposal text" }).inputValue(), copied);
  await preview.getByRole("button", { name: "Edit proposal" }).press("Enter");
  await preview.waitFor({ state: "hidden" });
  assert.equal(await recipient.inputValue(), "Synthetic Recipient");
  const literal = "<strong>Example text</strong>";
  await message.fill(literal);
  await create.press("Enter");
  await visible(preview.getByText(literal, { exact: true }));
  assert.equal(await preview.locator("strong").filter({ hasText: "Example text" }).count(), 0);
  await page.keyboard.press("Escape");
  await preview.waitFor({ state: "hidden" });
  assert.equal(await create.evaluate(element => document.activeElement === element), true);
  assert.equal(page.url(), origin + "/gift-of-care");
  assert.equal(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]).includes("Synthetic Recipient")), false);
  assert.deepEqual(blocked, []);
  await planner.getByRole("button", { name: "Reset planner" }).press("Enter");
  assert.equal(await recipient.inputValue(), "");
  assert.equal(await plan.inputValue(), "mother_plus");
  await recipient.fill("Synthetic transient name");
  await page.reload({ waitUntil: "domcontentloaded" });
  await visible(create);
  assert.equal(await recipient.inputValue(), "");
  await context.close();

  for (const [account, audience, planId] of [
    ["mother", "mother", "mother_plus"], ["doctor", "doctor", "doctor_pro"]
  ]) {
    await asMembershipUser(db, ids[account], tx => tx.query("select public.prohor_membership($1,'activate',$2,true)", [audience,planId]));
    const view = await open(account, { href: account === "mother" ? "/app/account#membership" : "/account#membership" });
    const before = (await (await view.context.request.get(membershipUrl(audience))).json()).membership;
    const link = view.page.locator("#membership").locator("..").getByRole("link", { name: "Explore Gift of Care" });
    await visible(link);
    if (account === "mother") await snap(link, "membership-gift-entry");
    await link.click();
    await view.page.waitForURL("**/gift-of-care", { waitUntil: "domcontentloaded" });
    await view.page.getByRole("combobox", { name: "Proposed membership" }).selectOption("care_pass");
    await view.page.getByRole("button", { name: "Create gift proposal" }).press("Enter");
    await visible(view.page.getByRole("dialog").getByText(disclaimer, { exact: true }));
    const after = (await (await view.context.request.get(membershipUrl(audience))).json()).membership;
    assert.equal(after.planId, before.planId);
    assert.equal(after.expiresAt, before.expiresAt);
    if (account === "doctor") assert.equal((await view.context.request.get(membershipUrl("mother"))).status(), 403);
    await view.context.close();
  }

  const bn = await open(null, { width: 390, language: "bn" });
  await visible(bn.page.getByRole("heading", { name: "যত্নের উপহার" }));
  await bn.page.getByRole("combobox", { name: "প্রস্তাবিত সদস্যপদ" }).selectOption("motherhood_pass");
  await visible(bn.page.getByText("১,৪৯৯ টাকা", { exact: true }));
  await snap(bn.page.locator("main > div"), "bangla-mobile-planner");
  for (const width of [320,375,390,768,1024,1280,1440]) {
    await bn.page.setViewportSize({ width, height: 1000 });
    assert.ok(await bn.page.locator("main > div").evaluate(el => el.scrollWidth <= el.clientWidth + 1), `overflow at ${width}px`);
  }
  for (const theme of ["quiet-garden","original-rose","morning-mist"]) {
    for (const contrast of ["standard","more"]) {
      await bn.page.evaluate(([theme, contrast]) => {
        document.documentElement.dataset.theme = theme;
        document.documentElement.dataset.contrast = contrast;
      }, [theme, contrast]);
      assert.deepEqual(await axe(bn.page, "main"), [], `${theme}/${contrast}`);
    }
  }
  await snap(bn.page.locator("main > div"), "morning-mist-high-contrast");
  await bn.page.setViewportSize({ width: 320, height: 1000 });
  await bn.page.getByRole("textbox", {name: "প্রাপকের নাম"}).fill("ক".repeat(60));
  await bn.page.getByRole("textbox", {name: "ব্যক্তিগত বার্তা"}).fill("ক".repeat(240));
  await bn.page.getByRole("button", {name: "উপহারের প্রস্তাব তৈরি করুন"}).press("Enter");
  const bnPreview = bn.page.getByRole("dialog");
  await visible(bnPreview);
  assert.ok(await bnPreview.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  assert.deepEqual(await axe(bn.page, "dialog[open]"), []);
  await bn.context.close();

  const extension = await mkdtemp(path.join(tmpdir(), "prohor-gift-zoom-"));
  try {
    await writeFile(path.join(extension, "manifest.json"), JSON.stringify({
      manifest_version: 3, name: "Gift planner zoom check", version: "1.0", permissions: ["tabs"], background: { service_worker: "background.js" },
    }));
    await writeFile(path.join(extension, "background.js"), "chrome.runtime.onInstalled.addListener(() => {});");
    const zoomed = await chromium.launchPersistentContext("", {
      channel: "chromium", viewport: null,
      args: ["--window-size=1280,900", `--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    try {
      const worker = zoomed.serviceWorkers()[0] ?? await zoomed.waitForEvent("serviceworker");
      const tab = zoomed.pages()[0];
      await tab.goto(origin + "/gift-of-care", { waitUntil: "domcontentloaded" });
      const scale = await tab.evaluate(() => devicePixelRatio);
      const zoom = await worker.evaluate(async url => {
        const [tab] = await chrome.tabs.query({ url: url + "/*" });
        await chrome.tabs.setZoom(tab.id, 2);
        return chrome.tabs.getZoom(tab.id);
      }, origin);
      assert.equal(zoom, 2);
      await tab.waitForFunction(scale => devicePixelRatio >= scale * 1.9, scale);
      assert.ok(await tab.locator(selector).evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    } finally { await zoomed.close(); }
  } finally { await rm(extension, { recursive: true, force: true }); }

  console.log("PASS Gift of Care public and account flow, copy, manual fallback, download, privacy, six scoped axe combinations and real Chromium zoom");
} finally {
  await browser.close();
  fixture.closeAllConnections();
  await new Promise(resolve => fixture.close(resolve));
  await db.close();
}
