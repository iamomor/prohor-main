// Runs against a local Next server configured to use the fixture on port 54329.
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { chromium } from "playwright";
import { asMembershipUser, createMembershipDatabase } from "./database/membership-fixtures.mjs";

const origin = "http://127.0.0.1:3107";
const dir = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (dir) await mkdir(dir, { recursive: true });
const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const { db, ids } = await createMembershipDatabase({
  mother: {}, doctor: { role: "provider" }, pending: { role: "provider", approved: false },
}, "20261225062000_doctor_invitations.sql");
await asMembershipUser(db, ids.mother, tx =>
  tx.query("insert into public.pregnancy_records(label) values ('Synthetic visit label')"));

const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const tokens = new Map();
function credentials(name) {
  const expires_at = Math.floor(Date.now() / 1000) + 3600;
  const token = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: ids[name], exp: expires_at, session_id: randomUUID() })}`;
  const access_token = `${token}.${createHmac("sha256", "loopback-membership-fixture").update(token).digest("base64url")}`;
  tokens.set(access_token, name);
  return { access_token, expires_at, expires_in: 3600, refresh_token: "fixture", token_type: "bearer",
    user: { id: ids[name], email: `${name}@example.invalid`, email_confirmed_at: "2026-12-01T00:00:00Z", aud: "authenticated" } };
}
function cookie(name) {
  return { name: "sb-127-auth-token", value: `base64-${encode(credentials(name))}`, url: origin, httpOnly: true };
}

const fixture = createServer(async (request, response) => {
  const reply = (value, code = 200) => response.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(value));
  const { pathname } = new URL(request.url, origin);
  if (pathname === "/auth/v1/token") {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const { email } = JSON.parse(Buffer.concat(chunks));
    return email === "doctor@example.invalid" ? reply(credentials("doctor")) : reply({ message: "Unknown fixture account" }, 400);
  }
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
    const rpc = pathname.split("/").at(-1);
    const signatures = {
      prohor_doctor_invitation: ["p_action", "p_id", "p_token"],
      mvp_care_recipients: [],
      mvp_care_shareable_records: [],
      mvp_care_shareable_record: ["p_record_type", "p_record_id"],
      mvp_care_create_coordinated_request: ["p_payload", "p_idempotency_key"],
      mvp_care_coordination_detail: ["p_id"],
      mvp_care_revoke_request: ["p_id"],
      mvp_care_request_events: ["p_id", "p_limit", "p_after_revision"],
      mvp_care_owner_requests: ["p_limit", "p_after_created_at", "p_after_id"],
      mvp_care_provider_requests: ["p_limit", "p_after_created_at", "p_after_id"],
      prohor_doctor_application_status: [],
    };
    if (pathname.startsWith("/rest/v1/rpc/") && Object.hasOwn(signatures, rpc)) {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const args = chunks.length ? JSON.parse(Buffer.concat(chunks)) : {};
      const params = signatures[rpc].map(name => args[name] ?? null);
      return reply((await query(`select public.${rpc}(${params.map((_, index) => `$${index + 1}`).join(",")}) as data`, params))[0].data);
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

async function open(name, { width = 1440, language = "en", href = "/doctor-invite" } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: "reduce" });
  await context.addCookies([...(name ? [cookie(name)] : []), { name: "prohor-language", value: language, url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(45000);
  page.on("pageerror", error => console.warn("Page error:", error.message.replace(/[0-9a-f]{64}/g, "[redacted]")));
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
    style: "header, nextjs-portal, .prohor-voice-fab, .prohor-voice-skip, .voice-bottom-bar {visibility:hidden!important}",
    timeout: 60000,
  });
}
async function axe(page, selector) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(selector => window.axe.run(selector, {
    runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
  }).then(result => result.violations.map(item => [item.id, item.nodes.map(node => node.target)])), selector);
}


const panel = 'section[aria-labelledby="doctor-invitations"]';
const landing = "main > div > div";
try {
  const mother = await open("mother", { href: "/app/bondhon#doctor-invitations" });
  const manager = mother.page.locator(panel);
  const endpoint = origin + "/api/doctor-invitations";
  const headers = { Origin: origin, "X-Prohor-Account": ids.mother };
  assert.equal((await mother.context.request.get(endpoint, { headers: { "X-Prohor-Account": ids.doctor } })).status(), 409);
  assert.equal((await mother.context.request.post(endpoint, { headers: { ...headers, Origin: "https://unrelated.invalid" }, data: { action: "create", id: randomUUID() } })).status(), 403);
  assert.equal((await mother.context.request.post(endpoint, { headers, data: { action: "create", id: randomUUID(), inviter: ids.doctor } })).status(), 400);
  const create = manager.getByRole("button", { name: "Create invitation" });
  await visible(manager.getByText("You haven’t created an invitation yet.")).catch(async error => {
    console.error((await manager.allTextContents()).join(" "));
    throw error;
  });
  await snap(manager, "mother-free");
  await mother.context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await create.press("Enter");
  const field = manager.getByRole("textbox", { name: "Invitation link" });
  await visible(field);
  const link = await field.inputValue();
  assert.match(link, /\/doctor-invite#[0-9a-f]{64}$/);
  await manager.getByRole("button", { name: "Copy link" }).press("Enter");
  await visible(manager.getByText("Invitation link copied."));
  assert.equal(await mother.page.evaluate(() => navigator.clipboard.readText()), link);
  if (dir) await manager.screenshot({ path: path.join(dir, "invitation-created.png"), mask: [field], maskColor: "#263f35" });
  const outsider = await open(null, { href: link.slice(origin.length), width: 390 });
  const signIn = outsider.page.getByRole("link", { name: "Sign in", exact: true });
  await visible(signIn);
  assert.equal(await signIn.getAttribute("href"), "/sign-in?next=%2Fdoctor-invite");
  assert.equal(await outsider.page.getByRole("link", { name: "Register as a doctor" }).getAttribute("href"), "/sign-up?next=%2Fdoctor-invite");
  assert.equal(new URL(outsider.page.url()).hash, "");
  await snap(outsider.page.locator(landing), "doctor-landing-mobile");
  await signIn.click();
  await outsider.page.waitForURL(/\/sign-in\?next=/, { waitUntil: "domcontentloaded" });
  const showPassword = outsider.page.getByRole("button", { name: "Show password", exact: true });
  for (let attempt = 0; attempt < 8 && await showPassword.isVisible(); attempt++) {
    await showPassword.click();
    if (await showPassword.isVisible()) await new Promise(resolve => setTimeout(resolve, 200));
  }
  await outsider.page.getByRole("button", { name: "Hide password", exact: true }).click();
  await snap(outsider.page.locator("main"), "existing-sign-in");
  await outsider.page.getByRole("textbox", { name: "Email address" }).fill("doctor@example.invalid");
  await outsider.page.getByLabel("Password", { exact: true }).fill("Local-fixture-only");
  await outsider.page.getByRole("button", { name: "Sign in", exact: true }).click();
  await outsider.page.waitForURL(/\/doctor-invite$/, { waitUntil: "domcontentloaded" });
  await visible(outsider.page.getByRole("button", { name: "Accept invitation" }));
  await outsider.context.close();

  const doctor = await open("doctor", { href: link.slice(origin.length) });
  const accept = doctor.page.getByRole("button", { name: "Accept invitation" });
  await visible(accept);
  await accept.press("Enter");
  await visible(doctor.page.getByText("Invitation accepted", { exact: true }));
  await snap(doctor.page.locator(landing), "doctor-accepted");
  assert.equal((await db.query("select count(*)::int from prohor_care.consent_grants")).rows[0].count, 0);

  await mother.page.reload({ waitUntil: "domcontentloaded" });
  await visible(manager.getByText("Verified in PROHOR’s demo"));
  await snap(manager, "mother-management");
  await manager.getByRole("button", { name: "Review doctor" }).press("Enter");
  const confirm = mother.page.getByRole("dialog", { name: "Is this your doctor?" });
  await visible(confirm);
  await snap(confirm, "doctor-confirmation");
  assert.deepEqual(await axe(mother.page, "dialog[open]"), []);
  await confirm.getByRole("button", { name: "Confirm doctor and review sharing" }).press("Enter");
  await visible(mother.page.getByText("Choose a topic and write your message to continue.", {exact: true}));
  assert.equal((await db.query("select count(*)::int from prohor_care.consent_grants")).rows[0].count, 0);
  const composer = mother.page.getByRole("dialog", { name: "New request" });
  await composer.getByRole("radio", { name: "Something else" }).check();
  await composer.getByRole("textbox", { name: "What is it about?" }).fill("Synthetic visit");
  await composer.getByRole("textbox", { name: "Your message" }).fill("Synthetic coordination request");
  const next = composer.getByRole("button", { name: "Continue", exact: true });
  await next.click();
  assert.equal(await mother.page.locator('input[name="recipient"]:checked').inputValue(), ids.doctor);
  await next.click();
  await mother.page.getByRole("radio", { name: /Written reply/ }).check();
  await next.click();
  const record = mother.page.locator("article[data-record-key]").filter({ hasText: "Synthetic visit label" });
  await record.getByText("Review values and choose individual fields").click();
  const recordField = record.getByRole("checkbox", { name: /^Label\s+Synthetic visit label$/i });
  assert.equal(await recordField.isChecked(), false);
  await recordField.check();
  await mother.page.locator('input[name="duration"]').first().check();
  await mother.page.getByRole("button", { name: "Review before sending" }).click();
  await mother.page.getByRole("checkbox", { name: /I approve sharing exactly this/ }).check();
  const saved = mother.page.waitForResponse(res => res.url().endsWith("/api/care-requests") && res.request().method() === "POST");
  await mother.page.getByRole("button", { name: "Approve and send" }).click();
  const delivery = await saved;
  assert.equal(delivery.status(), 201);
  const [{ id: careId }] = (await db.query("select id from prohor_care.support_requests where owner_user_id=$1", [ids.mother])).rows;
  const carePath = origin + `/api/care-requests/${careId}`;
  const detail = await doctor.context.request.get(carePath + "/coordination");
  assert.ok(detail.ok());
  assert.match(await detail.text(), /Synthetic visit label/);
  const receipt = mother.page.getByRole("dialog", { name: "Request and permissions" });
  await visible(receipt.getByRole("heading", { name: "Who can see what" }));
  await snap(receipt, "authorized-relationship");
  const stop = await mother.context.request.post(carePath + "/revoke", { headers });
  assert.ok(stop.ok());
  assert.equal((await doctor.context.request.get(carePath + "/coordination")).ok(), false);
  await mother.context.close();

  const createFixture = async () => {
    const id = randomUUID();
    const { token } = await asMembershipUser(db, ids.mother, async tx =>
      (await tx.query("select public.prohor_doctor_invitation('create',$1) as result", [id])).rows[0].result);
    return { id, token };
  };
  const replacement = await createFixture();
  await doctor.page.evaluate(hash => { location.hash = hash; }, replacement.token);
  await visible(accept);
  await accept.click();
  await visible(doctor.page.getByText("Invitation accepted", { exact: true }));
  assert.equal((await db.query("select accepted_by from public.doctor_invitations where id=$1",[replacement.id])).rows[0].accepted_by,ids.doctor);
  await doctor.context.close();

  const pendingInvite = await createFixture();
  const pending = await open("pending", { href: `/doctor-invite#${pendingInvite.token}` });
  await pending.page.getByRole("button", { name: "Accept invitation" }).click();
  await visible(pending.page.getByText(/Your doctor verification is still pending/));
  await snap(pending.page.locator(landing), "pending-doctor");
  await pending.page.getByRole("link", { name: "Doctor onboarding and account" }).click();
  await visible(pending.page.getByRole("link", { name: "Return to doctor invitation" }));
  await pending.context.close();

  const wrong = await open("mother", { href: `/doctor-invite#${pendingInvite.token}` });
  await wrong.page.getByRole("button", { name: "Accept invitation" }).click();
  await visible(wrong.page.getByRole("alert").filter({ hasText: /This account cannot accept as a doctor/ }));
  await snap(wrong.page.locator(landing), "incompatible-account");
  await wrong.context.close();

  const localized = await open("mother", { language: "bn", width: 320, href: "/app/bondhon#doctor-invitations" });
  const localPanel = localized.page.locator(panel);
  await visible(localPanel.getByRole("heading", { name: "আপনার চিকিৎসককে আমন্ত্রণ জানান" }));
  const pendingRow = localPanel.getByRole("listitem").filter({ hasText: "চিকিৎসকের যাচাই বাকি" });
  await pendingRow.getByRole("button", { name: "এই মিল প্রত্যাখ্যান করুন" }).click();
  const revoke = localized.page.getByRole("dialog", { name: "এই আমন্ত্রণ বাতিল করবেন?" });
  await revoke.getByRole("button", { name: "আমন্ত্রণ বাতিল করুন" }).click();
  await visible(localPanel.getByText("আমন্ত্রণ বাতিল হয়েছে।"));
  for (const theme of ["quiet-garden","original-rose","morning-mist"]) {
    for (const contrast of ["standard","more"]) {
      await localized.page.evaluate(({ theme,contrast }) => {
        document.documentElement.dataset.theme = theme;
        document.documentElement.dataset.contrast = contrast;
      }, {theme,contrast});
      assert.deepEqual(await axe(localized.page, panel), []);
    }
  }
  for (const width of [320,375,390,768,1024,1280,1440]) {
    await localized.page.setViewportSize({ width, height: 960 });
    assert.ok(await localPanel.evaluate(element => element.scrollWidth <= element.clientWidth + 1), `Invitation panel overflows at ${width}px`);
  }
  await localized.page.setViewportSize({ width: 390, height: 960 });
  await snap(localPanel, "mother-bangla-mobile-revoked");
  await localized.context.close();
  const revokedPage = await open("doctor", { href: `/doctor-invite#${pendingInvite.token}` });
  await revokedPage.page.getByRole("button", { name: "Accept invitation" }).click();
  await visible(revokedPage.page.getByRole("alert").filter({ hasText: /This invitation is unavailable/ }));
  await revokedPage.context.close();
  const homepage = await open(null, { href: "/" });
  const plans = homepage.page.locator("#plans");
  assert.equal(await plans.count(), 1);
  assert.deepEqual(await plans.evaluate(element => [element.previousElementSibling.id, element.nextElementSibling.getAttribute("aria-labelledby")]),
    ["responsible-ai", "team-title"]);
  await homepage.context.close();
  const extension = await mkdtemp(path.join(tmpdir(), "prohor-invite-zoom-"));
  try {
    await writeFile(path.join(extension, "manifest.json"), JSON.stringify({
      manifest_version: 3, name: "Local invitation zoom check", version: "1.0",
      permissions: ["tabs"], background: { service_worker: "background.js" },
    }));
    await writeFile(path.join(extension, "background.js"), "chrome.runtime.onInstalled.addListener(() => {});");
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium", viewport: null,
      args: ["--window-size=1280,900", `--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    try {
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      await context.addCookies([cookie("mother"), { name: "prohor-language", value: "bn", url: origin }]);
      const page = context.pages()[0];
      await page.goto(origin + "/app/bondhon#doctor-invitations", { waitUntil: "domcontentloaded" });
      const scale = await page.evaluate(() => devicePixelRatio);
      const zoom = await worker.evaluate(async url => {
        const [tab] = await chrome.tabs.query({ url: url + "/*" });
        await chrome.tabs.setZoom(tab.id, 2);
        return chrome.tabs.getZoom(tab.id);
      }, origin);
      assert.equal(zoom, 2);
      await page.waitForFunction(scale => devicePixelRatio >= scale * 1.9, scale);
      assert.ok(await page.locator(panel).evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    } finally { await context.close(); }
  } finally { await rm(extension, { recursive: true, force: true }); }
  console.log("Doctor invitation browser checks passed.");
} catch (error) {
  console.error(String(error.stack ?? error).replace(/[0-9a-f]{64}/g, "[redacted]"));
  process.exitCode = 1;
} finally {
  await browser.close();
  fixture.closeAllConnections();
  await new Promise(resolve => fixture.close(resolve));
  await db.close();
}
