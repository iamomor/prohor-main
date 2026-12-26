// Hey Prohor Phase 1 tasks: ask for what is missing, read back, wait for her "yes". Pure: no fetch, no clock,
// no React. It builds the exact requests the existing API routes accept; voice-run.ts sends them.
import { bondhonTermsVersion } from "../../lib/contracts/coordination";
import { digits } from "../bondhon/bondhon-view";
import type { VoiceAction } from "./voice-commands";
import { parseSpokenNumber } from "./voice-numbers";
import { introduce, spelled, spokenEmail } from "./voice-email";

export type Words = { en: string; bn: string };
export type Lang = "en" | "bn";
export type TaskContext = {
  role: "mother" | "other";
  /** Any signed-in account (sign-up is offered only when false). */
  signedIn?: boolean;
  /** due / period: the dates already on the record, if any (YYYY-MM-DD). */
  pregnancies: { id: string; label: string; due?: string | null; period?: string | null }[];
  providers: { userId: string; name: string }[];
  /** Her latest saved hemoglobin observation, if any. */
  hemoglobin: { id: string } | null;
  /** Her own saved maternal values, newest first (kind as stored: weight, hemoglobin, systolic_blood_pressure …). */
  readings?: { kind: string; value: string; unit: string; observedAt: string }[];
  /** Newest first. */
  requests: { id: string; status: string; recipientName: string; active: boolean }[];
};
export type ApiRequest = { method: "GET" | "POST"; url: string; body?: unknown; idempotencyKey?: string };
type Slot = "pregnancy" | "provider" | "when" | "request" | "name" | "email" | "emailOk" | "password" | "password2" | "message" | "confirm";
/** spell: she said the read-back email was wrong, so the next ask is for it spelled letter by letter. */
export type TaskState = { action: VoiceAction; slots: Partial<Record<Exclude<Slot, "confirm">, string>>; turns: number; awaiting?: Slot; requests?: ApiRequest[]; spell?: boolean };
export type TaskStep =
  /** listen: the language to hear the answer in (an email is said in English); secret: never shown or read back. */
  | { kind: "ask"; state: TaskState; say: Words; choices: Words[]; listen?: "en"; secret?: true }
  | { kind: "confirm"; state: TaskState; say: Words; requests: ApiRequest[] }
  /** `retry` is the read-back it came from: answering it "yes" again resends the same requests (same retry keys). */
  | { kind: "run"; requests: ApiRequest[]; say: Words; retry?: TaskState }
  | { kind: "say"; say: Words }
  | { kind: "form"; href: string; say: Words }
  | { kind: "cancelled"; say: Words };

const w = (en: string, bn: string): Words => ({ en, bn });
const DAY = 86_400_000;
const WEEK = 7 * DAY;
const CANCELLED = w("Cancelled. Nothing was saved or sent.", "বাতিল। কিছু সংরক্ষণ বা পাঠানো হয়নি।");
const UNCLEAR = /^(?:জানি না|জানিনা|জানি নে|don'?t know|not sure|পরে|later|হুম|hmm)$/iu;
const clean = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[।?!.,]+/gu, " ").replace(/\s+/g, " ").trim();
// One or more yes words and nothing else ("জি হ্যাঁ", "হ্যাঁ, করেন"); a mixed or longer sentence is neither yes nor no.
const answers = (words: string, extra: string) => new RegExp(`^(?=.*(?:^| )(?:${words})(?: |$))(?:(?:${words}|${extra})(?: |$))+$`.normalize("NFKC"), "iu");
const YES = answers("yes|yeah|yep|ok|okay|confirm|sure|do it|haan|ji|হ্যাঁ|হা|হাঁ|জি|জ্বি|জী|ওকে|ইয়েস|ঠিক আছে|ঠিক|করো|করেন|করুন|করে দাও|পাঠাও|পাঠান|পাঠিয়ে দাও|রাখো|সেভ করো|নিশ্চিত(?: করো)?", "please|প্লিজ");
const NO = answers("no|nope|cancel|stop|don'?t|na|না|নাহ|নো|বাতিল(?: করো)?|থাক|থামো|রাখো না|পাঠিও না|করো না|লাগবে না|দরকার নেই", "thanks|thank you|please|প্লিজ|ধন্যবাদ");
export const isYes = (reply: string) => YES.test(clean(reply).normalize("NFKC"));
export const isNo = (reply: string) => NO.test(clean(reply).normalize("NFKC"));

export function statusWords(status: string): Words {
  switch (status) {
    case "acknowledged": return w("the provider accepted it", "সেবাদাতা গ্রহণ করেছেন");
    case "responded": return w("the provider replied", "সেবাদাতা উত্তর দিয়েছেন");
    case "closed": return w("it is closed", "অনুরোধটি বন্ধ");
    default: return w("sent, not confirmed yet", "পাঠানো হয়েছে, এখনো নিশ্চিত হয়নি");
  }
}

export const taskFormHref = (action: VoiceAction) => action.type === "save_measurement" || action.type === "read_record" || action.type === "set_pregnancy" ? "/app/jibonrekha" : action.type === "share_record" ? "/app/bujhi"
  : action.type === "note_activity" || action.type === "save_mood" || action.type === "save_diary" || action.type === "log_water" ? "/app/shusthota"
  : action.type === "create_account" ? "/sign-up" : "/app/bondhon";

export function startTask(action: VoiceAction, ctx: TaskContext, lang: Lang, now: number, newKey: () => string): TaskStep {
  if (action.type === "ask_barta")
    return { kind: "run", say: w("Asking Barta…", "বার্তাকে জিজ্ঞেস করছি…"), requests: [{ method: "POST", url: "/api/ai/chat", body: { question: action.text, language: lang, retention: { mode: "ephemeral" } } }] };
  if (action.type === "create_account") {
    if (ctx.signedIn) return { kind: "say", say: w("You already have an account and are signed in.", "আপনার অ্যাকাউন্ট আগেই আছে, আপনি সাইন ইন করা আছেন।") };
    // "নতুন অ্যাকাউন্ট খুলব, আমার নাম মর্জিনা …": what she already said is used, not asked again.
    const slots: TaskState["slots"] = {};
    if (action.name) slots.name = action.name;
    if (action.email) slots.email = action.email;
    return next({ action, slots, turns: 0 }, ctx, lang, now, newKey);
  }
  if (action.type === "sign_in") return ctx.signedIn
    ? { kind: "say", say: w("You are already signed in.", "আপনি আগেই সাইন ইন করা আছেন।") }
    : { kind: "form", href: "/sign-in", say: w("Opening sign-in. Type your password yourself; I never hear or fill it.", "সাইন ইন খুলছি। পাসওয়ার্ড নিজে লিখুন; আমি তা শুনি না, বসাইও না।") };
  if (ctx.role !== "mother")
    return { kind: "form", href: `/sign-in?next=${encodeURIComponent(taskFormHref(action))}`, say: w("This needs a mother's PROHOR sign-in. Opening sign-in.", "এর জন্য মায়ের প্রহর অ্যাকাউন্টে সাইন ইন দরকার। সাইন ইন খুলছি।") };
  return next({ action, slots: {}, turns: 0 }, ctx, lang, now, newKey);
}

export function answerTask(state: TaskState, reply: string, ctx: TaskContext, lang: Lang, now: number, newKey: () => string): TaskStep {
  if (state.awaiting === "confirm") {
    // Only a clear yes counts. Anything else, including background words, cancels.
    return isYes(reply) && state.requests ? { kind: "run", requests: state.requests, say: w("Sending now…", "পাঠাচ্ছি…"), retry: state } : { kind: "cancelled", say: CANCELLED };
  }
  const slot = state.awaiting;
  // The spelled-back email: yes moves on; anything else asks her to spell it (never cancels the whole sign-up).
  if (slot === "emailOk") {
    if (isYes(reply)) return next({ ...state, slots: { ...state.slots, emailOk: "yes" } }, ctx, lang, now, newKey);
    const rest = { ...state.slots }; delete rest.email;
    return next({ ...state, slots: rest, spell: true }, ctx, lang, now, newKey);
  }
  // A password is hers, word for word: never matched against yes/no or cleaned.
  if (slot !== "password" && slot !== "password2" && isNo(reply)) return { kind: "cancelled", say: CANCELLED };
  // Sign-up: her name and email in one sentence fill both ("আমার নাম মর্জিনা, আমার mordina@gmail.com").
  if (state.action.type === "create_account" && (slot === "name" || (slot === "email" && spokenEmail(reply) === null))) {
    const said = introduce(reply);
    const slots = { ...state.slots };
    if (said.name && !slots.name) slots.name = said.name;
    if (said.email && !slots.email) slots.email = said.email;
    if (slots.name !== state.slots.name || slots.email !== state.slots.email) return next({ ...state, slots }, ctx, lang, now, newKey);
  }
  const value = slot ? fill(slot, reply, ctx) : null;
  if (!slot || value === null) {
    const turns = state.turns + 1;
    if (turns >= 3) return { kind: "form", href: taskFormHref(state.action), say: w("Let's do this on the form; what I understood is kept on screen.", "চলুন ফর্মে করি; যা বুঝেছি তা স্ক্রিনে থাকছে।") };
    return next({ ...state, turns }, ctx, lang, now, newKey, true);
  }
  return next({ ...state, slots: { ...state.slots, [slot]: value } }, ctx, lang, now, newKey);
}

/** Read her answer for one slot: a number, an ordinal or a name from the offered list; day/time words as said. */
function fill(slot: Exclude<Slot, "confirm">, reply: string, ctx: TaskContext): string | null {
  if (slot === "password" || slot === "password2") {
    const password = reply.replace(/\s+/gu, " ").trim();
    return password.length >= 12 && password.length <= 128 ? password : null;
  }
  const said = clean(reply);
  if (!said || UNCLEAR.test(said)) return null;
  if (slot === "when" || slot === "message") return reply.trim().slice(0, 1000) || null;
  if (slot === "name") return reply.replace(/[।?!.,]+$/u, "").trim().slice(0, 120) || null;
  if (slot === "email") return spokenEmail(reply);
  const options = slot === "pregnancy" ? ctx.pregnancies.map(p => ({ id: p.id, name: p.label }))
    : slot === "provider" ? ctx.providers.map(p => ({ id: p.userId, name: p.name }))
      : ctx.requests.filter(r => r.active).map(r => ({ id: r.id, name: r.recipientName }));
  const ordinal = /(?:প্রথম|first)/iu.test(said) ? 1 : /(?:দ্বিতীয়|second)/iu.test(said.normalize("NFKC")) ? 2 : /(?:তৃতীয়|third)/iu.test(said.normalize("NFKC")) ? 3 : Number(parseSpokenNumber(said));
  if (Number.isInteger(ordinal) && ordinal >= 1 && ordinal <= options.length) return options[ordinal - 1].id;
  return options.find(o => said.includes(clean(o.name)) || clean(o.name).includes(said))?.id ?? null;
}

const numbered = (names: string[]) => names.map((name, i) => w(`${i + 1}. ${name}`, `${digits(i + 1, "bn")}. ${name}`));
function ask(state: TaskState, slot: Slot, question: Words, choices: string[], again: boolean, extra: { listen?: "en"; secret?: true } = {}): TaskStep {
  const say = again ? w(`Sorry, I didn't catch that. ${question.en}`, `দুঃখিত, বুঝতে পারিনি। ${question.bn}`) : question;
  return { kind: "ask", state: { ...state, awaiting: slot }, say, choices: numbered(choices), ...extra };
}
const confirm = (state: TaskState, say: Words, requests: ApiRequest[]): TaskStep =>
  ({ kind: "confirm", state: { ...state, awaiting: "confirm", requests }, say, requests });

function next(state: TaskState, ctx: TaskContext, lang: Lang, now: number, newKey: () => string, again = false): TaskStep {
  const { action, slots } = state;
  switch (action.type) {
    case "save_measurement": {
      if (!ctx.pregnancies.length) return { kind: "form", href: "/app/jibonrekha", say: w("First create a pregnancy record in Jibonrekha. Opening it.", "আগে জীবনরেখায় গর্ভকালের রেকর্ড তৈরি করুন। খুলছি।") };
      const pregnancy = slots.pregnancy ?? (ctx.pregnancies.length === 1 ? ctx.pregnancies[0].id : undefined);
      if (!pregnancy) return ask(state, "pregnancy", w("Which pregnancy record?", "কোন গর্ভকালের রেকর্ডে?"), ctx.pregnancies.map(p => p.label), again);
      const label = ctx.pregnancies.find(p => p.id === pregnancy)?.label ?? "";
      const { kind, values } = action.measurement;
      const parts: [string, string, string][] = kind === "blood_pressure"
        ? [["systolic_blood_pressure", values[0], "mm[Hg]"], ["diastolic_blood_pressure", values[1], "mm[Hg]"]]
        : [[kind, values[0], action.measurement.unit]];
      const requests = parts.map(([k, value, unit]) => ({ method: "POST" as const, url: "/api/jibonrekha", idempotencyKey: newKey(),
        body: { type: "observation", record: { destination: { subject: "mother", pregnancyId: pregnancy }, measurement: { kind: k, value, unit }, observedAt: new Date(now).toISOString(), sourceNote: null } } }));
      const shown = kind === "blood_pressure" ? w(`blood pressure ${values[0]} by ${values[1]} mmHg`, `রক্তচাপ ${digits(values[0], "bn")} বাই ${digits(values[1], "bn")} mmHg`)
        : kind === "hemoglobin" ? w(`hemoglobin ${values[0]} g/dL`, `হিমোগ্লোবিন ${digits(values[0], "bn")} g/dL`) : w(`weight ${values[0]} kg`, `ওজন ${digits(values[0], "bn")} কেজি`);
      return confirm(state, w(`Save ${shown.en} to "${label}", marked as entered by you? Say yes or no.`, `${shown.bn} — "${label}" রেকর্ডে, আপনি লিখেছেন হিসেবে রাখব? হ্যাঁ বা না বলুন।`), requests);
    }
    case "book_visit":
    case "share_record": {
      const sharing = action.type === "share_record";
      if (sharing && !ctx.hemoglobin) return { kind: "form", href: "/app/bujhi", say: w("You have no saved hemoglobin yet. Opening Bujhi to add a report.", "আপনার কোনো সংরক্ষিত হিমোগ্লোবিন নেই। রিপোর্ট যোগ করতে বুঝি খুলছি।") };
      if (!ctx.providers.length) return { kind: "form", href: "/app/bondhon", say: w("No approved provider is on your list yet. Opening Bondhon.", "আপনার তালিকায় এখনো কোনো অনুমোদিত সেবাদাতা নেই। বন্ধন খুলছি।") };
      const provider = slots.provider ?? (ctx.providers.length === 1 ? ctx.providers[0].userId : undefined);
      if (!provider) return ask(state, "provider", w("Which provider?", "কোন সেবাদাতা?"), ctx.providers.map(p => p.name), again);
      const when = action.type === "book_visit" ? slots.when ?? action.when ?? undefined : undefined;
      if (action.type === "book_visit" && !when) return ask(state, "when", w("Which day or time suits you?", "কোন দিন বা সময় আপনার সুবিধা?"), [], again);
      const name = ctx.providers.find(p => p.userId === provider)?.name ?? "";
      const records = sharing && ctx.hemoglobin ? [{ type: "maternal_observation", id: ctx.hemoglobin.id, fields: ["measurement", "observedAt", "provenance"] }] : [];
      const purpose = sharing ? w("Share a record", "রেকর্ড শেয়ার") : w("Prepare for a visit", "সাক্ষাতের প্রস্তুতি");
      const message = sharing ? w("Sharing my latest hemoglobin (sent with Hey Prohor).", "আমার সর্বশেষ হিমোগ্লোবিন শেয়ার করছি (হেই প্রহর থেকে পাঠানো)।")
        : w(`I would like a visit. Preferred time: ${when} (sent with Hey Prohor).`, `আমি সাক্ষাৎ চাই। পছন্দের সময়: ${when} (হেই প্রহর থেকে পাঠানো)।`);
      const body = { recipientUserId: provider, message: message[lang], method: "text", purpose: purpose[lang], consentGrantIds: [], reviewConfirmed: true,
        coordination: { termsVersion: bondhonTermsVersion, expiresAt: new Date(now + WEEK).toISOString(), allowReplies: true, language: lang, accommodations: [], records } };
      const say = sharing
        ? w(`Share your latest hemoglobin (value, date and source) with ${name} for 7 days? Nothing else is shared. Say yes or no.`, `${name}-কে আপনার সর্বশেষ হিমোগ্লোবিন (মান, তারিখ ও উৎস) ৭ দিনের জন্য দেখাব? আর কিছু শেয়ার হবে না। হ্যাঁ বা না বলুন।`)
        : w(`Ask ${name} for a visit, ${when}? The request stays open 7 days and shares no records. Say yes or no.`, `${name}-এর কাছে সাক্ষাতের অনুরোধ পাঠাব, সময়: ${when}? অনুরোধটি ৭ দিন খোলা থাকবে, কোনো রেকর্ড শেয়ার হবে না। হ্যাঁ বা না বলুন।`);
      return confirm(state, say, [{ method: "POST", url: "/api/care-requests", body, idempotencyKey: newKey() }]);
    }
    case "note_activity": {
      const body = { occurredAt: new Date(now).toISOString(), mood: null, energy: null, activityNote: action.text.slice(0, 1000), restNote: null };
      return confirm(state, w(`Note this activity in Shusthota: "${action.text}"? Say yes or no.`, `সুস্থতায় এই কাজটা নোট রাখব: "${action.text}"? হ্যাঁ বা না বলুন।`),
        [{ method: "POST", url: "/api/wellness", body, idempotencyKey: newKey() }]);
    }
    case "save_mood": {
      const moodWord = action.mood === "difficult" ? w("a difficult day", "কঠিন দিন") : action.mood === "comfortable" ? w("a comfortable day", "স্বস্তির দিন") : w("a mixed day", "মিশ্র দিন");
      const body = { occurredAt: new Date(now).toISOString(), mood: action.mood, energy: null, activityNote: null, restNote: null };
      return confirm(state, w(`Save today's check-in as ${moodWord.en} in Shusthota? Say yes or no.`, `আজকের চেক-ইন সুস্থতায় ${moodWord.bn} হিসেবে রাখব? হ্যাঁ বা না বলুন।`),
        [{ method: "POST", url: "/api/wellness", body, idempotencyKey: newKey() }]);
    }
    case "log_water": {
      const body = { amountMl: action.ml, occurredAt: new Date(now).toISOString(), retryKey: newKey() };
      return confirm(state, w(`Add ${action.ml} ml of water to today in Shusthota? Say yes or no.`, `সুস্থতায় আজকের পানিতে ${digits(action.ml, "bn")} মিলি যোগ করব? হ্যাঁ বা না বলুন।`),
        [{ method: "POST", url: "/api/hydration", body }]);
    }
    case "set_pregnancy": {
      const pregnancy = slots.pregnancy ?? (ctx.pregnancies.length === 1 ? ctx.pregnancies[0].id : undefined);
      if (ctx.pregnancies.length && !pregnancy) return ask(state, "pregnancy", w("Which pregnancy record?", "কোন গর্ভকালের রেকর্ডে?"), ctx.pregnancies.map(p => p.label), again);
      const record = ctx.pregnancies.find(p => p.id === pregnancy);
      const month = action.unit === "month";
      const age = month ? w(`${action.value} months`, `${digits(action.value, "bn")} মাস`) : w(`${action.value} weeks`, `${digits(action.value, "bn")} সপ্তাহ`);
      // Same sum as Jibonrekha's "I only know how many months" form, from today's date in Dhaka.
      const today = Date.parse(new Date(now + 6 * 3_600_000).toISOString().slice(0, 10));
      const due = today + (280 - (month ? Math.round(action.value * 30.4) : action.value * 7)) * DAY;
      const day = (at: number, l: Lang) => new Date(at).toLocaleDateString(l === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
      const known = record?.due ? Date.parse(record.due) : record?.period ? Date.parse(record.period) + 280 * DAY : null;
      // A date already within about half a month (or half a week) says the same thing, and may be her doctor's: left alone.
      if (known !== null && Math.abs(known - due) <= (month ? 15 : 3) * DAY)
        return { kind: "form", href: "/app/jibonrekha", say: w(`Your record already says about ${age.en}. Nothing was changed.`, `আপনার রেকর্ডে আগেই প্রায় ${age.bn} আছে। কিছু বদলাইনি।`) };
      const dates = { estimatedDueDate: new Date(due).toISOString().slice(0, 10), lastMenstrualPeriodDate: null };
      const say = known === null
        ? w(`Save that you are about ${age.en} pregnant? The due date, ${day(due, "en")}, is an estimate until your doctor gives one. Say yes or no.`,
          `আপনার প্রায় ${age.bn} চলছে, এটা জীবনরেখায় রাখব? সম্ভাব্য তারিখ ${day(due, "bn")}, এটা আনুমানিক; ডাক্তারের তারিখ পেলে বদলাবেন। হ্যাঁ বা না বলুন।`)
        : w(`Your record has the due date ${day(known, "en")}. Replace it with an estimate, ${day(due, "en")}, for about ${age.en}? If your doctor gave the first date, say no.`,
          `আপনার রেকর্ডে সম্ভাব্য তারিখ ${day(known, "bn")} আছে। ${age.bn} ধরে আনুমানিক ${day(due, "bn")} দিয়ে বদলাব? আগের তারিখ ডাক্তার দিয়ে থাকলে না বলুন।`);
      return confirm(state, say, [{ method: "POST", url: "/api/jibonrekha", idempotencyKey: newKey(), body: record
        ? { type: "edit_pregnancy", record: { id: record.id, label: record.label, ...dates } }
        : { type: "pregnancy", record: { label: lang === "bn" ? "আমার গর্ভকাল" : "My pregnancy", ...dates } } }]);
    }
    case "save_diary": {
      const body = { text: action.text.slice(0, 10000), occurredAt: new Date(now).toISOString() };
      return confirm(state, w(`Save this in your private diary: "${action.text}"? Say yes or no.`, `আপনার ব্যক্তিগত ডায়েরিতে রাখব: "${action.text}"? হ্যাঁ বা না বলুন।`),
        [{ method: "POST", url: "/api/diary", body, idempotencyKey: newKey() }]);
    }
    case "message_doctor": {
      if (!ctx.providers.length) return { kind: "form", href: "/app/bondhon", say: w("No approved provider is on your list yet. Opening Bondhon.", "আপনার তালিকায় এখনো কোনো অনুমোদিত সেবাদাতা নেই। বন্ধন খুলছি।") };
      // Her words first (the follow-up she expects), then who receives them.
      const message = slots.message ?? action.text ?? undefined;
      if (!message) return ask(state, "message", w("What would you like to ask your doctor?", "আপনি ডাক্তারকে কী জিজ্ঞেস করতে চান?"), [], again);
      const provider = slots.provider ?? (ctx.providers.length === 1 ? ctx.providers[0].userId : undefined);
      if (!provider) return ask(state, "provider", w("Which provider should I message?", "কোন সেবাদাতাকে বার্তা পাঠাব?"), ctx.providers.map(p => p.name), again);
      const name = ctx.providers.find(p => p.userId === provider)?.name ?? "";
      const body = { recipientUserId: provider, message, method: "text", purpose: lang === "bn" ? "ডাক্তারকে প্রশ্ন" : "Question for my doctor", consentGrantIds: [], reviewConfirmed: true,
        coordination: { termsVersion: bondhonTermsVersion, expiresAt: new Date(now + WEEK).toISOString(), allowReplies: true, language: lang, accommodations: [], records: [] } };
      return confirm(state, w(`Send this to ${name}: "${message}"? Nothing else is shared. Say yes or no.`, `${name}-কে এই বার্তা পাঠাব: "${message}"? আর কিছু শেয়ার হবে না। হ্যাঁ বা না বলুন।`),
        [{ method: "POST", url: "/api/care-requests", body, idempotencyKey: newKey() }]);
    }
    case "stop_sharing": {
      const active = ctx.requests.filter(r => r.active);
      if (!active.length) return { kind: "say", say: w("Nothing is being shared right now.", "এখন কিছু শেয়ার করা নেই।") };
      const id = slots.request ?? (active.length === 1 ? active[0].id : undefined);
      if (!id) return ask(state, "request", w("Stop sharing with whom?", "কার সঙ্গে শেয়ার বন্ধ করব?"), active.map(r => r.recipientName), again);
      const name = active.find(r => r.id === id)?.recipientName ?? "";
      return confirm(state, w(`Stop sharing with ${name}? What they already saw cannot be taken back. Say yes or no.`, `${name}-এর সঙ্গে শেয়ার বন্ধ করব? আগে দেখা তথ্য ফেরত আসে না। হ্যাঁ বা না বলুন।`),
        [{ method: "POST", url: `/api/care-requests/${id}/revoke` }]);
    }
    case "create_account": {
      if (!slots.name) return ask(state, "name", w("Let's make your PROHOR account. What is your name?", "চলুন আপনার প্রহর অ্যাকাউন্ট খুলি। আপনার নাম কী?"), [], again);
      if (!slots.email) return ask(state, "email", state.spell
        ? w("Please spell your email letter by letter, for example: m, o, r, j, i, n, a, at gmail dot com. You can also type it.",
          "ইমেইলটা অক্ষর ধরে বানান করে বলুন, যেমন: এম, ও, আর, জে, আই, এন, এ, এট জিমেইল ডট কম। চাইলে লিখেও দিতে পারেন।")
        : w("Now say your email address, for example: rina at gmail dot com. You can also type it.",
          "এখন আপনার ইমেইল ঠিকানা বলুন, যেমন: rina at gmail dot com। চাইলে লিখেও দিতে পারেন।"), [], again, { listen: "en" });
      // A voice-heard address is often a best guess: spell it back and wait for her yes.
      if (!slots.emailOk) return ask(state, "emailOk", w(`I heard ${spelled(slots.email)}. Is that right? Say yes or no.`,
        `আমি শুনেছি: ${spelled(slots.email)}। ঠিক আছে? হ্যাঁ বা না বলুন।`), [], false);
      if (slots.password2 && slots.password2 !== slots.password) {
        const rest = { ...slots }; delete rest.password; delete rest.password2;
        return ask({ ...state, slots: rest }, "password", w("The two passwords did not match. Say or type your password again.", "দুটি পাসওয়ার্ড মেলেনি। আবার পাসওয়ার্ড বলুন বা লিখুন।"), [], false, { listen: "en", secret: true });
      }
      if (!slots.password) return ask(state, "password", again
        ? w("A password needs at least 12 characters, for example four words. Say or type it.", "পাসওয়ার্ডে অন্তত ১২টি অক্ষর লাগে, যেমন চারটি শব্দ। বলুন বা লিখুন।")
        : w("Now your password: at least 12 characters, for example four words. If you say it aloud, people nearby may hear, and it goes to the speech service; you can type it instead. I will never read it back.",
          "এখন পাসওয়ার্ড: অন্তত ১২টি অক্ষর, যেমন চারটি শব্দ। জোরে বললে আশেপাশের কেউ শুনতে পারে, আর কথাটি কথা চেনার সেবায় যায়; চাইলে লিখে দিন। আমি কখনো পাসওয়ার্ড পড়ে শোনাব না।"),
        [], false, { listen: "en", secret: true });
      if (!slots.password2) return ask(state, "password2", w("Say or type the same password once more.", "একই পাসওয়ার্ড আরেকবার বলুন বা লিখুন।"), [], again, { listen: "en", secret: true });
      const body = { email: slots.email, password: slots.password, next: "/app", profile: { displayName: slots.name, purposes: ["mother"] } };
      const length = slots.password.length;
      return confirm(state, w(`Create a mother's account for ${slots.name}, email ${slots.email}, with your ${length}-character password? Say yes or no.`,
        `${slots.name}-এর জন্য মা হিসেবে অ্যাকাউন্ট খুলব? ইমেইল ${slots.email}, পাসওয়ার্ড ${digits(length, "bn")} অক্ষরের। হ্যাঁ বা না বলুন।`),
        [{ method: "POST", url: "/auth/sign-up", body }]);
    }
    case "read_record": {
      const names = { weight: w("weight", "ওজন"), hemoglobin: w("hemoglobin", "হিমোগ্লোবিন"), blood_pressure: w("blood pressure", "রক্তচাপ") }[action.kind];
      const find = (kind: string) => (ctx.readings ?? []).find((r) => r.kind === kind);
      const top = action.kind === "blood_pressure" ? find("systolic_blood_pressure") : find(action.kind);
      const low = action.kind === "blood_pressure" ? find("diastolic_blood_pressure") : undefined;
      if (!top) return { kind: "form", href: "/app/jibonrekha", say: w(`No ${names.en} is saved in Jibonrekha yet. Opening it.`, `জীবনরেখায় এখনো কোনো ${names.bn} সংরক্ষিত নেই। খুলছি।`) };
      const day = (lang: Lang) => new Date(top.observedAt).toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long", year: "numeric" });
      const value = (l: Lang) => `${digits(top.value, l)}${low ? (l === "bn" ? " বাই " : " by ") + digits(low.value, l) : ""} ${top.unit === "mm[Hg]" ? "mmHg" : top.unit === "kg" && l === "bn" ? "কেজি" : top.unit}`;
      return { kind: "form", href: "/app/jibonrekha", say: w(`Your latest saved ${names.en} is ${value("en")}, from ${day("en")}.`, `আপনার সর্বশেষ সংরক্ষিত ${names.bn} ${value("bn")}, ${day("bn")} তারিখের।`) };
    }
    case "request_status": {
      const latest = ctx.requests[0];
      if (!latest) return { kind: "say", say: w("You have no requests yet.", "আপনার এখনো কোনো অনুরোধ নেই।") };
      const status = statusWords(latest.status);
      return { kind: "say", say: w(`Your latest request to ${latest.recipientName}: ${status.en}.`, `${latest.recipientName}-এর কাছে আপনার সর্বশেষ অনুরোধ: ${status.bn}।`) };
    }
    default:
      return { kind: "cancelled", say: CANCELLED };
  }
}
