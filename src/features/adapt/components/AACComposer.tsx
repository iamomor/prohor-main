"use client";

/**
 * AACComposer — the talking board (কথা বলার বোর্ড): a picture-and-text sentence builder.
 *
 * Designed for mothers communicating symptoms, body-related sensations,
 * requests, and emotional urgency when speaking or typing is difficult.
 *
 * Core Principles & Accessibility (AGENTS.md + WCAG 2.2 AA):
 * - Natural language generation (idiomatic Bengali & English sentence templates).
 * - Multi-select, clear selected states (distinct border, checkmark, aria-pressed).
 * - Full selection management: remove, reorder (earlier/later), undo, clear all.
 * - Editable output: user can fine-tune text before inserting.
 * - Integrated Read-Aloud: uses shared Speech Engine to preview phrase aloud.
 * - Screen-reader live region: announces all additions, removals, reorders, and undo.
 * - Touch-friendly: minimum 44px (min-h-11) touch targets.
 * - Privacy: 100% client-side; no remote transmission or storage.
 * - Safety: NEVER automatically submits forms or sends requests.
 */

import { useEffect, useState, useId, useMemo, type KeyboardEvent, type ReactNode } from "react";
import {
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  Undo2,
  Trash2,
  RotateCcw,
  Languages,
  Activity, Droplets, Hand, Heart, MessageCircle, Moon, RotateCw, Thermometer, Waves, Zap,
} from "lucide-react";
import { AppButton } from "@/components/ui/AppButton";
import { InlineLiveRegion } from "@/components/accessibility/LiveRegion";
import { useAdaptPreferences } from "../hooks/useAdaptPreferences";
import { ReadAloudButton } from "./ReadAloudButton";
import {
  AAC_CATALOG,
  generateNaturalPhrase,
  type AACPhraseItem,
  type AACCategory,
} from "../lib/aac-phrases";
import { aacDraftStorageKey, dispatchAacInsert } from "../lib/aac-events";
import { AacPictogram } from "./AacPictogram";

export type AACComposerProps = {
  /** Custom label for the insert action button */
  targetLabel?: string;
  /** Callback invoked when the user confirms inserting their composed message */
  onInsert?: (composedText: string) => void;
  /** Explicit initial language override ("bn" | "en") */
  initialLanguage?: "bn" | "en";
  /** Optional container class name */
  className?: string;
  /** Drop the outer card frame when a parent already frames the builder. */
  bare?: boolean;
  /** Barta places the editable sentence above the picture choices. */
  sentenceFirst?: boolean;
  /** Compact, icon-led Barta board. Other AAC surfaces keep their picture tiles. */
  pictureBoard?: boolean;
  /** Optional Barta-only icon renderer; returning null keeps the existing icon fallback. */
  renderPictureIcon?: (item: AACPhraseItem) => ReactNode;
  /** Adapt page board: prototype pictogram cells + sticky sentence strip. */
  adaptBoard?: boolean;
  /** Signed-in account id: the stored draft is namespaced to it. */
  account?: string;
};

const pictureIcons: Partial<Record<string, typeof Activity>> = {
  pain: Zap, fever: Thermometer, bleed: Droplets, nausea: Waves,
  dizzy: RotateCw, weakness: Moon,
  symptoms: Activity, "body-areas": Hand, feelings: Heart, requests: Hand, talking: MessageCircle,
};
const firstSymptoms = ["pain", "fever", "bleed", "nausea", "dizzy", "weakness"];
const bartaCategoryOrder: AACCategory[] = ["symptoms", "body-areas", "feelings", "requests", "talking"];
const bartaCatalog = [...AAC_CATALOG].sort((a, b) => bartaCategoryOrder.indexOf(a.id) - bartaCategoryOrder.indexOf(b.id));

export function AACComposer({
  targetLabel,
  onInsert,
  initialLanguage,
  className = "",
  bare = false,
  sentenceFirst = false,
  pictureBoard = false,
  renderPictureIcon,
  adaptBoard = false,
  account,
}: AACComposerProps) {
  const { prefs } = useAdaptPreferences();

  // Selection & history
  const [selected, setSelected] = useState<AACPhraseItem[]>([]);
  const [undoStack, setUndoStack] = useState<{ selected: AACPhraseItem[]; isCustomEdited: boolean; customText: string }[]>([]);
  const [activeCategory, setActiveCategory] = useState<AACCategory>("symptoms");
  const [expandedCategory, setExpandedCategory] = useState<AACCategory | null>(null);
  const catalog = pictureBoard ? bartaCatalog : AAC_CATALOG;
  const [userLanguageOverride, setUserLanguageOverride] = useState<"bn" | "en" | null>(null);

  // Effective language: user manual toggle > explicit initial prop > user preferences.
  // When the app language (initialLanguage) changes, a stale board override
  // must not stick over it (live: EN app, Bangla board button), and a
  // hand-edited sentence in the old language is marked stale instead of
  // silently staying untranslated; frozen announcements clear too.
  const language: "bn" | "en" = userLanguageOverride ?? initialLanguage ?? (prefs.language === "en" ? "en" : "bn");

  // Manual editing
  const [isCustomEdited, setIsCustomEdited] = useState(false);
  const [customText, setCustomText] = useState("");
  // Pictures changed after a custom edit: the edited sentence no longer
  // matches the pictures. Warn (and offer the picture wording) instead of
  // silently inserting stale text.
  const [customStale, setCustomStale] = useState(false);
  // Text already inserted: inserting the same sentence again is disabled
  // until it changes, so a double-tap cannot add it twice.
  const [insertedText, setInsertedText] = useState<string | null>(null);

  // Live region announcement
  const [announcement, setAnnouncement] = useState("");
  const [prevInitialLanguage, setPrevInitialLanguage] = useState(initialLanguage);
  if (prevInitialLanguage !== initialLanguage) {
    setPrevInitialLanguage(initialLanguage);
    setUserLanguageOverride(null);
    setAnnouncement("");
    if (isCustomEdited) setCustomStale(true);
  }
  // A frozen announcement must never outlive its language (live: Bangla
  // live-region text sitting in the English board). Any effective
  // language change clears it; the next tap announces in the new language.
  const [prevLanguage, setPrevLanguage] = useState(language);
  if (prevLanguage !== language) {
    setPrevLanguage(language);
    setAnnouncement("");
  }

  // Stable IDs for ARIA attributes
  const composerId = useId();
  const textareaId = useId();

  // Selected item ID set for O(1) membership check
  const selectedIds = useMemo(() => new Set(selected.map((item) => item.id)), [selected]);

  // Natural generated phrase based on current selections
  const generatedPhrase = useMemo(
    () => generateNaturalPhrase(selected, language),
    [selected, language],
  );

  // The active message text (either generated or manually tweaked)
  const currentMessageText = isCustomEdited ? customText : generatedPhrase;

  // Editing the sentence after inserting re-arms the insert button, even
  // if she edits it back to the same words: the composer draft was
  // consumed, so the same sentence may be inserted again on purpose.
  useEffect(() => {
    if (insertedText !== null && currentMessageText.trim() !== insertedText)
      // eslint-disable-next-line react-hooks/set-state-in-effect -- re-arm insert after edit
      setInsertedText(null);
  }, [currentMessageText, insertedText]);

  /* ── Selection actions with Undo tracking ─────────────────────── */

  function pushHistory() {
    setUndoStack((prev) => [...prev.slice(-15), { selected, isCustomEdited, customText }]);
    if (isCustomEdited) setCustomStale(true);
  }
  const num = (value: number) => value.toLocaleString(language === "bn" ? "bn-BD-u-nu-beng" : "en-BD");

  function toggleItem(item: AACPhraseItem) {
    pushHistory();
    const isCurrentlySelected = selectedIds.has(item.id);

    if (isCurrentlySelected) {
      const next = selected.filter((x) => x.id !== item.id);
      setSelected(next);
      if (!isCustomEdited) {
        setIsCustomEdited(false);
      }
      setAnnouncement(
        language === "bn"
          ? `${item.labelBn} বাদ দেওয়া হয়েছে। বাকি ${num(next.length)} টি।`
          : `Removed ${item.labelEn}. ${next.length} ${next.length === 1 ? "item" : "items"} remaining.`,
      );
    } else {
      const next = [...selected, item];
      setSelected(next);
      if (!isCustomEdited) {
        setIsCustomEdited(false);
      }
      setAnnouncement(
        language === "bn"
          ? `${item.labelBn} যুক্ত হয়েছে। মোট ${num(next.length)} টি প্রতীক।`
          : `Added ${item.labelEn}. ${next.length} ${next.length === 1 ? "item" : "items"} in message.`,
      );
    }
  }

  function removeItem(index: number) {
    if (index < 0 || index >= selected.length) return;
    const removedItem = selected[index];
    pushHistory();

    const next = selected.filter((_, i) => i !== index);
    setSelected(next);
    if (!isCustomEdited) {
      setIsCustomEdited(false);
    }
    setAnnouncement(
      language === "bn"
        ? `${removedItem.labelBn} বাদ দেওয়া হয়েছে। বাকি ${num(next.length)} টি।`
        : `Removed ${removedItem.labelEn}. ${next.length} items remaining.`,
    );
  }

  function moveItem(index: number, direction: "earlier" | "later") {
    const targetIndex = direction === "earlier" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= selected.length) return;

    pushHistory();
    const item = selected[index];
    const next = [...selected];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);

    setSelected(next);
    if (!isCustomEdited) {
      setIsCustomEdited(false);
    }
    setAnnouncement(
      language === "bn"
        ? `${item.labelBn} ${direction === "earlier" ? "আগে" : "পরে"} স্থানান্তর করা হয়েছে (অবস্থান ${num(targetIndex + 1)})।`
        : `Moved ${item.labelEn} ${direction} to position ${targetIndex + 1}.`,
    );
  }

  function handleUndo() {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setSelected(previous.selected);
    setIsCustomEdited(previous.isCustomEdited);
    setCustomText(previous.customText);
    setCustomStale(false);
    setAnnouncement(
      language === "bn"
        ? `পূর্বাবস্থায় ফিরিয়ে আনা হয়েছে। মোট ${num(previous.selected.length)} টি প্রতীক।`
        : `Undo applied. ${previous.selected.length} ${previous.selected.length === 1 ? "item" : "items"} restored.`,
    );
  }

  function handleClearAll() {
    if (selected.length === 0 && !customText) return;
    pushHistory();
    setSelected([]);
    setIsCustomEdited(false);
    setCustomText("");
    setCustomStale(false);
    setAnnouncement(
      language === "bn"
        ? "সব প্রতীক মুছে ফেলা হয়েছে। ফিরিয়ে আনতে Undo চাপুন।"
        : "All selected items cleared. Press Undo to restore.",
    );
  }

  function handleResetToPhrase() {
    setIsCustomEdited(false);
    setCustomText("");
    setCustomStale(false);
    setAnnouncement(
      language === "bn"
        ? "প্রতীকের মূল বাক্য ফিরিয়ে আনা হয়েছে।"
        : "Reset to natural generated sentence.",
    );
  }

  function handleInsert() {
    const finalText = currentMessageText.trim();
    if (!finalText || finalText === insertedText) return;
    setInsertedText(finalText);

    if (onInsert) {
      // Save before invoking the target callback. Barta/Bondhon consume this
      // draft during insertion; Adapt's callback deliberately leaves it for
      // the next route to recover.
      try {
        sessionStorage.setItem(aacDraftStorageKey(account), finalText);
      } catch {
        // Ignore storage errors in restricted contexts
      }
      onInsert(finalText);
    } else {
      dispatchAacInsert(finalText, account);
    }

    // Screen-reader feedback
    setAnnouncement(
      language === "bn"
        ? "বার্তা যুক্ত করা হয়েছে। পাঠানোর আগে পর্যালোচনা ও পরিবর্তন করতে পারেন।"
        : "Message inserted. Review and edit before sending.",
    );
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const keys = ["ArrowRight", "ArrowLeft", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const index = catalog.findIndex((cat) => cat.id === activeCategory);
    const last = catalog.length - 1;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? last
          : event.key === "ArrowRight"
            ? (index + 1) % catalog.length
            : (index - 1 + catalog.length) % catalog.length;
    setActiveCategory(catalog[next].id);
    document.getElementById(`${composerId}-tab-${catalog[next].id}`)?.focus();
  }

  const activeCatalog = AAC_CATALOG.find((cat) => cat.id === activeCategory) ?? AAC_CATALOG[0];
  const orderedItems = pictureBoard && activeCategory === "symptoms"
    ? [...firstSymptoms.flatMap(id => activeCatalog.items.filter(item => item.id === id)), ...activeCatalog.items.filter(item => !firstSymptoms.includes(item.id))]
    : activeCatalog.items;
  const showMore = pictureBoard && orderedItems.length > 6 && expandedCategory !== activeCategory;
  const visibleItems = showMore ? orderedItems.slice(0, 6) : orderedItems;
  const compactBoard = sentenceFirst || pictureBoard;

  const selectedOrder = new Map(selected.map((item, index) => [item.id, index + 1]));
  const hasSentence = selected.length > 0 || isCustomEdited;
  const link = "inline-flex min-h-11 items-center gap-1.5 rounded-control px-2.5 text-sm font-semibold transition-colors duration-[var(--pro-duration-fast)] ease-pro focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pro-focus disabled:cursor-not-allowed disabled:opacity-50";
  const iconButton = "grid size-11 shrink-0 place-items-center rounded-control transition-colors duration-[var(--pro-duration-fast)] ease-pro focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pro-focus disabled:cursor-not-allowed disabled:opacity-35";
  const bn = language === "bn";

  const languageControls = (
    <div className="inline-flex rounded-pill border border-pro-control-border bg-pro-elevated p-0.5" role="group" aria-label={bn ? "বাক্যের ভাষা" : "Sentence language"}>
      {(["bn", "en"] as const).map(code => {
        const short = pictureBoard && !sentenceFirst;
        const name = code === "bn" ? "বাংলা" : "English";
        const label = short ? (code === "bn" ? "বাং" : "EN") : name;
        return <button key={code} type="button" lang={code} aria-pressed={language === code} aria-label={short ? `${label} · ${name}` : undefined} onClick={() => { setUserLanguageOverride(code); setAnnouncement(""); }} className={`min-h-11 rounded-pill px-3 text-sm font-semibold ${language === code ? "bg-pro-primary text-pro-on-primary" : "text-pro-muted"}`}>{label}</button>;
      })}
    </div>
  );

  const sentenceEditor = compactBoard ? (
    <div data-aac="sentence" className="grid gap-2 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-pro-muted">
        <span>{pictureBoard && !sentenceFirst && !selected.length ? (bn ? "ছবিতে চাপ দিন। একাধিক বেছে নিতে পারেন।" : "Tap one or more pictures.") : (bn ? "আপনার বাক্য" : "Your sentence")}</span>
        {languageControls}
      </div>
      <div className="flex min-h-10 flex-wrap items-center gap-1.5">
        {selected.length ? selected.map((item, index) => (
          <span key={item.id} className="inline-flex items-center gap-1 rounded-pill border border-pro-border bg-pro-elevated py-0.5 ps-3 pe-1 font-semibold">
            {!pictureBoard && <span aria-hidden="true">{item.emoji}</span>}{bn ? item.labelBn : item.labelEn}
            <button type="button" onClick={() => removeItem(index)} aria-label={bn ? `${item.labelBn} সরান` : `Remove ${item.labelEn}`} className="grid size-11 place-items-center rounded-full bg-pro-bg text-pro-muted"><X size={14} aria-hidden="true" /></button>
          </span>
        )) : (sentenceFirst || !pictureBoard) && <p className="text-pro-muted">{bn ? "নিচের ছবিতে চাপ দিয়ে শুরু করুন" : "Tap a picture below to start"}</p>}
      </div>
      {currentMessageText && <p className="font-medium" lang={language}>{currentMessageText}</p>}
      {selected.some(item => item.dangerSign) && <p role="note" className="text-sm text-pro-danger">{bn ? "জরুরি লক্ষণ হলে চ্যাটের উত্তরের অপেক্ষা করবেন না। ৯৯৯-এ কল করুন বা কাছের জরুরি সেবায় যান। (চিকিৎসকের পর্যালোচনা বাকি।)" : "For urgent signs, do not wait for chat. Call 999 or seek nearby emergency care. (Clinical review pending.)"}</p>}
      <div data-aac="sentence-actions" className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={handleUndo} disabled={!undoStack.length} aria-label={bn ? "শেষটা মুছুন" : "Undo last selection change"} className={link}><Undo2 size={16} aria-hidden="true" />{bn ? "শেষটা মুছুন" : "Undo"}</button>
        <ReadAloudButton ownVoice compact text={currentMessageText} language={language} label={bn ? "পড়ে শুনুন" : "Listen aloud"} />
        <button type="button" onClick={handleInsert} disabled={!currentMessageText.trim() || currentMessageText.trim() === insertedText} className="ms-auto inline-flex min-h-11 items-center gap-2 rounded-pill bg-pro-primary px-4 font-semibold text-pro-on-primary disabled:bg-pro-surface disabled:text-pro-muted"><Check size={16} aria-hidden="true" />{targetLabel ?? (bn ? "প্রশ্নে বসান" : "Use in question")}</button>
      </div>
    </div>
  ) : !hasSentence ? (
        <div data-aac="sentence-empty" className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-dashed border-pro-control-border bg-pro-elevated px-4 py-3">
          <p className="text-sm text-pro-text">
            {bn ? "একটি ছবিতে চাপ দিয়ে শুরু করুন।" : "Tap a picture to start your sentence."}
          </p>
          {undoStack.length > 0 && (
            <button type="button" onClick={handleUndo} aria-label={bn ? "শেষটা মুছুন" : "Undo last selection change"} className={`${link} text-pro-primary hover:bg-pro-surface-2`}>
              <Undo2 size={16} aria-hidden="true" />
              {bn ? "শেষটা মুছুন" : "Undo"}
            </button>
          )}
        </div>
      ) : (
        <div data-aac="sentence" className="grid gap-3 rounded-card border-2 border-pro-primary bg-pro-elevated p-3 shadow-[0_0.75rem_2rem_-0.75rem_rgb(var(--pro-shadow-rgb)/0.4)] sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-semibold text-pro-text">
              <span>{bn ? "বাছাই করা ছবি" : "Picked"}</span>
              <span className="inline-grid min-w-6 place-items-center rounded-pill bg-pro-primary px-1.5 text-xs font-bold leading-6 text-pro-on-primary tabular-nums">
                {num(selected.length)}
              </span>
            </p>
            <div className="flex items-center gap-1">
              <button type="button" onClick={handleUndo} disabled={undoStack.length === 0} aria-label={bn ? "শেষটা মুছুন" : "Undo last selection change"} className={`${link} text-pro-primary hover:bg-pro-surface`}>
                <Undo2 size={16} aria-hidden="true" />
                {bn ? "শেষটা মুছুন" : "Undo"}
              </button>
              <button type="button" onClick={handleClearAll} disabled={selected.length === 0 && !customText} aria-label={bn ? "সব মুছে ফেলুন" : "Clear all selected items"} className={`${link} text-pro-danger hover:bg-pro-danger-soft`}>
                <Trash2 size={16} aria-hidden="true" />
                {bn ? "সব মুছুন" : "Clear all"}
              </button>
            </div>
          </div>

          {selected.length > 0 && (
            <ol aria-label={bn ? "বাছাই করা ছবি, ক্রম অনুযায়ী" : "Picked pictures, in order"} className="flex flex-wrap gap-2">
              {selected.map((item, index) => (
                <li
                  key={`${item.id}-${index}`}
                  className="flex min-w-0 max-w-full items-center gap-1 rounded-pill border border-pro-border bg-pro-surface py-0.5 ps-3 pe-0.5 text-pro-text"
                >
                  <span className="text-sm font-bold text-pro-primary tabular-nums" aria-hidden="true">{num(index + 1)}</span>
                  <span aria-hidden="true" className="text-lg">{item.emoji}</span>
                  <span className="min-w-0 px-1 text-sm font-semibold leading-tight">
                    {bn ? item.labelBn : item.labelEn}
                  </span>
                  <button type="button" onClick={() => moveItem(index, "earlier")} disabled={index === 0}
                    aria-label={bn ? `${item.labelBn} আগে নিন` : `Move ${item.labelEn} earlier`} className={`${iconButton} rounded-full text-pro-text hover:bg-pro-surface-2`}>
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>
                  <button type="button" onClick={() => moveItem(index, "later")} disabled={index === selected.length - 1}
                    aria-label={bn ? `${item.labelBn} পরে নিন` : `Move ${item.labelEn} later`} className={`${iconButton} rounded-full text-pro-text hover:bg-pro-surface-2`}>
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                  <button type="button" onClick={() => removeItem(index)}
                    aria-label={bn ? `${item.labelBn} সরান` : `Remove ${item.labelEn}`} className={`${iconButton} rounded-full text-pro-danger hover:bg-pro-danger-soft`}>
                    <X size={18} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ol>
          )}

          <div className="grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={textareaId} className="font-semibold text-pro-text">
                {bn ? "আপনার বাক্য" : "Your sentence"}
              </label>
              {isCustomEdited && (
                <button type="button" onClick={handleResetToPhrase} className={`${link} text-pro-primary underline underline-offset-2 hover:bg-pro-surface`}>
                  <RotateCcw size={14} aria-hidden="true" />
                  {bn ? "ছবির লেখা আবার ব্যবহার করুন" : "Use the picture wording again"}
                </button>
              )}
            </div>
            <textarea
              id={textareaId}
              rows={2}
              value={currentMessageText}
              aria-describedby={`${textareaId}-hint`}
              onChange={(e) => {
                setIsCustomEdited(true);
                setCustomText(e.target.value);
              }}
              className={[
                "w-full rounded-field border bg-pro-bg px-3.5 py-3 text-base text-pro-text",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pro-focus",
                "leading-[var(--pro-leading-body)]",
                isCustomEdited ? "border-pro-primary" : "border-pro-control-border",
              ].join(" ")}
            />
            {selected.some((item) => item.dangerSign) && (
              <p role="note" className="rounded-field border border-pro-border bg-pro-surface p-3 text-sm text-pro-text">
                {bn
                  ? "এটি জরুরি লক্ষণ হতে পারে। এখনই ৯৯৯ নম্বরে কল করুন বা কাছের জরুরি সেবায় যান। প্রশ্ন পাঠানোর জন্য অপেক্ষা করবেন না। (এই শব্দচয়ন চিকিৎসক-পর্যালোচনার অপেক্ষায়।)"
                  : "This may be an urgent sign. Call 999 or go to the nearest emergency care now; do not wait for an answer here. (This wording is pending clinician review.)"}
              </p>
            )}
            <p id={`${textareaId}-hint`} className="text-sm text-pro-muted">
              {customStale
                ? (bn ? "ছবি বদলেছে, কিন্তু আপনার লেখা বাক্যটি আগের মতোই আছে — ছবির নতুন বাক্য এতে নেই। ঠিক যেভাবে লিখেছেন সেভাবেই যুক্ত হবে, অথবা ছবির লেখা ফিরিয়ে আনুন।" : "The pictures changed, but your edited sentence stayed as it was — it does not include the new picture wording. It will be added exactly as written, or use the picture wording again.")
                : isCustomEdited
                ? (bn ? "আপনি বাক্যটি বদলেছেন। ঠিক যেভাবে লিখেছেন সেভাবেই যুক্ত হবে।" : "You changed this sentence. It will be added exactly as written.")
                : (bn ? "যুক্ত করার আগে শব্দগুলো বদলাতে পারবেন।" : "You can change the words before adding them.")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <AppButton
              variant="primary"
              size="lg"
              onClick={handleInsert}
              disabled={!currentMessageText.trim() || currentMessageText.trim() === insertedText}
              aria-disabled={!currentMessageText.trim() || currentMessageText.trim() === insertedText}
              className="max-sm:w-full"
            >
              <Check size={18} aria-hidden="true" />
              {targetLabel ?? (bn ? "বার্তায় যুক্ত করুন" : "Insert into message")}
            </AppButton>
            {currentMessageText && (
              <ReadAloudButton ownVoice text={currentMessageText} language={language} label={bn ? "পড়ে শুনুন" : "Listen aloud"} />
            )}
          </div>
        </div>
      );


  if (adaptBoard) {
    return (
      <section className="blk" aria-labelledby={`${composerId}-aac-title`}>
        <h2 id={`${composerId}-aac-title`} className="sr-only" lang={language}>{bn ? "কথা বলার বোর্ড" : "Talking board"}</h2>
        <div className="aac-strip" data-aac="sentence">
          <div style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap", alignItems: "center" }}>
            <b lang={language}>{bn ? "কথা বলার বোর্ড" : "Talking board"}</b>
            <div className="seg" role="group" aria-label={language === "bn" ? "বাক্যের ভাষা" : "Sentence language"}>
              {(["bn", "en"] as const).map((code) => (
                <button key={code} type="button" lang={code} role="radio" aria-checked={language === code}
                  onClick={() => { setUserLanguageOverride(code); setAnnouncement(""); }}>
                  {code === "bn" ? "বাংলা" : "English"}
                </button>
              ))}
            </div>
          </div>
          <p className="sub" lang={language} style={{ marginTop: "0.25rem" }}>
            {bn ? "ছবি ও বাক্য দিয়ে কথা বলুন। ছবিতে চাপ দিলে বাক্য তৈরি হবে; পাঠানোর আগে দেখে নিতে পারবেন।" : "Picture and sentence board. Tap pictures to build a sentence; you can review it before anything is sent."}
          </p>
          {selected.length > 0 ? (
            <div className="chips" aria-label={bn ? "বাছাই করা ছবি, ক্রমানুসারে" : "Picked pictures, in order"}>
              {selected.map((item, index) => (
                <span key={`${item.id}-${index}`} className="chip2">
                  <span aria-hidden="true">{index + 1}. </span>
                  <span lang={language}>{bn ? item.labelBn : item.labelEn}</span>
                  <button type="button" onClick={() => moveItem(index, "earlier")} disabled={index === 0}
                    aria-label={bn ? `${item.labelBn} আগে নিন` : `Move ${item.labelEn} earlier`}>‹</button>
                  <button type="button" onClick={() => moveItem(index, "later")} disabled={index === selected.length - 1}
                    aria-label={bn ? `${item.labelBn} পরে নিন` : `Move ${item.labelEn} later`}>›</button>
                  <button type="button" onClick={() => removeItem(index)}
                    aria-label={bn ? `${item.labelBn} সরান` : `Remove ${item.labelEn}`}>×</button>
                </span>
              ))}
            </div>
          ) : null}
          <label className="sr-only" htmlFor={textareaId} lang={language}>{bn ? "আপনার বাক্য" : "Your sentence"}</label>
          <textarea
            id={textareaId}
            rows={2}
            value={currentMessageText}
            aria-describedby={`${textareaId}-hint`}
            placeholder={bn ? "একটি ছবিতে চাপ দিয়ে শুরু করুন।" : "Tap a picture to start your sentence."}
            className="placeholder:opacity-100"
            onChange={(e) => { setIsCustomEdited(true); setCustomText(e.target.value); }}
          />
          <p id={`${textareaId}-hint`} className="devonly" lang={language}>
            {customStale
              ? (bn ? "ছবি বদলেছে, কিন্তু আপনার লেখা বাক্যটি আগের মতোই আছে। ঠিক যেমন লিখেছেন তেমনই যাবে, অথবা ছবির বাক্য ফিরিয়ে আনুন।" : "The pictures changed, but your edited sentence stayed as it was. It will be added exactly as written, or use the picture wording again.")
              : isCustomEdited
              ? (bn ? "আপনি বাক্যটি বদলেছেন। ঠিক যেমন লিখেছেন তেমনই যাবে।" : "You changed this sentence. It will be added exactly as written.")
              : (bn ? "পাঠানোর আগে শব্দ বদলাতে পারেন।" : "You can change the words before adding them.")}
            {isCustomEdited && (
              <> <button type="button" className="btn plain" onClick={handleResetToPhrase} lang={language}>
                {bn ? "ছবির বাক্য ফিরিয়ে আনুন" : "Use the picture wording again"}
              </button></>
            )}
          </p>
          {selected.some((item) => item.dangerSign) && (
            <p role="note" className="danger-note" lang={language}>
              {bn
                ? "এটি জরুরি লক্ষণ হতে পারে। এখনই ৯৯৯ নম্বরে কল করুন বা কাছের জরুরি সেবায় যান। প্রশ্ন পাঠানোর জন্য অপেক্ষা করবেন না। (এই শব্দচয়ন চিকিৎসক-পর্যালোচনার অপেক্ষায়।)"
                : "This may be an urgent sign. Call 999 or go to the nearest emergency care now; do not wait for an answer here. (This wording is pending clinician review.)"}
            </p>
          )}
          <div style={{ display: "flex", gap: "0.625rem", flexWrap: "wrap", marginTop: "0.625rem" }}>
            <button type="button" className="btn" onClick={handleInsert} disabled={!currentMessageText.trim() || currentMessageText.trim() === insertedText} lang={language}>
              {targetLabel ?? (bn ? "বার্তার জন্য রাখুন" : "Keep for Barta")}
            </button>
            {currentMessageText && (
              <ReadAloudButton ownVoice compact text={currentMessageText} language={language} label={bn ? "পড়ে শুনুন" : "Listen aloud"} />
            )}
            <button type="button" className="btn plain" onClick={handleUndo} disabled={undoStack.length === 0}
              aria-label={bn ? "শেষ পরিবর্তন ফেরান" : "Undo last selection change"} lang={language}>
              {bn ? "শেষটা ফেরান" : "Undo"}
            </button>
            <button type="button" className="btn plain" onClick={handleClearAll} disabled={selected.length === 0 && !customText}
              aria-label={bn ? "সব বাছাই মুছুন" : "Clear all selected items"} lang={language}>
              {bn ? "সব মুছুন" : "Clear all"}
            </button>
          </div>
          <p className="devonly" lang={language}>
            {bn
              ? "এটি এই ট্যাবেই থাকে, বার্তায় বসিয়ে দেখে নিতে পারবেন। নিজে থেকে কখনো পাঠানো হয় না।"
              : "This stays in this tab; you can review it in Barta. It is never sent by itself."}
          </p>
        </div>

        <div role="tablist" aria-label={bn ? "ছবির দল" : "Picture groups"} onKeyDown={onTabKeyDown} className="aac-tabs">
          {catalog.map((cat) => {
            const isActive = cat.id === activeCategory;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                id={`${composerId}-tab-${cat.id}`}
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                aria-controls={`${composerId}-panel-${cat.id}`}
                onClick={() => { setActiveCategory(cat.id); setAnnouncement(""); }}
              >
                <span lang={language}>{bn ? cat.labelBn : cat.labelEn}</span>
              </button>
            );
          })}
        </div>
        <p className="sub" style={{ marginTop: "0.5rem" }} lang={language}>{bn ? activeCatalog.descriptionBn : activeCatalog.descriptionEn}</p>
        <div
          role="tabpanel"
          id={`${composerId}-panel-${activeCategory}`}
          aria-labelledby={`${composerId}-tab-${activeCategory}`}
          data-aac="tiles"
          className="aac-grid"
        >
          {activeCatalog.items.map((item) => {
            const order = selectedOrder.get(item.id);
            const isSelected = order !== undefined;
            return (
              <button
                key={item.id}
                type="button"
                className="aac-cell"
                aria-pressed={isSelected}
                aria-describedby={`${composerId}-phrase-help`}
                onClick={() => toggleItem(item)}
              >
                {isSelected && <span className="ord" aria-hidden="true">{order}</span>}
                <AacPictogram id={item.id} />
                <b lang={language}>{bn ? item.labelBn : item.labelEn}</b>
              </button>
            );
          })}
        </div>
        <p id={`${composerId}-phrase-help`} className="sr-only" lang={language}>
          {bn ? "বাক্যে যোগ করতে বাছুন। আবার বাছলে বাক্য থেকে বাদ যাবে।" : "Select to add this phrase. Select it again to remove it from the sentence."}
        </p>
        <span className="inline-flex flex-wrap items-center gap-2"><InlineLiveRegion message={announcement} className="text-sm text-pro-muted" />{undoStack.length > 0 && announcement && <button type="button" onClick={handleUndo} className={link}><Undo2 size={16} aria-hidden="true" />{bn ? "ফিরিয়ে আনুন" : "Undo"}</button>}</span>
      </section>
    );
  }

  return (
    <section
      aria-label={bn ? "কথা বলার বোর্ড" : "Talking board"}
      className={[
        "grid grid-cols-1 gap-4",
        bare ? "" : "rounded-card border border-pro-border bg-pro-bg p-3 sm:p-4",
        className,
      ].join(" ")}
    >
      {/* Header */}
      <div className={compactBoard ? "hidden" : "flex flex-wrap items-start justify-between gap-3"}>
        <div className="min-w-0">
          <h2 className={bare ? "sr-only" : "text-lg font-semibold leading-snug text-pro-text"}>
            {bn ? "কথা বলার বোর্ড" : "Talking board"}
          </h2>
          <p className={sentenceFirst ? "sr-only" : "mt-0.5 text-sm text-pro-muted"}>
            {bn
              ? "ছবি ও বাক্য দিয়ে কথা বলুন — ছবিতে চাপ দিন, আমরা একটি বাক্য বানিয়ে দেব। আপনি না চাইলে কিছুই পাঠানো হবে না।"
              : "Picture and sentence board — tap the pictures that fit and we will write the sentence for you. Nothing is sent until you choose."}
          </p>
        </div>
        <div className="flex items-center gap-2" role="group" aria-label={language === "bn" ? "বাক্যের ভাষা" : "Sentence language"}>
          <Languages size={16} className="text-pro-muted" aria-hidden="true" />
          <div className="inline-flex rounded-pill border border-pro-control-border bg-pro-elevated p-0.5">
            {(["bn", "en"] as const).map((code) => (
              <button
                key={code}
                type="button"
                lang={code}
                onClick={() => { setUserLanguageOverride(code); setAnnouncement(""); }}
                aria-pressed={language === code}
                className={[
                  "min-h-11 rounded-pill px-3.5 text-sm font-semibold transition-colors duration-[var(--pro-duration-fast)] ease-pro",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pro-focus",
                  language === code ? "bg-pro-primary text-pro-on-primary" : "text-pro-text hover:bg-pro-surface",
                ].join(" ")}
              >
                {code === "bn" ? "বাংলা" : "English"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {sentenceFirst && sentenceEditor}

      {/* Categories */}
      <div data-aac="categories">
        <p className="sr-only" id={`${composerId}-tabs-label`}>{bn ? "ছবির দল" : "Picture groups"}</p>
        <div
          role="tablist"
          aria-labelledby={`${composerId}-tabs-label`}
          onKeyDown={onTabKeyDown}
          className="flex flex-wrap gap-1.5 rounded-card bg-pro-surface p-1"
        >
          {catalog.map((cat) => {
            const isActive = cat.id === activeCategory;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                id={`${composerId}-tab-${cat.id}`}
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                aria-controls={`${composerId}-panel-${cat.id}`}
                onClick={() => { setActiveCategory(cat.id); setAnnouncement(""); }}
                className={[
                  "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-pill border px-4 text-sm font-semibold transition-colors duration-[var(--pro-duration-fast)] ease-pro",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pro-focus",
                  isActive
                    ? "border-pro-primary bg-pro-primary text-pro-on-primary shadow-pro-1"
                    : "border-transparent bg-transparent text-pro-text hover:bg-pro-elevated",
                ].join(" ")}
              >
                {<span lang={language}>{bn ? (pictureBoard && cat.id === "body-areas" ? "কোথায়" : cat.labelBn) : cat.labelEn}</span>}
              </button>
            );
          })}
        </div>
        <p className={compactBoard ? "sr-only" : "mt-2 text-sm text-pro-muted"}>
          {bn ? activeCatalog.descriptionBn : activeCatalog.descriptionEn}
        </p>
      </div>

      {/* Picture tiles */}
      <div
        role="tabpanel"
        id={`${composerId}-panel-${activeCategory}`}
        aria-labelledby={`${composerId}-tab-${activeCategory}`}
        data-aac="tiles"
        className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,7.25rem),1fr))] gap-2.5 sm:gap-3"
      >
        {visibleItems.map((item) => {
          const order = selectedOrder.get(item.id);
          const isSelected = order !== undefined;
          const Icon = pictureIcons[item.id] ?? pictureIcons[activeCategory] ?? Activity;
          const tileLabels = <>
            <span className="block max-w-full text-base font-semibold leading-tight [overflow-wrap:normal] [word-break:normal] [hyphens:none]" lang={language}>{bn ? item.labelBn : item.labelEn}</span>
          </>;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={isSelected}
              aria-describedby={`${composerId}-phrase-help`}
              onClick={() => toggleItem(item)}
              className={[
                "group relative flex min-h-32 min-w-0 flex-col items-center justify-center gap-1.5 rounded-[1.25rem] p-3 text-center",
                "transition-[background-color,border-color,transform,box-shadow] duration-[var(--pro-duration-fast)] ease-pro motion-safe:active:scale-[0.97]",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pro-focus",
                isSelected
                  ? "border-2 border-pro-primary bg-pro-surface-2 text-pro-text shadow-pro-1"
                  : "border-2 border-transparent bg-pro-surface text-pro-text hover:border-pro-control-border hover:bg-pro-elevated hover:shadow-pro-1",
              ].join(" ")}
            >
              {isSelected && (
                <span
                  aria-hidden="true"
                  className="absolute end-1.5 top-1.5 inline-flex h-6 min-w-6 items-center justify-center gap-0.5 rounded-pill bg-pro-primary px-1.5 text-xs font-bold text-pro-on-primary tabular-nums"
                >
                  <Check size={12} strokeWidth={3} />
                  {num(order)}
                </span>
              )}
              <span
                className="grid size-14 place-items-center rounded-full bg-pro-elevated text-[2rem] shadow-pro-1 transition-transform duration-[var(--pro-duration-normal)] ease-pro motion-safe:group-hover:scale-105"
                aria-hidden="true"
              >
                {pictureBoard ? renderPictureIcon?.(item) ?? <Icon size={22} /> : item.emoji}
              </span>
              {pictureBoard ? <span data-aac="tile-label">{tileLabels}</span> : tileLabels}
            </button>
          );
        })}
        {pictureBoard && orderedItems.length > 6 && <button data-aac="more" type="button" aria-expanded={!showMore} onClick={() => setExpandedCategory(showMore ? activeCategory : null)}>{showMore ? (bn ? `আরও ${(orderedItems.length - 6).toLocaleString("bn-BD-u-nu-beng")}টি দেখান` : `Show ${orderedItems.length - 6} more`) : (bn ? "কম দেখান" : "Show fewer")}</button>}
      </div>
      <p id={`${composerId}-phrase-help`} className="sr-only" lang={language}>
        {language === "bn" ? "বাক্যে যোগ করতে বাছুন। আবার বাছলে বাক্য থেকে বাদ যাবে।" : "Select to add this phrase. Select it again to remove it from the sentence."}
      </p>

      {!sentenceFirst && sentenceEditor}

      {/* Screen Reader Live Region */}

      <span className="inline-flex flex-wrap items-center gap-2"><InlineLiveRegion message={announcement} className="text-sm text-pro-muted" />{undoStack.length > 0 && announcement && <button type="button" onClick={handleUndo} className={link}><Undo2 size={16} aria-hidden="true" />{bn ? "ফিরিয়ে আনুন" : "Undo"}</button>}</span>
    </section>
  );
}
