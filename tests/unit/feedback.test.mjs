// Slice C (2026-12-25): sidebar footer (feedback + bottom user card +
// sign-out icon) and the feedback pipeline dialog -> API -> RPC -> inbox.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const logic = await loadTs(new URL("../../src/features/feedback/feedback-logic.ts", import.meta.url));
const {
  FEEDBACK_MESSAGE_MAX, canSendFeedback, countCodePoints, feedbackCounter,
  feedbackErrorKind, isFeedbackPagePath, parseFeedbackFilter, parseFeedbackItem,
  validateFeedbackInput, validateFeedbackStatusUpdate,
} = logic;
const UUID = "123e4567-e89b-12d3-a456-426614174000";

test("counter counts code points and renders Bangla digits", () => {
  assert.equal(countCodePoints("আমি🙂"), 4);
  assert.equal(feedbackCounter("", "bn"), "০/২০০০");
  assert.equal(feedbackCounter("abc", "bn"), "৩/২০০০");
  assert.equal(feedbackCounter("abc", "en"), "3/2000");
});

test("send disabled when empty/whitespace or over 2000 code points", () => {
  assert.equal(canSendFeedback("idea", ""), false);
  assert.equal(canSendFeedback("idea", "   \n "), false);
  assert.equal(canSendFeedback("idea", "ভালো"), true);
  assert.equal(canSendFeedback("problem", "ক".repeat(FEEDBACK_MESSAGE_MAX)), true);
  assert.equal(canSendFeedback("problem", "ক".repeat(FEEDBACK_MESSAGE_MAX + 1)), false);
  assert.equal(canSendFeedback("other", "🙂".repeat(FEEDBACK_MESSAGE_MAX)), true);
  assert.equal(canSendFeedback("nope", "hello"), false);
});

test("input validation is strict: no client identity, path only, uuid retry key", () => {
  const ok = validateFeedbackInput({ category: "idea", message: "  hello  ", pagePath: "/app/ask", retryKey: UUID });
  assert.deepEqual(ok, { ok: true, value: { category: "idea", message: "hello", pagePath: "/app/ask", retryKey: UUID } });
  for (const bad of [
    { category: "idea", message: "x", pagePath: "/app", retryKey: UUID, email: "a@b.c" },
    { category: "idea", message: "x", pagePath: "/app", retryKey: UUID, userId: UUID },
    { category: "idea", message: "x", pagePath: "https://evil.example/app", retryKey: UUID },
    { category: "idea", message: "x", pagePath: "//evil.example", retryKey: UUID },
    { category: "idea", message: "x", pagePath: "/app?token=secret", retryKey: UUID },
    { category: "idea", message: "x", pagePath: "/app#frag", retryKey: UUID },
    { category: "idea", message: "x", pagePath: "/app", retryKey: "not-a-uuid" },
    { category: "idea", message: "x".repeat(2001), pagePath: "/app", retryKey: UUID },
    null, [], "x",
  ]) assert.equal(validateFeedbackInput(bad).ok, false, JSON.stringify(bad));
  assert.equal(isFeedbackPagePath("/"), true);
  assert.equal(isFeedbackPagePath("/account/admin"), true);
});

test("admin filter/status validation and honest error kinds", () => {
  assert.equal(parseFeedbackFilter(null), "new");
  assert.equal(parseFeedbackFilter("all"), "all");
  assert.equal(parseFeedbackFilter("read"), null);
  assert.deepEqual(validateFeedbackStatusUpdate({ id: UUID, status: "read" }),
    { ok: true, value: { id: UUID, status: "read" } });
  assert.equal(validateFeedbackStatusUpdate({ id: UUID, status: "new" }).ok, false);
  assert.equal(validateFeedbackStatusUpdate({ id: UUID, status: "read", extra: 1 }).ok, false);
  assert.equal(feedbackErrorKind(429, "rate_limited"), "rate_limited");
  assert.equal(feedbackErrorKind(503, "migration_pending"), "migration_pending");
  assert.equal(feedbackErrorKind(403, "admin_not_registered"), "admin_not_registered");
  assert.equal(feedbackErrorKind(503, "unavailable"), "unavailable");
});

test("inbox rows are parsed strictly, malformed rows dropped", () => {
  const row = { id: UUID, category: "problem", message: "ভাঙা", pagePath: "/app/poth",
    role: "mother", status: "new", displayName: "Nila", email: "n@example.com",
    createdAt: "2026-12-25T00:00:00.000Z", updatedAt: "2026-12-25T00:00:00.000Z" };
  assert.equal(parseFeedbackItem(row).message, "ভাঙা");
  assert.equal(parseFeedbackItem({ ...row, status: "bogus" }), null);
  assert.equal(parseFeedbackItem({ ...row, pagePath: "https://x" }), null);
  assert.equal(parseFeedbackItem(null), null);
});

test("sidebar footer: one bottom card, feedback row inside it, icon sign-out, mobile chip kept", () => {
  const shell = read("src/features/auth/AuthShell.tsx");
  assert.doesNotMatch(shell, /prohor-secondary-panel|Private by design|Your space, your choices|side-account/);
  const nav = shell.indexOf("data-shell-nav");
  const card = shell.indexOf('className="side-user-card"');
  const signOut = shell.indexOf('<SignOutButton variant="icon"');
  const feedback = shell.indexOf("<SendFeedbackButton />");
  // Reference order inside the single card: user row + sign-out, then the
  // Send feedback row below the divider — never a pill above the card.
  assert.ok(nav > 0 && card > nav && signOut > card && feedback > signOut);
  assert.match(shell, /userEmail\?: string \| null/);
  assert.match(shell, /href=\{roleNav\.accountHref\}[\s\S]*?className="side-user-card-main"/);
  assert.match(shell, /side-user-card-avatar/);
  assert.match(shell, /userEmail\?\.trim\(\) \|\| t\(roleLabel \?\? shellRoleLabel\(nav\)\)/);
  assert.match(shell, /className="sr-only">[\s\S]*?My account & roles/);
  assert.match(shell, /multiRole \? ` · \$\{t\(\{ en: "More roles in Account"/);
  // Mobile header chip unchanged.
  assert.match(shell, /className="account-chip lg:!hidden"/);
  for (const layout of ["app", "provider", "supporter", "account"])
    assert.match(read(`src/app/${layout}/layout.tsx`), /userEmail=\{profile\.email\}/, layout);
  const css = read("src/features/auth/auth.css");
  assert.match(css, /\.side-user-card \{/);
  assert.match(css, /\.side-user-card-row \{/);
  // One card: zero gap/padding between profile row and feedback row,
  // clipped to the card radius, and large-controls mode cannot reopen
  // a gap via the global :has(button) rule.
  assert.match(css, /\.side-user-card \{[^}]*display: grid;[^}]*gap: 0;[^}]*padding: 0;[^}]*overflow: hidden;/);
  assert.match(css, /html\[data-large-controls="true"\] \.side-user-card \{[^}]*gap: 0;/);
  const feedbackCss = read("src/features/feedback/feedback.css");
  // Divider above the in-card feedback row; no separate pill. The
  // two-class child selector outranks global button pill styling:
  // no margin, no side/bottom border, no shadow, transparent ground.
  assert.match(feedbackCss, /\.side-user-card > \.feedback-trigger-row \{[^}]*margin: 0;[^}]*border-top: 1px solid[^}]*border-inline: 0;[^}]*border-bottom: 0;[^}]*background: transparent;[^}]*box-shadow: none;/);
  assert.doesNotMatch(read("src/features/feedback/SendFeedbackButton.tsx"), /rounded-pill/);
  assert.doesNotMatch(css, /prohor-secondary-panel|side-account/);
  const btn = read("src/features/auth/SignOutButton.tsx");
  assert.match(btn, /variant\?: "default" \| "icon"/);
  assert.match(btn, /aria-label=\{variant === "icon" \? label : undefined\}/);
  assert.match(btn, /window\.location\.assign\("\/sign-in\?status=signed-out"\)/); // body unchanged
});

test("dialog: Idea pre-selected, radio pills, no maxLength, draft state only, honest errors", () => {
  const dialog = read("src/features/feedback/SendFeedbackButton.tsx");
  assert.match(dialog, /useState<FeedbackCategory>\("idea"\)/);
  assert.match(dialog, /type="radio"/);
  assert.doesNotMatch(dialog, /maxLength/);
  assert.doesNotMatch(dialog, /localStorage\.|sessionStorage\./);
  assert.match(dialog, /<AppDialog bare open=\{open\} onClose=\{close\} labelledBy=\{titleId\}[^>]*className="feedback-dialog">/);
  // Reference modal copy/layout (EN), Bangla labels kept.
  assert.ok(dialog.includes("Tell us what works, what doesn't, or what you'd like next."));
  assert.ok(dialog.includes("What would make PROHOR better for you?"));
  assert.match(dialog, /feedback-category-row/);
  assert.match(dialog, /data-selected=\{category === value\}/);
  const dialogCss = read("src/features/feedback/feedback.css");
  assert.match(dialogCss, /\.feedback-dialog \{[\s\S]*?border-radius: 1rem;/);
  assert.match(dialogCss, /\.feedback-category\[data-selected="true"\] \{[\s\S]*?border-color: var\(--pro-primary\);[\s\S]*?var\(--pro-surface\)/);
  assert.match(dialogCss, /\.feedback-send \{[\s\S]*?width: 100%;[\s\S]*?background: var\(--pro-primary\);/);
  assert.match(dialogCss, /\.feedback-counter \{[\s\S]*?text-align: end;/);
  assert.match(dialog, /useId\(\)/);
  assert.match(dialog, /disabled=\{!canSend\}/);
  assert.match(dialog, /role="alert"/);
  assert.match(dialog, /role="status"/);
  assert.match(dialog, /fetch\("\/api\/feedback", \{/);
  assert.match(dialog, /body: JSON\.stringify\(\{\s*category,\s*message: message\.trim\(\),\s*pagePath,\s*retryKey: retry\.current\.key,\s*\}\)/);
  assert.match(dialog, /rate_limited/);
  assert.match(dialog, /migration_pending/);
  assert.match(dialog, /feedbackCounter\(message, language\)/);
});

test("API: same-origin, bounded 16384, zod strict, server identity, error mapping", () => {
  const server = read("src/app/api/feedback/server.ts");
  assert.match(server, /sameOriginPost\(request, siteOrigin/);
  assert.match(server, /boundedJson\(request, 16384\)/);
  assert.match(server, /readIdentity\(db\)/);
  for (const code of ["PT429", "22023", "42501", "PGRST202", "migration_pending", "admin_not_registered"])
    assert.ok(server.includes(code), code);
  const route = read("src/app/api/feedback/route.ts");
  assert.match(route, /z\.strictObject\(\{/);
  assert.match(route, /rpc\("prohor_feedback_submit"/);
  assert.doesNotMatch(route, /user_id|p_user|p_email|p_role/);
  const admin = read("src/app/api/feedback/admin/route.ts");
  assert.match(admin, /rpc\("prohor_feedback_inbox"/);
  assert.match(admin, /rpc\("prohor_feedback_set_status"/);
  assert.match(admin, /z\.strictObject\(\{/);
});

test("migration: idempotent, RLS force, select-only, RPC rate/idempotency/admin", () => {
  const sql = read("supabase/migrations/20261225040000_user_feedback.sql");
  assert.match(sql, /create table if not exists public\.user_feedback/);
  assert.match(sql, /add column if not exists/);
  assert.match(sql, /drop policy if exists user_feedback_self_or_admin_read/);
  assert.match(sql, /create or replace function public\.prohor_feedback_submit/);
  assert.match(sql, /alter table public\.user_feedback force row level security/);
  assert.match(sql, /revoke all on public\.user_feedback from public, anon, authenticated, service_role/);
  assert.match(sql, /grant select on public\.user_feedback to authenticated/);
  assert.doesNotMatch(sql, /grant (insert|update|delete)[^;]*user_feedback/);
  assert.match(sql, /user_id = \(select auth\.uid\(\)\) or \(select public\.prohor_is_admin\(\)\)/);
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /unique \(user_id, retry_key\)/);
  assert.match(sql, /recent_hour >= 5 or recent_day >= 20/);
  assert.match(sql, /errcode = 'PT429'/);
  assert.match(sql, /role_snapshot/);
  assert.match(sql, /prohor_is_admin\(\)/);
  assert.match(sql, /revoke all on function %s from public, anon, authenticated, service_role/);
  assert.match(sql, /grant execute on function[\s\S]*to authenticated/);
  assert.match(sql, /notify pgrst, 'reload schema'/);
  assert.match(sql, /20261224100000/); // prerequisite named
});

test("admin inbox below DoctorOnboarding; contracts registered; owner email wired", () => {
  const page = read("src/app/account/admin/page.tsx");
  assert.ok(page.indexOf("<FeedbackInbox />") > page.indexOf("<DoctorOnboarding />"));
  const inbox = read("src/features/feedback/FeedbackInbox.tsx");
  assert.match(inbox, /\/api\/feedback\/admin\?status=\$\{filter\}/);
  assert.match(inbox, /Mark read/);
  assert.match(inbox, /Resolve/);
  assert.match(inbox, /aria-pressed=\{filter === value\}/);
  const contracts = read("src/lib/contracts/current-api.ts");
  for (const route of ['"POST /api/feedback"', '"GET /api/feedback/admin"', '"POST /api/feedback/admin"'])
    assert.ok(contracts.includes(route), route);
  const docs = read("docs/architecture/api-contracts.md");
  for (const route of ["`POST /api/feedback`", "`GET /api/feedback/admin`", "`POST /api/feedback/admin`"])
    assert.ok(docs.includes(route), route);
  // The inbox UI and admin route send no mail; the submit route delegates
  // to ./email after saving, only for a new (non-duplicate) item.
  for (const src of [inbox, read("src/app/api/feedback/admin/route.ts")])
    assert.doesNotMatch(src, /sendMail|nodemailer|resend|smtp/i);
  const route = read("src/app/api/feedback/route.ts");
  assert.match(route, /if \(!duplicate\) await notifyFeedbackEmail\(item\);/);
  const mailer = read("src/app/api/feedback/email.ts");
  assert.match(mailer, /RESEND_API_KEY/);
  assert.match(mailer, /FEEDBACK_NOTIFY_EMAIL/);
  assert.match(mailer, /Idempotency-Key/);
  assert.doesNotMatch(mailer, /throw/); // mail failure never fails the send
});

test("owner email payload: category label, reply-to sender, escaped message", async () => {
  const emailLogic = await loadTs(
    new URL("../../src/features/feedback/feedback-email-logic.ts", import.meta.url));
  const { buildFeedbackEmail, parseFeedbackNotifyEmails } = emailLogic;
  assert.deepEqual(parseFeedbackNotifyEmails(" Owner@Example.com, bad, owner@example.com "),
    ["owner@example.com"]);
  assert.deepEqual(parseFeedbackNotifyEmails(""), []);
  assert.deepEqual(parseFeedbackNotifyEmails(undefined), []);
  const item = {
    id: UUID, category: "problem", message: "বাটন <কাজ> করছে না & আটকে যায়",
    pagePath: "/app", role: "mother", displayName: "Nila\r\nBcc: x@y.z",
    email: "nila@example.com", createdAt: "2026-12-29T05:38:00.000Z",
  };
  const payload = buildFeedbackEmail(item, ["owner@example.com"],
    "Prohor <onboarding@resend.dev>", "https://prohor-main.vercel.app/");
  assert.deepEqual(payload.to, ["owner@example.com"]);
  assert.equal(payload.reply_to, "nila@example.com");
  assert.match(payload.subject, /^\[প্রহর মতামত\] সমস্যা — Nila Bcc: x@y\.z$/);
  assert.doesNotMatch(payload.subject, /[\r\n]/);
  assert.ok(payload.text.includes("বাটন <কাজ> করছে না & আটকে যায়"));
  assert.ok(payload.text.includes("https://prohor-main.vercel.app/account/admin"));
  assert.ok(payload.html.includes("&lt;কাজ&gt;"));
  assert.ok(!payload.html.includes("<কাজ>"));
  // No notify address or no sender identity: no payload / no reply-to.
  assert.equal(buildFeedbackEmail(item, [], "Prohor <onboarding@resend.dev>", "https://x"), null);
  const anon = buildFeedbackEmail({ ...item, email: null, displayName: null },
    ["owner@example.com"], "Prohor <onboarding@resend.dev>", "https://x");
  assert.equal(anon.reply_to, undefined);
  assert.match(anon.subject, /প্রহর ব্যবহারকারী/);
});
