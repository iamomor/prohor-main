import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const read = (path) => readFileSync(path, "utf8");
const starter = read("src/features/barta/BartaChatStarter.tsx");
const education = read("src/features/barta/BartaEducationChat.tsx");
const workspace = read("src/features/barta/BartaWorkspace.tsx");
const voice = read("src/features/adapt/components/VoiceDictationButton.tsx");
const aac = read("src/features/adapt/components/AACComposer.tsx");
const route = read("src/app/api/ai/chat/route.ts");
const educationCss = read("src/features/barta/barta-education.module.css");
const workspaceCss = read("src/features/barta/barta-workspace.module.css");

test("selector AI runs only with explicit web consent, and the toggle says so", () => {
  assert.match(route, /select: webConsent === true \? getBartaGlobalSelector\(true\) : undefined/);
  assert.doesNotMatch(route, /select: getBartaGlobalSelector\(/);
  assert.match(starter, /Question may go to AI matching\/web search/);
  assert.match(starter, /When off, only the dataset is searched/);
  // Chip sends must see the current consent and site language.
  assert.match(starter, /\[onTopicPicked, turns, question, busy, previousChunkId, answerLanguage, saveHistory, account, prefs, webConsent, siteLanguage\]/);
});

test("draft, web consent and AAC draft are namespaced per account", async () => {
  assert.match(starter, /prohor:barta-draft:\$\{account \?\? "guest"\}/);
  assert.match(starter, /prohor:barta-web-consent:\$\{account \?\? "guest"\}/);
  assert.doesNotMatch(starter, /getItem\("prohor:barta-web-consent"\)/);
  assert.match(starter, /getStoredAacDraft\(account\)/);
  assert.match(starter, /clearStoredAacDraft\(account\)/);
  assert.match(aac, /aacDraftStorageKey\(account\)/);
  const events = await loadTs(new URL("../../src/features/adapt/lib/aac-events.ts", import.meta.url));
  assert.equal(events.aacDraftStorageKey("user-1"), "prohor-aac-draft-v1:user-1");
  assert.equal(events.aacDraftStorageKey(), "prohor-aac-draft-v1:guest");
  assert.notEqual(events.aacDraftStorageKey("user-1"), events.aacDraftStorageKey("user-2"));
});

test("shell language is always the site language; answer detection is unchanged", () => {
  assert.match(starter, /const formLanguage = siteLanguage;/);
  assert.match(starter, /answerLanguage === "auto" \? \(detected \?\? formLanguage\) : answerLanguage/);
});

test("history delete: confirm, optimistic filter, open thread cleared, honest failure", () => {
  assert.match(starter, /window\.confirm\(/);
  assert.match(starter, /method: "DELETE"/);
  assert.match(starter, /body: JSON\.stringify\(\{ conversationId: id \}\)/);
  assert.match(starter, /turnsNow\?\.filter\(turn => turn\.conversation_id !== id\)/);
  assert.match(starter, /if \(wasOpen\) \{[\s\S]*?setTurns\(\[\]\);/);
  assert.match(starter, /Could not delete\. The conversation is still saved\./);
  assert.match(starter, /setSavedTurns\(previous\);/);
  assert.match(starter, /workspaceStyles\.historyDelete/);
  assert.match(workspaceCss, /\.historyDelete \{/);
  // Optimistic saved row before the refetch reconciles it.
  assert.match(starter, /const optimistic: SavedBartaTurn = \{/);
});

test("paste truncation warns in a status region", () => {
  assert.match(education, /onPaste=\{\(event\) => \{/);
  assert.match(education, /setPasteWarning\(kept > 1200\)/);
  assert.match(education, /id="barta-paste-warning" role="status"/);
});

test("save-for-doctor status subscribes to the visit list", () => {
  assert.match(education, /subscribeToVisitQuestions,\s*\n\s*\(\) => readVisitQuestionSnapshot\(account\)/);
  assert.match(education, /saveStatus === "saved" && !questionSaved/);
});

test("aria-live reply announcement is keyed per turn and clears on new conversation", () => {
  assert.match(education, /key=\{`\$\{chatEpoch\}-\$\{turns\.length\}-/);
});

test("AAC: Escape closes the desktop board, epoch resets it, edit re-arms insert", () => {
  assert.match(starter, /event\.key === "Escape" && symbolsOpen/);
  assert.match(starter, /<AACComposer\s*\n\s*key=\{aacEpoch\}/);
  assert.match(starter, /setAacEpoch\(epoch => epoch \+ 1\)/);
  assert.match(aac, /currentMessageText\.trim\(\) !== insertedText/);
  assert.match(aac, /setInsertedText\(null\)/);
});

test("mic error is announced once (popup only) and popups close each other", () => {
  assert.match(voice, /\{popupMessage \? "" : message \|\|/);
  assert.match(voice, /\{popupMessage \? "" : message\}/);
  assert.match(voice, /if \(popupMessage\) setMessage\(""\); openHelp\(true\)/);
  assert.match(voice, /One popup at a time/);
});

test("settings switch follows aria-checked with a forced-colors border", () => {
  assert.match(educationCss, /\[aria-checked="true"\] \.settingsSwitch \{/);
  assert.match(educationCss, /\.settingsSwitch \{[^}]*border: 1px solid var\(--pro-control-border\)/);
  assert.match(educationCss, /@media \(forced-colors: active\) \{\s*\n\s*\.settingsSwitch \{ border: 1px solid CanvasText;/);
});

test("night truncation never hides an urgent claim and labels the remainder", () => {
  assert.match(education, /index < 3 \|\| urgentClaim\(claim\.text\)/);
  assert.match(education, /more \$\{result\.claims\.length - shownClaims\.length === 1 \? "sentence" : "sentences"\}/);
  assert.match(education, /আরও \$\{n\(result\.claims\.length - shownClaims\.length\)\}টি বাক্য/);
});

test("back label names the section it leaves", () => {
  assert.match(workspace, /Back to chat from \$\{t\.tabs\[tab\]\}/);
  assert.match(workspace, /\$\{t\.tabs\[tab\]\} থেকে কথোপকথনে ফিরুন/);
});

test("topics: access count, aria-labelledby, periodCare group, consistent count", async () => {
  assert.match(education, /id="barta-topics-title"/);
  assert.match(workspace, /aria-labelledby="barta-topics-title"/);
  assert.match(education, /formatCount\(shownAccessTopics\.length\)/);
  assert.match(education, /\{ en: "Period care", bn: "মাসিকের যত্ন", topics: \["periodCare"\] \}/);
  assert.doesNotMatch(education, /"pregnancySleep", "periodCare"/);
  // Tab count and panel count both exclude hidden-for-stage topics.
  assert.match(workspace, /educationTopicIds\.filter\(topic => !hiddenTopicsFor\(wallet\.lifeStage\)\.has\(topic\)\)\.length/);
  assert.match(education, /shownGroups\.reduce\(\(count, group\) => count \+ group\.topics\.length, shownAccessTopics\.length\)/);
  const topics = await loadTs(new URL("../../src/features/barta/education-topics.ts", import.meta.url));
  assert.equal(new Set(topics.educationTopicIds).size, topics.educationTopicIds.length);
  for (const list of Object.values(topics.stageMoreTopics))
    for (const topic of list) assert.ok(topics.educationTopicIds.includes(topic), topic);
});

test("more questions are the first four stage-relevant topics and reset on clear", () => {
  assert.match(education, /stageMoreTopics\[sharedStage \?\? lifeStage \?\? ""\]/);
  assert.match(education, /\.slice\(0, 4\)/);
  assert.match(education, /moreTopics\.map\(topic =>/);
  assert.match(education, /setMoreQuestions\(false\); setPasteWarning\(false\); onClear\(\);/);
  assert.match(education, /if \(turns\.length === 0 && !reply && !busy\) setMoreQuestions\(false\);/);
});
