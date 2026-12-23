import { adoptLegacyVisitQuestions } from "@/features/shared/visit-questions";

/**
 * Device-side Poth storage: sign-out cleanup and one-time adoption of data
 * saved before account namespaces existed.
 *
 * Account-scoped keys (suffix ":<accountId>") are only ever read by that same
 * account, so they cannot leak into another account's Poth. The legacy
 * un-namespaced keys are the ones that used to show one person's emergency
 * address / notes to the next person on a shared phone. Deleting them on
 * sign-out (the previous behaviour) silently destroyed a mother's saved
 * emergency contact, call notes and questions. Instead, the first signed-in
 * account to open Poth adopts them into its own namespace and the legacy
 * copy is removed, so no second account can adopt them afterwards. Guest
 * data therefore arrives after sign-in instead of vanishing.
 */
const EMERGENCY_CONTACT_KEY = "prohor-poth-emergency-contact-v1";
const EMERGENCY_ADDRESS_KEY = "prohor-poth-emergency-address-v1";
const CALL_NOTES_KEY = "prohor-poth-call-notes-v1";
const BIRTH_PLACE_KEY = "prohor-poth-birth-place-v1";
const CHECKLIST_KEY = "prohor-poth-visit-checklist-v1";
const SESSION_PREFIXES = [
  "prohor-visit-questions",
  "prohor-poth-recent-place-v1",
  "prohor-poth-visit-checklist",
  "prohor-poth-call-draft",
];

export function clearPothDeviceStorageOnSignOut() {
  // Tab-session data (questions, checklist ticks, call drafts, recent place)
  // is cleared for every namespace: it is the shared-tab leak path. Local
  // legacy keys are deliberately kept — they hold guest/older data that the
  // next sign-in adopts into that account (see adoptLegacyPothDeviceData);
  // the signed-in account's own namespaced data stays for their return.
  try {
    for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
      const key = window.sessionStorage.key(i);
      if (key && SESSION_PREFIXES.some(prefix => key === prefix || key.startsWith(prefix)))
        window.sessionStorage.removeItem(key);
    }
  } catch { /* storage blocked: nothing to clear */ }
}

function readJson(storage: Storage, key: string): { ok: boolean; value: unknown } {
  try {
    const raw = storage.getItem(key);
    if (raw === null) return { ok: true, value: null };
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false, value: null };
  }
}
function writeJson(storage: Storage, key: string, value: unknown): boolean {
  try { storage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown) => typeof value === "string" ? value : "";

/**
 * Move legacy/guest device data into this account's namespace, once.
 * The account's own values always win; legacy values only fill gaps, and a
 * legacy key is removed only after its merged copy is safely written, so
 * nothing is lost and nothing is left for another account to adopt.
 * Returns labels of what was adopted, for an honest status message.
 */
export function adoptLegacyPothDeviceData(account: string): string[] {
  if (!account) return [];
  const adopted: string[] = [];
  try {
    const local = window.localStorage;

    // Emergency contact + address.
    const legacyContact = readJson(local, EMERGENCY_CONTACT_KEY);
    const legacyAddress = (() => { try { return local.getItem(EMERGENCY_ADDRESS_KEY); } catch { return null; } })();
    if (legacyContact.ok && (legacyContact.value !== null || legacyAddress)) {
      const mine = asRecord(readJson(local, `${EMERGENCY_CONTACT_KEY}:${account}`).value) ?? {};
      const theirs = asRecord(legacyContact.value) ?? {};
      const merged = {
        name: text(mine.name) || text(theirs.name),
        phone: text(mine.phone) || text(theirs.phone),
        address: text(mine.address) || text(theirs.address),
      };
      const myAddress = (() => { try { return local.getItem(`${EMERGENCY_ADDRESS_KEY}:${account}`) ?? ""; } catch { return ""; } })();
      const contactWritten = writeJson(local, `${EMERGENCY_CONTACT_KEY}:${account}`, merged);
      let addressWritten = true;
      if (!myAddress && legacyAddress) {
        try { local.setItem(`${EMERGENCY_ADDRESS_KEY}:${account}`, legacyAddress); } catch { addressWritten = false; }
      }
      if (contactWritten && addressWritten) {
        local.removeItem(EMERGENCY_CONTACT_KEY);
        local.removeItem(EMERGENCY_ADDRESS_KEY);
        if (merged.name || merged.phone || merged.address || legacyAddress) adopted.push("emergency");
      }
    }

    // BirthReady call notes: merge per place and question, account wins.
    const legacyNotes = readJson(local, CALL_NOTES_KEY);
    if (legacyNotes.ok && asRecord(legacyNotes.value)) {
      const mine = asRecord(readJson(local, `${CALL_NOTES_KEY}:${account}`).value) ?? {};
      const merged: Record<string, unknown> = { ...mine };
      let brought = false;
      for (const [placeId, entry] of Object.entries(asRecord(legacyNotes.value) ?? {})) {
        const theirEntry = asRecord(entry);
        if (!theirEntry) continue;
        const myEntry = asRecord(merged[placeId]) ?? {};
        const nextEntry = { ...theirEntry, ...myEntry };
        if (Object.keys(nextEntry).length > Object.keys(myEntry).length) brought = true;
        merged[placeId] = nextEntry;
      }
      if (writeJson(local, `${CALL_NOTES_KEY}:${account}`, merged)) {
        local.removeItem(CALL_NOTES_KEY);
        if (brought) adopted.push("call-notes");
      }
    }

    // Remembered birth place.
    const legacyBirth = readJson(local, BIRTH_PLACE_KEY);
    if (legacyBirth.ok && legacyBirth.value !== null) {
      const mine = readJson(local, `${BIRTH_PLACE_KEY}:${account}`);
      const legacyId = text(asRecord(legacyBirth.value)?.id);
      if (mine.value !== null || !legacyId) {
        local.removeItem(BIRTH_PLACE_KEY);
      } else if (writeJson(local, `${BIRTH_PLACE_KEY}:${account}`, { id: legacyId })) {
        local.removeItem(BIRTH_PLACE_KEY);
        adopted.push("birth-place");
      }
    }
  } catch { /* storage blocked: adoption retries on a later visit */ }

  try {
    // Session checklist ticks: adopt only when this account has none yet.
    const session = window.sessionStorage;
    const legacyChecklist = session.getItem(CHECKLIST_KEY);
    if (legacyChecklist && !session.getItem(`${CHECKLIST_KEY}:${account}`)) {
      session.setItem(`${CHECKLIST_KEY}:${account}`, legacyChecklist);
      session.removeItem(CHECKLIST_KEY);
      adopted.push("checklist");
    } else if (legacyChecklist) {
      session.removeItem(CHECKLIST_KEY);
    }
  } catch { /* optional tab storage */ }

  if (adoptLegacyVisitQuestions(account) > 0) adopted.push("questions");
  return adopted;
}
