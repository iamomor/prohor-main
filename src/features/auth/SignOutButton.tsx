"use client";
import { useState } from "react";
import { clearFlowDrafts } from "@/features/shonket/care/care-flow-draft";
import { clearPothDeviceStorageOnSignOut } from "@/features/poth/poth-device-storage";
import { LogOut } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";

/** Server-confirmed sign-out, then always leave the protected page (a lost response must not trap the user). */
export function SignOutButton({ className, variant = "default" }: { className?: string; variant?: "default" | "icon" }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    try {
      // Server returns JSON + Set-Cookie (not a redirect) so the cookie clears before we navigate.
      await fetch("/auth/sign-out", { method: "POST", credentials: "same-origin", headers: { Accept: "application/json" } });
    } catch {
      // Network error: still navigate; the protected layout re-checks the session server-side.
    } finally {
      clearFlowDrafts();
      clearPothDeviceStorageOnSignOut();
      // Every known session-only, account/role-tied key goes too (BirthReady
      // note drafts, visit questions, checklist ticks, call drafts, recent
      // place), so the next person on a shared device inherits nothing from
      // this role's session. Deliberately an explicit list, not a blanket
      // "prohor-" sweep: preference keys may legitimately survive sign-out.
      const sessionPrefixes = [
        "prohor-poth-call-note-drafts:",
        "prohor-visit-questions",
        "prohor-poth-visit-checklist",
        "prohor-poth-call-draft",
        "prohor-poth-recent-place-v1",
      ];
      try {
        // Bondhon composer/follow-up drafts are account-scoped in
        // localStorage; sign-out must not leave them for the next role.
        for (let i = window.localStorage.length - 1; i >= 0; i--) {
          const key = window.localStorage.key(i);
          if (key && (key.startsWith("bondhon-composer:") || key.startsWith("bondhon-followup:")))
            window.localStorage.removeItem(key);
        }
      } catch { /* storage blocked: nothing to clear */ }
      try {
        for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
          const key = window.sessionStorage.key(i);
          if (key && sessionPrefixes.some(prefix => key.startsWith(prefix)))
            window.sessionStorage.removeItem(key);
        }
      } catch { /* storage blocked: nothing to clear */ }
      // Full navigation on purpose: drops all client state from the signed-in session.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/sign-in?status=signed-out");
    }
  }

  const label = busy ? t({ en: "Signing out…", bn: "সাইন আউট হচ্ছে…" }) : t({ en: "Sign out", bn: "সাইন আউট" });
  return (
    <button
      type="button"
      className={className}
      onClick={() => void signOut()}
      disabled={busy}
      aria-label={variant === "icon" ? label : undefined}
      title={variant === "icon" ? label : undefined}
    >
      <LogOut size={16} aria-hidden="true" />
      <span className={variant === "icon" ? "sr-only" : undefined}>{label}</span>
    </button>
  );
}
