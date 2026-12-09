// Run: node --test src/features/voice/voice-about.test.mjs
// "What can I get from PROHOR?" is answered from the feature catalog, never from a model.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const { aboutQuestion, aboutSummary, aboutModule, pickModule } = await loadTs(new URL("./voice-about.ts", import.meta.url));
const { featureCatalog } = await loadTs(new URL("../product/feature-catalog.ts", import.meta.url));

test("questions about the platform are recognised in Bangla and English", () => {
  for (const said of ["আমি কি কি সাহায্য পেতে পারি", "আমি কী কী সেবা পাব?", "প্রহর আসলে কি", "প্রহর কী", "প্রহরে কি কি আছে",
    "what can I get from this platform", "What is Prohor?", "what does this app offer", "what help can I get", "what services are there"])
    assert.deepEqual(aboutQuestion(said), { module: null }, said);
});

test("questions about one module name that module", () => {
  assert.deepEqual(aboutQuestion("বার্তা কী?"), { module: "barta" });
  assert.deepEqual(aboutQuestion("পথ কি করে"), { module: "poth" });
  assert.deepEqual(aboutQuestion("what does Bondhon do?"), { module: "bondhon" });
  assert.deepEqual(aboutQuestion("what is jibonrekha"), { module: "jibonrekha" });
});

test("health questions and commands are not platform questions", () => {
  for (const said of ["গর্ভাবস্থায় কি খাওয়া উচিত?", "what is anemia", "বার্তা খোলো", "what foods help with iron", "রিপোর্ট কী বলছে?"])
    assert.equal(aboutQuestion(said), null, said);
});

test("the summary lists every module with its purpose and asks which to explain", () => {
  const { say, choices } = aboutSummary({ signedIn: false });
  assert.equal(choices.length, Object.keys(featureCatalog).length);
  assert.match(say.bn, /বার্তা/); assert.match(say.bn, /কোনটা/);
  assert.match(say.en, /account/i, "a visitor hears which parts need an account");
});

test("a signed-in mother hears what is already set up for her, from her data", () => {
  const { say } = aboutSummary({ signedIn: true, mine: { pregnancies: 1, activeRequests: 2 } });
  assert.match(say.en, /1 pregnancy record/); assert.match(say.en, /2 open requests?/);
  assert.match(say.bn, /১টি গর্ভকালের রেকর্ড/);
  assert.doesNotMatch(say.en, /need an account/i);
});

test("module details come from the catalog, with coming features named as coming", () => {
  const detail = aboutModule("bondhon", false);
  const coming = featureCatalog.bondhon.features.find((f) => f.status === "coming");
  const available = featureCatalog.bondhon.features.find((f) => f.status === "available");
  assert.ok(detail.en.includes(available.en));
  assert.ok(detail.en.includes(`Coming soon: ${coming.en}`) || detail.en.includes(coming.en) && /Coming soon/.test(detail.en));
  assert.match(detail.en, /needs an account/i);
  assert.doesNotMatch(aboutModule("barta", false).en, /needs an account/i);
});

test("her choice picks a module by number, ordinal or name", () => {
  const order = aboutSummary({ signedIn: false }).order;
  assert.equal(pickModule("তিন", order), order[2]);
  assert.equal(pickModule("দ্বিতীয়টা", order), order[1]);
  assert.equal(pickModule("number 1", order), order[0]);
  assert.equal(pickModule("বন্ধন সম্পর্কে বলো", order), "bondhon");
  assert.equal(pickModule("রিপোর্ট", order), "bujhi");
  assert.equal(pickModule("টিভি চলছে", order), null);
});

test("questions about what PROHOR can do are understood in loose phrasing too", () => {
  for (const said of ["তুমি কি আমাকে সাহায্য করতে পারো?", "প্রহর দিয়ে কী করা যায়", "এই অ্যাপে কি কি সুবিধা আছে", "তোমরা কী কী করো",
    "এখানে কি কি পাওয়া যায়", "প্রহর কিভাবে আমাকে সাহায্য করবে", "what is this website", "how can prohor help me", "what can you do for me",
    "tell me about this app", "prohor ki", "ei app e ki ki ache"])
    assert.deepEqual(aboutQuestion(said), { module: null }, said);
  for (const said of ["গর্ভাবস্থায় কি খাওয়া উচিত?", "কি করলে মাথা ব্যথা কমবে", "what can I eat for iron", "how can I sleep better"])
    assert.equal(aboutQuestion(said), null, said);
});
