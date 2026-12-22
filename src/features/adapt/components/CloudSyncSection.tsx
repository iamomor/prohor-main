"use client";

/**
 * Account preferences in plain language. Sync logic is unchanged
 * (usePreferenceSync + /api/preferences); only copy and layout live here.
 */
import Link from "next/link";
import { useId, useState } from "react";
import { usePreferenceSync } from "../hooks/usePreferenceSync";
import { PreferenceConflictDialog } from "./PreferenceConflictDialog";
import { accessPreferencesAreDurable } from "@/lib/access-preferences";
import { readingPreferencesAreDurable } from "../lib/preference-helpers";
import { useAdaptPreferences } from "../hooks/useAdaptPreferences";
import { useLanguage } from "@/i18n/use-language";
import { humanDate, syncMessage } from "./sync-copy";
import "@/components/accessibility/access-panel.css";

export function CloudSyncSection({ adapt = false }: { adapt?: boolean } = {}) {
  const id = useId();
  // Re-read durability when either device store changes, including guest edits.
  useAdaptPreferences();
  const { language, t } = useLanguage();
  const { state, refresh, save, applySaved, disable, enable } = usePreferenceSync();
  const [review, setReview] = useState(false);
  const busy = state.phase === "loading" || state.phase === "saving";
  const hasDiff = Object.keys(state.patch).length > 0;
  const close = () => setReview(false);
  async function saveReviewed() {
    const result = await save();
    if (result.status === "saved" || result.status === "unchanged") close();
  }
  const note = adapt ? "devonly" : "pro-access-account-note";
  const status = adapt ? "status-line" : "pro-access-account-status";
  const btn = adapt ? "btn plain" : "pro-access-btn";
  const btnPrimary = adapt ? "btn" : "pro-access-btn pro-access-btn-primary";
  const Heading = adapt ? "h2" : "h3";
  return (
    <section aria-labelledby={id} lang={language} className={adapt ? "blk" : undefined}>
      <Heading id={id} style={adapt ? undefined : { margin: "0 0 0.35rem", fontSize: "1.05rem" }}>
        {t({ bn: "অ্যাকাউন্টের পছন্দ", en: "Account preferences" })}
      </Heading>
      <p className={adapt ? "sub" : note}>
        {t({
          bn: "যা বদলাবেন, এই ডিভাইসে সঙ্গে সঙ্গে কাজ করবে। অ্যাকাউন্টে রাখতে চাইলে নিজে সেভ করতে হবে, যাতে অন্য ফোনেও একই পছন্দ পান।",
          en: "Changes work on this device right away. Saving to your account is your choice, so the same choices follow you to another phone.",
        })}
      </p>
      {(!accessPreferencesAreDurable() || !readingPreferencesAreDurable()) && (
        <p className={status} role="status">
          {t({
            bn: "এই ব্রাউজারে পছন্দ মনে রাখা যাচ্ছে না। পেজ আবার খুললে পছন্দ হারাতে পারে। অ্যাকাউন্টে সেভ হলে আলাদা করে জানানো হবে।",
            en: "This browser cannot remember choices. Reloading may lose them. Account saves are reported separately.",
          })}
        </p>
      )}
      <p
        className={status}
        role={state.phase === "error" ? "alert" : "status"}
      >
        {syncMessage(state.message, language)}
      </p>
      {state.identity ? (
        <p className={note}>
          {t({ bn: "অ্যাকাউন্ট", en: "Account" })}:{" "}
          {state.identity.displayName ||
            t({ bn: "আপনার অ্যাকাউন্ট", en: "Your account" })}
        </p>
      ) : state.phase === "guest" ? (
        <Link className={btn} href="/sign-in">
          {t({
            bn: "অ্যাকাউন্টে রাখতে সাইন ইন করুন",
            en: "Sign in to keep choices in your account",
          })}
        </Link>
      ) : null}
      <p className={note}>
        {t({
          bn: "কিছু পছন্দ শুধু এই ডিভাইসেই থাকে — সংক্ষিপ্ত বিন্যাস, বাড়তি সাজসজ্জা কমানো, অক্ষরের ধরন, ডিভাইস অনুযায়ী স্পষ্টতা, শব্দ বন্ধ রাখা আর আমার-দরকারের পছন্দ। বাকিগুলো অ্যাকাউন্টে রাখা যায়।",
          en: "Some choices stay on this device only — compact layout, fewer distractions, typeface, follow-device contrast, keep sounds off and my-needs choices. The rest can be kept in your account.",
        })}
      </p>
      {state.updatedAt && (
        <p className={note}>
          {t({ bn: "অ্যাকাউন্টে শেষ রাখা হয়েছে", en: "Last saved to account" })}:{" "}
          <time dateTime={state.updatedAt}>
            {humanDate(state.updatedAt, language)}
          </time>
        </p>
      )}
      <div className={adapt ? "account-actions" : "pro-access-actions"}>
        {state.account && hasDiff && !state.syncOff && (
          <button
            type="button"
            className={btnPrimary}
            disabled={busy || !state.etag}
            onClick={() => setReview(true)}
          >
            {t({ bn: "পার্থক্য দেখে সেভ করুন", en: "Review and save" })}
          </button>
        )}
        <button
          type="button"
          className={btn}
          disabled={busy}
          onClick={() => {
            void refresh();
          }}
        >
          {t({ bn: "অ্যাকাউন্ট আবার যাচাই করুন", en: "Check account again" })}
        </button>
        {state.account && hasDiff && !state.syncOff && (
          <button
            type="button"
            className={btn}
            disabled={busy || !state.etag}
            onClick={() => { applySaved(); }}
          >
            {t({ bn: "অ্যাকাউন্টের পছন্দ নিন", en: "Use account choices" })}
          </button>
        )}
        {state.syncOff && (
          <button type="button" className={btn} onClick={enable}>
            {t({
              bn: "অ্যাকাউন্টে রাখা আবার চালু করুন",
              en: "Turn account saving back on",
            })}
          </button>
        )}
        {state.enabled && !state.syncOff && (
          <button type="button" className={btn} onClick={disable}>
            {t({
              bn: "এই ডিভাইসে অ্যাকাউন্টে রাখা বন্ধ করুন",
              en: "Turn off account saving on this device",
            })}
          </button>
        )}
      </div>
      {review && state.account && (
        <PreferenceConflictDialog adapt={adapt}
          state={state}
          onClose={close}
          onSave={() => {
            void saveReviewed();
          }}
          onUseAccount={() => {
            if (applySaved().status === "applied") close();
          }}
        />
      )}
    </section>
  );
}
