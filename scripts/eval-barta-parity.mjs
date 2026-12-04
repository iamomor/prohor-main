// Barta B18 parity, against a LOCAL server. Headline: each Bangla question in the 808 bank that is
// directly followed by its English version (same topic) is asked in its own language, and we count how
// often both reach the same reviewed outcome (same status and reason, same cited source passages).
// Also: all 808 asked with both answer languages (routing reads the question, so this should be ~100%).
// Usage: node scripts/eval-barta-parity.mjs [http://127.0.0.1:3100] [out.json]
import { readFileSync, writeFileSync } from "node:fs";

const base = new URL(process.argv[2] ?? "http://127.0.0.1:3100");
if (!["localhost", "127.0.0.1"].includes(base.hostname)) throw new Error("Use a local review server.");
const bank = JSON.parse(readFileSync(new URL("../src/features/barta/question-bank-prompts.json", import.meta.url), "utf8"));
let calls = 0;

async function ask(question, language) {
  calls++;
  // Each call gets its own synthetic client address so the local per-client limiter does not skew the run.
  const ip = `10.${(calls >> 16) & 255}.${(calls >> 8) & 255}.${calls & 255}`;
  const response = await fetch(new URL("/api/ai/chat", base), {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({ question, language, retention: { mode: "ephemeral" } }),
    signal: AbortSignal.timeout(20000),
  });
  const body = await response.json();
  const sources = (body.citations ?? []).map((c) => `${c.sourceId}|${c.locator}|${c.page ?? ""}`).sort();
  return { http: response.status, status: body.status, reason: body.reason ?? null, key: `${body.status}|${body.reason ?? ""}|${sources.join(",")}` };
}

const rows = [];
for (const [id, topic, inputLanguage, question, expected] of bank) {
  const [bn, en] = [await ask(question, "bn"), await ask(question, "en")];
  rows.push({ id, topic, inputLanguage, expected, same: bn.key === en.key, bn: bn.key, en: en.key, http: [bn.http, en.http] });
}
const pairs = [];
for (let i = 0; i + 1 < bank.length; i++) {
  const [a, b] = [bank[i], bank[i + 1]];
  if (a[2] !== "Bangla" || b[2] !== "English" || a[1] !== b[1]) continue;
  const [bn, en] = [await ask(a[3], "bn"), await ask(b[3], "en")];
  pairs.push({ bangla: a[0], english: b[0], topic: a[1], same: bn.key === en.key, bn: bn.key, en: en.key, banglaQuestion: a[3], englishQuestion: b[3] });
}
const pairAgree = pairs.filter((p) => p.same).length;
const agree = rows.filter((r) => r.same).length;
const byInput = Object.fromEntries([...new Set(rows.map((r) => r.inputLanguage))].map((lang) => {
  const set = rows.filter((r) => r.inputLanguage === lang);
  return [lang, { questions: set.length, agree: set.filter((r) => r.same).length }];
}));
const report = {
  measuredAt: new Date().toISOString(), server: base.origin,
  translatedPairs: { pairs: pairs.length, agree: pairAgree, agreementPercent: Math.round((pairAgree / pairs.length) * 1000) / 10, disagreements: pairs.filter((p) => !p.same) },
  questions: rows.length, calls,
  agree, agreementPercent: Math.round((agree / rows.length) * 1000) / 10, byInputLanguage: byInput,
  modelSelector: process.env.OPENROUTER_API_KEY ? "configured on this shell (server may differ)" : "not configured on this shell",
  disagreements: rows.filter((r) => !r.same),
};
const out = process.argv[3];
if (out) writeFileSync(out, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ translatedPairs: { pairs: pairs.length, agree: pairAgree, percent: report.translatedPairs.agreementPercent }, questions: report.questions, agree, agreementPercent: report.agreementPercent, byInputLanguage: byInput }));
