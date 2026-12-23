import "server-only";
import community from "./community-facilities.json";
import registry from "./registry-records.json";
import { buildDirectory, type DirectoryPlace, type RegistryEntry } from "./directoryCore";
import type { OsmEntry } from "./nearbyCore";
import { createServerSupabase } from "@/lib/supabase/server";

// Built once per server instance from the committed registry + community snapshot.
// The snapshot has no recorded capture date in the repo, so no date is claimed for it.
const directory = buildDirectory(registry as RegistryEntry[], community as OsmEntry[]);
const byId = new Map(directory.map(place => [place.id, place]));

export function getPothDiscovery() { return directory; }

/** Look up one directory place by its stable id (dghs/… or node|way|relation/…). */
export function getPothPlace(id: string): DirectoryPlace | null {
  return byId.get(id) ?? null;
}

/**
 * Whether a facility id exists in the directory. Reviewer claims for ids that
 * do not exist here are rejected, so verified evidence cannot be attached to
 * an invented facility. (Live-map places outside the snapshot are not in the
 * directory yet; they cannot be verified until the snapshot includes them.)
 */
export function hasPothPlace(id: string): boolean {
  return byId.has(id);
}

/**
 * The mother's most recent recorded visit, for the preparation banner.
 * A failed query is logged (error code only, no personal data) instead of
 * silently looking like "no previous visit"; the page still renders without
 * the banner rather than failing the whole directory.
 */
export async function loadPothPreviousVisit(userId: string) {
  try {
    const db = await createServerSupabase();
    if (!db) {
      console.error("Poth previous visit unavailable: database client missing");
      return null;
    }
    const visit = await db.from("jr_visits").select("occurred_at,place_note")
      .eq("owner_user_id", userId).eq("subject", "mother")
      .order("occurred_at", { ascending: false }).limit(1).maybeSingle();
    if (visit.error) {
      console.error("Poth previous visit query failed", visit.error.code ?? "unknown");
      return null;
    }
    return visit.data
      ? { occurredAt: visit.data.occurred_at, place: visit.data.place_note }
      : null;
  } catch (error) {
    console.error("Poth previous visit load failed", error instanceof Error ? error.name : "unknown");
    return null;
  }
}
