/**
 * Refuse cross-site browser calls to the AI routes. A browser always sends Origin on POST;
 * a mismatch, or a Sec-Fetch-Site other than same-origin/none, is refused. Non-browser
 * clients can still call (that cannot be prevented), so rate limits and caps still apply.
 */
export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return false;
  if (!origin) return true;
  let originHost: string;
  try { originHost = new URL(origin).host; } catch { return false; }
  const allowed = new Set<string>();
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host) allowed.add(host);
  try { allowed.add(new URL(request.url).host); } catch { /* relative URL in tests */ }
  const site = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (site) { try { allowed.add(new URL(site).host); } catch { /* ignore a malformed value */ } }
  return allowed.has(originHost);
}
