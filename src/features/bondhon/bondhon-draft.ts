/** Bondhon wizard draft: pure shape + storage helpers (no React, no fetch).
 * The draft lives on this device (localStorage, keyed by account) so it
 * survives reloads today, and is mirrored to the account draft store when
 * the server accepts the "bondhon" module. Nothing here is ever sent to a
 * recipient: a draft is the mother's own unfinished writing. */

export type BondhonDraft = {
  version: 1;
  savedAt: string;
  step: number;
  /** Stable key for a preset purpose, so switching language keeps the choice
   * and submits in the language she is using when she sends. */
  purposeKey: string;
  purpose: string;
  ownPurpose: boolean;
  message: string;
  recipient: string;
  method: "text" | "aac" | "call";
  hours: number;
  allowReplies: boolean;
  needs: string[];
  selection: Record<string, string[]>;
  consult: boolean;
};

const MAX_MESSAGE = 1000;
const MAX_PURPOSE = 300;
const METHODS = ["text", "aac", "call"] as const;

export function draftStorageKey(account: string): string {
  return `prohor-bondhon-draft:${account}`;
}

const str = (value: unknown, max: number): string =>
  typeof value === "string" ? value.slice(0, max) : "";

/** Parse anything (localStorage, server payload) into a safe draft, or null. */
export function parseBondhonDraft(value: unknown): BondhonDraft | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (raw.version !== 1) return null;
  const selection: Record<string, string[]> = {};
  if (raw.selection && typeof raw.selection === "object") {
    for (const [key, fields] of Object.entries(raw.selection as Record<string, unknown>).slice(0, 100)) {
      if (typeof key !== "string" || key.length > 200 || !Array.isArray(fields)) continue;
      const clean = fields.filter((f): f is string => typeof f === "string" && f.length <= 80).slice(0, 40);
      if (clean.length) selection[key] = [...new Set(clean)];
    }
  }
  const step = typeof raw.step === "number" && Number.isFinite(raw.step)
    ? Math.min(3, Math.max(0, Math.floor(raw.step))) : 0;
  const hours = typeof raw.hours === "number" && [1, 24, 168, 720].includes(raw.hours) ? raw.hours : 24;
  const draft: BondhonDraft = {
    version: 1,
    savedAt: str(raw.savedAt, 40) || new Date(0).toISOString(),
    step,
    purposeKey: ["visit","after_birth","feeding","access"].includes(str(raw.purposeKey, 60)) ? str(raw.purposeKey, 60) : "",
    purpose: str(raw.purpose, MAX_PURPOSE),
    ownPurpose: raw.ownPurpose === true,
    message: str(raw.message, MAX_MESSAGE),
    recipient: str(raw.recipient, 80),
    method: METHODS.includes(raw.method as typeof METHODS[number]) ? raw.method as BondhonDraft["method"] : "text",
    hours,
    allowReplies: raw.allowReplies === true,
    needs: Array.isArray(raw.needs)
      ? [...new Set(raw.needs.filter((n): n is string => typeof n === "string" && ["written","interpreter","step_free","quiet","easy_read","support_person"].includes(n)))].slice(0, 12) : [],
    selection,
    consult: raw.consult === true,
  };
  return draftHasContent(draft) ? draft : null;
}

/** A draft worth keeping/resuming: she actually wrote or chose something. */
export function draftHasContent(draft: BondhonDraft): boolean {
  return Boolean(
    draft.message.trim() || draft.purpose.trim() || draft.purposeKey || draft.recipient ||
    draft.needs.length || Object.values(draft.selection).some(fields => fields.length) || draft.step > 0,
  );
}

export function readLocalDraft(account: string): BondhonDraft | null {
  try {
    const raw = localStorage.getItem(draftStorageKey(account));
    return raw ? parseBondhonDraft(JSON.parse(raw)) : null;
  } catch { return null; }
}

export function writeLocalDraft(account: string, draft: BondhonDraft): boolean {
  try {
    localStorage.setItem(draftStorageKey(account), JSON.stringify(draft));
    return true;
  } catch { return false; }
}

export function clearLocalDraft(account: string): void {
  try { localStorage.removeItem(draftStorageKey(account)); } catch { /* storage blocked */ }
}

/** A shortcut in either language: the first form is the one added, the
 * rest are the same sentence in the other language. Switching language
 * must never let her add the same sentence twice, once per language. */
export type SentenceForms = string | readonly string[];
const sentenceForms = (sentence: SentenceForms): string[] =>
  [...new Set((typeof sentence === "string" ? [sentence] : sentence).map(form => form.trim()).filter(Boolean))];

/** Add a sentence shortcut once: never duplicate it (in either language),
 * never a leading space, and report when it would pass the limit instead
 * of silently cutting. */
export function addSentence(
  message: string, sentence: SentenceForms, max = MAX_MESSAGE,
): { text: string; added: boolean; tooLong: boolean } {
  const forms = sentenceForms(sentence);
  const clean = forms[0] ?? "";
  if (!clean) return { text: message, added: false, tooLong: false };
  const lines = message.split("\n").map(line => line.trim());
  if (forms.some(form => lines.includes(form))) return { text: message, added: false, tooLong: false };
  const base = message.replace(/\s+$/u, "");
  const next = base ? `${base}\n${clean}` : clean;
  if (next.length > max) return { text: message, added: false, tooLong: true };
  return { text: next, added: true, tooLong: false };
}

/** Remove one shortcut sentence again (exact line, either language),
 * keeping her other text. */
export function removeSentence(message: string, sentence: SentenceForms): string {
  const forms = sentenceForms(sentence);
  return message.split("\n").filter(line => !forms.includes(line.trim())).join("\n").replace(/^\n+/u, "");
}

export function hasSentence(message: string, sentence: SentenceForms): boolean {
  const forms = sentenceForms(sentence);
  return message.split("\n").some(line => forms.includes(line.trim()));
}
