// Browser-side Web Push subscription helpers, used by NotificationPreferences.
// The subscription itself (endpoint + keys) is stored server-side through
// /api/notifications/push/subscribe; this module only talks to the browser's
// PushManager and the existing /sw.js service worker.

export type BrowserPushSubscription = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

export function urlBase64ToUint8Array(base64Url: string): Uint8Array {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/");
  return existing ?? navigator.serviceWorker.register("/sw.js");
}

function toPlainSubscription(subscription: PushSubscription): BrowserPushSubscription | null {
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return null;
  return { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } };
}

/** The subscription this browser already holds, or null. Never prompts. */
export async function currentPushSubscription(): Promise<BrowserPushSubscription | null> {
  if (!pushSupported()) return null;
  try {
    const reg = await registration();
    const subscription = await reg.pushManager.getSubscription();
    return subscription ? toPlainSubscription(subscription) : null;
  } catch {
    return null;
  }
}

export type SubscribeOutcome =
  | { ok: true; subscription: BrowserPushSubscription }
  | { ok: false; reason: "unsupported" | "permission-denied" | "failed" };

/**
 * Ask permission (only ever from an explicit user toggle) and subscribe this
 * browser with the server's VAPID public key.
 */
export async function subscribeToPush(vapidPublicKey: string): Promise<SubscribeOutcome> {
  if (!pushSupported()) return { ok: false, reason: "unsupported" };
  try {
    const permission =
      Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();
    if (permission !== "granted") return { ok: false, reason: "permission-denied" };
    const reg = await registration();
    await navigator.serviceWorker.ready;
    const existing = await reg.pushManager.getSubscription();
    const subscription =
      existing ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
      }));
    const plain = toPlainSubscription(subscription);
    return plain ? { ok: true, subscription: plain } : { ok: false, reason: "failed" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/** Unsubscribe this browser; returns the endpoint that was removed, if any. */
export async function unsubscribeFromPush(): Promise<string | null> {
  if (!pushSupported()) return null;
  try {
    const reg = await registration();
    const subscription = await reg.pushManager.getSubscription();
    if (!subscription) return null;
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    return endpoint;
  } catch {
    return null;
  }
}
