// Role sidebar fix (2026-12-24): provider/supporter/member account pages had
// no sidebar and no visible logout; only mother got the app shell. Every
// signed-in role now gets the same sidebar with role-filtered destinations.
// Round 3: Poth is in every role's sidebar (/account/poth for non-mothers).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const { SHELL_NAV, shellNavItems } = await loadTs(
  new URL("../../src/features/auth/shell-nav.ts", import.meta.url),
);

const hrefs = (role) => shellNavItems(role).map((i) => i.href);
const MOTHER_ONLY = ["/app", "/app/jibonrekha", "/app/ask", "/app/care", "/app/bondhon",
  "/app/bujhi", "/app/wellbeing", "/app/poth", "/app/accessibility", "/app/account"];

test("mother sidebar keeps her modules", () => {
  for (const href of MOTHER_ONLY.slice(0, 9)) assert.ok(hrefs("mother").includes(href), href);
  assert.equal(SHELL_NAV.mother.home, "/app");
  assert.equal(SHELL_NAV.mother.accountHref, "/app/account");
});

test("provider (doctor + CHW) sidebar: own destinations only, no mother modules", () => {
  assert.deepEqual(hrefs("provider"), ["/provider", "/provider/bondhon", "/account/poth", "/account", "/safety"]);
  for (const href of MOTHER_ONLY) assert.ok(!hrefs("provider").includes(href), href);
  assert.equal(SHELL_NAV.provider.urgentHref, "/safety");
});

test("supporter sidebar: own destinations only, no mother/provider modules", () => {
  assert.deepEqual(hrefs("supporter"), ["/supporter", "/account/poth", "/account", "/safety"]);
  for (const href of [...MOTHER_ONLY, "/provider", "/provider/bondhon"])
    assert.ok(!hrefs("supporter").includes(href), href);
});

test("member sidebar: account + Poth + warning signs", () => {
  assert.deepEqual(hrefs("member"), ["/account", "/account/poth", "/safety"]);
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
  assert.match(read("src/app/account/layout.tsx"), /<AuthShell nav=\{profile\.role\} userName=/);
  assert.match(read("src/app/app/layout.tsx"), /<AuthShell nav="mother" userName=/);
});

test("shell renders sidebar + visible SignOutButton whenever nav is set", () => {
  const shell = read("src/features/auth/AuthShell.tsx");
  assert.match(shell, /if \(nav\) \{/);
  assert.match(shell, /<SignOutButton className="flex min-h-11/);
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
