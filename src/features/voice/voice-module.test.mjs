// Run: node --test src/features/voice/voice-module.test.mjs
// "Hey Prohor, ask Shusthota / go to Bujhi and …": a module's name plus her request runs that module's feature.
// A question no module can do is asked of Barta, the only part with reviewed answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const { moduleRequest } = await loadTs(new URL("./voice-commands.ts", import.meta.url));
const req = (said) => moduleRequest(said);

test("a question addressed to any module is asked of Barta, without the module's name or the routing words", () => {
  for (const [said, question] of [
    ["হেই প্রহর, সুস্থতায় যাও, বলো আমি কি দৌড়াতে পারবো", "আমি কি দৌড়াতে পারবো"],
    ["সুস্থতাকে বলো আমি হাঁটতে পারবো কিনা", "আমি হাঁটতে পারবো কিনা"],
    ["বার্তাকে জিজ্ঞেস করো আমি কি ডিম খেতে পারি", "আমি কি ডিম খেতে পারি"],
    ["ask Shusthota can I do yoga", "can I do yoga"],
    ["go to Jibonrekha and tell me can I fly in the third trimester", "can I fly in the third trimester"],
    ["bujhi te jao bolo ami ki dim khete pari", "ami ki dim khete pari"],
  ]) assert.deepEqual(req(said), { type: "ask_barta", text: question }, said);
});

test("a feature request addressed to a module runs that module's feature", () => {
  assert.equal(req("জীবনরেখায় যাও ওজন ৬০ কেজি")?.type, "save_measurement");
  assert.equal(req("বন্ধনকে বলো আমার অনুরোধের খবর কী")?.type, "request_status");
  assert.equal(req("বুঝিতে যাও আমার হিমোগ্লোবিন ডাক্তারকে পাঠাও")?.type, "share_record");
  assert.deepEqual(req("অ্যাডাপ্টে যাও লেখা বড় করো"), { type: "text_size", delta: 1 });
  assert.deepEqual(req("পথে যাও ঢাকায় হাসপাতাল খোঁজো"), { type: "search_poth", text: "ঢাকায় হাসপাতাল" });
  assert.equal(req("go to Poth and find a hospital in Sylhet")?.type, "search_poth");
});

test("diary words addressed to Shusthota stay a private draft she sends herself", () => {
  assert.equal(req("সুস্থতায় যাও ডায়েরিতে লেখো আজ ভালো লাগছে")?.type, "write");
});

test("a module's name alone, or with only an open word, is left to the plain open command", () => {
  for (const said of ["সুস্থতা খোলো", "সুস্থতায় যাও", "go to Bujhi", "open Barta please", "বার্তা"]) assert.equal(req(said), null, said);
});

test("a refusal, or a common word that is only a module alias, is never a module request", () => {
  for (const said of ["বার্তা খুলো না", "don't open Shusthota", "আমার রিপোর্ট ডাক্তারকে পাঠাও", "হাসপাতালে কী নিয়ে যাব", "my family plan"])
    assert.equal(req(said), null, said);
});

test("Bangla speech recognition splits the name: সুস্থ থাকে বল is সুস্থতাকে বলো", () => {
  assert.deepEqual(req("হে প্রহর সুস্থ থাকে বল আমি হাঁটতে পারবো কিনা"), { type: "ask_barta", text: "আমি হাঁটতে পারবো কিনা" });
  assert.deepEqual(req("সুস্থ তায় যাও আমি কি সাঁতার কাটতে পারি"), { type: "ask_barta", text: "আমি কি সাঁতার কাটতে পারি" });
});

const { routeSpoken: route } = await loadTs(new URL("./voice-commands.ts", import.meta.url));

test("her own saved value is read from Jibonrekha, never asked of Barta", () => {
  assert.deepEqual(req("জীবন রেখায় যাও এবং দেখো আমার ওজন কত"), { type: "read_record", kind: "weight" });
  for (const [said, kind] of [["আমার হিমোগ্লোবিন কত", "hemoglobin"], ["আমার প্রেশার দেখাও", "blood_pressure"], ["what is my weight", "weight"],
    ["amar ojon koto", "weight"], ["show my hemoglobin", "hemoglobin"]]) assert.deepEqual(route(said, "/"), { type: "read_record", kind }, said);
});

test("a question about what her value should be is still Barta's", () => {
  for (const said of ["আমার ওজন কত হওয়া উচিত", "how can I increase my hemoglobin", "আমার প্রেশার কেন বেশি"]) assert.equal(route(said, "/").type, "ask_barta", said);
});

test("signing in opens sign-in and Bangla sign-up words open sign-up; neither goes to Barta", () => {
  for (const said of ["লগইন করো", "লগ ইন করতে চাই", "সাইন ইন", "login", "log in", "sign in", "login korbo", "আমার একাউন্টে ঢুকবো", "আমি লগইন করবো"])
    assert.deepEqual(route(said, "/"), { type: "sign_in" }, said);
  for (const said of ["সাইন আপ করো", "সাইন আপ", "sign up"]) assert.deepEqual(route(said, "/"), { type: "create_account" }, said);
});

test("an account request that already says her name and email carries them", () => {
  assert.deepEqual(route("নতুন অ্যাকাউন্ট খুলতে চাই, আমার নাম মর্জিনা, আমার mordina@gmail.com", "/"), { type: "create_account", name: "মর্জিনা", email: "mordina@gmail.com" });
  assert.deepEqual(route("create account", "/"), { type: "create_account" });
});
