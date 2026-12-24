"use client";

/**
 * Review device-vs-account differences in plain Bangla/English.
 * Cancel returns to the panel underneath; it never closes everything.
 */
import { useId } from "react";
import { AppDialog } from "@/components/ui/AppDialog";
import { useLanguage } from "@/i18n/use-language";
import type { SyncState } from "../lib/account-controller";
import { accountKeys } from "../lib/account-mapping";
import { syncMessage } from "./sync-copy";
import "@/components/accessibility/access-panel.css";

type Text = { bn: string; en: string };

const labels: Record<string, Text> = {
  theme: { bn: "রং", en: "Colour" },
  highContrast: { bn: "লেখা কতটা স্পষ্ট", en: "Contrast" },
  textScale: { bn: "লেখার আকার", en: "Text size" },
  spaciousLayout: { bn: "বেশি ফাঁক", en: "More space" },
  reducedMotion: { bn: "কম নড়াচড়া", en: "Reduce animation" },
  simplifiedContent: { bn: "সহজ পাঠ", en: "Easy Read" },
  communication: { bn: "কথা বলার ধরন", en: "Communication" },
  language: { bn: "ভাষা", en: "Language" },
  textSpacing: { bn: "লেখার মাঝে ফাঁক", en: "Text spacing" },
  readAloud: { bn: "শুনুন বোতাম", en: "Listen buttons" },
};

function display(value: unknown, language: "bn" | "en"): string {
  if (typeof value === "boolean")
    return value
      ? language === "bn"
        ? "চালু"
        : "On"
      : language === "bn"
        ? "বন্ধ"
        : "Off";
  const names: Record<string, Text> = {
    "quiet-garden": { bn: "শান্ত বাগান", en: "Quiet Garden" },
    "original-rose": { bn: "গোলাপি", en: "Original Rose" },
    "morning-mist": { bn: "সকালের কুয়াশা", en: "Morning Mist" },
    default: { bn: "সাধারণ", en: "Standard" },
    large: { bn: "বড়", en: "Large" },
    "extra-large": { bn: "আরো বড়", en: "Extra large" },
    huge: { bn: "সবচেয়ে বড়", en: "Largest" },
    increased: { bn: "বেশি ফাঁক", en: "Relaxed" },
    relaxed: { bn: "বেশি ফাঁক", en: "Relaxed" },
    standard: { bn: "সাধারণ", en: "Standard" },
    text: { bn: "লিখে কথা", en: "Write" },
    aac: { bn: "কথা বলার বোর্ড", en: "Talking board" },
    bn: { bn: "বাংলা", en: "বাংলা" },
    en: { bn: "English", en: "English" },
  };
  const found = names[String(value)];
  return found ? found[language] : String(value);
}

export function PreferenceConflictDialog({
  state,
  onClose,
  onSave,
  onUseAccount,
  adapt = false,
}: {
  state: SyncState;
  onClose(): void;
  onSave(): void;
  onUseAccount(): void;
  adapt?: boolean;
}) {
  const id = useId();
  const { language, t } = useLanguage();
  const pending = state.phase === "saving" || state.phase === "loading";
  const keys = accountKeys.filter((key) => state.patch[key] !== undefined);
  return (
    <AppDialog open onClose={onClose} labelledBy={id} className={adapt ? "adapt-dialog" : undefined}>
      <div className={adapt ? "adapt-dialog-body" : "grid gap-4 p-5"} lang={language}>
        <h2 id={id} className={adapt ? undefined : "text-xl font-semibold"}>
          {t({ bn: "পছন্দ মিলিয়ে নিন", en: "Review your choices" })}
        </h2>
        <p>
          {t({
            bn: "এই ডিভাইসের পছন্দ আর অ্যাকাউন্টের পছন্দ আলাদা। কোনটা রাখবেন, বেছে নিন। শুধু এই ডিভাইসের পছন্দগুলো এখানেই থাকবে।",
            en: "This device and your account have different choices. Pick which to keep. Device-only choices stay on this device.",
          })}
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-base">
            <caption className="sr-only">
              {t({
                bn: "যেসব পছন্দ আলাদা, সবগুলো",
                en: "Every differing preference",
              })}
            </caption>
            <thead>
              <tr>
                <th scope="col">{t({ bn: "কী", en: "Setting" })}</th>
                <th scope="col">{t({ bn: "এই ডিভাইসে", en: "This device" })}</th>
                <th scope="col">{t({ bn: "অ্যাকাউন্টে", en: "Account" })}</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => (
                <tr key={key} className="border-t border-pro-border">
                  <th scope="row" className="break-words py-2">
                    {labels[key] ? t(labels[key]) : key}
                  </th>
                  <td>{display(state.patch[key], language)}</td>
                  <td>{display(state.account?.[key], language)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p role={state.phase === "error" ? "alert" : "status"}>
          {syncMessage(state.message, language)}
        </p>
        <button
          type="button"
          className={adapt ? "btn" : "pro-access-btn pro-access-btn-primary"}
          disabled={pending || !state.etag}
          onClick={onSave}
        >
          {t({
            bn: "এই ডিভাইসের পছন্দ অ্যাকাউন্টে রাখুন",
            en: "Save this device's choices to my account",
          })}
        </button>
        <button
          type="button"
          className={adapt ? "btn plain" : "pro-access-btn"}
          disabled={pending || !state.etag || state.phase === "error"}
          onClick={onUseAccount}
        >
          {t({
            bn: "অ্যাকাউন্টের পছন্দ এই ডিভাইসে নিন",
            en: "Use account choices on this device",
          })}
        </button>
        <button type="button" className={adapt ? "btn plain" : "pro-access-btn"} onClick={onClose}>
          {t({ bn: "বাতিল", en: "Cancel" })}
        </button>
      </div>
    </AppDialog>
  );
}
