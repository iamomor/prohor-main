const storageKey = "prohor-visit-questions";
const changeEvent = "prohor-visit-questions-change";
export const maxVisitQuestions = 20;
/** Same limit as plan questions in poth-plan.ts, so a question fits both lists. */
export const maxVisitQuestionLength = 1500;

export const visitQuestionsHref = "/poth#poth-visit-questions";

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
