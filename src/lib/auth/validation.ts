import { z } from "zod";
import { onboardingSchema } from "../contracts/account";

const email = z.string().trim().toLowerCase().max(254).email();
const next = z.string().max(2048).optional();
export const signInSchema = z.strictObject({ email, password: z.string().min(1).max(128), next });
export const signUpSchema = z.strictObject({ email, password: z.string().min(12).max(128), next,
  profile: onboardingSchema });
export const emailLinkSchema = z.strictObject({ email, next });
export const passwordUpdateSchema = z.strictObject({ password: z.string().min(12).max(128), next });

export function siteOrigin(value: string | undefined): string | null {
  // Dev convenience only: a teammate's missing NEXT_PUBLIC_SITE_URL must not block local saves. Production stays fail-closed.
  if (!value && process.env.NODE_ENV === "development") value = "http://localhost:3000";
  try {
    const url = new URL(value ?? "");
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    if (url.protocol !== "https:" && !(url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) return null;
    return url.origin;
  } catch { return null; }
}

export function sameOriginPost(request: Request, expected: string | null): boolean {
  return request.method === "POST" && sameOriginRequest(request, expected);
}

const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

function effectivePort(url: URL): string {
  return url.port || (url.protocol === "https:" ? "443" : "80");
}

/**
 * The host this request was actually addressed to, as the platform saw it.
 * Behind the deployment proxy the first x-forwarded-host entry is the public
 * host; otherwise the Host header is. A browser form/fetch from another site
 * cannot forge either header on a simple request (a custom header would need
 * a CORS preflight this API never grants), so matching Origin against it is
 * a sound same-origin check — and it keeps preview/deployment domains working
 * when NEXT_PUBLIC_SITE_URL names only the production origin, which used to
 * 403 every save on a preview while reads kept working.
 */
function requestHost(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = (forwarded || request.headers.get("host")?.trim() || "").toLowerCase();
  // Host values are hostname[:port] only: no scheme, path, credentials or spaces.
  if (!host || /[\s/@\\]/.test(host)) return null;
  return host;
}

export function sameOriginRequest(request: Request, expected: string | null): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  if (expected && origin === expected) return true;
  let oUrl: URL;
  try { oUrl = new URL(origin); } catch { return false; }
  // An Origin header is scheme://host[:port] with nothing after it.
  if (oUrl.username || oUrl.password || oUrl.pathname !== "/" || oUrl.search || oUrl.hash) return false;
  if (expected) {
    try {
      const eUrl = new URL(expected);
      if (
        LOOPBACK_HOSTS.includes(oUrl.hostname) &&
        LOOPBACK_HOSTS.includes(eUrl.hostname) &&
        effectivePort(oUrl) === effectivePort(eUrl) &&
        oUrl.protocol === eUrl.protocol
      ) {
        return true;
      }
    } catch {}
  }
  // Same-host fallback: the page that sent this request is served from the
  // very host the request was addressed to. HTTPS anywhere; plain HTTP only
  // on loopback (local development). Everything else fails closed.
  const host = requestHost(request);
  if (!host) return false;
  const loopback = LOOPBACK_HOSTS.includes(oUrl.hostname);
  if (oUrl.protocol !== "https:" && !(oUrl.protocol === "http:" && loopback)) return false;
  // Compare hostname and effective port separately so an explicit default
  // port in Host ("example.com:443") still matches the portless Origin.
  const hostUrl = (() => { try { return new URL(`${oUrl.protocol}//${host}`); } catch { return null; } })();
  if (!hostUrl) return false;
  return hostUrl.hostname === oUrl.hostname && effectivePort(hostUrl) === effectivePort(oUrl);
}

export async function boundedJson(request: Request, maxBytes = 8192): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > maxBytes || !request.body) throw new Error("Invalid body");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw new Error("Invalid body"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder().decode(bytes));
}
