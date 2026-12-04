// Run: node --test src/features/adapt/lib/context-wallet.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { stripTypeScriptTypes } from "node:module";

// Load the contract (needs zod from the project) and the store, rewriting the alias import.
const dir = mkdtempSync(join(tmpdir(), "wallet-"));
const zodUrl = pathToFileURL(join(process.cwd(), "node_modules/zod/index.js")).href;
const contract = stripTypeScriptTypes(readFileSync(new URL("../../../lib/contracts/context-wallet.ts", import.meta.url), "utf8"), { mode: "transform" }).replace('from "zod"', `from "${zodUrl}"`);
writeFileSync(join(dir, "contract.mjs"), contract);
const store = stripTypeScriptTypes(readFileSync(new URL("./context-wallet.ts", import.meta.url), "utf8"), { mode: "transform" }).replace('from "@/lib/contracts/context-wallet"', 'from "./contract.mjs"');
writeFileSync(join(dir, "store.mjs"), store);
const w = await import(pathToFileURL(join(dir, "store.mjs")).href);

test("only language is on by default; nothing else reaches a model", () => {
  const wallet = w.sanitizeWallet({ lifeStage: "pregnant", pregnancyWeek: 20 });
  assert.deepEqual(w.walletItemsForModel(wallet, "bn"), [{ key: "preferred_language", value: "bn" }]);
});

test("switched-on items are included; switched-off ones never are", () => {
  const wallet = w.sanitizeWallet({ lifeStage: "after_birth", pregnancyWeek: 30, enabled: { preferred_language: false, pregnancy_week: true, life_stage: true } });
  assert.deepEqual(w.walletItemsForModel(wallet, "en"), [{ key: "pregnancy_week", value: 30 }, { key: "life_stage", value: "after_birth" }]);
});

test("bad stored data is cleaned, never trusted", () => {
  const wallet = w.sanitizeWallet({ lifeStage: "sad", pregnancyWeek: 99, enabled: { pregnancy_week: "yes" }, lastUsed: { pregnancy_week: { by: "Barta", at: 1 }, diary: { by: "x", at: 1 } }, diary: "secret" });
  assert.equal(wallet.lifeStage, null);
  assert.equal(wallet.pregnancyWeek, null);
  assert.equal(wallet.enabled.pregnancy_week, false);
  assert.deepEqual(Object.keys(wallet.lastUsed), ["pregnancy_week"]);
  assert.equal(JSON.stringify(wallet).includes("secret"), false);
});

test("after a loss hides baby and feeding topics; baby in hospital hides only feeding", () => {
  assert.equal(w.hiddenTopicsFor("after_loss").has("newborn"), true);
  assert.equal(w.hiddenTopicsFor("after_loss").has("mentalWellbeing"), false);
  assert.equal(w.hiddenTopicsFor("after_loss").has("postnatal"), false);
  assert.equal(w.hiddenTopicsFor("baby_in_hospital").has("breastfeeding"), true);
  assert.equal(w.hiddenTopicsFor("baby_in_hospital").has("newborn"), false);
  assert.equal(w.hiddenTopicsFor(null).size, 0);
});
