"use client";

import { Home, Moon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { EMPTY_WATCH, readWatch, saveWatch, subscribeWatch } from "@/features/shonket/first-24h";
import { needQuestions, type PothNeed } from "./poth-intent";
import { hasCallNotes, mergeCallNotes, type CallNoteNeed, type PlanCallNotes } from "./poth-plan";

// Poth final edition: what we don't know yet (V4), ask before the night comes (V1), and
// "where I'll give birth" (M-W) shared with Shonket's First 24 Hours plan.
// Call-ahead notes live in the account Poth draft (plan.callNotes) when the
// parent passes draftNotes/onCallNotesChange, with this device's
// localStorage kept as a backup copy; without those props they stay
// device-only exactly as before.
type Place = { id: string; name: string; area?: string | null; district?: string | null; phone?: string | null; hours?: string | null; reviewedOn?: string | null; accessibility: Record<string, string> };
type CallNote = { answer: string; on: string };
type Notes = PlanCallNotes;
const NOTES_KEY = "prohor-poth-call-notes-v1";
const BIRTH_PLACE_KEY = "prohor-poth-birth-place-v1";
const asked: CallNoteNeed[] = ["night", "caesarean", "blood", "newborn"];
const NOTE_LIMIT = 200;
const STALE_SOURCE_DAYS = 365;
const NOTE_DATE_REFRESH_DAYS = 30;

/** Account-namespaced keys: another account on this browser never sees these notes. */
const notesKey = (account?: string) => account ? `${NOTES_KEY}:${account}` : NOTES_KEY;
const birthPlaceKey = (account?: string) => account ? `${BIRTH_PLACE_KEY}:${account}` : BIRTH_PLACE_KEY;
/** Over-limit drafts live in this tab (account-namespaced) so a reload cannot lose them. */
const draftKey = (account: string | undefined, placeId: string) =>
  `prohor-poth-call-note-drafts:${account ?? "public"}:${placeId}`;
function readDrafts(account: string | undefined, placeId: string): Partial<Record<PothNeed, string>> {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(draftKey(account, placeId)) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Partial<Record<PothNeed, string>> = {};
    for (const need of asked) {
      const value = (parsed as Record<string, unknown>)[need];
      if (typeof value === "string" && value.length > NOTE_LIMIT) out[need] = value.slice(0, 2000);
    }
    return out;
  } catch { return {}; }
}
function writeDrafts(account: string | undefined, placeId: string, drafts: Partial<Record<PothNeed, string>>) {
  try {
    const over = Object.fromEntries(Object.entries(drafts).filter(([, v]) => v && v.length > NOTE_LIMIT));
    if (Object.keys(over).length) sessionStorage.setItem(draftKey(account, placeId), JSON.stringify(over));
    else sessionStorage.removeItem(draftKey(account, placeId));
  } catch { /* Session storage is optional; the draft stays on screen. */ }
}

const accessWords: Record<string, { en: string; bn: string }> = {
  wheelchair: { en: "wheelchair entry", bn: "হুইলচেয়ার প্রবেশ" },
  accessibleToilet: { en: "accessible toilet", bn: "প্রবেশগম্য টয়লেট" },
  hearingLoop: { en: "hearing loop", bn: "হিয়ারিং লুপ" },
};
const knownAccessValues = ["reported_available", "reported_limited", "reported_unavailable"];

/** Facts the directory does not hold for this place; each one is something to ask, never a "no". */
export function unknownFacts(place: Place, verified: (key: string) => boolean) {
  const facts: { en: string; bn: string }[] = [];
  if (!place.area?.trim()) facts.push({ en: "address", bn: "ঠিকানা" });
  if (!place.district?.trim()) facts.push({ en: "district", bn: "জেলা" });
  if (!place.phone?.trim()) facts.push({ en: "phone number", bn: "ফোন নম্বর" });
  if (!place.hours?.trim()) facts.push({ en: "opening hours", bn: "খোলার সময়" });
  const reviewed = place.reviewedOn ? Date.parse(place.reviewedOn) : Number.NaN;
  if (Number.isNaN(reviewed)) {
    facts.push({ en: "when the source was checked", bn: "উৎস কবে দেখা হয়েছে" });
  } else if (Date.now() - reviewed > STALE_SOURCE_DAYS * 24 * 60 * 60 * 1000) {
    const when = new Date(reviewed).toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka" });
    facts.push({ en: `whether details changed since the source was checked on ${when}`, bn: `${when} তারিখে উৎস দেখার পর তথ্য বদলেছে কিনা` });
  }
  // Missing/empty accessibility counts as unknown, exactly like "unknown".
  for (const key of Object.keys(accessWords)) {
    const value = place.accessibility?.[key];
    if ((!value || !knownAccessValues.includes(value)) && !verified(key)) facts.push(accessWords[key]);
  }
  return facts;
}

function sanitizeNotes(value: unknown): Notes {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Notes = {};
  for (const [placeId, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const notes: Partial<Record<CallNoteNeed, CallNote>> = {};
    for (const need of asked) {
      const note = (entry as Record<string, unknown>)[need];
      if (!note || typeof note !== "object" || Array.isArray(note)) continue;
      const { answer, on } = note as Record<string, unknown>;
      if (typeof answer === "string" && answer.trim() && typeof on === "string" && !Number.isNaN(Date.parse(on))) {
        notes[need] = { answer: answer.slice(0, NOTE_LIMIT), on: on.slice(0, 10) };
      }
    }
    if (Object.keys(notes).length) out[placeId] = notes;
  }
  return out;
}

function readNotes(account?: string): Notes {
  try { return sanitizeNotes(JSON.parse(localStorage.getItem(notesKey(account)) ?? "{}")); } catch { return {}; }
}

/** Call-ahead answers for one place, for the plan summary/print. */
export function readBirthCallNotes(placeId: string, account?: string): { need: PothNeed; answer: string; on: string }[] {
  const mine = readNotes(account)[placeId] ?? {};
  return asked.flatMap(need => mine[need] ? [{ need, answer: mine[need].answer, on: mine[need].on }] : []);
}

/**
 * The birth-place choice is remembered by place id (the shared Shonket watch
 * only carries a name, so two branches with one name could be confused).
 */
export function readBirthPlaceId(account?: string): string {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(birthPlaceKey(account)) ?? "null");
    return parsed && typeof parsed === "object" && "id" in parsed && typeof parsed.id === "string" ? parsed.id : "";
  } catch { return ""; }
}

export function rememberBirthPlace(id: string | null, account?: string): boolean {
  try {
    if (id) localStorage.setItem(birthPlaceKey(account), JSON.stringify({ id }));
    else localStorage.removeItem(birthPlaceKey(account));
    return true;
  } catch { return false; }
}

const todayInDhaka = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

export function PothBirthReady({ place, bn, verified, showBirthChoice = true, account, birthPlaceId, onNotesChange, draftNotes, onCallNotesChange }: {
  place: Place; bn: boolean; verified: (key: string) => boolean; showBirthChoice?: boolean;
  account?: string; birthPlaceId?: string; onNotesChange?: () => void;
  /** Account-draft call notes (plan.callNotes); read first, device fills gaps. */
  draftNotes?: PlanCallNotes;
  /** Receives the merged notes to store in the account draft on every edit. */
  onCallNotesChange?: (notes: PlanCallNotes) => void;
}) {
  const t = (en: string, bangla: string) => (bn ? bangla : en);
  const id = useId();
  const watch = useSyncExternalStore(subscribeWatch, readWatch, () => EMPTY_WATCH);
  const [notes, setNotes] = useState<Notes>(() => mergeCallNotes(draftNotes, readNotes(account)) ?? {});
  const draftRef = useRef({ draftNotes, onCallNotesChange });
  useEffect(() => { draftRef.current = { draftNotes, onCallNotesChange }; });
  const foldedFor = useRef<string | null>(null);
  const [drafts, setDrafts] = useState<Partial<Record<PothNeed, string>>>({});
  const [status, setStatus] = useState("");
  const [storedBirthId, setStoredBirthId] = useState(() => readBirthPlaceId(account));
  const unknown = unknownFacts(place, verified);
  const mine = notes[place.id] ?? {};
  // Identity by place id: the plan's birth role when known, else the stored id.
  const chosen = birthPlaceId !== undefined ? birthPlaceId === place.id : storedBirthId === place.id;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const local = readNotes(account);
      const { draftNotes: draft, onCallNotesChange: fold } = draftRef.current;
      setNotes(mergeCallNotes(draft, local) ?? {});
      // Fold device-only notes into the account draft once per account, so
      // they follow her to another device; the device copy stays as backup.
      // A stale tab cannot silently overwrite a newer account save: the
      // module-drafts API rejects saves based on an older updated_at (409).
      const foldKey = account ?? "public";
      if (fold && foldedFor.current !== foldKey && !hasCallNotes(draft) && hasCallNotes(local)) {
        foldedFor.current = foldKey;
        fold(mergeCallNotes(undefined, local) ?? {});
      }
      setDrafts(readDrafts(account, place.id));
      setStoredBirthId(readBirthPlaceId(account));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [account, place.id]);

  const note = (need: CallNoteNeed, answer: string) => {
    setDrafts(current => {
      const next = { ...current, [need]: answer };
      writeDrafts(account, place.id, next);
      return next;
    });
    if (answer.length > NOTE_LIMIT) {
      setStatus(t(`That answer is longer than ${NOTE_LIMIT} characters, so it is kept as a draft in this tab only. Shorten it to save it.`, `উত্তরটি ${NOTE_LIMIT.toLocaleString("bn-BD")} অক্ষরের বেশি, তাই শুধু এই ট্যাবে খসড়া হিসেবে আছে। ছোট করে লিখলে রাখা যাবে।`));
      return;
    }
    // Re-read before writing so another tab's notes are not overwritten.
    // The account draft is read first and the device copy fills gaps; the
    // edit is then applied to BOTH maps (so a deletion cannot resurrect
    // from the other copy) and both are written — draft for sync, device
    // localStorage kept as backup. The device map stays uncapped; only the
    // draft copy is bounded by mergeCallNotes.
    const fresh = readNotes(account);
    const existing = notes[place.id]?.[need] ?? fresh[place.id]?.[need];
    const applyEdit = (base: Notes): Notes => {
      const next: Notes = { ...base, [place.id]: { ...base[place.id] } };
      if (!answer.trim()) delete next[place.id]![need];
      // A small edit keeps the original "told by phone" date; a changed answer
      // after a month is a new phone answer, so it gets today's date
      // (Asia/Dhaka) instead of silently keeping the old one.
      else {
        const ageDays = existing ? (Date.parse(todayInDhaka()) - Date.parse(existing.on)) / 86_400_000 : 0;
        const refreshed = existing && ageDays > NOTE_DATE_REFRESH_DAYS && answer.trim() !== existing.answer.trim();
        next[place.id]![need] = { answer, on: refreshed || !existing ? todayInDhaka() : existing.on };
      }
      if (!Object.keys(next[place.id]!).length) delete next[place.id];
      return next;
    };
    const next = applyEdit(fresh);
    const draftNext = applyEdit(mergeCallNotes(draftRef.current.draftNotes, fresh) ?? {});
    setNotes(draftNext);
    try {
      localStorage.setItem(notesKey(account), JSON.stringify(next));
      setStatus("");
      draftRef.current.onCallNotesChange?.(draftNext);
      onNotesChange?.();
    } catch { setStatus(t("Could not save on this device. The answer is still on screen.", "এই ডিভাইসে রাখা গেল না। উত্তরটি পর্দায় আছে।")); }
  };

  const toggleBirthChoice = () => {
    const nextId = chosen ? null : place.id;
    // The Shonket watch carries the facility id as well as the name, and
    // clearing only clears the watch when it points at this same place —
    // a stale id must never ride along with a new or empty name.
    const watchIsThisPlace = watch.facilityId === place.id ||
      (!watch.facilityId && watch.facilityName === place.name);
    const watchSaved = saveWatch(chosen
      ? (watchIsThisPlace ? { ...watch, facilityName: undefined, facilityId: undefined } : watch)
      : { ...watch, facilityName: place.name, facilityId: place.id });
    const idSaved = rememberBirthPlace(nextId, account);
    if (!watchSaved || !idSaved) {
      setStatus(t("Could not save this choice on this device, so it was not kept. Try again.", "এই পছন্দটি এই ডিভাইসে রাখা যায়নি, তাই রাখা হয়নি। আবার চেষ্টা করুন।"));
      return;
    }
    setStoredBirthId(nextId ?? "");
    setStatus(chosen ? t("Removed as your birth place.", "প্রসবের জায়গা থেকে সরানো হয়েছে।") : t("Saved as where you'll give birth. It shows on the First 24 Hours screen.", "প্রসবের জায়গা হিসেবে রাখা হলো। প্রথম ২৪ ঘণ্টার পাতায় দেখা যাবে।"));
  };

  return (
    <div className="grid gap-3" data-birth-ready>
      <p data-unknown-count={unknown.length}>
        {unknown.length
          ? t(`We don't know ${unknown.length} things about this place yet: ${unknown.map((f) => f.en).join(", ")}. Call to ask.`, `এই কেন্দ্রের ${unknown.length.toLocaleString("bn-BD")}টি তথ্য আমরা এখনো জানি না: ${unknown.map((f) => f.bn).join(", ")}। ফোন করে জেনে নিন।`)
          : t("The directory holds every basic fact for this place. Still confirm before you travel.", "এই কেন্দ্রের মূল তথ্যগুলো আছে। তবুও যাওয়ার আগে নিশ্চিত হয়ে নিন।")}
      </p>
      <fieldset className="grid gap-2">
        <legend className="flex items-center gap-2 font-semibold"><Moon size={16} aria-hidden="true" />{t("Ask before the night comes", "রাতের আগেই জেনে নিন")}</legend>
        {asked.map((need) => {
          const value = drafts[need] ?? mine[need]?.answer ?? "";
          return (
          <label key={need} className="grid gap-1">
            <span>{t(needQuestions[need].en, needQuestions[need].bn)}</span>
            <input className="min-h-11 rounded-field border border-pro-control-border bg-pro-bg px-3" id={`${id}-${need}`} value={value} onChange={(event) => note(need, event.target.value)} placeholder={t("What they told you", "তাঁরা যা বললেন")} />
            <span className="text-sm text-pro-muted">{value.length.toLocaleString(bn ? "bn-BD" : "en")}/{NOTE_LIMIT.toLocaleString(bn ? "bn-BD" : "en")}{mine[need] && <> · <span data-told-on>{t(`Told by phone on ${new Date(mine[need]!.on + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`, `ফোনে জানা, ${new Date(mine[need]!.on + "T00:00:00").toLocaleDateString("bn-BD", { day: "numeric", month: "long", year: "numeric" })}`)}</span></>}</span>
          </label>
          );
        })}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        {showBirthChoice && <button type="button" aria-pressed={chosen} className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-pro-control-border bg-pro-elevated px-4 font-semibold text-pro-primary"
          onClick={toggleBirthChoice}>
          <Home size={16} aria-hidden="true" />{chosen ? t("Where I'll give birth ✓", "এখানেই প্রসব ✓") : t("Where I'll give birth", "এখানেই প্রসব")}
        </button>}
        <Link href="/safety/first-24-hours" className="inline-flex min-h-11 items-center font-semibold text-pro-primary underline">{t("Transport and blood donors", "যাতায়াত ও রক্তদাতা")}</Link>
      </div>
      <p role="status" className="text-sm">{status}</p>
    </div>
  );
}
