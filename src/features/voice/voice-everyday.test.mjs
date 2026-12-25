// Run: node --test src/features/voice/voice-everyday.test.mjs
// Everyday phrasings (polite, inflected, Banglish, mixed) through the same steps as handle() in ProhorVoice.tsx.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const { parseVoiceCommand, moduleRequest, routeSpoken, questionAction, instantCommand, withoutMotionCommand } = await loadTs(new URL("./voice-commands.ts", import.meta.url));

function route(said) {
  let action = parseVoiceCommand(said);
  if (["open", "unknown", "help"].includes(action.type)) action = moduleRequest(said) ?? action;
  if (action.type === "unknown") action = routeSpoken(said, "/app");
  if (action.type === "unknown") action = questionAction(said, "/app");
  const detail = action.type === "open" ? action.module : action.type === "text_size" ? action.delta : null;
  return detail === null ? action.type : `${action.type}:${detail}`;
}

for (const [said, want] of [
  ["বার্তা খুলে দাও", "open:barta"],
  ["বার্তা ওপেন করো", "open:barta"],
  ["বার্তা পেজে নিয়ে চলো", "open:barta"],
  ["বার্তায় যেতে চাই", "open:barta"],
  ["বার্তা চালু করো", "open:barta"],
  ["বার্তাটা একটু খোলেন তো", "open:barta"],
  ["জীবনরেখা খুলে দেন", "open:jibonrekha"],
  ["জীবনরেখায় যাব", "open:jibonrekha"],
  ["আমার রেকর্ড দেখতে চাই", "open:jibonrekha"],
  ["আমার রেকর্ডগুলো দেখান", "open:jibonrekha"],
  ["রিপোর্ট দেখব", "open:bujhi"],
  ["রিপোর্ট আপলোড করব", "open:bujhi"],
  ["বুঝিতে নিয়ে যান", "open:bujhi"],
  ["সংকেত খুলেন", "open:shonket"],
  ["বিপদের লক্ষণ দেখব", "open:shonket"],
  ["বন্ধনে যেতে চাই", "open:bondhon"],
  ["বন্ধন ওপেন করেন", "open:bondhon"],
  ["সুস্থতা খুলে দাও", "open:shusthota"],
  ["পথ খুলে দাও", "open:poth"],
  ["পথে যেতে চাই", "open:poth"],
  ["অ্যাডাপ্ট ওপেন করো", "open:adapt"],
  ["সেটিংসে যাও", "open:adapt"],
  ["সেটিংস ওপেন করো", "open:adapt"],
  ["ওপেন বার্তা", "open:barta"],
  ["গো টু জীবনরেখা", "open:jibonrekha"],
  ["barta open koro", "open:barta"],
  ["barta te jao", "open:barta"],
  ["jibonrekha khule dao", "open:jibonrekha"],
  ["report dekhbo", "open:bujhi"],
  ["launch barta", "open:barta"],
  ["can you open barta", "open:barta"],
  ["could you please open Jibonrekha", "open:jibonrekha"],
  ["i want to go to bondhon", "open:bondhon"],
  ["switch to poth", "open:poth"],
  ["bring up my records", "open:jibonrekha"],
  ["start barta", "open:barta"],
  ["পেছনে যাও", "back"],
  ["আগের পেজে যাও", "back"],
  ["আগের পাতায় ফিরে যাও", "back"],
  ["ব্যাক করো", "back"],
  ["go to the previous page", "back"],
  ["take me back", "back"],
  ["একটু থামো", "stop"],
  ["থামেন", "stop"],
  ["চুপ করো", "stop"],
  ["বন্ধ করুন", "stop"],
  ["স্টপ", "stop"],
  ["stop talking", "stop"],
  ["আবার বলেন", "repeat"],
  ["আরেকবার বলো", "repeat"],
  ["আর একবার বলুন", "repeat"],
  ["কী বললে", "repeat"],
  ["শুনতে পাইনি আবার বলো", "repeat"],
  ["say it again", "repeat"],
  ["pardon", "repeat"],
  ["আস্তে আস্তে বলো", "slower"],
  ["একটু ধীরে বলেন", "slower"],
  ["ধীরে ধীরে বলুন", "slower"],
  ["speak slower", "slower"],
  ["লেখাটা বড় করে দাও", "text_size:1"],
  ["লেখা আরও বড় করো", "text_size:1"],
  ["ফন্ট বড় করো", "text_size:1"],
  ["লেখা বড় করেন", "text_size:1"],
  ["লেখা ছোট করে দাও", "text_size:-1"],
  ["make the font bigger", "text_size:1"],
  ["increase text size", "text_size:1"],
  ["পড়ে শোনান", "read_aloud"],
  ["এটা পড়ে শোনাও", "read_aloud"],
  ["পেজটা পড়ো", "read_aloud"],
  ["এই পাতাটা পড়ে শুনাও", "read_aloud"],
  ["read this page to me", "read_aloud"],
  ["কাছের হাসপাতাল খুঁজে দাও", "search_poth"],
  ["কাছাকাছি হাসপাতাল দেখাও", "search_poth"],
  ["আশেপাশে ক্লিনিক আছে", "search_poth"],
  ["ঢাকায় হাসপাতাল খুঁজে দেন", "search_poth"],
  ["হাসপাতাল কোথায় আছে", "search_poth"],
  ["মিরপুরে ক্লিনিক খুঁজো", "search_poth"],
  ["hospital near me", "search_poth"],
  ["ডাক্তারের অ্যাপয়েন্টমেন্ট নিতে চাই", "book_visit"],
  ["আমাকে ডাক্তার দেখাতে হবে", "book_visit"],
  ["ডাক্তারের সাথে কথা বলতে চাই", "message_doctor"],
  ["আমার প্রেশার ১২০ বাই ৮০", "save_measurement"],
  ["আমার ওজন ৬২ কেজি", "save_measurement"],
  ["ওজন ৬২ লিখে রাখো", "save_measurement"],
  ["আমার ব্লাড প্রেসার একশো বিশ বাই আশি", "save_measurement"],
  ["হিমোগ্লোবিন এগারো পয়েন্ট দুই", "save_measurement"],
  ["হিমোগ্লোবিন ১১.২ সেভ করো", "save_measurement"],
  ["my blood pressure is 120 over 80", "save_measurement"],
  ["আমার ওজন কত", "read_record"],
  ["আমার শেষ প্রেশার কত ছিল", "read_record"],
  ["আমার অনুরোধের কী অবস্থা", "request_status"],
  ["লগইন করতে চাই", "sign_in"],
  ["নতুন একাউন্ট খুলব", "create_account"],
  ["গর্ভাবস্থায় পেঁপে খাওয়া যাবে", "ask_barta"],
  ["বাচ্চা কখন নড়ে", "ask_barta"],
  ["আমার পা ফুলে গেছে কী করব", "ask_barta"],
  ["বমি বন্ধ করার উপায়", "ask_barta"],
  ["আমার বমি বন্ধ হচ্ছে না", "ask_barta"],
  ["মাসিক বন্ধ কত দিন", "ask_barta"],
  ["পেটে ব্যথা বন্ধ করো কিভাবে", "ask_barta"],
  ["কোমর ব্যথায় কী করব", "ask_barta"],
  ["আমি রিপোর্ট বুঝতে পারছি না", "ask_barta"],
  ["পরিবার পরিকল্পনা নিয়ে জানতে চাই", "ask_barta"],
  ["বাচ্চার ওজন বাড়ানোর জন্য কী খাব", "ask_barta"],
  ["আয়রন ট্যাবলেট খাওয়ার পর বমি আসে", "ask_barta"],
  ["আস্তে আস্তে হাঁটলে কি ভালো", "ask_barta"],
  ["বাচ্চা দুধ খাওয়া বন্ধ করেছে", "ask_barta"],
  // Words that look like commands inside a health sentence or a wish stay hers.
  ["আমি পড়ে গেছি পেটে লেগেছে", "ask_barta"],
  ["আমি পড়ে যাব মনে হয়", "ask_barta"],
  ["আবার বমি হচ্ছে", "ask_barta"],
  ["পেট বড় হচ্ছে", "ask_barta"],
  ["আমার রিপোর্ট বুঝতে চাই", "open:bujhi"],
  ["my family wants to know about vaccines", "ask_barta"],
  ["বার্তা খুলো না", "ask_barta"],
  ["হাসপাতাল দেখাও", "search_poth"],
]) test(`${said} → ${want}`, () => assert.equal(route(said), want));

test("only a complete, reversible command may run from the live words without waiting for Whisper", () => {
  for (const said of ["বার্তা খুলে দাও", "open Barta", "পেছনে যাও", "থামো", "আবার বলেন", "জরুরি"]) assert.equal(instantCommand(said), true, said);
  for (const said of ["আমার ওজন ৬২ কেজি", "নতুন একাউন্ট খুলব", "ডাক্তারের অ্যাপয়েন্টমেন্ট নিতে চাই", "গর্ভাবস্থায় পেঁপে খাওয়া যাবে",
    "go to Bujhi and share my hemoglobin", "বার্তায় লেখো আমি ক্লান্ত", "কাছের হাসপাতাল খুঁজে দাও", ""]) assert.equal(instantCommand(said), false, said);
});

test("only an order to reduce screen motion is kept from the danger rules; words about the baby never are", () => {
  assert.equal(withoutMotionCommand("লেখা বড় করো আর নড়াচড়া কমাও").trim(), "লেখা বড় করো আর".normalize("NFKC"));
  for (const said of ["নড়াচড়া কমে গেছে", "নড়াচড়া কম", "বাচ্চার নড়াচড়া কমাও", "পেটে নড়াচড়া কমাও", "নড়াচড়া বন্ধ"]) assert.equal(withoutMotionCommand(said).normalize("NFKC"), said.normalize("NFKC"), said);
});
