#!/usr/bin/env node
/**
 * Model fallback accuracy on the Bangla voice corpus: `node scripts/voice-eval.mjs [baseUrl]`.
 * Needs a running app with OPENROUTER_API_KEY set (calls are billed). Each non-urgent line goes to
 * /api/ai/voice-intent, the same path a phrasing the rules do not know takes. Paced under the
 * per-client voice limit (60/min). Exits 1 below 95% overall. Prints counts only, never the key.
 */
import { readFileSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:3000";
const PHASE1 = ["save_measurement", "book_visit", "share_record", "request_status", "stop_sharing"];
const TOOL_FOR = { ask_barta: ["ask_barta", "start_draft"], none: null }; // a question may also become a Barta draft
const lines = readFileSync(new URL("../tests/fixtures/voice-bn-corpus.tsv", import.meta.url), "utf8")
  .split(/\r?\n/u).filter((line) => line && !line.startsWith("#")).map((line) => line.split("\t"))
  .filter(([, , want]) => want !== "urgent" && want !== "call_place"); // calling is rules-only by design

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const byAction = {};
let right = 0;
const reasons = {}; // fallbacks by cause: timeout means the model was too slow, not wrong
for (const [, said, want] of lines) {
  const response = await fetch(`${base}/api/ai/voice-intent`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify({ transcript: said }),
  });
  const body = await response.json().catch(() => ({}));
  const tool = body?.call?.name ?? `http-${response.status}`;
  if (body?.source === "fallback" && body?.reason) reasons[body.reason] = (reasons[body.reason] ?? 0) + 1;
  const ok = want === "none" ? !PHASE1.includes(tool)
    : (TOOL_FOR[want] ?? [want]).includes(tool);
  byAction[want] ??= { right: 0, total: 0 };
  byAction[want].total += 1;
  if (ok) { byAction[want].right += 1; right += 1; } else console.log(`miss  ${want.padEnd(16)} → ${tool.padEnd(16)} ${said}`);
  if (body?.source === "fallback" && body?.reason === "model-off") { console.error("The model is off (no OPENROUTER_API_KEY or kill switch)."); process.exit(2); }
  await sleep(1100);
}
for (const [action, { right: r, total }] of Object.entries(byAction)) console.log(`${action.padEnd(16)} ${r}/${total}`);
const score = right / lines.length;
console.log(`fallbacks ${JSON.stringify(reasons)}`);
console.log(`overall ${(score * 100).toFixed(1)}% (${right}/${lines.length}); gate 95%`);
process.exit(score >= 0.95 ? 0 : 1);
