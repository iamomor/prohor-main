import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const { bartaActions, bartaActionIds, matchBartaActions, safeBartaActions } = await loadTs(new URL("../../src/features/barta/barta-actions.ts", import.meta.url));

test("brief examples map to existing pages, in English and Bangla", () => {
  const cases = [
    ["Open my pregnancy journal", "journey"], ["Help me prepare for my next visit", "visitPrep"],
    ["Find a hospital near me", "poth"], ["Show my care plan", "carePlan"], ["Open my report history", "reports"],
    ["আমার পরের ভিজিটের প্রস্তুতি নিতে চাই", "visitPrep"], ["কাছের হাসপাতাল খুঁজে দিন", "poth"], ["আমার রিপোর্ট খুলুন", "reports"],
    ["বুঝি খুলুন", "reports"], ["আমি বুঝিনি", null],
  ];
  for (const [question, id] of cases) assert.deepEqual(matchBartaActions(question), id ? [id] : [], question);
  assert.deepEqual(matchBartaActions("What does ANC mean?"), []);
});

test("every destination is a fixed in-app path; at most two distinct pages", () => {
  for (const id of bartaActionIds) assert.match(bartaActions[id].href, /^\/(?:app\/[a-z]+(?:\?(?:area|entry)=[a-z-]+)?|safety)$/u, id);
  const many = matchBartaActions("prepare for my next visit, my care plan, find a hospital near me, warning signs");
  assert.equal(many.length, 2);
  assert.equal(new Set(many.map(id => bartaActions[id].href)).size, 2);
});

test("invalid or model-made action output never becomes a link", () => {
  assert.deepEqual(safeBartaActions(["/admin", "javascript:alert(1)", "https://evil.test", "__proto__", "constructor", 7, null]), []);
  assert.deepEqual(safeBartaActions("poth"), []);
  assert.deepEqual(safeBartaActions(["poth", "safety", "journey"]), ["poth", "safety"]);
});

test("contract enum equals the registry, and urgent replies carry no extra links", () => {
  const contract = readFileSync("src/lib/contracts/barta.ts", "utf8");
  const ids = JSON.parse(contract.match(/bartaActionIdSchema = z\.enum\((\[[^\]]+\])\)/u)[1]);
  assert.deepEqual([...ids].sort(), [...bartaActionIds].sort());
  const route = readFileSync("src/app/api/ai/chat/route.ts", "utf8");
  assert.match(route, /const matched = question && !urgentReply \? matchBartaActions\(question\) : \[\];/);
  assert.match(route, /doctorConsultEligible/);
  const chat = readFileSync("src/features/barta/BartaEducationChat.tsx", "utf8");
  assert.match(chat, /!urgent && result\.status !== "not_connected" && <BartaActionLinks/);
  assert.match(chat, /enabled\.life_stage \? lifeStage : null/, "suggestions use the stage only when she shared it");
});
