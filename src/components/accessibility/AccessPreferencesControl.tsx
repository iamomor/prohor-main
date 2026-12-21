"use client";

/**
 * The one accessibility entry used on every module: icon + visible label
 * ("সহজে ব্যবহার / Accessibility", ≥44px) opening the unified panel as a
 * sheet over the page, so a chat, form or review underneath stays mounted
 * and unsaved work is not lost.
 */
import { useId, useState } from "react";
import { Accessibility } from "lucide-react";
import { AppDialog } from "@/components/ui/AppDialog";
import { useLanguage } from "@/i18n/use-language";
import { AccessPreferencesPanel } from "./AccessPreferencesPanel";
import "./access-panel.css";

export function AccessPreferencesControl(
  // Kept for existing call sites; the entry looks the same everywhere now.
  { compact = false }: { compact?: boolean } = {},
) {
  const titleId = useId();
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const open = trigger !== null;
  const { language, t } = useLanguage();

  return (
    <>
      <button
        type="button"
        data-pro-access-entry=""
        data-compact={compact || undefined}
        className="pro-access-entry"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(event) => setTrigger(event.currentTarget)}
      >
        <Accessibility size={18} aria-hidden="true" />
        <span>{t({ bn: "সহজে ব্যবহার", en: "Accessibility" })}</span>
        <span className="pro-access-entry-small" lang={language === "bn" ? "en" : "bn"}>
          {language === "bn" ? "Accessibility" : "সহজে ব্যবহার"}
        </span>
      </button>
      {open && (
        <AppDialog
          bare
          open
          onClose={() => setTrigger(null)}
          labelledBy={titleId}
          returnFocusTo={trigger}
          className="pro-access-sheet"
        >
          <AccessPreferencesPanel
            titleId={titleId}
            onClose={() => setTrigger(null)}
          />
        </AppDialog>
      )}
    </>
  );
}
