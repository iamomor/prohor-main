// Hey Prohor Phase 1 tasks: ask for what is missing, read back, wait for her "yes". Pure: no fetch, no clock,
// no React. It builds the exact requests the existing API routes accept; voice-run.ts sends them.
import { bondhonTermsVersion } from "../../lib/contracts/coordination";
import { digits } from "../bondhon/bondhon-view";
import type { VoiceAction } from "./voice-commands";
import { parseSpokenNumber } from "./voice-numbers";

export type Words = { en: string; bn: string };
export type Lang = "en" | "bn";
export type TaskContext = {
  role: "mother" | "other";
  pregnancies: { id: string; label: string }[];
  providers: { userId: string; name: string }[];
  /** Her latest saved hemoglobin observation, if any. */
  hemoglobin: { id: string } | null;
  /** Newest first. */
  requests: { id: string; status: string; recipientName: string; active: boolean }[];
};
export type ApiRequest = { method: "GET" | "POST"; url: string; body?: unknown; idempotencyKey?: string };
type Slot = "pregnancy" | "provider" | "when" | "request" | "confirm";
export type TaskState = { action: VoiceAction; slots: Partial<Record<Exclude<Slot, "confirm">, string>>; turns: number; awaiting?: Slot; requests?: ApiRequest[] };
export type TaskStep =
  | { kind: "ask"; state: TaskState; say: Words; choices: Words[] }
  | { kind: "confirm"; state: TaskState; say: Words; requests: ApiRequest[] }
  /** `retry` is the read-back it came from: answering it "yes" again resends the same requests (same retry keys). */
  | { kind: "run"; requests: ApiRequest[]; say: Words; retry?: TaskState }
  | { kind: "say"; say: Words }
  | { kind: "form"; href: string; say: Words }
  | { kind: "cancelled"; say: Words };

const w = (en: string, bn: string): Words => ({ en, bn });
const WEEK = 7 * 86_400_000;
const CANCELLED = w("Cancelled. Nothing was saved or sent.", "বাতিল। কিছু সংরক্ষণ বা পাঠানো হয়নি।");
const UNCLEAR = /^(?:জানি না|জানিনা|জানি নে|don'?t know|not sure|পরে|later|হুম|hmm)$/iu;
const clean = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[।?!.,]+$/u, "").replace(/\s+/g, " ").trim();
const YES = /^(?:yes|yeah|yep|ok|okay|confirm|sure|do it|haan|ji|হ্যাঁ|হা|হাঁ|জি|জ্বি|জী|ঠিক আছে|ঠিক|করো|পাঠাও|রাখো|সেভ করো|নিশ্চিত(?: করো)?)$/iu;
const NO = /^(?:no|nope|cancel|stop|don'?t|na|না|নাহ|বাতিল(?: করো)?|থাক|থামো|রাখো না|পাঠিও না)$/iu;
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

const SIGN_IN = "/sign-in?next=%2Fapp%2Fbondhon";
export const taskFormHref = (action: VoiceAction) => action.type === "save_measurement" ? "/app/jibonrekha" : action.type === "share_record" ? "/app/bujhi" : "/app/bondhon";

export function startTask(action: VoiceAction, ctx: TaskContext, lang: Lang, now: number, newKey: () => string): TaskStep {
  if (action.type === "ask_barta")
    return { kind: "run", say: w("Asking Barta…", "বার্তাকে জিজ্ঞেস করছি…"), requests: [{ method: "POST", url: "/api/ai/chat", body: { question: action.text, language: lang, retention: { mode: "ephemeral" } } }] };
  if (ctx.role !== "mother")
    return { kind: "form", href: SIGN_IN, say: w("This needs a mother's PROHOR sign-in. Opening sign-in.", "এর জন্য মায়ের প্রহর অ্যাকাউন্টে সাইন ইন দরকার। সাইন ইন খুলছি।") };
  return next({ action, slots: {}, turns: 0 }, ctx, lang, now, newKey);
}

export function answerTask(state: TaskState, reply: string, ctx: TaskContext, lang: Lang, now: number, newKey: () => string): TaskStep {
  if (state.awaiting === "confirm") {
    // Only a clear yes counts. Anything else, including background words, cancels.
    return isYes(reply) && state.requests ? { kind: "run", requests: state.requests, say: w("Sending now…", "পাঠাচ্ছি…"), retry: state } : { kind: "cancelled", say: CANCELLED };
  }
  if (isNo(reply)) return { kind: "cancelled", say: CANCELLED };
  const slot = state.awaiting;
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
  const said = clean(reply);
  if (!said || UNCLEAR.test(said)) return null;
  if (slot === "when") return reply.trim();
  const options = slot === "pregnancy" ? ctx.pregnancies.map(p => ({ id: p.id, name: p.label }))
    : slot === "provider" ? ctx.providers.map(p => ({ id: p.userId, name: p.name }))
      : ctx.requests.filter(r => r.active).map(r => ({ id: r.id, name: r.recipientName }));
  const ordinal = /(?:প্রথম|first)/iu.test(said) ? 1 : /(?:দ্বিতীয়|second)/iu.test(said.normalize("NFKC")) ? 2 : /(?:তৃতীয়|third)/iu.test(said.normalize("NFKC")) ? 3 : Number(parseSpokenNumber(said));
  if (Number.isInteger(ordinal) && ordinal >= 1 && ordinal <= options.length) return options[ordinal - 1].id;
  return options.find(o => said.includes(clean(o.name)) || clean(o.name).includes(said))?.id ?? null;
}

const numbered = (names: string[]) => names.map((name, i) => w(`${i + 1}. ${name}`, `${digits(i + 1, "bn")}. ${name}`));
function ask(state: TaskState, slot: Slot, question: Words, choices: string[], again: boolean): TaskStep {
  const say = again ? w(`Sorry, I didn't catch that. ${question.en}`, `দুঃখিত, বুঝতে পারিনি। ${question.bn}`) : question;
  return { kind: "ask", state: { ...state, awaiting: slot }, say, choices: numbered(choices) };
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
    case "stop_sharing": {
      const active = ctx.requests.filter(r => r.active);
      if (!active.length) return { kind: "say", say: w("Nothing is being shared right now.", "এখন কিছু শেয়ার করা নেই।") };
      const id = slots.request ?? (active.length === 1 ? active[0].id : undefined);
      if (!id) return ask(state, "request", w("Stop sharing with whom?", "কার সঙ্গে শেয়ার বন্ধ করব?"), active.map(r => r.recipientName), again);
      const name = active.find(r => r.id === id)?.recipientName ?? "";
      return confirm(state, w(`Stop sharing with ${name}? What they already saw cannot be taken back. Say yes or no.`, `${name}-এর সঙ্গে শেয়ার বন্ধ করব? আগে দেখা তথ্য ফেরত আসে না। হ্যাঁ বা না বলুন।`),
        [{ method: "POST", url: `/api/care-requests/${id}/revoke` }]);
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
