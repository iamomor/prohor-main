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

const origin = process.env.PROHOR_POTH_BROWSER === "1" ? "http://127.0.0.1:3106" : "http://127.0.0.1:3105";
const dir = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (dir) await mkdir(dir, { recursive: true });
const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const { db, ids } = await createMembershipDatabase({
  mother: { enrolled: true }, care: { enrolled: true }, motherhood: { enrolled: true },
  doctor: { role: "provider", enrolled: true }, other: {},
  pending: { role: "provider", approved: false, enrolled: true }, expired: { enrolled: true },
}, "20261225062000_doctor_invitations.sql");
await db.query(`insert into public.account_demo_memberships(user_id,audience,plan_id,starts_at,expires_at)
  values ($1,'mother','mother_plus',now()-interval '25 hours',now()-interval '1 hour')`, [ids.expired]);
await asMembershipUser(db, ids.mother, tx => tx.query("select public.prohor_doctor_invitation('create',$1)", [randomUUID()]));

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
    if (pathname === "/rest/v1/rpc/prohor_doctor_invitation")
      return reply((await query("select public.prohor_doctor_invitation('list') as data"))[0].data);
    if (pathname === "/rest/v1/rpc/prohor_membership" || pathname === "/rest/v1/rpc/prohor_poth_organizer") {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const args = JSON.parse(Buffer.concat(chunks));
      if (pathname.endsWith("prohor_poth_organizer")) {
        return reply((await query("select public.prohor_poth_organizer($1,$2,$3,$4,$5,$6) as data", [
          args.p_action, args.p_id ?? null, args.p_revision ?? null, args.p_name ?? null,
          args.p_sections ? JSON.stringify(args.p_sections) : null, args.p_source ?? null,
        ]))[0].data);
      }
      const { p_audience, p_operation, p_plan, p_confirmed } = args;
      return reply((await query("select public.prohor_membership($1,$2,$3,$4) as data", [
        p_audience, p_operation, p_plan ?? null, p_confirmed ?? false,
      ]))[0].data);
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
const traceContexts = [];
let completed = false;

async function open(name, { width = 1440, language = "en", href = "/account#membership" } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: "reduce" });
  if (dir && new URL(href, origin).pathname === "/app/poth") {
    await context.tracing.start({ screenshots: true, snapshots: true });
    traceContexts.push({ context, label: `${name}-${language}` });
    context.once("close", () => {
      const index = traceContexts.findIndex(item => item.context === context);
      if (index >= 0) traceContexts.splice(index, 1);
    });
  }
  await context.addCookies([cookie(name), { name: "prohor-language", value: language, url: origin }]);
  const page = await context.newPage();
  if (dir && new URL(href, origin).pathname === "/app/poth") {
    page.on("pageerror", error => console.error(`Poth ${name}/${language}: ${error.message.slice(0, 300)}`));
    page.on("requestfailed", request => {
      if (request.url().endsWith("/api/poth/organizer")) console.error(`Organizer request failed: ${request.failure()?.errorText}`);
    });
  }
  page.setDefaultTimeout(45000);
  await page.addInitScript(language => localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ language })), language);
  await page.goto(origin + href, { waitUntil: "domcontentloaded", timeout: 180000 });
  return { page, context, panel: page.locator('section[aria-labelledby="membership"]') };
}
async function visible(locator) { await locator.waitFor({ state: "visible" }); }
function currentMembership(panel, label = "Current membership") {
  return panel.getByRole("heading", { name: label, exact: true }).locator("..");
}
async function snap(locator, name) {
  if (!dir) return;
  await locator.page().evaluate(() => Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 1500))]));
  await locator.scrollIntoViewIfNeeded();
  await locator.screenshot({
    path: path.join(dir, `${name}.png`),
    style: "header:not(:has(#care-benefits)), .pro-shell-header, nextjs-portal, .prohor-voice-fab, .prohor-voice-skip, .voice-bottom-bar {opacity:0!important}",
    timeout: 60000,
  });
}
async function activate(view, id, terms) {
  await view.panel.getByRole("combobox", { name: "Plan to preview" }).selectOption(id);
  await visible(view.panel.getByText(terms, { exact: false }));
  const button = view.panel.getByRole("button", { name: "Activate no-charge demo" });
  await button.click();
  await visible(view.panel.getByText("Demo active", { exact: true }));
  await visible(view.panel.getByText("BDT 0 charged for this demo."));
  await visible(view.panel.getByText("24 hours", { exact: true }));
  assert.equal(await currentMembership(view.panel).locator("time").count(), 2);
}
async function axe(page, selector) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(selector => window.axe.run(selector, {
    runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
  }).then(result => result.violations.map(item => [item.id, item.nodes.map(node => node.target)])), selector);
}

try {
  const mother = await open("mother");
  await visible(currentMembership(mother.panel).getByText("Mother Free", { exact: true }));
  const simulator = mother.page.getByRole("region", { name: "Care Benefits", exact: true });
  const simulatorEntry = mother.panel.getByRole("link", { name: "Open Care Benefits simulator" });
  await snap(simulatorEntry, "care-benefits-entry");
  await simulatorEntry.press("Enter");
  assert.equal(new URL(mother.page.url()).hash, "#care-benefits");
  await visible(simulator.getByText(/1 pending, 0 accepted/));
  const estimate = simulator.getByRole("region", { name: "Per consultation" });
  const monthly = simulator.getByRole("region", { name: "Monthly comparison" });
  const planSelect = simulator.getByRole("combobox", { name: "Hypothetical membership plan" });
  const feeInput = simulator.getByRole("textbox", { name: "Illustrative consultation fee (BDT)" });
  const countInput = simulator.getByRole("textbox", { name: "Illustrative consultations per month" });
  const hypotheticalInvite = simulator.getByRole("checkbox");
  let simulationWrites = 0;
  function countWrites(request) {
    if (!["GET", "HEAD"].includes(request.method()) && /\/api\/(doctor-invitations|membership|care-requests|consents)/.test(request.url()))
      simulationWrites++;
  }
  mother.page.on("request", countWrites);
  await visible(estimate.getByText("BDT 500", { exact: true }).first());
  await snap(estimate, "care-free-per-visit");
  await planSelect.press("ArrowDown");
  await visible(estimate.getByText("BDT 475", { exact: true }));
  await snap(estimate, "care-plus-per-visit");
  await hypotheticalInvite.press("Space");
  await visible(estimate.getByText("BDT 450", { exact: true }));
  await visible(estimate.getByText("BDT 50", { exact: true }));
  await snap(estimate, "care-combined-per-visit");
  await snap(monthly, "care-monthly");
  for (const [id, upfront, equivalent] of [
    ["care_pass", "BDT 799 upfront for 6 months", "BDT 133.17"],
    ["motherhood_pass", "BDT 1,499 upfront for 12 months", "BDT 124.92"],
  ]) {
    await planSelect.selectOption(id);
    await visible(monthly.getByText(upfront, { exact: false }));
    await visible(monthly.getByText(equivalent, { exact: true }));
    await visible(estimate.getByText("BDT 450", { exact: true }));
    await snap(monthly, `care-${id}`);
  }
  await feeInput.fill("30");
  await visible(estimate.getByText("BDT 5", { exact: true }));
  await visible(estimate.getByText("BDT 0", { exact: true }));
  await snap(estimate, "care-low-fee");
  await feeInput.fill("0");
  assert.equal(await estimate.getByText("BDT 0", { exact: true }).count(), 5);
  await countInput.fill("0");
  await visible(monthly.getByText("BDT 124.92", { exact: true }).first());
  await feeInput.fill("-1");
  assert.equal(await feeInput.getAttribute("aria-invalid"), "true");
  assert.equal(await estimate.count(), 0);
  await snap(simulator, "care-invalid");
  await simulator.getByRole("button", { name: "Reset assumptions" }).press("Enter");
  assert.equal(await planSelect.inputValue(), "mother_free");
  await visible(estimate.getByText("BDT 500", { exact: true }).first());
  assert.equal(simulationWrites, 0);
  const freeAfter = await (await mother.context.request.get(origin + "/api/membership?audience=mother")).json();
  assert.equal(freeAfter.membership.planId, "mother_free");
  mother.page.off("request", countWrites);

  await mother.page.route("**/api/membership?audience=mother", route => route.fulfill({ status: 503, json: { code: "unavailable" } }));
  await mother.page.reload({ waitUntil: "domcontentloaded" });
  await visible(mother.panel.getByText(/Membership could not be confirmed/));
  await visible(simulator.getByText(/You can still use the simulator/));
  await visible(estimate.getByText("BDT 500", { exact: true }).first());
  await mother.page.unroute("**/api/membership?audience=mother");
  await mother.panel.getByRole("button", { name: "Refresh membership" }).click();
  await visible(currentMembership(mother.panel).getByText("Mother Free", { exact: true }));
  await visible(currentMembership(mother.panel).getByText("BDT 0 · Forever"));
  await visible(mother.panel.getByText("Planned premium features"));
  await snap(mother.panel, "mother-free");
  const alternate = await mother.context.newPage();
  await alternate.goto(origin + await mother.panel.getByRole("link", { name: "Explore pricing plans" }).getAttribute("href"),
    { waitUntil: "domcontentloaded", timeout: 180000 });
  assert.equal(await alternate.locator("#plans").count(), 1);
  assert.deepEqual(await alternate.locator("#plans").evaluate(el => [el.previousElementSibling.id, el.nextElementSibling.getAttribute("aria-labelledby")]),
    ["responsible-ai", "team-title"]);
  const preview = alternate.getByRole("dialog", { name: "Preview Mother Plus" });
  for (let attempt = 0; attempt < 8 && !await preview.isVisible(); attempt++) {
    await alternate.getByRole("button", { name: "Preview Mother Plus" }).click();
    if (!await preview.isVisible()) await new Promise(resolve => setTimeout(resolve, 200));
  }
  await visible(preview.getByRole("link", { name: "Manage in account" }));
  await alternate.close();

  await activate(mother, "mother_plus", "BDT 149 per month");
  const activeBefore = await (await mother.context.request.get(origin + "/api/membership?audience=mother")).json();
  await visible(simulator.getByText(/No-charge demo ends/));
  await planSelect.selectOption("motherhood_pass");
  const activeAfter = await (await mother.context.request.get(origin + "/api/membership?audience=mother")).json();
  assert.equal(activeAfter.membership.expiresAt, activeBefore.membership.expiresAt);
  assert.equal(activeAfter.membership.planId, "mother_plus");
  await snap(mother.panel, "mother-plus");
  await mother.page.reload({ waitUntil: "domcontentloaded" });
  await visible(mother.panel.getByText("Demo active", { exact: true }));
  const trigger = mother.panel.getByRole("button", { name: "Return to Free", exact: true });
  await trigger.press("Enter");
  const dialog = mother.page.getByRole("dialog", { name: "Return to Free?" });
  await visible(dialog);
  assert.ok(await dialog.getByRole("button", { name: "Keep demo" }).evaluate(el => document.activeElement === el));
  await snap(dialog, "return-to-free");
  assert.deepEqual(await axe(mother.page, "dialog[open]"), []);
  await mother.page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.ok(await trigger.evaluate(el => document.activeElement === el));
  await visible(mother.panel.getByText("Demo active", { exact: true }));

  await mother.page.route("**/api/membership?audience=mother", route => route.request().method() === "POST"
    ? route.fulfill({ status: 503, json: { code: "unavailable" } }) : route.continue(), { times: 1 });
  await trigger.click();
  await dialog.getByRole("button", { name: "Confirm return to Free" }).click();
  await visible(mother.panel.getByText(/^Membership could not be confirmed/));
  assert.equal(await mother.panel.getByText("You have returned to Free.").count(), 0);
  await snap(mother.panel, "membership-error");
  await mother.panel.getByRole("button", { name: "Refresh membership" }).click();
  await visible(trigger);
  let writes = 0;
  mother.page.on("request", request => { if (request.method() === "POST" && request.url().includes("/api/membership")) writes++; });
  await trigger.click();
  await dialog.getByRole("button", { name: "Confirm return to Free" }).evaluate(el => { el.click(); el.click(); });
  await visible(mother.panel.getByText("Demo ended", { exact: true }));
  assert.equal(writes, 1);
  assert.equal((await mother.context.request.get(origin + "/app/safety")).status(), 200);
  await snap(mother.panel, "ended");

  for (const [name, plan, label, terms] of [
    ["care", "care_pass", "Care Pass", "BDT 799 upfront for 6 months"],
    ["motherhood", "motherhood_pass", "Motherhood Pass", "BDT 1,499 upfront for 12 months"],
  ]) {
    const view = await open(name);
    await activate(view, plan, terms);
    await visible(currentMembership(view.panel).getByText(label, { exact: true }));
    const summary = await (await view.context.request.get(origin + "/api/membership?audience=mother")).json();
    assert.equal(summary.membership.entitlement, "mother-premium");
    await snap(view.panel, name);
    if (name === "care") await visible(view.panel.getByRole("link", { name: "Open personal organizer" }));
    await view.context.close();
  }

  const doctor = await open("doctor", { width: 390 });
  await visible(doctor.panel.getByText("Doctor Free", { exact: true }));
  await snap(doctor.panel, "doctor-free");
  await activate(doctor, "doctor_pro", "BDT 599 per month");
  await visible(doctor.panel.getByText("Reusable administrative templates"));
  assert.equal((await (await doctor.context.request.get(origin + "/api/membership?audience=doctor")).json()).membership.entitlement, "doctor-admin");
  await snap(doctor.panel, "doctor-pro-mobile");
  await doctor.page.setViewportSize({ width: 1440, height: 1000 });
  await snap(doctor.panel, "doctor-pro");
  await doctor.context.close();

  const expired = await open("expired");
  await visible(expired.panel.getByText("Demo expired", { exact: true }));
  assert.equal(await expired.panel.getByRole("button", { name: "Activate no-charge demo" }).count(), 0);
  await snap(expired.panel, "expired");
  await expired.context.close();
  const pending = await open("pending", { href: "/account?membership=doctor_pro#membership" });
  await visible(pending.panel.getByText(/approved doctor account is required/));
  await pending.context.close();

  await mother.context.addCookies([cookie("other")]);
  await mother.page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await visible(mother.panel.getByText(/Your session changed/));
  assert.equal(await currentMembership(mother.panel).count(), 0);
  await mother.context.close();

  const bn = await open("other", { width: 390, language: "bn" });
  await visible(currentMembership(bn.panel, "বর্তমান সদস্যপদ").getByText("মাদার ফ্রি", { exact: true }));
  const bnSimulator = bn.page.getByRole("region", { name: "কেয়ার বেনিফিট", exact: true });
  await bnSimulator.getByRole("textbox", { name: "উদাহরণমূলক পরামর্শ ফি (টাকা)" }).fill("৫০০.২৫");
  await visible(bnSimulator.getByText("৫০০.২৫ টাকা", { exact: true }).first());
  await snap(bnSimulator, "care-bangla-mobile");
  await snap(bn.panel, "mother-mobile-bangla");
  for (const width of [320, 375, 390, 768, 1024, 1280, 1440]) {
    await bn.page.setViewportSize({ width, height: 1000 });
    assert.ok(await bn.panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), `dashboard overflow at ${width}`);
  }
  for (const theme of ["quiet-garden", "original-rose", "morning-mist"]) {
    for (const contrast of ["standard", "more"]) {
      await bn.page.evaluate(([theme, contrast]) => {
        document.documentElement.dataset.theme = theme;
        if (contrast === "more") document.documentElement.dataset.contrast = contrast;
        else delete document.documentElement.dataset.contrast;
      }, [theme, contrast]);
      assert.deepEqual(await axe(bn.page, 'section[aria-labelledby="membership"]'), [], `${theme}/${contrast}`);
      if (theme === "morning-mist" && contrast === "more") await snap(bnSimulator, "care-morning-mist-more");
    }
  }
  await snap(bn.panel, "morning-mist-contrast");
  await bn.context.close();

  const pothPath = "/app/poth?tab=plan#personal-organizer";
  const freePoth = await open("other", { href: pothPath });
  const freeOrganizer = freePoth.page.getByRole("region", { name: "Personal organizer" });
  assert.equal(await freePoth.page.getByRole("link", { name: "Explore consultation savings" }).getAttribute("href"), "/app/account#care-benefits");
  await visible(freeOrganizer.getByRole("link", { name: "Explore Poth Plus" }));
  assert.equal(await freeOrganizer.getByRole("button", { name: "Start an empty visit" }).count(), 0);
  const basic = freePoth.page.getByRole("complementary", { name: "At a glance" });
  const [pdf] = await Promise.all([freePoth.page.waitForEvent("download"), basic.getByRole("button", { name: "Print or PDF" }).click()]);
  assert.equal(pdf.suggestedFilename(), "poth-visit-plan.pdf");
  assert.equal(await pdf.failure(), null);
  await snap(basic, "poth-basic-export");
  await snap(freeOrganizer, "poth-free");
  await freePoth.context.close();

  const care = await open("care", { href: pothPath });
  const organizer = care.page.getByRole("region", { name: "Personal organizer" });
  await organizer.getByRole("button", { name: "Start an empty visit" }).press("Enter");
  await organizer.getByRole("textbox", { name: "Visit name" }).fill("Synthetic first visit");
  for (const title of ["Questions", "Transport"]) {
    await organizer.getByRole("button", { name: "Add section" }).press("Enter");
    await organizer.getByRole("textbox", { name: "Section name" }).last().fill(title);
  }
  await organizer.getByRole("textbox", { name: "Personal questions and preparation notes" }).first().fill("Synthetic private visit note");
  await organizer.getByRole("button", { name: "Move up", exact: true }).last().press("Enter");
  assert.equal(await organizer.getByRole("textbox", { name: "Section name" }).first().inputValue(), "Transport");
  await snap(organizer, "poth-arranged");
  await organizer.getByRole("button", { name: "Save visit" }).press("Enter");
  await visible(organizer.getByText("Saved.", { exact: true }));
  const organizerUrl = origin + "/api/poth/organizer";
  const ownerHeaders = { "X-Prohor-Account": ids.care };
  const ownerListing = await care.context.request.get(organizerUrl, { headers: ownerHeaders });
  assert.equal(ownerListing.status(), 200);
  const saved = (await ownerListing.json()).rows.find(row => row.name === "Synthetic first visit");
  const questions = saved.sections.find(section => section.title === "Questions");
  assert.equal(questions.notes, "Synthetic private visit note");
  const nonOwner = await browser.newContext();
  try {
    await nonOwner.addCookies([cookie("other")]);
    const response = await nonOwner.request.get(organizerUrl, { headers: { "X-Prohor-Account": ids.other } });
    assert.equal(response.status(), 200);
    assert.equal((await response.json()).rows.some(row => row.id === saved.id), false);
  } finally { await nonOwner.close(); }
  await organizer.getByRole("textbox", { name: "Name for saved layout or new visit" }).fill("Reusable visit outline");
  await snap(organizer, "poth-save-layout");
  await organizer.getByRole("button", { name: "Save as reusable layout" }).click();
  await visible(organizer.getByRole("button", { name: "Apply to a new visit" }));
  await care.page.reload({ waitUntil: "domcontentloaded" });
  try {
    await organizer.getByRole("combobox", { name: "Open a layout" }).selectOption({ label: "Reusable visit outline" });
  } catch (error) {
    await reportOrganizerTimeout(care);
    throw error;
  }
  await snap(organizer, "poth-library-reloaded");
  await organizer.getByRole("textbox", { name: "Name for saved layout or new visit" }).fill("Synthetic next visit");
  await organizer.getByRole("button", { name: "Apply to a new visit" }).click();
  await visible(organizer.getByRole("textbox", { name: "Visit name" }));
  assert.equal(await organizer.getByRole("textbox", { name: "Personal questions and preparation notes" }).last().inputValue(), "");
  const fresh = await open("care", { href: pothPath, width: 390, language: "bn" });
  const freshOrganizer = fresh.page.getByRole("region", { name: "ব্যক্তিগত সংগঠক" });
  const reopened = freshOrganizer.getByRole("button", { name: "Synthetic first visit" });
  async function reportOrganizerTimeout(view) {
    const api = await view.context.request.get(origin + "/api/poth/organizer", {
      headers: { "X-Prohor-Account": ids.care }, timeout: 10000,
    }).catch(() => null);
    const listing = await api?.json().catch(() => null);
    console.error("Organizer timeout", {
      url: view.page.url(), status: api?.status(), premium: listing?.premium,
      rows: listing?.rows?.map(({ id, name, kind, revision }) => ({ id, name, kind, revision })),
      panel: await view.page.locator('section[aria-labelledby="personal-organizer"]').allTextContents(),
    });
    if (dir) await view.page.screenshot({ path: path.join(dir, "poth-reopen-timeout.png"), timeout: 5000 }).catch(() => {});
  }
  async function reopenVisit(view, button) {
    try { await button.click(); }
    catch (error) {
      await reportOrganizerTimeout(view);
      throw error;
    }
  }
  await reopenVisit(fresh, reopened);
  await fresh.page.evaluate(() => { document.documentElement.dataset.theme = "morning-mist"; });
  const note = freshOrganizer.getByRole("textbox", { name: "ব্যক্তিগত প্রশ্ন ও প্রস্তুতির নোট" }).last();
  assert.equal(await note.inputValue(), "Synthetic private visit note");
  assert.ok(await freshOrganizer.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await snap(freshOrganizer, "poth-mobile-bangla");
  for (const width of [320, 375, 390, 768, 1024, 1280, 1440]) {
    await fresh.page.setViewportSize({ width, height: 1000 });
    assert.ok(await freshOrganizer.evaluate(el => el.scrollWidth <= el.clientWidth + 1), `organizer overflow at ${width}`);
  }
  for (const theme of ["quiet-garden", "original-rose", "morning-mist"]) {
    for (const contrast of ["standard", "more"]) {
      await fresh.page.evaluate(([theme, contrast]) => {
        document.documentElement.dataset.theme = theme;
        if (contrast === "more") document.documentElement.dataset.contrast = "more";
        else delete document.documentElement.dataset.contrast;
      }, [theme, contrast]);
      assert.deepEqual(await axe(fresh.page, 'section[aria-labelledby="personal-organizer"]'), [], `organizer ${theme}/${contrast}`);
    }
  }
  await snap(freshOrganizer, "poth-morning-mist-contrast");
  const downgrade = await care.context.request.post(origin + "/api/membership", {
    headers: { Origin: origin, "X-Prohor-Account": ids.care }, data: { action: "downgrade", audience: "mother" },
  });
  assert.equal(downgrade.status(), 200);
  await care.page.reload({ waitUntil: "domcontentloaded" });
  await reopenVisit(care, organizer.getByRole("button", { name: "Synthetic first visit" }));
  const freeNote = organizer.getByRole("textbox", { name: "Personal questions and preparation notes" }).last();
  assert.equal(await freeNote.inputValue(), "Synthetic private visit note");
  assert.equal(await organizer.getByRole("button", { name: "Add section" }).count(), 0);
  await freeNote.fill("Updated after downgrade");
  await organizer.getByRole("button", { name: "Save visit" }).click();
  await visible(organizer.getByText("Saved.", { exact: true }));
  const editedListing = await care.context.request.get(organizerUrl, { headers: ownerHeaders });
  assert.equal(editedListing.status(), 200);
  const edited = await editedListing.json();
  assert.equal(edited.premium, false);
  assert.equal(edited.rows.find(row => row.id === saved.id).sections.find(section => section.id === questions.id).notes, "Updated after downgrade");
  await care.page.reload({ waitUntil: "domcontentloaded" });
  await reopenVisit(care, organizer.getByRole("button", { name: "Synthetic first visit" }));
  assert.equal(await freeNote.inputValue(), "Updated after downgrade");
  const [retainedExport] = await Promise.all([care.page.waitForEvent("download"), organizer.getByRole("button", { name: "Download saved organizer data" }).click()]);
  assert.equal(retainedExport.suggestedFilename(), "poth-organizer.json");
  await snap(organizer, "poth-retained-after-downgrade");
  await fresh.context.close();
  await care.context.close();

  const extension = await mkdtemp(path.join(tmpdir(), "prohor-membership-zoom-"));
  try {
    await writeFile(path.join(extension, "manifest.json"), JSON.stringify({
      manifest_version: 3, name: "Local membership zoom test", version: "1.0",
      permissions: ["tabs"], background: { service_worker: "background.js" },
    }));
    await writeFile(path.join(extension, "background.js"), "chrome.runtime.onInstalled.addListener(() => {});");
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium", viewport: null,
      args: ["--window-size=1280,900", `--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    try {
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      await context.addCookies([cookie("care"), { name: "prohor-language", value: "en", url: origin }]);
      const page = context.pages()[0];
      await page.goto(origin + pothPath, { waitUntil: "domcontentloaded" });
      const scale = await page.evaluate(() => devicePixelRatio);
      const zoom = await worker.evaluate(async url => {
        const [tab] = await chrome.tabs.query({ url: url + "/*" });
        await chrome.tabs.setZoom(tab.id, 2);
        return chrome.tabs.getZoom(tab.id);
      }, origin);
      assert.equal(zoom, 2);
      await page.waitForFunction(scale => devicePixelRatio >= scale * 1.9, scale);
      const panel = page.getByRole("region", { name: "Personal organizer" });
      await panel.getByRole("button", { name: "Synthetic first visit" }).click();
      await visible(panel.getByRole("textbox", { name: "Visit name" }));
      assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      await page.goto(origin + "/app/account#care-benefits", { waitUntil: "domcontentloaded" });
      const simulator = page.getByRole("region", { name: "Care Benefits", exact: true });
      await visible(simulator.getByRole("combobox", { name: "Hypothetical membership plan" }));
      assert.equal(await worker.evaluate(async url => {
        const [tab] = await chrome.tabs.query({ url: url + "/*" });
        return chrome.tabs.getZoom(tab.id);
      }, origin), 2);
      assert.ok(await simulator.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    } finally { await context.close(); }
  } finally { await rm(extension, { recursive: true, force: true }); }
  console.log("PASS membership dashboard regressions and Poth organizer keyboard creation, reordered persistence, layout reuse, downgrade, Bangla, scoped axe and 200% Chromium zoom");
  completed = true;
} finally {
  if (!completed && dir) {
    await Promise.all(traceContexts.map(({ context, label }) =>
      context.tracing.stop({ path: path.join(dir, `poth-${label}-trace.zip`) }).catch(() => {})));
  }
  await browser.close();
  fixture.closeAllConnections();
  await new Promise(resolve => fixture.close(resolve));
  await db.close();
}
