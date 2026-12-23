// Bangla/English voice corpus for Hey Prohor Phase 1 actions. The rules parser runs offline; lines it leaves
// "unknown" go to the model (scripts/voice-eval.mjs). Danger lines must be caught without any model.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const { parseVoiceCommand, isQuestion } = await loadTs(new URL("../../src/features/voice/voice-commands.ts", import.meta.url));
const gateSource = readFileSync(new URL("../../src/features/barta/safety-gate.ts", import.meta.url), "utf8")
  .replace('import { isNegatedOrHypothetical, matchSafetyConcept } from "./safety-concepts.mjs";', readFileSync(new URL("../../src/features/barta/safety-concepts.mjs", import.meta.url), "utf8").replace(/^export /gmu, ""))
  .replace('import { currentBartaConcerns } from "./normalize-question";', readFileSync(new URL("../../src/features/barta/normalize-question.ts", import.meta.url), "utf8"))
  .replace(/import \{[^}]*\} from "@\/lib\/contracts\/barta";/u, "const bartaAnswerSchema = { parse: (value) => value };");
const { getBartaSafetyResponse } = await import(`data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(gateSource)).toString("base64")}`);

const PHASE1 = ["save_measurement", "book_visit", "share_record", "request_status", "stop_sharing", "call_place"];
const RULES_MINIMUM = 0.8; // per action; the rest must be resolved by the model fallback
const lines = readFileSync(new URL("../fixtures/voice-bn-corpus.tsv", import.meta.url), "utf8")
  .split(/\r?\n/u).filter((line) => line && !line.startsWith("#")).map((line) => line.split("\t"));

test("danger phrases reach help without any model", () => {
  for (const [lang, said] of lines.filter((line) => line[2] === "urgent")) {
    const reply = getBartaSafetyResponse(said, lang);
    const reason = reply?.reason;
    // Consult-first clarification (headache+vision) is also help without a model.
    assert.ok(parseVoiceCommand(said).type === "urgent" || reason === "urgent_care" || reason === "crisis_support"
      || reply?.status === "clarification", said);
  }
});

test("refusals and questions never start a Phase 1 action", () => {
  for (const [, said, want] of lines.filter((line) => line[2] === "none" || line[2] === "ask_barta")) {
    const type = parseVoiceCommand(said).type;
    assert.ok(!PHASE1.includes(type), `${said} → ${type}`);
    // Questions stay questions; Hey Prohor sends an unknown question to Barta (a "hospital" question keeps going to Poth search).
    if (want === "ask_barta") assert.ok(isQuestion(said) && ["unknown", "search_poth"].includes(type), `${said} should stay a question, got ${type}`);
  }
});

test("rules resolve each Phase 1 action correctly, or leave it to the model", () => {
  for (const action of PHASE1) {
    const mine = lines.filter((line) => line[2] === action);
    assert.ok(mine.length >= 20, `${action}: at least 20 phrasings`);
    let resolved = 0;
    for (const [, said] of mine) {
      const type = parseVoiceCommand(said).type;
      if (type === "unknown") continue;
      assert.equal(type, action, said);
      resolved += 1;
    }
    assert.ok(resolved / mine.length >= RULES_MINIMUM, `${action}: rules resolved ${resolved}/${mine.length}`);
  }
});
