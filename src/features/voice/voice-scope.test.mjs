// Run: node --test src/features/voice/voice-scope.test.mjs
// PROHOR Voice is her hands, not a second chatbot: it never answers a question itself and never decides a
// question is not worth asking. Every question goes to Barta, which answers from reviewed sources or says it cannot.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const { routeSpoken, parseVoiceCommand } = await loadTs(new URL("./voice-commands.ts", import.meta.url));
const kind = (said, path = "/app") => routeSpoken(said, path).type;
const all = (expected, phrases, path) => { for (const said of phrases) assert.equal(kind(said, path), expected, said); };

test("the team lead's example goes to Barta, in Banglish, Bangla and English", () => all("ask_barta", [
  "klk vat khai nei ekhn ki korbo", "kal theke bhat khai nai ekhon ki korbo", "কাল থেকে ভাত খাইনি এখন কী করব",
  "I haven't eaten since yesterday, what should I do?", "ami ki dim khete pari", "pregnancy te ki khabo", "matha ghure keno",
]));

test("questions PROHOR has no answer for still go to Barta, which says so itself", () => {
  for (const path of ["/", "/app", "/poth", "/ask", "/safety"]) all("ask_barta", [
    "What is the capital of France?", "Who won the cricket match yesterday?", "how to cook biryani?", "ঢাকার আবহাওয়া কেমন?",
  ], path);
});

test("a search for something that is not care goes to Barta, never to Poth's facility search", () => all("ask_barta", [
  "search for iphone price", "find a good restaurant in Dhaka", "find best hotel in gazipur",
]));

test("on the private diary pages a question is only a draft she sends herself", () => {
  assert.equal(kind("what is the capital of France?", "/app/shusthota"), "write");
  assert.equal(kind("search for iphone price", "/app/shusthota"), "write");
});

test("the page-free parser leaves a non-care search unclear for the page-aware router", () => {
  assert.equal(parseVoiceCommand("search for iphone price").type, "unknown");
});

test("care searches still open Poth", () => all("search_poth", [
  "find a hospital in Dhaka", "Gazipur", "search for clinic near me", "ঢাকায় মাতৃসেবা কেন্দ্র কোথায়?", "find care in Chattogram",
  "where can I get an ultrasound in Sylhet?",
]));
