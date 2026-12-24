const storageKey = "prohor-visit-questions";
const changeEvent = "prohor-visit-questions-change";
export const maxVisitQuestions = 20;
/** Same limit as plan questions in poth-plan.ts, so a question fits both lists. */
export const maxVisitQuestionLength = 1500;

/**
 * Where "see my visit questions" goes. Signed-in mothers live at /app/poth,
 * every other signed-in role at /account/poth, guests at the public /poth.
 * Sending an account's questions to the public page showed an empty guest
 * list, so the route follows where the mother already is.
 */
export const visitQuestionsHref = "/poth?tab=plan#poth-visit-questions";
export function visitQuestionsHrefFor(pathname?: string | null): string {
  if (pathname?.startsWith("/app/")) return "/app/poth?tab=plan#poth-visit-questions";
  if (pathname?.startsWith("/account/")) return "/account/poth?tab=plan#poth-visit-questions";
  return visitQuestionsHref;
}

/**
 * Optional namespace (usually the signed-in account id). With a namespace the
 * questions live under their own key, so another account on the same browser
 * never sees them and the un-namespaced (public/guest) list is not read.
 * Callers that pass nothing keep the original shared key unchanged.
 */
function keyFor(namespace?: string) {
  return namespace ? `${storageKey}:${namespace}` : storageKey;
}

export function readVisitQuestionSnapshot(namespace?: string) {
  try {
    return window.sessionStorage.getItem(keyFor(namespace)) ?? "[]";
  } catch {
    return null;
  }
}

/** True when stored data exists but is not a readable question list. */
export function visitQuestionsSnapshotBroken(snapshot: string | null): boolean {
  if (!snapshot) return false;
  try {
    return !Array.isArray(JSON.parse(snapshot));
  } catch {
    return true;
  }
}

export function parseVisitQuestions(snapshot: string | null): string[] {
  if (!snapshot) return [];
  try {
    const items: unknown = JSON.parse(snapshot);
    if (!Array.isArray(items)) return [];
    const out: string[] = [];
    for (const item of items) {
      if (typeof item !== "string") continue;
      const text = item.trim();
      if (text && text.length <= maxVisitQuestionLength && !out.includes(text)) out.push(text);
      if (out.length >= maxVisitQuestions) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function readVisitQuestions(namespace?: string): string[] {
  return parseVisitQuestions(readVisitQuestionSnapshot(namespace));
}

export function subscribeToVisitQuestions(onChange: () => void) {
  window.addEventListener(changeEvent, onChange);
  return () => window.removeEventListener(changeEvent, onChange);
}

function writeVisitQuestions(questions: string[], namespace?: string) {
  try {
    if (questions.length) window.sessionStorage.setItem(keyFor(namespace), JSON.stringify(questions));
    else window.sessionStorage.removeItem(keyFor(namespace));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(changeEvent));
  return true;
}

export function saveVisitQuestion(question: string, namespace?: string) {
  const text = question.trim();
  const snapshot = readVisitQuestionSnapshot(namespace);
  if (!text || text.length > maxVisitQuestionLength || snapshot === null) return "unavailable";
  // Never silently overwrite unreadable stored data.
  if (visitQuestionsSnapshotBroken(snapshot)) return "unavailable";
  const questions = parseVisitQuestions(snapshot);
  if (questions.includes(text)) return "saved";
  if (questions.length >= maxVisitQuestions) return "full";
  return writeVisitQuestions([...questions, text], namespace) ? "saved" : "unavailable";
}

export function removeVisitQuestion(question: string, namespace?: string) {
  const snapshot = readVisitQuestionSnapshot(namespace);
  if (snapshot === null || visitQuestionsSnapshotBroken(snapshot)) return false;
  return writeVisitQuestions(parseVisitQuestions(snapshot).filter((item) => item !== question), namespace);
}

/**
 * One-time adoption: questions saved before account namespaces existed (or as
 * a guest, or from a caller that could not know the account) move into this
 * account's list, and the un-namespaced copy is removed so a different
 * account on the same browser cannot adopt them next. Returns how many
 * questions were newly brought in. Unreadable data is left untouched.
 */
export function adoptLegacyVisitQuestions(account: string): number {
  if (!account) return 0;
  const legacySnapshot = readVisitQuestionSnapshot();
  const accountSnapshot = readVisitQuestionSnapshot(account);
  if (legacySnapshot === null || accountSnapshot === null) return 0;
  if (visitQuestionsSnapshotBroken(legacySnapshot) || visitQuestionsSnapshotBroken(accountSnapshot)) return 0;
  const legacy = parseVisitQuestions(legacySnapshot);
  if (!legacy.length) return 0;
  const mine = parseVisitQuestions(accountSnapshot);
  const merged = [...mine];
  for (const text of legacy) {
    if (merged.length >= maxVisitQuestions) break;
    if (!merged.includes(text)) merged.push(text);
  }
  if (!writeVisitQuestions(merged, account)) return 0;
  // Only clear the legacy copy once the account copy is safely written; any
  // overflow beyond the cap stays behind rather than being silently lost.
  const overflow = legacy.filter((text) => !merged.includes(text));
  writeVisitQuestions(overflow);
  return merged.length - mine.length;
}
