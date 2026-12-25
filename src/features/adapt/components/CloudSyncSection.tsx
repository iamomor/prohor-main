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
  const btn = adapt ? "btn ghost" : "pro-access-btn";
  const btnPrimary = adapt ? "btn" : "pro-access-btn pro-access-btn-primary";
  const Heading = adapt ? "h2" : "h3";
  return (
    <>
    <section aria-labelledby={id} lang={language} className={adapt ? "blk account-zone" : undefined}>
      <Heading id={id} style={adapt ? undefined : { margin: "0 0 0.35rem", fontSize: "1.05rem" }}>
        {adapt ? t({ bn: "আপনার অ্যাকাউন্ট", en: "Your account" }) : t({ bn: "অ্যাকাউন্টের পছন্দ", en: "Account preferences" })}
      </Heading>
      <p className={adapt ? undefined : note}>
        {adapt
          ? t({
              bn: "বদল এই ডিভাইসে আগেই কাজ করছে। সেভ করা আপনার পছন্দ। সাইন আউট থাকলে আগে সাইন ইন করুন।",
              en: "Changes already work on this device. Saving is your choice. Signed out: sign in first.",
            })
          : t({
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
        className={adapt ? `${status} account-status` : status}
        role={state.phase === "error" ? "alert" : "status"}
      >
        {adapt && (
          <span
            className={`account-dot${busy ? " busy" : state.phase === "error" ? " error" : ""}`}
            aria-hidden="true"
          />
        )}
        <span>{syncMessage(state.message, language)}</span>
      </p>
      {state.identity ? (
        adapt ? (
          <div className="account-who">
            <span className="account-avatar" aria-hidden="true">
              {(state.identity.displayName || "•").trim().charAt(0)}
            </span>
            <span>
              <b>{state.identity.displayName || t({ bn: "আপনার অ্যাকাউন্ট", en: "Your account" })}</b>
              <small>{t({ bn: "এই অ্যাকাউন্টেই পছন্দ রাখা যাবে", en: "Choices can be kept in this account" })}</small>
            </span>
            {state.updatedAt && !(adapt && state.identity) && (
              <span className="account-saved">
                <small>{t({ bn: "শেষ সেভ", en: "Last saved" })}</small>
                <time dateTime={state.updatedAt}>{humanDate(state.updatedAt, language)}</time>
              </span>
            )}
          </div>
        ) : (
          <p className={note}>
            {t({ bn: "অ্যাকাউন্ট", en: "Account" })}:{" "}
            {state.identity.displayName ||
              t({ bn: "আপনার অ্যাকাউন্ট", en: "Your account" })}
          </p>
        )
      ) : state.phase === "guest" ? (
        <Link className={btn} href="/sign-in">
          {t({
            bn: "অ্যাকাউন্টে রাখতে সাইন ইন করুন",
            en: "Sign in to keep choices in your account",
          })}
        </Link>
      ) : null}
      {!adapt && (
        <p className={note}>
          {t({
            bn: "কিছু পছন্দ শুধু এই ডিভাইসেই থাকে — সংক্ষিপ্ত বিন্যাস, বাড়তি সাজসজ্জা কমানো, অক্ষরের ধরন, ডিভাইস অনুযায়ী স্পষ্টতা, শব্দ বন্ধ রাখা আর আমার-দরকারের পছন্দ। বাকিগুলো অ্যাকাউন্টে রাখা যায়।",
            en: "Some choices stay on this device only — compact layout, fewer distractions, typeface, follow-device contrast, keep sounds off and my-needs choices. The rest can be kept in your account.",
          })}
        </p>
      )}
      {state.updatedAt && !(adapt && state.identity) && (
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
              bn: "সেভ করা আবার চালু করুন",
              en: "Turn saving back on",
            })}
          </button>
        )}
        {state.enabled && !state.syncOff && (
          <button type="button" className={btn} onClick={disable}>
            {t({
              bn: "অ্যাকাউন্টে সেভ বন্ধ করুন",
              en: "Turn off account saving",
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

      {adapt && (
        <section className="blk" aria-labelledby={`${id}-where`} lang={language}>
          <h2 id={`${id}-where`}>{t({ bn: "কোথায় কী থাকে", en: "What goes where" })}</h2>
          <div className="sync-where">
          <div>
            <h3><svg className="sync-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.2 8.6 4.5 4.5 0 0 0 7 18Z"/></svg> {t({ bn: "অ্যাকাউন্টে রাখা যায়", en: "Can be kept in your account" })}</h3>
            <p>{t({ bn: "রং, লেখার আকার, কনট্রাস্ট (বেছে থাকলে), ভাষা, নড়াচড়া, কথা বলার ধরন, শোনার বোতাম, লেখার ফাঁক, প্রশস্ত বিন্যাস।", en: "Colour, text size, contrast (if you chose one), language, motion, talking method, Listen buttons, text spacing, spacious layout." })}</p>
          </div>
          <div>
            <h3><svg className="sync-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/></svg> {t({ bn: "এই ডিভাইসেই থাকে", en: "Stays on this device" })}</h3>
            <p>{t({ bn: "সংক্ষিপ্ত বিন্যাস, অক্ষরের ধরন, ডিভাইস অনুযায়ী কনট্রাস্ট, মনোযোগী দৃশ্য, শব্দ, পটভূমি, বোতাম, চিহ্নিতকরণ, বার্তা, এআই তথ্য।", en: "Compact layout, typeface, follow-device contrast, focused view, sounds, backgrounds, buttons, highlight, confirmations, AI information." })}</p>
          </div>
        </div>
          <p>{t({ bn: "এই ফোনে সেটিংস রাখা না গেলে অ্যাপ বন্ধ করা পর্যন্ত কাজ করবে, আর বার্তায় জানানো হবে।", en: "If this phone cannot store settings, they work until you close the app and a message says so." })}</p>
        </section>
      )}
    </>
  );
}
