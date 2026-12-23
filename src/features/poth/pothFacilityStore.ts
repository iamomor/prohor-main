import "server-only";
import { facilitySchema, type Facility } from "@/lib/contracts/poth";
import { bdDistricts } from "./bdDistricts";
import raw from "./facilities.json";

const validDistricts: Set<string> = new Set(
  Object.values(bdDistricts).flatMap((districts) => [...districts]),
);

/**
 * Fail closed: malformed files cannot appear in patient-facing search.
 * The reviewed-import file is currently empty, so this returns [] and the
 * facilities route must say so honestly instead of claiming reviewed data.
 */
export function getPothFacilities(): Facility[] {
  const validated = facilitySchema.array().safeParse(raw);
  if (!validated.success) {
    console.error("Poth facility data validation failed");
    return [];
  }
  const seen = new Set<string>();
  return validated.data.filter((facility) => {
    if (!validDistricts.has(facility.district) || seen.has(facility.id)) return false;
    seen.add(facility.id);
    return true;
  });
}
