// Jibonrekha round-2 slice B: pure helpers for the kick counter, symptom
// entry, document upload and weekly-letter card. No new clinical content is
// invented here: symptom wording is reused verbatim from Shonket's sourced
// danger-sign vocabulary, and the weekly letter reuses weekly-letter.ts.
import { topicContent } from "../shonket/topic-content";
import { weeklyLetter, type LetterInput } from "./weekly-letter";

export type LocalizedText = { en: string; bn: string };

const bnDigits = (n: number) => String(n).replace(/\d/gu, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

/* ---------------- Kick counter (শিশুর নড়াচড়া) ---------------- */

/** A finished counting session. Count and duration only — there is
 * deliberately no target number and no "normal" judgement anywhere. */
export type KickSession = { count: number; durationSeconds: number };

export function kickSessionValid(session: KickSession): boolean {
  return Number.isInteger(session.count) && session.count >= 0 && session.count <= 999
    && Number.isFinite(session.durationSeconds) && session.durationSeconds >= 0
    && session.durationSeconds <= 6 * 60 * 60;
}

/** Whole minutes, rounded down, at least the seconds she actually spent. */
export function kickDurationLabel(session: KickSession, bangla: boolean): string {
  const minutes = Math.floor(session.durationSeconds / 60);
  const seconds = Math.floor(session.durationSeconds % 60);
  if (bangla) return minutes ? `${bnDigits(minutes)} মিনিট ${bnDigits(seconds)} সেকেন্ড` : `${bnDigits(seconds)} সেকেন্ড`;
  return minutes ? `${minutes} min ${seconds} sec` : `${seconds} sec`;
}

/** The saved note text. Structured prefix so history/visit views can find
 * these entries later; stored through the existing symptom-note path, so it
 * works before any migration and stays deletable like every other note. */
export function kickNoteText(session: KickSession, bangla: boolean): string {
  if (!kickSessionValid(session)) throw new RangeError("kick session out of range");
  const duration = kickDurationLabel(session, bangla);
  return bangla
    ? `শিশুর নড়াচড়া গোনা: ${bnDigits(session.count)} বার · ${duration} (নিজে গোনা)`
    : `Baby movement count: ${session.count} movements · ${duration} (counted by you)`;
}

export const isKickNote = (note: string) => /^(শিশুর নড়াচড়া গোনা:|Baby movement count:)/u.test(note.trim());

/* ---------------- Symptom entry (লক্ষণ) ---------------- */

export type SymptomOption = {
  id: string;
  label: LocalizedText;
  /** "now" | "soon" come from the Shonket group urgency; "own" is her words. */
  urgency: "now" | "soon" | "own";
  groupTitle: LocalizedText | null;
  cite: string | null;
};

/** Pregnancy + postpartum danger-sign items from Shonket's WHO-sourced
 * topicContent, de-duplicated by English label, order preserved. The same
 * sign can appear in both topics; the most urgent grouping wins. */
export function symptomOptions(): SymptomOption[] {
  const byLabel = new Map<string, SymptomOption>();
  for (const slug of ["pregnancy", "postpartum"] as const) {
    for (const group of topicContent[slug]?.groups ?? []) {
      if (group.urgency === "plan") continue;
      for (const item of group.items) {
        const existing = byLabel.get(item.en);
        if (existing && existing.urgency === "now") continue;
        byLabel.set(item.en, {
          id: item.en.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, ""),
          label: item, urgency: group.urgency, groupTitle: group.title, cite: group.cite,
        });
      }
    }
  }
  return [...byLabel.values()];
}

/** Saved note text: her chosen sign in her language, plus her own words. */
export function symptomNoteText(option: SymptomOption, ownNote: string, bangla: boolean): string {
  const head = bangla ? `লক্ষণ: ${option.label.bn}` : `Symptom: ${option.label.en}`;
  const extra = ownNote.trim().slice(0, 1500);
  return extra ? `${head} — ${extra}` : head;
}

/* ---------------- Document upload (রিপোর্ট/ডকুমেন্ট) ---------------- */

export const DOCUMENT_BUCKET = "jr-documents";
export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
export const DOCUMENT_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

export type DocumentCheck = { ok: true; extension: string } | { ok: false; reason: "empty" | "too-large" | "type" };

export function checkDocument(file: { size: number; type: string }): DocumentCheck {
  if (!Number.isFinite(file.size) || file.size <= 0) return { ok: false, reason: "empty" };
  if (file.size > DOCUMENT_MAX_BYTES) return { ok: false, reason: "too-large" };
  const extension = DOCUMENT_TYPES[file.type];
  return extension ? { ok: true, extension } : { ok: false, reason: "type" };
}

/** Storage path: owner folder first (the RLS policies key on it), then a
 * random id; the original name is kept only as display metadata in the
 * object name suffix after "--", sanitised so it can never escape the folder. */
export function documentPath(ownerId: string, id: string, fileName: string, extension: string): string {
  const safe = fileName.replace(/\.[^.]*$/u, "").replace(/[^\p{L}\p{M}\p{N}._-]+/gu, "-")
    .replace(/\.{2,}/gu, "-").replace(/^[-.]+|[-.]+$/gu, "").slice(0, 80) || "document";
  return `${ownerId}/${id}--${safe}.${extension}`;
}

export function documentDisplayName(path: string): string {
  const base = path.split("/").pop() ?? path;
  const named = base.includes("--") ? base.slice(base.indexOf("--") + 2) : base;
  return named.replace(/-/gu, " ");
}

/** True when an error means the bucket/migration is not there yet, so the UI
 * can say so honestly instead of blaming her file. */
export function documentStorageMissing(message: string | undefined | null): boolean {
  return /bucket not found|no such bucket|relation .* does not exist|schema cache/iu.test(message ?? "");
}

/* ---------------- Weekly letter (সাপ্তাহিক চিঠি) ---------------- */

/** Localised letter shape: both languages come from the existing
 * weekly-letter templates (EN wording is faithful translation, clinician/
 * translator review still pending — see weekly-letter.ts). */
export type WeeklyLetterCardData = {
  week: number;
  lines: { bn: string[]; en: string[] | null };
  savedQuestion: string | null;
  nextContactSource: "her_plan" | "who_model" | "none";
};

export function weeklyLetterCard(input: LetterInput): WeeklyLetterCardData | null {
  const letter = weeklyLetter({ ...input, language: "bn" });
  if (!letter) return null;
  const letterEn = weeklyLetter({ ...input, language: "en" });
  return {
    week: letter.week,
    lines: { bn: letter.lines, en: letterEn?.lines ?? null },
    savedQuestion: letter.savedQuestion,
    nextContactSource: letter.nextContactSource,
  };
}
