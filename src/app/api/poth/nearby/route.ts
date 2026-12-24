import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ALLOWED_RADII, balancedCap, clientKey, createTwoTierRateLimiter, insideBangladesh, isSamePlace,
  normalizeOsm, type CareCategory, type CarePlace, type NormalizeMeta, type OsmEntry,
} from "@/features/poth/nearbyCore";
import { directoryKinds } from "@/features/poth/directoryCore";
import communitySnapshot from "@/features/poth/community-facilities.json";

export const dynamic = "force-dynamic";
const paramsSchema = z.object({
  lat: z.coerce.number().finite(),
  lon: z.coerce.number().finite(),
  radius: z.coerce.number().int().refine(r => ALLOWED_RADII.some(allowed => allowed === r)),
});
// Public Overpass instances, tried in order. Identifying ourselves is part of
// the Overpass usage policy; no precise user coordinate is ever logged here.
const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const USER_AGENT = "PROHOR-Poth/1.0 (maternal care directory; https://prohor-main.vercel.app/poth)";
const MAX_PAYLOAD_BYTES = 4_000_000;

type NearbyPayload = {
  places: CarePlace[]; truncated: boolean; partial: boolean; totalInRadius: number;
  dataMode: "live-plus-snapshot" | "saved-snapshot"; retrievedAt: string | null;
  stale: boolean; fallback: boolean; snapshotDate: string | null;
};
const cache = new Map<string, { until: number; payload: NearbyPayload }>();
const CACHE_LIMIT = 80;
const inFlight = new Map<string, Promise<{ places: CarePlace[]; truncated: boolean; partial: boolean; totalInRadius: number }>>();
// Per-client live-query cooldown: one person's refresh must not block everyone
// else. The small global concurrency cap below only protects the shared
// Overpass service; when it is busy we answer from the snapshot and say so.
const liveCooldown = new Map<string, number>();
const COOLDOWN_MS = 1200;
const MAX_CONCURRENT_LIVE = 2;
// Per-instance in-memory limit (not a global quota on serverless).
// Anonymous route, so the high per-IP ceiling applies: a shared hospital or
// carrier NAT must not block innocent neighbours (m14). Live Overpass calls
// stay protected separately by the cooldown, concurrency cap and cache.
const nearbyLimiter = createTwoTierRateLimiter(120, 600, 60_000);

function apiError(code: string, en: string, bn: string, status: number, retryAfter?: number) {
  return NextResponse.json({ error: en, errorBn: bn, code }, {
    status,
    headers: { "Cache-Control": "no-store", ...(retryAfter ? { "Retry-After": String(retryAfter) } : {}) },
  });
}
function respond(payload: NearbyPayload, cached: boolean) {
  return NextResponse.json(
    { ...payload, source: "openstreetmap-unverified", cached },
    { headers: { "Cache-Control": "no-store" } },
  );
}
// Snapshot entries are OpenStreetMap features, NOT clinically verified facilities.
// The committed snapshot records no capture date, so snapshotDate stays null
// rather than inventing one.
function nearbySnapshot(lat: number, lon: number, radius: number, kind: CareCategory | ""): NearbyPayload {
  const meta: NormalizeMeta = { truncated: false, totalInRadius: 0 };
  const places = normalizeOsm(communitySnapshot as OsmEntry[], { lat, lon }, radius, meta, kind);
  return {
    places, truncated: meta.truncated, partial: false, totalInRadius: meta.totalInRadius,
    dataMode: "saved-snapshot", retrievedAt: null, stale: false, fallback: false, snapshotDate: null,
  };
}

/** Read a response body with a hard byte cap enforced while streaming. */
async function readCapped(response: Response): Promise<string> {
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > MAX_PAYLOAD_BYTES) throw new Error("Map provider payload too large");
  if (!response.body) {
    const text = await response.text();
    if (text.length > MAX_PAYLOAD_BYTES) throw new Error("Map provider payload too large");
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
      throw new Error("Map provider payload too large");
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(merged);
}

async function queryOverpassOnce(endpoint: string, query: string, timeoutMs: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "application/json",
        "User-Agent": USER_AGENT,
      },
      body: new URLSearchParams({ data: query }).toString(),
      signal: controller.signal, cache: "no-store",
    });
    if (!response.ok) throw new Error(`Map data provider unavailable (${response.status})`);
    const body: unknown = JSON.parse(await readCapped(response));
    if (!body || typeof body !== "object" || !("elements" in body) || !Array.isArray(body.elements)) {
      throw new Error("Unexpected map provider response");
    }
    // Overpass reports partial results (timeout / runtime error) in `remark`
    // while still returning HTTP 200 with the elements it managed to collect.
    const remark = "remark" in body && typeof body.remark === "string" ? body.remark : "";
    const partial = /timed out|runtime error|partial/i.test(remark);
    return { elements: body.elements as OsmEntry[], partial };
  } finally { clearTimeout(timer); }
}

async function queryOverpass(lat: number, lon: number, radius: number, kind: CareCategory | "") {
  // Distance-aware limits with separate caps per group, so pharmacy density
  // cannot push out the nearest hospital, and hospital density cannot push
  // out the rare maternity/midwife places. Overpass cannot sort by distance,
  // so these caps plus the kind-balanced selection in normalizeOsm are what
  // protect the nearest care places.
  const careLimit = radius <= 2000 ? 400 : radius <= 5000 ? 800 : 1200;
  const maternityLimit = 200;
  const pharmacyLimit = radius <= 2000 ? 200 : radius <= 5000 ? 400 : 600;
  const careAmenity = "hospital|clinic|doctors|maternity|birthing_centre|birthing_center";
  const careHealthcare = "hospital|clinic|doctors|doctor|birthing_centre|birthing_center|midwife|maternity";
  const query = `[out:json][timeout:8];`
    + `(nwr(around:${radius},${lat},${lon})["healthcare"~"^(midwife|maternity|birthing_centre|birthing_center)$"];`
    + `nwr(around:${radius},${lat},${lon})["amenity"~"^(maternity|birthing_centre|birthing_center)$"];)->.mat;`
    + `(nwr(around:${radius},${lat},${lon})["amenity"~"^(${careAmenity})$"];`
    + `nwr(around:${radius},${lat},${lon})["healthcare"~"^(${careHealthcare})$"];)->.care;`
    + `(nwr(around:${radius},${lat},${lon})["amenity"="pharmacy"];`
    + `nwr(around:${radius},${lat},${lon})["healthcare"="pharmacy"];)->.pharm;`
    + `.mat out center ${maternityLimit};.care out center ${careLimit};.pharm out center ${pharmacyLimit};`;
  // Mirror attempts share one budget well inside the client's 24-second
  // timeout, instead of three 12-second tries that outlive it.
  const deadline = Date.now() + 18_000;
  let lastError: unknown = null;
  let bestPartial: { places: CarePlace[]; truncated: boolean; partial: boolean; totalInRadius: number } | null = null;
  for (const endpoint of ENDPOINTS) {
    const remaining = deadline - Date.now();
    if (remaining < 2_000) break;
    try {
      const { elements, partial } = await queryOverpassOnce(endpoint, query, Math.min(9_000, remaining));
      const meta: NormalizeMeta = { truncated: false, totalInRadius: 0 };
      const places = normalizeOsm(elements, { lat, lon }, radius, meta, kind);
      const found = {
        places,
        // A partial provider answer, or hitting a provider cap, is truncation
        // even when fewer than 300 places survive normalization.
        truncated: partial || meta.truncated ||
          elements.length >= careLimit + maternityLimit + pharmacyLimit,
        partial,
        totalInRadius: meta.totalInRadius,
      };
      if (!partial) return found;
      // A partial answer is kept as a fallback, but another mirror may do
      // better while budget remains.
      if (!bestPartial || found.places.length > bestPartial.places.length) bestPartial = found;
    } catch (error) {
      lastError = error;
    }
  }
  if (bestPartial) return bestPartial;
  throw lastError instanceof Error ? lastError : new Error("Map data provider unavailable");
}

/**
 * Union of live and snapshot places. The same real place mapped twice (a
 * Bangla copy in one source, an English copy in the other) becomes one card:
 * the live copy is kept, the snapshot copy only fills missing fields. A
 * snapshot-only place stays, labelled by the payload's dataMode, because the
 * live answer may simply be partial.
 */
function unionPlaces(live: CarePlace[], snapshot: CarePlace[]): CarePlace[] {
  const kept: CarePlace[] = [];
  const fields = (place: CarePlace) => ({
    name: place.name, nameBn: place.nameBn ?? null, kind: place.kind, alsoKinds: place.alsoKinds,
    lat: place.lat, lon: place.lon, phone: place.phone, address: place.address,
  });
  for (const place of [...live, ...snapshot]) {
    const duplicate = kept.find(other => other.id === place.id || isSamePlace(fields(other), fields(place)));
    if (!duplicate) { kept.push({ ...place }); continue; }
    duplicate.phone ??= place.phone;
    duplicate.website ??= place.website;
    duplicate.hours ??= place.hours;
    duplicate.address ??= place.address;
    duplicate.nameBn ??= place.nameBn;
    if (/^unnamed/i.test(duplicate.name) && !/^unnamed/i.test(place.name)) duplicate.name = place.name;
    if (place.kindInferred) duplicate.kindInferred = true;
    if (!place.specialtyOnly) delete duplicate.specialtyOnly;
    duplicate.emergencyTagged = duplicate.emergencyTagged || place.emergencyTagged;
    if (place.accessibility) {
      duplicate.accessibility ??= { wheelchair: "unknown", accessibleToilet: "unknown", hearingLoop: "unknown" };
      for (const key of ["wheelchair", "accessibleToilet", "hearingLoop"] as const) {
        if (duplicate.accessibility[key] === "unknown") duplicate.accessibility[key] = place.accessibility[key];
      }
    }
    if (place.alsoKinds?.length) {
      duplicate.alsoKinds = [...new Set([...(duplicate.alsoKinds ?? []), ...place.alsoKinds])]
        .filter(k => k !== duplicate.kind);
      if (!duplicate.alsoKinds.length) delete duplicate.alsoKinds;
    }
  }
  return kept.sort((a, b) => a.distanceKm - b.distanceKm || a.id.localeCompare(b.id));
}

export async function GET(request: Request) {
  try {
    const retryAfter = nearbyLimiter.check(request);
    if (retryAfter) {
      return apiError("rate-limited", "Too many requests. Please wait a moment and try again.",
        "অনেক বেশি অনুরোধ হয়েছে। একটু অপেক্ষা করে আবার চেষ্টা করুন।", 429, retryAfter);
    }
    const url = new URL(request.url);
    const allowed = ["lat", "lon", "radius", "mode", "kind"];
    const invalid = [...url.searchParams.keys()].some(key => !allowed.includes(key) || url.searchParams.getAll(key).length !== 1);
    const mode = url.searchParams.get("mode") ?? "snapshot";
    const kindParam = url.searchParams.get("kind") ?? "";
    if (invalid || !["snapshot", "live"].includes(mode) ||
        (kindParam && !(directoryKinds as readonly string[]).includes(kindParam)) ||
        !url.searchParams.get("lat")?.trim() || !url.searchParams.get("lon")?.trim()) {
      return apiError("location-required", "Choose a location first.", "আগে একটি এলাকা বাছুন।", 400);
    }
    const result = paramsSchema.safeParse({
      lat: url.searchParams.get("lat"), lon: url.searchParams.get("lon"),
      radius: url.searchParams.get("radius") || "5000",
    });
    if (!result.success || !insideBangladesh(result.data)) {
      return apiError("invalid-location", "Choose a Bangladesh location and a radius from 1–20 km.",
        "বাংলাদেশের একটি এলাকা ও ১–২০ কিমি দূরত্ব বাছুন।", 400);
    }
    const { radius } = result.data;
    const kind = kindParam as CareCategory | "";
    // Round to ~100 m before anything leaves this server or enters a cache key:
    // the precise coordinate is never sent to Overpass and never logged.
    const lat = Math.round(result.data.lat * 1000) / 1000;
    const lon = Math.round(result.data.lon * 1000) / 1000;
    const snapshot = nearbySnapshot(lat, lon, radius, kind);
    if (mode === "snapshot") return respond(snapshot, true);

    const key = `${lat.toFixed(3)}:${lon.toFixed(3)}:${radius}:${kind}`;
    const now = Date.now();
    const hit = cache.get(key);
    if (hit && hit.until > now) {
      // LRU: a hit makes this the most recently used entry.
      cache.delete(key);
      cache.set(key, hit);
      return respond(hit.payload, true);
    }
    if (hit) cache.delete(key);

    const client = clientKey(request);
    const lastLive = liveCooldown.get(client) ?? 0;
    const busy = inFlight.size >= MAX_CONCURRENT_LIVE && !inFlight.has(key);
    if (!inFlight.has(key) && (now - lastLive < COOLDOWN_MS || busy)) {
      if (snapshot.places.length) {
        // Honest fallback: saved snapshot, clearly flagged stale/fallback.
        return respond({ ...snapshot, stale: true, fallback: true }, true);
      }
      return apiError("map-busy", "The map service is busy. Try again shortly.",
        "মানচিত্রের সেবা এখন ব্যস্ত। একটু পরে আবার চেষ্টা করুন।", 429, 3);
    }
    try {
      let pending = inFlight.get(key);
      if (!pending) {
        liveCooldown.set(client, now);
        if (liveCooldown.size > 5000) {
          for (const [k, v] of liveCooldown) if (now - v > COOLDOWN_MS) liveCooldown.delete(k);
        }
        pending = queryOverpass(lat, lon, radius, kind);
        inFlight.set(key, pending);
        void pending.finally(() => inFlight.delete(key)).catch(() => {});
      }
      const found = await pending;
      // Combine the live provider response with the local, source-labelled
      // snapshot, merging same-place copies instead of showing both.
      const combined = unionPlaces(found.places, snapshot.places);
      const truncated = found.truncated || snapshot.truncated || combined.length > 300;
      const payload: NearbyPayload = {
        places: balancedCap(combined),
        truncated,
        partial: found.partial,
        // Exact union count when nothing was capped; when a cap bit, the
        // true total is at least the largest count we actually saw.
        totalInRadius: truncated
          ? Math.max(found.totalInRadius, snapshot.totalInRadius, combined.length)
          : combined.length,
        dataMode: "live-plus-snapshot",
        retrievedAt: new Date().toISOString(),
        stale: false, fallback: false, snapshotDate: null,
      };
      cache.set(key, { payload, until: Date.now() + 8 * 60_000 });
      while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
      return respond(payload, false);
    } catch {
      if (snapshot.places.length) {
        return respond({ ...snapshot, stale: true, fallback: true }, true);
      }
      return apiError("map-unavailable",
        "The community map service is unavailable; the official reviewed directory remains separate. Retry or open the external map.",
        "কমিউনিটি মানচিত্রের সেবা এখন পাওয়া যাচ্ছে না। আবার চেষ্টা করুন বা বাইরের মানচিত্র খুলুন।", 503);
    }
  } catch (error) {
    console.error("Poth nearby route failed", error instanceof Error ? error.name : "unknown");
    return apiError("unavailable", "Nearby places are unavailable right now. Please try again shortly.",
      "কাছের জায়গার তথ্য এখন পাওয়া যাচ্ছে না। একটু পরে আবার চেষ্টা করুন।", 503);
  }
}
