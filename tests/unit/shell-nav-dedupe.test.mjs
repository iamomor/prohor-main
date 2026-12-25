// Shell/nav dedupe round (Shusthota deep report P2-8 + shell partials).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const { SHELL_NAV, shellNavItems } = await loadTs(new URL("../../src/features/auth/shell-nav.ts", import.meta.url));

test("no role sidebar repeats a destination; mother prints Shonket tag once", () => {
  for (const role of Object.keys(SHELL_NAV)) {
    const hrefs = shellNavItems(role).map((i) => i.href);
    assert.equal(new Set(hrefs).size, hrefs.length, role);
    const mobile = SHELL_NAV[role].mobile.map((i) => i.href);
    assert.equal(new Set(mobile).size, mobile.length, `${role} mobile`);
  }
  const printed = shellNavItems("mother").filter((i) => i.module && !i.hideModuleLabel).map((i) => i.module);
  assert.equal(printed.filter((m) => m === "Shonket").length, 1);
  // Both distinct Shonket destinations stay reachable.
  const hrefs = shellNavItems("mother").map((i) => i.href);
  assert.ok(hrefs.includes("/app/care") && hrefs.includes("/app/safety"));
});

test("doctor/CHW header has no duplicate Poth/Bondhon buttons", () => {
  const ws = read("src/features/auth/Workspace.tsx");
  assert.doesNotMatch(ws, /\/account\/poth|\/provider\/bondhon/);
});

test("signed-in contexts link in-shell safety, not public /safety", () => {
  for (const f of ["src/features/shusthota/ShusthotaRail.tsx", "src/features/shusthota/CalmSupport.tsx",
    "src/features/shusthota/weather/OutsideToday.tsx", "src/features/dashboard/MotherDashboard.tsx"])
    assert.doesNotMatch(read(f), /href="\/safety/, f);
  assert.match(read("src/features/barta/BartaHelpCard.tsx"), /app: \[\s*\{ href: "\/app\/safety"/);
  assert.match(read("src/features/shusthota/FiveMinutes.tsx"), /useSafetyBase/);
  // Bondhon original provider nav restored on main (UI restore) keeps its
  // /poth link; the emergency link beside it stays in-shell.
  assert.match(read("src/features/bondhon/BondhonWorkspace.tsx"), /href="\/account\/poth#poth-sos"/);
});

test("duplicate module nav only where sidebar absent", () => {
  assert.match(read("src/features/jibonrekha/AccountRecords.tsx"), /jr-module-links lg:hidden/);
  const css = read("src/features/shusthota/shusthota-v6.css");
  assert.match(css, /@media\(min-width:1281px\)\{\s*\.sv6 \.rail \.conn\{display:none\}/);
  assert.match(css, /\.sv6 \.rail \.help\{order:-1\}/);
});

test("#share anchor mounts deferred section and lands on it", () => {
  const o = read("src/features/shusthota/ShusthotaOverview.tsx");
  assert.match(o, /window\.location\.hash === `#\$\{anchorId\}`/);
  assert.match(o, /addEventListener\("hashchange"/);
  assert.match(o, /getElementById\(anchorId\)\?\.scrollIntoView\(\)/);
});

test("drawer labelled/controlled, global Escape, profile card never shrinks", () => {
  const shell = read("src/features/auth/AuthShell.tsx");
  assert.match(shell, /aria-controls="auth-menu-drawer"/);
  assert.match(shell, /id="auth-menu-drawer"/);
  assert.match(shell, /document\.addEventListener\("keydown", onKey\)/);
  assert.match(read("src/features/auth/auth.css"), /\.side-user-card-main \{\s*flex: 1 1 auto;/);
});
