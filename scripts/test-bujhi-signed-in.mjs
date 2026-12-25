import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { chromium } from "@playwright/test";
import nextEnv from "@next/env";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
nextEnv.loadEnvConfig(process.cwd());
const origin = "http://localhost:3198";
const env = { ...process.env, NEXT_PUBLIC_SITE_URL: origin };
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--port", "3198"], { env, stdio: "ignore", windowsHide: true });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.GOOGLE_HEALTH_SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
let userId, browser;
try {
  const email = `bujhi-qa-${randomUUID()}@example.invalid`;
  const password = randomUUID()+randomUUID();
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw made.error;
  userId = made.data.user.id;
  const jar = [];
  const client = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { cookies: { getAll: () => jar, setAll: cookies => cookies.forEach(cookie => { const old = jar.findIndex(c => c.name === cookie.name); if (old >= 0) jar.splice(old,1); jar.push(cookie); }) } });
  const signed = await client.auth.signInWithPassword({ email, password });
  if (signed.error) throw signed.error;
  const profile = await client.rpc("prohor_save_role_profile", { p_name: "Bujhi synthetic QA", p_purposes: ["mother"], p_organization: "", p_registration: "", p_details: {} });
  if (profile.error) throw profile.error;
  const pregnancy = await client.rpc("jr_save", { p_action: "pregnancy",
    p_data: { label: "Synthetic Bujhi verification", due: null, period: null }, p_key: randomUUID() });
  if (pregnancy.error) throw pregnancy.error;
  for (let i=0;i<80;i++) { try { if ((await fetch(origin+"/sign-in")).ok) break; } catch {} await new Promise(resolve=>setTimeout(resolve,1000)); }
  browser = await chromium.launch({ channel: "msedge" });
  const context = await browser.newContext();
  await context.addCookies(jar.map(cookie => ({ name: cookie.name, value: cookie.value, domain: "localhost", path: "/", httpOnly: true, secure: false, sameSite: "Lax" })));
  await context.addInitScript(() => localStorage.setItem("prohor-access-preferences-v1",JSON.stringify({version:2,language:"en",theme:"morning-mist"})));
  const page = await context.newPage();
  await page.goto(origin+"/app/bujhi#report-review");
  await page.locator("#bujhi-photo-gallery").setInputFiles("public/bujhi/synthetic-supported.png");
  await page.getByTestId("bujhi-image-entry").getByRole("checkbox").check();
  await page.getByRole("button", { name: "Read my report", exact: true }).click();
  await page.getByLabel("Hemoglobin value from report", { exact: true }).waitFor({timeout:180000});
  await page.getByLabel("Hemoglobin value from report", { exact: true }).fill("11.4");
  await page.getByLabel("Observation date", { exact: true }).fill("2026-11-16");
  await page.getByRole("button", { name: "Continue to save", exact: true }).click();
  await page.getByLabel(/I checked the value, unit and date/).check();
  await page.getByRole("button", { name: "Save reviewed hemoglobin", exact: true }).click();
  await page.getByRole("link", { name: "See it in Jibonrekha" }).waitFor({timeout:30000});
  const stored = await client.from("health_observations").select("id,value,unit,kind").eq("pregnancy_id",pregnancy.data);
  if(stored.error || stored.data?.length !== 1) throw Error("Expected one saved synthetic observation");
  await page.getByRole("link", { name: "See it in Jibonrekha" }).click();
  await page.waitForURL("**/app/jibonrekha**");
  await page.goto(origin+"/app/jibonrekha?area=history");
  await page.getByText("11.4", { exact: false }).first().waitFor({timeout:60000});
  await page.screenshot({path:"docs/bujhi/qa/signed-in-jibonrekha.png",fullPage:true});
  console.log("PASS signed-in synthetic account, actual OCR, actual review and commit, one database observation, Jibonrekha navigation");
} finally {
  await browser?.close();
  if(userId) { const removed=await admin.auth.admin.deleteUser(userId); if(removed.error) { const disabled = await admin.auth.admin.updateUserById(userId, { ban_duration: "876000h" }); if(disabled.error) throw Error("Synthetic QA account cleanup and disable failed"); console.log("Synthetic QA account disabled because database retained its audit records"); } }
  server.kill();
}
