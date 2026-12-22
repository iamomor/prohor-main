"use client";
import { usePathname } from "next/navigation";

/** Safety pages live in two shells: public /safety and signed-in /app/safety.
 * Links must stay in the shell she is already in. */
export function useSafetyBase() {
  const pathname = usePathname() ?? "";
  return pathname.startsWith("/app/") ? "/app/safety" : "/safety";
}
