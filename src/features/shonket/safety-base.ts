"use client";
import { usePathname } from "next/navigation";

/** Safety pages live in three shells: public /safety, signed-in mother
 * /app/safety, and signed-in doctor/CHW/supporter/member /account/safety.
 * Links must stay in the shell the person is already in. */
export function useSafetyBase() {
  const pathname = usePathname() ?? "";
  if (pathname.startsWith("/app/")) return "/app/safety";
  if (pathname.startsWith("/account/")) return "/account/safety";
  return "/safety";
}
