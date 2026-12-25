"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { AppDialog } from "@/components/ui/AppDialog";
import { AssistiveDeviceHelp } from "@/features/adapt/components/AssistiveDeviceHelp";
import { useLanguage } from "@/i18n/use-language";
import type { ExtractedReportField } from "./types";

const button = "min-h-11 rounded-control border border-pro-control-border bg-pro-elevated px-3";
const canvasPixelLimit = 4_000_000;
// Zoom is a percentage of fit-width (100% fills the viewer width). Steps are
// 25 percentage points, capped at 400% of fit; 25% is the floor so a tall
// page can still be shown whole with Fit page.
const minZoom = 25;
const maxZoom = 400;
const zoomStep = 25;

const langOf = (text: string) => /[\u0980-\u09ff]/u.test(text) ? "bn" : "en";

/** A field counts as missing/uncertain when any part a reader needs to check
 * it against the original is absent or the reading itself is unsure. */
export function fieldNeedsAttention(field: ExtractedReportField) {
  return !field.value.trim() || !field.unit.trim() || !field.referenceRange?.trim()
    || (field.parsingReliability !== undefined && field.parsingReliability !== "recognized")
    || (field.valueCandidates?.length ?? 0) > 1;
}

/**
 * Extracted values as plain text: name, value, unit, printed range and review
 * state together. Missing parts are named as missing — a unit or range is
 * never inferred here, and nothing is saved from this view.
 */
export function ReportValuesText({ fields, language: languageOverride }: {
  fields: readonly ExtractedReportField[];
  language?: "bn" | "en";
}) {
  const { t: translate } = useLanguage();
  const t = (copy: { en: string; bn: string }) => languageOverride ? copy[languageOverride] : translate(copy);
  return (
    <section className="min-w-0 break-words" aria-label={t({ en: "Report values as text", bn: "রিপোর্টের মান লেখা হিসেবে" })}>
      <p className="mb-3 text-sm text-pro-muted">{t({
        en: "Extracted values are uncertain until you check them against the original. Nothing is saved from this view.",
        bn: "মূল রিপোর্টের সঙ্গে মিলিয়ে না দেখা পর্যন্ত আহরিত মান অনিশ্চিত। এই দৃশ্য থেকে কিছু সংরক্ষণ করা হয় না।",
      })}</p>
      {fields.length === 0 ? <p>{t({ en: "No extracted values are available to read. Check the original report itself.", bn: "পড়ার মতো কোনো আহরিত মান নেই। মূল রিপোর্টটিই দেখে নিন।" })}</p> : <dl className="grid gap-3">
        {fields.map(field => <div className="rounded-field border border-pro-border p-3" key={field.id}>
          <dt className="font-semibold" lang={langOf(field.label)}>{field.label}</dt>
          <dd>
            <p>
              {field.value.trim() ? <span lang="en">{field.value}</span> : t({ en: "Value missing or unreadable — check the original", bn: "মান পাওয়া যায়নি বা পড়া যায়নি — মূল রিপোর্ট দেখুন" })}
              {" "}
              {field.unit.trim() ? <span lang="en">{field.unit}</span> : t({ en: "Unit missing — not inferred", bn: "একক পাওয়া যায়নি — অনুমান করা হয়নি" })}
            </p>
            {field.rawValue && field.rawValue !== field.value && <p>{t({ en: "Original extraction", bn: "প্রথমে পড়া মান" })} · <span lang="en">{field.rawValue}{field.originalUnit ?? field.unit ? ` ${field.originalUnit ?? field.unit}` : ""}</span></p>}
            {(field.valueCandidates?.length ?? 0) > 1 && <p>{t({ en: "Uncertain reading — other possible values", bn: "অনিশ্চিত পাঠ — অন্য সম্ভাব্য মান" })} · <span lang="en">{field.valueCandidates!.join(", ")}</span></p>}
            {field.parsingReliability !== undefined && field.parsingReliability !== "recognized" && <p>{t({ en: "Uncertain reading — check against the original before saving", bn: "অনিশ্চিত পাঠ — সংরক্ষণের আগে মূল রিপোর্টের সঙ্গে মিলিয়ে নিন" })}</p>}
            {field.referenceRange?.trim()
              ? <p>{t({ en: "Printed range", bn: "ছাপা সীমা" })} · <span lang="en">{field.referenceRange}</span></p>
              : <p>{t({ en: "Printed range missing — not inferred", bn: "ছাপা সীমা পাওয়া যায়নি — অনুমান করা হয়নি" })}</p>}
            {field.sourceText?.trim() && <p>{t({ en: "Printed line", bn: "ছাপা লাইন" })} · <span lang={langOf(field.sourceText)}>{field.sourceText}</span></p>}
            {field.sourceLocation?.page && <p>{t({ en: "Source page", bn: "মূল রিপোর্টের পাতা" })} · {field.sourceLocation.page}</p>}
            <p>{field.reviewStatus === "verified" ? t({ en: "Checked by you", bn: "আপনি যাচাই করেছেন" }) : field.reviewStatus === "rejected" ? t({ en: "Excluded", bn: "বাদ দেওয়া হয়েছে" }) : t({ en: "Needs review — not confirmed by you yet", bn: "যাচাই করা বাকি — আপনি এখনো নিশ্চিত করেননি" })}</p>
          </dd>
        </div>)}
      </dl>}
    </section>
  );
}

export function ReportSourceViewer({ url, source, fields = [], initialPage = 1, opener: openerKind = "enlarge" }: {
  url: string;
  source: File;
  fields?: readonly ExtractedReportField[];
  initialPage?: number;
  /** "read-text" opens the same viewer text-first instead of a second Enlarge. */
  opener?: "enlarge" | "read-text";
}) {
  const { t, language } = useLanguage();
  const title = useId();
  const [opener, setOpener] = useState<HTMLButtonElement | null>(null);
  const [zoom, setZoom] = useState(100);
  const [pageNumber, setPageNumber] = useState<number | null>(null);
  const [textOnly, setTextOnly] = useState(false);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);
  const [pageText, setPageText] = useState<{ page: number; text: string } | null>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [pan, setPan] = useState({ left: 0, top: 0 });
  const [pageSize, setPageSize] = useState({ width: 0, height: 0 });
  const [imageAspect, setImageAspect] = useState(0);
  const viewport = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scroll = useRef({ left: 0, top: 0 });
  const isPdf = source.type === "application/pdf" || /\.pdf$/i.test(source.name);
  const open = opener !== null;

  useEffect(() => {
    if (!open || !isPdf || !url) return;
    let active = true;
    let task: PDFDocumentLoadingTask | undefined;
    void (async () => {
      const { getDocument, GlobalWorkerOptions, version } = await import("pdfjs-dist");
      if (!active) return;
      GlobalWorkerOptions.workerSrc = `/ocr/pdf.worker-${version}.mjs`;
      task = getDocument({ url, useWasm: false, maxImageSize: 16_000_000, canvasMaxAreaInBytes: 64_000_000 });
      const document = await task.promise;
      if (active) setPdf(document);
    })().catch(() => { if (active) setError(true); });
      return () => {
      active = false;
      void task?.destroy().catch(() => {});
    };
  }, [open, isPdf, url]);

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!open || !element) return;
    const measure = () => {
      setViewportWidth(element.clientWidth);
      setViewportHeight(element.clientHeight);
    };
    measure();
    element.scrollLeft = scroll.current.left;
    element.scrollTop = scroll.current.top;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [open, textOnly]);

  const currentPage = Math.min(Math.max(1, pageNumber ?? initialPage), pdf?.numPages ?? 1);
  const totalPages = isPdf ? pdf?.numPages : 1;

  // Fit page: the largest zoom (never above fit-width) at which the whole
  // page height also fits the viewer. Unknown until the page size is known.
  const aspect = isPdf
    ? (pageSize.width ? pageSize.height / pageSize.width : 0)
    : imageAspect;
  const fitPageZoom = aspect && viewportWidth && viewportHeight
    ? Math.max(1, Math.min(100, Math.floor(100 * viewportHeight / (aspect * viewportWidth))))
    : null;

  useEffect(() => {
    if (!open || !pdf) return;
    let active = true;
    void pdf.getPage(currentPage).then(page => page.getTextContent()).then(content => {
      if (!active) return;
      const text = content.items.map(item => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join("").trim();
      setPageText({ page: currentPage, text });
    }).catch(() => { if (active) setPageText({ page: currentPage, text: "" }); });
    return () => { active = false; };
  }, [open, pdf, currentPage, textOnly]);

  useEffect(() => {
    const target = canvas.current;
    if (!open || !pdf || !target || !viewportWidth || textOnly) return;
    let active = true;
    let render: RenderTask | undefined;
    void (async () => {
      const page = await pdf.getPage(currentPage);
      if (!active) return;
      const base = page.getViewport({ scale: 1 });
      const view = page.getViewport({ scale: viewportWidth * zoom / 100 / base.width });
      setPageSize(previous => previous.width === view.width && previous.height === view.height
        ? previous : { width: view.width, height: view.height });
      const element = viewport.current;
      if (!element) return;
      const left = Math.min(pan.left, Math.max(0, view.width - element.clientWidth));
      const top = Math.min(pan.top, Math.max(0, view.height - element.clientHeight));
      const width = Math.min(element.clientWidth, view.width);
      const height = Math.min(element.clientHeight, view.height);
      if (!width || !height) return;
      const density = Math.min(devicePixelRatio, 2, Math.sqrt(canvasPixelLimit / (width * height)),
        4096 / Math.max(width, height));
      target.width = Math.ceil(width * density);
      target.height = Math.ceil(height * density);
      Object.assign(target.style, {
        width: width + "px", height: height + "px", left: left + "px", top: top + "px",
      });
      render = page.render({ canvas: target, viewport: view,
        transform: [density, 0, 0, density, -left * density, -top * density] });
      await render.promise;
      if (active) {
        setReady(true);
        const element = viewport.current;
        if (element) {
          element.scrollLeft = scroll.current.left;
          element.scrollTop = scroll.current.top;
        }
      }
    })().catch(() => { if (active) setError(true); });
    return () => {
      active = false;
      render?.cancel();
    };
  }, [open, pdf, currentPage, textOnly, viewportWidth, viewportHeight, zoom, pan]);

  function close() {
    // Page, zoom and text mode stay as left; the draft outside is untouched.
    setOpener(null);
    setPdf(null);
    setError(false);
    setReady(false);
    setPageText(null);
  }

  function resize(next: number, reset = false) {
    // Fit page may sit below the step floor on a very tall page; allow it.
    const clamped = Math.max(Math.min(minZoom, fitPageZoom ?? minZoom), Math.min(maxZoom, next));
    const element = viewport.current;
    scroll.current = !element || reset ? { left: 0, top: 0 } : {
      left: element.scrollLeft * clamped / zoom,
      top: element.scrollTop * clamped / zoom,
    };
    if (reset) setPan({ left: 0, top: 0 });
    setZoom(clamped);
    requestAnimationFrame(() => {
      if (!viewport.current) return;
      viewport.current.scrollLeft = scroll.current.left;
      viewport.current.scrollTop = scroll.current.top;
    });
  }

  function changePage(next: number) {
    scroll.current = { left: 0, top: 0 };
    setReady(false);
    setError(false);
    setPan({ left: 0, top: 0 });
    setPageNumber(next);
  }

  const reportText = (
    <div className="grid min-w-0 gap-3">
      {isPdf && <section className="rounded-field border border-pro-border p-3" aria-label={t({ en: "Text from this page", bn: "এই পাতার লেখা" })}>
        <h3 className="font-semibold">{t({ en: "Text from this page", bn: "এই পাতার লেখা" })}</h3>
        {pageText?.page === currentPage && pageText.text ? <div className="whitespace-pre-wrap">{pageText.text.split("\n").map((line, index) =>
          <p key={index} lang={langOf(line)}>{line.trim()}</p>)}</div> :
          <p role="status">{error || pageText?.page === currentPage ? t({ en: "No readable text from this PDF page.", bn: "PDF-এর এই পাতায় পড়ার মতো লেখা পাওয়া যায়নি।" }) : t({ en: "Reading the text on this page…", bn: "এই পাতার লেখা পড়া হচ্ছে…" })}</p>}
      </section>}
      <ReportValuesText fields={fields} />
    </div>
  );

  const zoomLabel = `${new Intl.NumberFormat(language).format(zoom)}%`
    + (zoom === 100 ? ` · ${t({ en: "Fit width", bn: "প্রস্থ অনুযায়ী" })}`
      : fitPageZoom !== null && zoom === fitPageZoom ? ` · ${t({ en: "Fit page", bn: "পুরো পৃষ্ঠা" })}` : "");

  return (
    <>
      <button type="button" className={button} disabled={!url} aria-haspopup="dialog" onClick={event => {
        if (openerKind === "read-text") setTextOnly(true);
        setOpener(event.currentTarget);
      }}>{openerKind === "read-text"
        ? t({ en: "Read as text", bn: "লেখা হিসেবে পড়ুন" })
        : t({ en: "Enlarge report", bn: "রিপোর্ট বড় করে দেখুন" })}</button>
      {open && <AppDialog open onClose={close} returnFocusTo={opener} labelledBy={title} className="!w-[min(98vw,70rem)] !max-w-none [scrollbar-gutter:stable]">
        <div lang={language} className="grid min-w-0 gap-3 p-3 sm:p-5">
          <header className="flex flex-wrap items-start justify-between gap-2">
            <h2 id={title} className="text-xl font-semibold">{t({ en: "Report source", bn: "মূল রিপোর্ট" })}</h2>
            <button type="button" className={button} onClick={close}>{t({ en: "Close viewer", bn: "রিপোর্টের দৃশ্য বন্ধ করুন" })}</button>
          </header>
          <AssistiveDeviceHelp />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={button} aria-pressed={textOnly} onClick={() => {
              const region = viewport.current;
              if (region) scroll.current = { left: region.scrollLeft, top: region.scrollTop };
              setTextOnly(!textOnly);
            }}>{textOnly ? t({ en: "Show source image", bn: "মূল ছবি দেখুন" }) : t({ en: "Read as text", bn: "লেখা হিসেবে পড়ুন" })}</button>
            <a className="inline-flex min-h-11 items-center underline" href={url} download={source.name}>{t({ en: "Download original", bn: "মূল ফাইল ডাউনলোড করুন" })}</a>
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t({ en: "Report pages", bn: "রিপোর্টের পাতা" })}>
            <button type="button" className={button} disabled={!totalPages || currentPage <= 1} onClick={() => changePage(currentPage - 1)}>{t({ en: "Previous page", bn: "আগের পাতা" })}</button>
            <output aria-label={t({ en: "Page", bn: "পাতা" })}>{currentPage} / {totalPages ?? "…"}</output>
            <button type="button" className={button} disabled={!totalPages || currentPage >= totalPages} onClick={() => changePage(currentPage + 1)}>{t({ en: "Next page", bn: "পরের পাতা" })}</button>
          </div>
          {/* Narrow screens stack source above its text; the text is never
              hidden behind the Read-as-text toggle. Wide screens sit them
              side by side as before. */}
          <div className={textOnly ? "min-w-0" : "grid min-w-0 items-start gap-4 lg:grid-cols-2"}>
            <div className={textOnly ? "hidden" : "grid min-w-0 gap-3"}>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t({ en: "Report magnification", bn: "রিপোর্টের আকার" })}>
              <button type="button" className={button} disabled={zoom <= minZoom} aria-label={t({ en: "Zoom out", bn: "ছোট করুন" })} onClick={() => resize(zoom - zoomStep)}>−</button>
              <output aria-label={t({ en: "Zoom", bn: "জুম" })}>{zoomLabel}</output>
              <button type="button" className={button} disabled={zoom >= maxZoom} aria-label={t({ en: "Zoom in", bn: "বড় করুন" })} onClick={() => resize(zoom + zoomStep)}>+</button>
              <button type="button" className={button} aria-pressed={fitPageZoom !== null && zoom === fitPageZoom} disabled={fitPageZoom === null || zoom === fitPageZoom} onClick={() => fitPageZoom !== null && resize(fitPageZoom, true)}>{t({ en: "Fit page", bn: "পুরো পৃষ্ঠা" })}</button>
              <button type="button" className={button} aria-pressed={zoom === 100} disabled={zoom === 100} onClick={() => resize(100)}>{t({ en: "Fit width", bn: "প্রস্থ অনুযায়ী" })}</button>
              <button type="button" className={button} onClick={() => resize(100, true)}>{t({ en: "Reset", bn: "আগের অবস্থায়" })}</button>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t({ en: "Pan report", bn: "রিপোর্ট সরান" })}>
              {[
                { en: "Pan left", bn: "বামে সরান", arrow: "←", left: -1, top: 0 },
                { en: "Pan right", bn: "ডানে সরান", arrow: "→", left: 1, top: 0 },
                { en: "Pan up", bn: "উপরে সরান", arrow: "↑", left: 0, top: -1 },
                { en: "Pan down", bn: "নিচে সরান", arrow: "↓", left: 0, top: 1 },
              ].map(direction => <button key={direction.en} type="button" className={button} aria-label={t(direction)} onClick={() => viewport.current?.scrollBy(direction.left * 120, direction.top * 120)}>{direction.arrow}</button>)}
            </div>
            <div className="h-[50dvh] min-w-0 overflow-auto rounded-field border border-pro-control-border [scrollbar-gutter:stable]" ref={viewport} tabIndex={0} role="region" aria-label={t({ en: "Scrollable report source", bn: "স্ক্রল করা যায় এমন মূল রিপোর্ট" })} onScroll={event => {
              scroll.current = { left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop };
              setPan(scroll.current);
            }}>
              <div className="relative" style={isPdf ? { width: pageSize.width, height: pageSize.height } : { width: `${zoom}%` }}>
                {isPdf ? <canvas ref={canvas} className="absolute block" aria-hidden="true" /> : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="block h-auto w-full" src={url} alt={t({ en: "Uploaded report photo", bn: "আপলোড করা রিপোর্টের ছবি" })} onError={() => setError(true)} onLoad={event => setImageAspect(event.currentTarget.naturalHeight / event.currentTarget.naturalWidth)} />
                )}
              </div>
            </div>
            <p role="status">{error ? t({ en: "Preview could not load. Read the values as text or download the original.", bn: "প্রিভিউ খোলা যায়নি। মানগুলো লেখা হিসেবে পড়ুন বা মূল ফাইল ডাউনলোড করুন।" }) : isPdf && !ready ? t({ en: "Loading report page…", bn: "রিপোর্টের পাতা খোলা হচ্ছে…" }) : ""}</p>

            </div>
            <div className="min-w-0">{reportText}</div>
          </div>
        </div>
      </AppDialog>}
    </>
  );
}
