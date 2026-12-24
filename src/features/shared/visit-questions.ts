const storageKey = "prohor-visit-questions";
const removedStorageKey = "prohor-visit-questions-removed";
const changeEvent = "prohor-visit-questions-change";
const maxRemovedVisitQuestions = 50;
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

function removedKeyFor(namespace?: string) {
  return namespace ? `${removedStorageKey}:${namespace}` : removedStorageKey;
}

/**
 * The list lives in localStorage (account-namespaced when signed in), not
 * sessionStorage: sessionStorage is per-tab, so a question saved in Barta
 * vanished when Poth was opened in another tab, while Barta's own tab and
 * rail still showed it. Older sessionStorage copies are merged in once.
 * Sign-out already clears both storages' prohor-visit-questions* keys.
 */
export function readVisitQuestionSnapshot(namespace?: string) {
  try {
    const key = keyFor(namespace);
    const local = window.localStorage.getItem(key);
    const session = window.sessionStorage.getItem(key);
    if (session === null) return local ?? "[]";
    if (visitQuestionsSnapshotBroken(session)) return local ?? session;
    if (local !== null && visitQuestionsSnapshotBroken(local)) return local;
    const merged = parseVisitQuestions(local);
    for (const text of parseVisitQuestions(session)) {
      if (merged.length >= maxVisitQuestions) break;
      if (!merged.includes(text)) merged.push(text);
    }
    const snapshot = JSON.stringify(merged);
    window.localStorage.setItem(key, snapshot);
    window.sessionStorage.removeItem(key);
    return snapshot;
  } catch {
    return null;
  }
}

/**
 * Questions the mother removed. Poth copies saved questions into her plan,
 * so removal must be remembered or the plan copy would keep showing in Poth
 * after she removed it in Barta (and the other way round). Saving the same
 * question again clears its removal mark.
 */
export function readRemovedVisitQuestions(namespace?: string): string[] {
  try {
    return parseVisitQuestions(window.localStorage.getItem(removedKeyFor(namespace)), maxRemovedVisitQuestions);
  } catch {
    return [];
  }
}

export function clearRemovedVisitQuestion(question: string, namespace?: string) {
  const removed = readRemovedVisitQuestions(namespace);
  if (removed.includes(question)) writeRemovedVisitQuestions(removed.filter((item) => item !== question), namespace);
}

function writeRemovedVisitQuestions(questions: string[], namespace?: string) {
  try {
    const key = removedKeyFor(namespace);
    if (questions.length) window.localStorage.setItem(key, JSON.stringify(questions.slice(-maxRemovedVisitQuestions)));
    else window.localStorage.removeItem(key);
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(changeEvent));
  return true;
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

export function parseVisitQuestions(snapshot: string | null, limit = maxVisitQuestions): string[] {
  if (!snapshot) return [];
  try {
    const items: unknown = JSON.parse(snapshot);
    if (!Array.isArray(items)) return [];
    const out: string[] = [];
    for (const item of items) {
      if (typeof item !== "string") continue;
      const text = item.trim();
      if (text && text.length <= maxVisitQuestionLength && !out.includes(text)) out.push(text);
      if (out.length >= limit) break;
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
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(storageKey) || event.key.startsWith(removedStorageKey)) onChange();
  };
  window.addEventListener(changeEvent, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(changeEvent, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function writeVisitQuestions(questions: string[], namespace?: string) {
  try {
    if (questions.length) window.localStorage.setItem(keyFor(namespace), JSON.stringify(questions));
    else window.localStorage.removeItem(keyFor(namespace));
    window.sessionStorage.removeItem(keyFor(namespace));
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
  if (!questions.includes(text) && questions.length >= maxVisitQuestions) return "full";
  clearRemovedVisitQuestion(text, namespace);
  if (questions.includes(text)) return "saved";
  return writeVisitQuestions([...questions, text], namespace) ? "saved" : "unavailable";
}

export function removeVisitQuestion(question: string, namespace?: string) {
  const snapshot = readVisitQuestionSnapshot(namespace);
  if (snapshot === null || visitQuestionsSnapshotBroken(snapshot)) return false;
  const removed = readRemovedVisitQuestions(namespace);
  if (!removed.includes(question)) writeRemovedVisitQuestions([...removed, question], namespace);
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
  const removed = readRemovedVisitQuestions(account);
  if (removed.some((text) => merged.includes(text))) {
    writeRemovedVisitQuestions(removed.filter((text) => !merged.includes(text)), account);
  }
  // Only clear the legacy copy once the account copy is safely written; any
  // overflow beyond the cap stays behind rather than being silently lost.
  const overflow = legacy.filter((text) => !merged.includes(text));
  writeVisitQuestions(overflow);
  return merged.length - mine.length;
}
