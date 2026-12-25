// Shell final round (2026-12-24): F1–F12 role shell/account/provider/supporter.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const { SHELL_NAV, shellNavItems, shellRoleLabel } = await loadTs(
  new URL("../../src/features/auth/shell-nav.ts", import.meta.url),
);
const hrefs = (role) => shellNavItems(role).map((i) => i.href);
const shell = read("src/features/auth/AuthShell.tsx");

test("F1 mother redirect notice is forwarded to and rendered on /app/account", () => {
  const account = read("src/app/account/page.tsx");
  assert.ok(account.includes("const params = new URLSearchParams();"));
  assert.ok(account.includes('if (typeof notice === "string") params.set("notice", notice);'));
  assert.ok(account.includes('if (doctorInvite === "1") params.set("doctorInvite", "1");'));
  assert.ok(account.includes('if (plan) params.set("membership", plan.id);'));
  assert.ok(account.includes('redirect(`/app/account${params.size ? `?${params}` : ""}${plan ? "#membership" : ""}`);'));
  const mother = read("src/app/app/account/page.tsx");
  assert.match(mother, /<RoleRedirectNotice notice=\{notice\} role="mother"/);
  assert.match(read("src/features/auth/RoleRedirectNotice.tsx"), /role === "mother" \? "\/app"/);
});

test("F2 /account/barta gated to mother membership; Poth in non-mother nav; titles + highlight", () => {
  const barta = read("src/app/account/barta/page.tsx");
  assert.match(barta, /profile\.roles\.includes\("mother"\)/);
  assert.match(barta, /redirect\("\/account\?notice=mother"\)/);
  for (const role of ["provider", "supporter", "member"]) {
    assert.ok(hrefs(role).includes("/account/poth"), role);
    assert.equal(shellNavItems(role).find((i) => i.href === "/account/poth").module, "Poth", role);
  }
  for (const href of ["/account/barta", "/account/poth", "/account/poth/review"])
    assert.ok(shell.includes(`{ href: "${href}"`), href);
  assert.match(shell, /"\/account\/barta": "\/app\/ask"/);
  assert.match(shell, /aliasCurrent\(pathname, item\.href\)/);
});

test("F3 Jibonrekha aside pins footer like other roles; no top card or privacy panel", () => {
  assert.match(shell, /jibonrekha \? "sticky! top-0! h-dvh! gap-4 overflow-hidden! px-3 py-\[18px\]"/);
  // Slice C: top account card + privacy/share box deleted for every role.
  // Reference footer: one pinned bottom card — user row + sign-out icon,
  // divider, Send feedback row inside the same card.
  assert.doesNotMatch(shell, /prohor-secondary-panel|Private by design|Manage what you share|side-account/);
  const userCard = shell.indexOf('className="side-user-card"');
  const signOut = shell.indexOf('<SignOutButton variant="icon"');
  const feedback = shell.indexOf("<SendFeedbackButton />");
  assert.ok(userCard > 0 && signOut > userCard && feedback > signOut, "feedback row inside bottom card, below sign-out row");
  assert.match(shell, /sidebar\(closeIfCurrentPage\)/); // drawer reuses the same sidebar
});

test("F4 drawer modal: inert background, scroll lock, Close first, focus return/main, resize closes", () => {
  assert.equal((shell.match(/inert=\{menuOpen\}/g) ?? []).length, 2);
  assert.match(shell, /document\.body\.style\.overflow = "hidden"/);
  assert.match(shell, /querySelector<HTMLElement>\("\[data-drawer-close\]"\)\?\.focus\(\)/);
  assert.match(shell, /if \(href === window\.location\.pathname\) closeMenu\(\)/);
  assert.match(shell, /drawerRoute\.current === routePath\) return;/);
  assert.match(shell, /heading\.tabIndex = -1/);
  assert.match(shell, /matchMedia\("\(min-width: 1024px\)"\)/);
});

test("F5 communication tools render only on the Adapt page; one সহজে ব্যবহার in Shusthota (shell)", () => {
  assert.doesNotMatch(read("src/app/layout.tsx"), /ModuleCommunication/);
  assert.doesNotMatch(shell, /ModuleCommunication/);
  assert.match(read("src/app/(marketing)/accessibility/SettingsContent.tsx"), /<AdaptPage \/><ModuleCommunication \/>/);
  const shusthota = readdirSync(new URL("../../src/features/shusthota", import.meta.url), { recursive: true })
    .filter((f) => String(f).endsWith(".tsx"))
    .map((f) => read(`src/features/shusthota/${f}`)).join("\n");
  assert.doesNotMatch(shusthota, /AccessPreferencesControl/);
  assert.match(shell, /\{accessPanel\(\)\}/);
});

test("F6 urgent help text visible at small widths in shell and entry headers", () => {
  assert.doesNotMatch(shell, /sr-only (?:sm|md):not-sr-only">\{t\(\{ en: "Urgent help"/);
  assert.equal((shell.match(/<span>\{t\(\{ en: "Urgent help", bn: "জরুরি সাহায্য" \}\)\}<\/span>/g) ?? []).length, 2);
});

test("F7 provider/supporter homes drop duplicate sign-out/account; tasks and queue stay", () => {
  const workspace = read("src/features/auth/Workspace.tsx");
  assert.doesNotMatch(workspace, /SignOutButton|href="\/account"/);
  assert.doesNotMatch(workspace, /href="\/account\/poth"|href="\/provider\/bondhon"/); // sidebar/mobile own Poth+Bondhon once
  const supporter = read("src/app/supporter/page.tsx");
  assert.doesNotMatch(supporter, /SignOutButton|AccountWorkspace/);
  assert.match(supporter, /<SupportTasksPanel role="supporter" \/>/);
  assert.doesNotMatch(read("src/features/shonket/care/ProviderInbox.tsx"), /SignOutButton/);
});

test("F8 role label for all roles, notice copy without 'left menu', multi-role hint", () => {
  assert.deepEqual(shellRoleLabel("mother"), { en: "Mother", bn: "মা" });
  assert.deepEqual(shellRoleLabel("supporter"), { en: "Supporter", bn: "সহায়ক" });
  assert.deepEqual(shellRoleLabel("member"), { en: "Member", bn: "সদস্য" });
  assert.deepEqual(shellRoleLabel("provider", ["doctor", "chw"]), { en: "Doctor & health worker", bn: "ডাক্তার ও স্বাস্থ্যকর্মী" });
  assert.match(shell, /t\(roleLabel \?\? shellRoleLabel\(nav\)\)/);
  const notice = read("src/features/auth/RoleRedirectNotice.tsx");
  assert.doesNotMatch(notice, /left|বাম/);
  assert.match(notice, /multiRole/);
  for (const layout of ["app", "provider", "supporter", "account"])
    assert.match(read(`src/app/${layout}/layout.tsx`), /multiRole=\{\(profile\.roles\?\.length \?\? 1\) > 1\}/, layout);
});

test("F9 labels unified ডাক্তার/স্বাস্থ্যকর্মী/সহায়ক in shell/account/sign-in; dual-kind inbox", () => {
  const auth = readdirSync(new URL("../../src/features/auth", import.meta.url), { recursive: true })
    .filter((f) => /\.(tsx|ts)$/.test(String(f)))
    .map((f) => read(`src/features/auth/${f}`)).join("\n");
  assert.doesNotMatch(auth, /সহায়তাকারী|চিকিৎসক|কমিউনিটি স্বাস্থ্যকর্মী/);
  assert.match(read("src/app/provider/page.tsx"), /"doctor_health_worker"/);
  assert.match(read("src/features/shonket/care/ProviderInbox.tsx"), /ডাক্তার ও স্বাস্থ্যকর্মী/);
});

test("F10 warning-signs module tag/back frame; Shusthota nav direct, no redirect hop", () => {
  const safety = shellNavItems("mother").find((i) => i.href === "/app/safety");
  assert.equal(safety.module, "Shonket");
  assert.match(shell, /pathname\?\.startsWith\("\/account\/safety"\)/);
  assert.doesNotMatch(shell, /moduleItem\.module !== "Shonket"/);
  assert.match(shell, /href=\{subPage \? moduleItem\.href : roleNav\.home\}/);
  assert.ok(hrefs("mother").includes("/app/shusthota"));
  assert.ok(!hrefs("mother").includes("/app/wellbeing"));
});

test("F11 bilingual metadata, loading skeleton, html lang, signed-in /safety in-shell for all roles", () => {
  for (const page of ["src/app/app/account/page.tsx", "src/app/account/page.tsx", "src/app/provider/page.tsx",
    "src/app/supporter/page.tsx", "src/app/account/barta/page.tsx", "src/app/account/safety/page.tsx",
    "src/app/app/safety/page.tsx"])
    assert.match(read(page), /title: "[^"]*[ঀ-৿][^"]*·[^"]*"/, page);
  assert.match(read("src/app/app/loading.tsx"), /lang="bn">আনা হচ্ছে…<\/span> <span lang="en">Loading…/);
  assert.match(read("src/app/layout.tsx"), /<html lang="bn"/);
  const proxy = read("src/lib/supabase/proxy.ts");
  assert.match(proxy, /"\/account" \+ pathname/);
  assert.doesNotMatch(proxy, /safety\/calm/); // calm keeps its account twin
});

test("F12 bottom nav warning signs for mother/provider/supporter; member not a single duplicate", () => {
  const mobile = (role) => SHELL_NAV[role].mobile.map((i) => i.href);
  assert.ok(mobile("mother").includes("/app/safety"));
  assert.ok(mobile("provider").includes("/account/safety"));
  assert.ok(mobile("supporter").includes("/account/safety"));
  assert.deepEqual(mobile("member"), ["/account/poth", "/account/safety", "/account"]);
  for (const role of ["mother", "provider", "supporter", "member"])
    assert.ok(SHELL_NAV[role].mobile.length <= 5, role);
});

test("H4 active sidebar item scrolls into view; bottom card email ellipsises, wraps at 200% text", () => {
  assert.match(shell, /\[data-shell-nav\] \[aria-current='page'\]/);
  assert.match(shell, /scrollIntoView\(\{ block: "nearest" \}\)/);
  const css = read("src/features/auth/auth.css");
  assert.match(css, /\.side-user-card-sub \{[^}]*text-overflow: ellipsis/);
  assert.match(css, /html\[data-text-scale="huge"\] \.side-user-card-sub[\s\S]*?overflow-wrap: anywhere/);
});

test("H7 supporter safety card error has a real retry button", () => {
  const cards = read("src/features/shonket/SupporterSafetyCards.tsx");
  assert.match(cards, /role="alert"[^>]*>.*Shared cards could not be checked/s);
  assert.match(cards, /pro-btn pro-btn-secondary min-h-11" onClick=\{\(\) => \{ setState\("loading"\); setRevision/);
});

test("H9 language radios and header toggle share useLanguage as single source", () => {
  assert.match(read("src/components/accessibility/AccessPreferencesPanel.tsx"), /value=\{language\}/);
  assert.match(read("src/features/adapt/components/AdaptSettingsPanel.tsx"), /value=\{language\}/);
  assert.doesNotMatch(read("src/features/adapt/components/AdaptSettingsPanel.tsx"), /value=\{prefs\.language/);
  assert.match(shell, /aria-pressed=\{language === "bn"\}/);
});

test("M8 sign-out lands with a visible signed-out banner", () => {
  const signIn = read("src/features/auth/EmailSignIn.tsx");
  assert.match(signIn, /You have signed out\. Sign in again/);
  assert.match(signIn, /data-banner="true"/);
  assert.match(read("src/features/auth/SignOutButton.tsx"), /status=signed-out/);
});

test("M9 no duplicate sign-out, member account not stacked, breadcrumb is role home", () => {
  assert.doesNotMatch(read("src/app/supporter/page.tsx"), /SignOutButton/);
  assert.doesNotMatch(read("src/features/auth/Workspace.tsx"), /SignOutButton/);
  assert.deepEqual(hrefs("member"), ["/account", "/account/poth", "/account/safety"]);
  assert.match(shell, /homeItem \?\? \{ en: "Home"/);
});

test("M12 safety 999 wraps not clips; document title follows UI language; skeleton bilingual", () => {
  const css = read("src/features/shonket/shonket.module.css");
  assert.match(css, /\.sotCall999 \{ display: flex; flex-wrap: wrap;/);
  assert.match(shell, /document\.title = `\$\{t\(current\)\}/);
  assert.match(read("src/app/app/loading.tsx"), /Loading…/);
});

test("LOW pill below drawer, supporter ID hidden, invite disabled reason", () => {
  const pill = read("src/features/voice/prohor-voice.css");
  assert.match(pill, /z-index: 45;/);
  assert.match(pill, /bottom: calc\(5\.5rem/);
  const panel = read("src/features/auth/account/SupportersPanel.tsx");
  assert.match(panel, /showId \? t\(\{ en: "Hide ID"/);
  assert.match(panel, /Paste the full 64-character invitation code to enable Accept/);
});
