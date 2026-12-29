// Role sidebar fix (2026-12-24): provider/supporter/member account pages had
// no sidebar and no visible logout; only mother got the app shell. Every
// signed-in role now gets the same sidebar with role-filtered destinations.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const { SHELL_NAV, shellNavItems, shellNavForStage, providerKindLabel } = await loadTs(
  new URL("../../src/features/auth/shell-nav.ts", import.meta.url),
);

const hrefs = (role) => shellNavItems(role).map((i) => i.href);
const MOTHER_ONLY = ["/app", "/app/jibonrekha", "/app/ask", "/app/care", "/app/bondhon",
  "/app/bujhi", "/app/shusthota", "/app/poth", "/app/accessibility", "/app/account"];

test("mother sidebar keeps her modules", () => {
  for (const href of MOTHER_ONLY.slice(0, 9)) assert.ok(hrefs("mother").includes(href), href);
  assert.equal(SHELL_NAV.mother.home, "/app");
  assert.equal(SHELL_NAV.mother.accountHref, "/app/account");
});

test("provider (doctor + CHW) sidebar: own destinations only, no mother modules", () => {
  assert.deepEqual(hrefs("provider"), ["/provider", "/provider/bondhon", "/account/poth", "/account", "/account/safety"]);
  for (const href of MOTHER_ONLY) assert.ok(!hrefs("provider").includes(href), href);
  assert.equal(SHELL_NAV.provider.urgentHref, "/account/safety");
});

test("supporter sidebar: own destinations only, no mother/provider modules", () => {
  assert.deepEqual(hrefs("supporter"), ["/supporter", "/account/poth", "/account", "/account/safety"]);
  for (const href of [...MOTHER_ONLY, "/provider", "/provider/bondhon"])
    assert.ok(!hrefs("supporter").includes(href), href);
});

test("member sidebar: account + Poth + warning signs", () => {
  assert.deepEqual(hrefs("member"), ["/account", "/account/poth", "/account/safety"]);
});

test("every role has mobile bottom nav within its own destinations", () => {
  for (const role of ["mother", "provider", "supporter", "member"]) {
    assert.ok(SHELL_NAV[role].mobile.length >= 1, role);
    for (const item of SHELL_NAV[role].mobile)
      assert.ok(hrefs(role).includes(item.href) || item.href === SHELL_NAV[role].home, `${role} ${item.href}`);
  }
});

test("layouts pass role nav into the shell (sidebar + logout for all roles)", () => {
  assert.match(read("src/app/provider/layout.tsx"), /<AuthShell nav="provider" userName=/);
  assert.match(read("src/app/supporter/layout.tsx"), /<AuthShell nav="supporter" userName=/);
  assert.match(read("src/app/account/layout.tsx"), /<AuthShell nav=\{profile\.isAdmin \? "admin" : profile\.role\} userName=/);
  assert.match(read("src/app/app/layout.tsx"), /<AuthShell nav="mother" userName=/);
});

test("shell renders sidebar + visible SignOutButton whenever nav is set", () => {
  const shell = read("src/features/auth/AuthShell.tsx");
  assert.match(shell, /if \(nav\) \{/);
  assert.match(shell, /<SignOutButton variant="icon" className="side-user-card-signout" \/>/);
  assert.match(shell, /roleNav\.sections\.map/);
  assert.match(shell, /roleNav\.mobile\.map/);
  // Accessibility panel + language + urgent help stay in the header for all roles.
  assert.match(shell, /\{accessPanel\(\)\}/);
  assert.match(shell, /href=\{roleNav\.urgentHref\}/);
});

test("role mismatch redirect carries an honest notice, mother modules stay guarded", () => {
  assert.match(read("src/lib/auth/require-workspace.ts"), /redirect\(`\/account\?notice=\$\{role\}`\)/);
  assert.match(read("src/app/app/layout.tsx"), /requireWorkspace\("mother"\)/);
  assert.match(read("src/app/app/shusthota/page.tsx"), /requireWorkspace\("mother"\)/);
  assert.match(read("src/app/account/page.tsx"), /RoleRedirectNotice/);
});

test("sign-out action posts to server then leaves protected pages", () => {
  const btn = read("src/features/auth/SignOutButton.tsx");
  assert.match(btn, /fetch\("\/auth\/sign-out", \{ method: "POST"/);
  assert.match(btn, /window\.location\.assign\("\/sign-in\?status=signed-out"\)/);
});

// --- Shell faults round (2026-12-24): two-click links, logout below fold,
// --- doctor/CHW leaving the shell via public /safety, CHW label.

test("signed-in non-mother roles keep warning signs + urgent help in shell, public /safety unchanged", () => {
  for (const role of ["provider", "supporter", "member"]) {
    assert.ok(hrefs(role).includes("/account/safety"), role);
    assert.ok(!hrefs(role).includes("/safety"), role);
    assert.equal(SHELL_NAV[role].urgentHref, "/account/safety", role);
  }
  assert.equal(SHELL_NAV.mother.urgentHref, "/app/safety");
  assert.ok(hrefs("mother").includes("/app/safety"));
  // Public page still public frame for signed-out visitors.
  assert.match(read("src/app/(marketing)/safety/page.tsx"), /ShonketPublicFrame/);
  // In-shell variant + subpages render the same reviewed Shonket content.
  assert.match(read("src/app/account/safety/page.tsx"), /<ShonketExperience \/>/);
  assert.match(read("src/app/account/safety/information/page.tsx"), /<WarningSigns \/>/);
  assert.match(read("src/app/account/safety/information/[slug]/page.tsx"), /<WarningDetail slug=\{slug\} \/>/);
  assert.match(read("src/app/account/safety/first-24-hours/page.tsx"), /<FirstDayWatch \/>/);
  // Shonket internal links stay in the shell they started in.
  const base = read("src/features/shonket/safety-base.ts");
  assert.match(base, /startsWith\("\/account\/"\)\) return "\/account\/safety"/);
  assert.match(base, /startsWith\("\/app\/"\)\) return "\/app\/safety"/);
});

test("account item highlights exact only, so /account/safety is not Account", () => {
  for (const role of ["provider", "supporter", "member"]) {
    const item = shellNavItems(role).find((i) => i.href === "/account");
    assert.equal(item.exact, true, role);
    const safety = shellNavItems(role).find((i) => i.href === "/account/safety");
    assert.equal(safety.bn, "সতর্কতার লক্ষণ", role);
  }
  // Header title picks the longest matching href.
  assert.match(read("src/features/auth/AuthShell.tsx"), /sort\(\(a, b\) => b\.href\.length - a\.href\.length\)/);
});

test("CHW label is distinct from doctor in sidebar and account", () => {
  assert.deepEqual(providerKindLabel(["chw"]), { en: "Community health worker", bn: "স্বাস্থ্যকর্মী" });
  assert.deepEqual(providerKindLabel(["doctor"]), { en: "Doctor", bn: "ডাক্তার" });
  assert.deepEqual(providerKindLabel(["doctor", "chw"]), { en: "Doctor & health worker", bn: "ডাক্তার ও স্বাস্থ্যকর্মী" });
  assert.deepEqual(providerKindLabel(undefined), { en: "Care provider", bn: "সেবাদাতা" });
  assert.match(read("src/app/provider/layout.tsx"), /roleLabel=\{roleLabel\}/);
  assert.match(read("src/app/account/layout.tsx"), /roleLabel=\{roleLabel\}/);
  assert.match(read("src/features/auth/AuthShell.tsx"), /side-user-card-sub" title=\{userEmail\?\.trim\(\) \|\| undefined\}>\{userEmail\?\.trim\(\) \|\| t\(roleLabel \?\? shellRoleLabel\(nav\)\)\}/);
  // Account page role pills/card use the same distinct label.
  assert.match(read("src/features/auth/account/account-copy.ts"), /role === "provider" \? t\(providerKindLabel\(providerKinds\)\)/);
  assert.match(read("src/features/auth/AccountWorkspace.tsx"), /roleName\(r\.role, t, account\.provider\?\.kinds\)/);
  assert.match(read("src/features/auth/account/ProfilePanel.tsx"), /roleName\(membership\.role, t, account\.provider\?\.kinds\)/);
});

test("logout is pinned at sidebar bottom: nav scrolls, footer shrink-0 outside nav", () => {
  const shell = read("src/features/auth/AuthShell.tsx");
  assert.match(shell, /className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto"/);
  const navEnd = shell.indexOf("</nav>");
  const footer = shell.indexOf('<div className="shrink-0">');
  const signOut = shell.indexOf("<SignOutButton");
  assert.ok(navEnd > 0 && footer > navEnd && signOut > footer, "sign-out pinned below scrolling nav");
  // Whole sidebar no longer scrolls (that put logout below the fold).
  assert.match(shell, /sticky top-0 h-dvh gap-8 overflow-hidden/);
  assert.doesNotMatch(shell, /h-dvh gap-8 overflow-y-auto/);
});

test("sidebar links register one click: drawer closes on route change, pending + loading feedback", () => {
  const shell = read("src/features/auth/AuthShell.tsx");
  // No close-in-onClick unmounting the clicked drawer link.
  assert.doesNotMatch(shell, /sidebar\(\(\) => setMenuOpen\(false\)\)/);
  assert.match(shell, /if \(menuRoute !== routePath\) \{\s*setMenuRoute\(routePath\);\s*setMenuOpen\(false\);/);
  assert.match(shell, /sidebar\(closeIfCurrentPage\)/);
  // Nav links show pending state; no preventDefault on sidebar links.
  assert.match(shell, /useLinkStatus/);
  assert.match(shell, /<NavPending label=/);
  // Non-mother segments get the same instant loading skeleton as /app.
  for (const seg of ["provider", "supporter", "account"])
    assert.match(read(`src/app/${seg}/loading.tsx`), /export \{ default \} from "..\/app\/loading"/, seg);
});

test("mother nav surfaces stage needs by reorder only (S3 Poth first, S4 warning signs first)", () => {
  const explore = (stage) => shellNavForStage("mother", stage).sections[1].items.map((i) => i.href);
  const base = explore(null);
  assert.deepEqual(explore("early_pregnancy"), base);
  assert.deepEqual(explore("pregnancy_continuity"), base);
  assert.deepEqual(explore("early_motherhood"), base);
  assert.deepEqual(explore("birth_preparation").slice(0, 2), ["/app/poth", "/app/safety"]);
  assert.deepEqual(explore("postpartum_recovery").slice(0, 2), ["/app/safety", "/app/poth"]);
  // Nothing removed or renamed: same href set, same labels, mobile untouched.
  for (const stage of ["birth_preparation", "postpartum_recovery"]) {
    const nav = shellNavForStage("mother", stage);
    assert.deepEqual([...explore(stage)].sort(), [...base].sort());
    assert.deepEqual(nav.mobile, SHELL_NAV.mother.mobile);
    for (const item of nav.sections[1].items) {
      const original = SHELL_NAV.mother.sections[1].items.find((i) => i.href === item.href);
      assert.equal(item.en, original.en);
      assert.equal(item.bn, original.bn);
    }
  }
  // S3 keeps "My pregnancy"; after birth it still reads "My journey".
  const journey = (stage) => shellNavForStage("mother", stage).sections[0].items
    .find((i) => i.href === "/app/jibonrekha").en;
  assert.equal(journey("birth_preparation"), "My pregnancy");
  assert.equal(journey("postpartum_recovery"), "My journey");
  assert.equal(journey("early_motherhood"), "My journey");
  // Loading stage: neutral journey label, no pregnancy flash.
  assert.equal(shellNavForStage("mother", null, true).sections[0].items.find((i) => i.href === "/app/jibonrekha").en, "My journey");
  assert.equal(journey(null), "My pregnancy");
  // Other roles never get stage nav.
  for (const role of ["provider", "supporter", "member"])
    assert.equal(shellNavForStage(role, "birth_preparation"), SHELL_NAV[role]);
});

test("admin sidebar: admin panel only, no care destinations", () => {
  assert.deepEqual(hrefs("admin"), ["/account/admin#overview", "/account/admin#users",
    "/account/admin#approvals", "/account/admin#business", "/account/admin#feedback", "/account/admin#system"]);
  for (const href of [...MOTHER_ONLY, "/provider", "/provider/bondhon", "/supporter", "/account", "/account/poth", "/account/safety"])
    assert.ok(!hrefs("admin").includes(href), href);
  assert.equal(SHELL_NAV.admin.home, "/account/admin");
  assert.equal(SHELL_NAV.admin.accountHref, "/account/admin");
  for (const item of SHELL_NAV.admin.mobile)
    assert.ok(hrefs("admin").includes(item.href), item.href);
  // No care role gets an admin destination.
  for (const role of ["mother", "provider", "supporter", "member"])
    for (const href of hrefs(role)) assert.ok(!href.startsWith("/account/admin"), `${role} ${href}`);
  // Admin workspaces stay guarded: care layouts redirect admins to the panel.
  assert.match(read("src/lib/auth/require-workspace.ts"), /if \(await currentIsAdmin\(identity\.profile\.user_id\)\) redirect\("\/account\/admin"\)/);
  assert.match(read("src/app/account/page.tsx"), /if \(profile\.isAdmin\) redirect\("\/account\/admin"\)/);
});
