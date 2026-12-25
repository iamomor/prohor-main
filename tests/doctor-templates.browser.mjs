// Runs against a local Next server configured to use the fixture on port 54329.
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { chromium } from "playwright";
import { asMembershipUser, createMembershipDatabase } from "./database/membership-fixtures.mjs";

const origin = "http://127.0.0.1:3108";
const dir = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (dir) await mkdir(dir, { recursive: true });
const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const { db, ids } = await createMembershipDatabase({
  doctor: { role: "provider", enrolled: true }, other: { role: "provider" }, mother: {},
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
    if (pathname === "/rest/v1/rpc/prohor_membership" || pathname === "/rest/v1/rpc/prohor_doctor_templates") {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const args = JSON.parse(Buffer.concat(chunks));
      if (pathname.endsWith("prohor_doctor_templates")) return reply((await query(
        "select public.prohor_doctor_templates($1,$2,$3,$4,$5,$6) as data",
        [args.p_action, args.p_id ?? null, args.p_revision ?? null, args.p_title ?? null, args.p_category ?? null, args.p_content ?? null],
      ))[0].data);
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

async function open(name, { width = 1440, language = "en", href = "/provider/templates" } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: "reduce" });
  await context.addCookies([cookie(name), { name: "prohor-language", value: language, url: origin }]);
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
    style: ".pro-shell-header, nextjs-portal, .prohor-voice-fab, .prohor-voice-skip, .voice-bottom-bar {opacity:0!important}",
    timeout: 60000,
  });
}
async function axe(page, selector) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(selector => window.axe.run(selector, {
    runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
  }).then(result => result.violations.map(item => [item.id, item.nodes.map(node => node.target)])), selector);
}

const selector = 'section[aria-labelledby="doctor-template-library"]';
try {
  const { page, context } = await open("doctor");
  const library = page.locator(selector);
  await visible(library.getByText(/Doctor Free preview/));
  assert.equal(await library.getByRole("button", { name: "Create template" }).count(), 0);
  await snap(library, "doctor-free-preview");
  const endpoint = origin + "/api/doctor-templates";
  const api = (session, owner, action, originHeader = origin) => session.request.post(endpoint, {
    headers: { Origin: originHeader, "X-Prohor-Account": ids[owner] }, data: action,
  });
  const sample = { action: "create", id: randomUUID(), title: "Sample", category: "other", content: "Please call the clinic." };
  assert.equal((await api(context, "doctor", sample)).status(), 403);
  assert.equal((await api(context, "doctor", sample, "https://elsewhere.invalid")).status(), 403);

  await library.getByRole("link", { name: "Manage Doctor Pro preview" }).click();
  const account = page.getByRole("region", { name: "Doctor membership" });
  await visible(account.getByText("Doctor Free", { exact: true }));
  await account.getByRole("button", { name: "Activate no-charge demo" }).click();
  await visible(account.getByText("Demo active", { exact: true }));
  await snap(account, "doctor-pro-active");
  await account.getByRole("link", { name: "Open administrative templates" }).click();
  await visible(library.getByText("You have no saved templates yet."));
  await snap(library, "library-empty");

  const before = await (await context.request.get(origin + "/api/membership?audience=doctor")).json();
  const notices = new Set();
  page.on("request", request => {
    if (request.method() === "POST" && /\/api\/(care-requests|consents)/.test(request.url())) notices.add(request.url());
  });
  await library.getByRole("button", { name: "Create template" }).press("Enter");
  const title = library.getByRole("textbox", { name: "Template title" });
  const input = library.getByRole("textbox", { name: "Template text" });
  const category = library.getByRole("combobox", { name: "Administrative category" });
  const save = library.getByRole("button", { name: "Save template" });
  await page.waitForFunction(() => document.activeElement?.tagName === "INPUT" && document.activeElement.required);
  await title.fill("Clinic hours");
  await category.selectOption("availability");
  const content = "Please call the clinic for opening hours and appointment arrangements.";
  await input.fill(content);
  await snap(library.locator("form"), "template-create");
  await save.press("Enter");
  await visible(library.getByText("Template saved.", { exact: true }));
  const row = library.getByRole("listitem").filter({ hasText: "Clinic hours" });
  await row.locator("summary").press("Enter");
  await visible(row.getByText(content, { exact: true }).first());
  const markup = "<script>window.templateExecuted=true</script>";
  const markupSave = await api(context, "doctor", { ...sample, id: randomUUID(), title: "Plain text check", content: markup });
  assert.equal(markupSave.status(), 200);
  const { row: markupRow } = await markupSave.json();
  await library.getByRole("button", { name: "Refresh library" }).click();
  const markupEntry = library.getByRole("listitem").filter({ hasText: "Plain text check" });
  await markupEntry.locator("summary").click();
  await visible(markupEntry.getByText(markup, { exact: true }).first());
  assert.equal(await page.evaluate(() => window.templateExecuted), undefined);
  assert.equal((await api(context, "doctor", { action: "delete", id: markupRow.id, revision: markupRow.revision })).status(), 200);
  await library.getByRole("button", { name: "Refresh library" }).click();
  await markupEntry.waitFor({ state: "hidden" });
  await snap(library, "library-saved");
  await row.getByRole("button", { name: "Edit template" }).press("Enter");
  await title.fill("Clinic availability");
  await snap(library.locator("form"), "template-edit");
  await save.press("Enter");
  const updated = library.getByRole("listitem").filter({ hasText: "Clinic availability" });
  await visible(updated);
  await library.getByRole("searchbox", { name: "Search templates" }).fill("no matches expected");
  await visible(library.getByText("No templates match your search."));
  await library.getByRole("searchbox", { name: "Search templates" }).fill("availability");
  await library.getByRole("combobox", { name: "Filter by category" }).selectOption("appointment");
  await visible(library.getByText("No templates match your search."));
  await library.getByRole("combobox", { name: "Filter by category" }).selectOption("availability");
  await visible(updated);
  await snap(library, "library-filtered");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await updated.getByRole("button", { name: "Copy template" }).press("Enter");
  await visible(library.getByText("Template copied."));
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), content);
  await snap(library, "template-copied");
  await page.evaluate(() => Object.defineProperty(navigator.clipboard, "writeText", {
    configurable: true, value: async () => { throw new Error("Fixture clipboard unavailable"); },
  }));
  await updated.getByRole("button", { name: "Copy template" }).press("Enter");
  const fallback = page.getByRole("dialog", { name: "Copy the text manually" });
  await visible(fallback);
  assert.equal(await fallback.getByRole("textbox").inputValue(), content);
  await page.keyboard.press("Escape");
  await fallback.waitFor({ state: "hidden" });
  await page.evaluate(() => { delete navigator.clipboard.writeText; });

  await updated.getByRole("button", { name: "Duplicate" }).press("Enter");
  await title.fill("Opening hours duplicate");
  await save.press("Enter");
  const duplicate = library.getByRole("listitem").filter({ hasText: "Opening hours duplicate" });
  await library.getByRole("searchbox", { name: "Search templates" }).fill("");
  await duplicate.getByRole("button", { name: "Delete template" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this template?" });
  await visible(dialog);
  await snap(dialog, "template-delete");
  assert.deepEqual(await axe(page, "dialog[open]"), []);
  await dialog.getByRole("button", { name: "Confirm deletion" }).press("Enter");
  await visible(library.getByText("Template deleted."));
  assert.equal(await duplicate.count(), 0);

  const after = await (await context.request.get(origin + "/api/membership?audience=doctor")).json();
  assert.equal(after.membership.expiresAt, before.membership.expiresAt);
  assert.equal(notices.size, 0);
  const other = await open("other");
  const otherLibrary = other.page.locator(selector);
  await visible(otherLibrary.getByText("You have no saved templates yet."));
  const [{ id }] = (await db.query("select id from public.doctor_templates where owner_id=$1", [ids.doctor])).rows;
  assert.equal((await api(other.context, "other", { action: "delete", id, revision: 2 })).status(), 404);
  assert.equal((await api(other.context, "doctor", { action: "delete", id, revision: 2 })).status(), 409);
  await other.context.close();
  const mother = await open("mother", { href: "/app/account" });
  assert.equal((await mother.context.request.get(endpoint, { headers: { "X-Prohor-Account": ids.mother } })).status(), 403);
  await mother.page.goto(origin + "/provider/templates", { waitUntil: "domcontentloaded" });
  await mother.page.waitForURL(/\/account\?notice=provider/, { waitUntil: "domcontentloaded" });
  assert.equal(await mother.page.locator(selector).count(), 0);
  await snap(mother.page.locator("main"), "unauthorized-account");
  await mother.context.close();

  const bn = await open("doctor", { width: 390, language: "bn" });
  const mobile = bn.page.locator(selector);
  await visible(mobile.locator("summary", { hasText: "Clinic availability" }));
  await snap(mobile, "library-mobile-bn");
  for (const width of [320,375,390,768,1024,1280,1440]) {
    await bn.page.setViewportSize({width,height:1000});
    assert.ok(await mobile.evaluate(el => el.scrollWidth <= el.clientWidth + 1), `Overflow at ${width}`);
  }
  for (const theme of ["quiet-garden","original-rose","morning-mist"]) {
    for (const contrast of ["standard","more"]) {
      await bn.page.evaluate(([theme,contrast]) => {
        document.documentElement.dataset.theme = theme;
        document.documentElement.dataset.contrast = contrast;
      }, [theme,contrast]);
      assert.deepEqual(await axe(bn.page, selector), [], `${theme}/${contrast}`);
    }
  }
  await snap(mobile, "morning-mist-high-contrast");
  await bn.context.close();

  await db.query(`update public.account_demo_memberships set starts_at=now()-interval '25 hours',
    expires_at=now()-interval '1 hour' where user_id=$1`, [ids.doctor]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await visible(library.getByText(/Your Doctor Pro demo has ended/));
  assert.equal(await updated.getByRole("button", { name: "Copy template" }).count(), 0);
  assert.equal((await api(context, "doctor", { action: "copy", id, revision: 2 })).status(), 403);
  await updated.locator("summary").click();
  await visible(updated.getByText(content, { exact: true }).first());
  const [download] = await Promise.all([page.waitForEvent("download"), updated.getByRole("button", { name: "Download text" }).click()]);
  assert.equal(download.suggestedFilename(), "prohor-template.txt");
  assert.equal(await download.failure(), null);
  await snap(library, "library-expired");
  await updated.getByRole("button", { name: "Delete template" }).click();
  await dialog.getByRole("button", { name: "Confirm deletion" }).click();
  await visible(library.getByText("Template deleted."));
  await context.addCookies([cookie("other")]);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await visible(library.getByText(/Your account changed/));
  assert.equal(await library.getByRole("searchbox").count(), 0);
  await context.close();

  const extension = await mkdtemp(path.join(tmpdir(), "prohor-templates-zoom-"));
  try {
    await writeFile(path.join(extension, "manifest.json"), JSON.stringify({
      manifest_version: 3, name: "Template zoom check", version: "1.0", permissions: ["tabs"], background: { service_worker: "background.js" },
    }));
    await writeFile(path.join(extension, "background.js"), "chrome.runtime.onInstalled.addListener(() => {});");
    const zoomed = await chromium.launchPersistentContext("", {
      channel: "chromium", viewport: null,
      args: ["--window-size=1280,900", `--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    try {
      await zoomed.addCookies([cookie("doctor"), { name: "prohor-language", value: "en", url: origin }]);
      const worker = zoomed.serviceWorkers()[0] ?? await zoomed.waitForEvent("serviceworker");
      const tab = zoomed.pages()[0];
      await tab.goto(origin + "/provider/templates", { waitUntil: "domcontentloaded" });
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
  console.log("PASS Doctor Pro template lifecycle, session isolation, expiry, six scoped axe combinations and real Chromium zoom");
} finally {
  await browser.close();
  fixture.closeAllConnections();
  await new Promise(resolve => fixture.close(resolve));
  await db.close();
}
