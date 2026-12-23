/**
 * Device-side Poth storage cleanup for sign-out.
 *
 * Account-scoped keys (suffix ":<accountId>") are only ever read by that same
 * account, so they cannot leak into another account's Poth. The legacy
 * un-namespaced keys and the tab-session keys are the ones that used to show
 * one person's emergency address / notes to the next person on a shared
 * phone, so sign-out removes those. The signed-in account's own scoped data
 * and server-side plan are untouched, so the feature works as before when
 * the same person signs back in.
 */
const LEGACY_LOCAL_KEYS = [
  "prohor-poth-emergency-contact-v1",
  "prohor-poth-emergency-address-v1",
  "prohor-poth-plan-v1",
];
const SESSION_PREFIXES = [
  "prohor-visit-questions",
  "prohor-poth-recent-place-v1",
  "prohor-poth-visit-checklist",
  "prohor-poth-call-draft",
];

export function clearPothDeviceStorageOnSignOut() {
  try {
    for (const key of LEGACY_LOCAL_KEYS) window.localStorage.removeItem(key);
    // BirthReady notes / birth-place legacy keys (un-namespaced forms only).
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const key = window.localStorage.key(i);
      if (key && /^prohor-poth-(call-notes|birth-place)/.test(key) && !key.includes(":"))
        window.localStorage.removeItem(key);
    }
  } catch { /* storage blocked: nothing to clear */ }
  try {
    for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
      const key = window.sessionStorage.key(i);
      if (key && SESSION_PREFIXES.some(prefix => key === prefix || key.startsWith(prefix)))
        window.sessionStorage.removeItem(key);
    }
  } catch { /* storage blocked: nothing to clear */ }
}
