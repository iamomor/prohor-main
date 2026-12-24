import { NextResponse } from "next/server";
import { BD_BOUNDS, createTwoTierRateLimiter } from "@/features/poth/nearbyCore";

export const dynamic = "force-dynamic";

// Approximate area lookup for a facility map point (the client in
// PothPlace.tsx expects { address: string | null }). Privacy rules:
// coordinates are rounded to ~100 m before anything leaves this server,
// they are never logged, and only area / district / division names are
// returned — never a road, house number or postcode. Any failure is an
// honest { address: null } with HTTP 200, so the detail view simply shows
// no address row instead of an error; only a malformed request is a 400.
const USER_AGENT = "PROHOR-Poth/1.0 (maternal care directory; https://prohor-main.vercel.app/poth)";
const UPSTREAM_TIMEOUT_MS = 5_000;
const MAX_PAYLOAD_BYTES = 200_000;
// Nominatim's usage policy allows at most one request per second and
// requires caching; both are enforced here per server instance.
const UPSTREAM_MIN_INTERVAL_MS = 1_100;
const MAX_QUEUED = 20;
const CACHE_LIMIT = 500;
const FOUND_TTL_MS = 24 * 60 * 60_000;
const MISSING_TTL_MS = 10 * 60_000;

// Anonymous route: the high per-IP ceiling applies so a shared hospital or
// carrier NAT cannot block innocent neighbours (m14). The upstream spacing
// and cache below protect Nominatim itself.
const addressLimiter = createTwoTierRateLimiter(60, 300, 60_000);

const cache = new Map<string, { until: number; address: string | null }>();
const inFlight = new Map<string, Promise<string | null>>();
let upstreamChain: Promise<unknown> = Promise.resolve();
let lastUpstreamAt = 0;
let queued = 0;

function respond(address: string | null, status = 200) {
  return NextResponse.json({ address }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function parseCoordinate(value: string | null): number | null {
  if (!value || !/^-?\d{1,3}(\.\d{1,10})?$/.test(value.trim())) return null;
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Soft Bangladesh gate: the coarse BD_BOUNDS box plus a small margin, so a
 * facility mapped just across a border line still gets looked up. The
 * country check on the answer is what keeps a foreign area name out.
 */
function nearBangladesh(lat: number, lon: number): boolean {
  return lat >= BD_BOUNDS.minLat - 0.5 && lat <= BD_BOUNDS.maxLat + 0.5 &&
    lon >= BD_BOUNDS.minLon - 0.5 && lon <= BD_BOUNDS.maxLon + 0.5;
}

function cleanPart(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, 80) : null;
}

/** Area, district, division only — in that order, duplicates removed. */
function areaAddress(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const address = (payload as { address?: unknown }).address;
  if (!address || typeof address !== "object") return null;
  const fields = address as Record<string, unknown>;
  if (fields.country_code !== "bd") return null;
  const area = cleanPart(fields.suburb) ?? cleanPart(fields.neighbourhood) ??
    cleanPart(fields.quarter) ?? cleanPart(fields.city_district) ??
    cleanPart(fields.village) ?? cleanPart(fields.town);
  const district = cleanPart(fields.county) ?? cleanPart(fields.state_district) ??
    cleanPart(fields.city);
  const division = cleanPart(fields.state);
  const parts = [...new Set([area, district, division].filter(
    (part): part is string => Boolean(part)))];
  return parts.length ? parts.join(", ").slice(0, 200) : null;
}

async function readCapped(response: Response): Promise<string> {
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > MAX_PAYLOAD_BYTES) throw new Error("Address provider payload too large");
  if (!response.body) {
    const text = await response.text();
    if (text.length > MAX_PAYLOAD_BYTES) throw new Error("Address provider payload too large");
    return text;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_PAYLOAD_BYTES) {
      await reader.cancel().catch(() => {});
      throw new Error("Address provider payload too large");
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(merged);
}

async function queryNominatim(lat: number, lon: number, lang: "bn" | "en"): Promise<string | null> {
  const params = new URLSearchParams({
    format: "jsonv2",
    lat: lat.toFixed(3),
    lon: lon.toFixed(3),
    zoom: "14",
    addressdetails: "1",
    "accept-language": lang === "bn" ? "bn,en" : "en,bn",
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
      headers: { "Accept": "application/json", "User-Agent": USER_AGENT },
      signal: controller.signal, cache: "no-store",
    });
    if (!response.ok) return null;
    return areaAddress(JSON.parse(await readCapped(response)) as unknown);
  } catch {
    // No coordinate is ever logged; the caller gets an honest null.
    return null;
  } finally { clearTimeout(timer); }
}

/** Serialize upstream calls with the policy spacing; excess load gets null. */
function lookup(lat: number, lon: number, lang: "bn" | "en"): Promise<string | null> {
  const key = `${lat.toFixed(3)}:${lon.toFixed(3)}:${lang}`;
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.until > now) {
    cache.delete(key);
    cache.set(key, hit);
    return Promise.resolve(hit.address);
  }
  if (hit) cache.delete(key);
  const pending = inFlight.get(key);
  if (pending) return pending;
  if (queued >= MAX_QUEUED) return Promise.resolve(null);

  queued += 1;
  const task = upstreamChain.then(async () => {
    const wait = lastUpstreamAt + UPSTREAM_MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    lastUpstreamAt = Date.now();
    return queryNominatim(lat, lon, lang);
  });
  // The chain itself must never reject, or every later lookup would fail.
  upstreamChain = task.catch(() => null);
  const shared = task
    .then(address => {
      cache.set(key, {
        address,
        until: Date.now() + (address ? FOUND_TTL_MS : MISSING_TTL_MS),
      });
      while (cache.size > CACHE_LIMIT) {
        const oldest = cache.keys().next().value;
        if (oldest === undefined) break;
        cache.delete(oldest);
      }
      return address;
    })
    .catch(() => null)
    .finally(() => {
      queued -= 1;
      inFlight.delete(key);
    });
  inFlight.set(key, shared);
  return shared;
}

export async function GET(request: Request) {
  try {
    const retryAfter = addressLimiter.check(request);
    if (retryAfter) {
      return NextResponse.json(
        {
          address: null,
          code: "rate-limited",
          error: "Too many requests. Please wait a moment and try again.",
          errorBn: "অনেক বেশি অনুরোধ হয়েছে। একটু অপেক্ষা করে আবার চেষ্টা করুন।",
          retryAfter,
        },
        { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(retryAfter) } },
      );
    }
    const url = new URL(request.url);
    const allowed = ["lat", "lon", "lang"];
    const malformed = [...url.searchParams.keys()]
      .some(key => !allowed.includes(key) || url.searchParams.getAll(key).length !== 1);
    const lat = parseCoordinate(url.searchParams.get("lat"));
    const lon = parseCoordinate(url.searchParams.get("lon"));
    if (malformed || lat === null || lon === null ||
        lat < -90 || lat > 90 || lon < -180 || lon > 180 || (lat === 0 && lon === 0)) {
      return NextResponse.json(
        {
          address: null,
          code: "invalid-location",
          error: "A valid facility location is needed.",
          errorBn: "সেবাকেন্দ্রের সঠিক অবস্থান দরকার।",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    const lang = url.searchParams.get("lang") === "en" ? "en" : "bn";
    if (!nearBangladesh(lat, lon)) return respond(null);
    // Round to ~100 m before cache or upstream: the precise point a caller
    // sent is never forwarded or stored.
    const roundedLat = Math.round(lat * 1000) / 1000;
    const roundedLon = Math.round(lon * 1000) / 1000;
    return respond(await lookup(roundedLat, roundedLon, lang));
  } catch (error) {
    console.error("Poth address route failed", error instanceof Error ? error.name : "unknown");
    return respond(null);
  }
}
