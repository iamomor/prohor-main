"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { AppDialog } from "@/components/ui/AppDialog";
import { useLanguage } from "@/i18n/use-language";
import type { ExtractedReportField } from "./types";

const button = "min-h-11 rounded-control border border-pro-control-border bg-pro-elevated px-3";
const canvasPixelLimit = 4_000_000;

export function ReportSourceViewer({ url, source, fields = [], initialPage = 1 }: {
  url: string;
  source: File;
  fields?: readonly ExtractedReportField[];
  initialPage?: number;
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
    const measure = () => setViewportWidth(element.clientWidth);
    measure();
    element.scrollLeft = scroll.current.left;
    element.scrollTop = scroll.current.top;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [open, textOnly]);

  const currentPage = Math.min(Math.max(1, pageNumber ?? initialPage), pdf?.numPages ?? 1);

  useEffect(() => {
    if (!open || !pdf || !textOnly) return;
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
      const scale = Math.min(
        viewportWidth * zoom / 100 * Math.min(devicePixelRatio, 2) / base.width,
        Math.sqrt(canvasPixelLimit / (base.width * base.height)),
        4096 / Math.max(base.width, base.height),
      );
      const view = page.getViewport({ scale });
      target.width = Math.ceil(view.width);
      target.height = Math.ceil(view.height);
      render = page.render({ canvas: target, viewport: view });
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
  }, [open, pdf, currentPage, textOnly, viewportWidth, zoom]);

  function close() {
    setOpener(null);
    setPdf(null);
    setError(false);
    setReady(false);
    setPageText(null);
  }

  function resize(next: number, reset = false) {
    const element = viewport.current;
    scroll.current = !element || reset ? { left: 0, top: 0 } : {
      left: element.scrollLeft * next / zoom,
      top: element.scrollTop * next / zoom,
    };
    setZoom(next);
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
    setPageNumber(next);
  }

  return (
    <>
      <button type="button" className={button} disabled={!url} aria-haspopup="dialog" onClick={event => setOpener(event.currentTarget)}>{t({ en: "Enlarge report", bn: "রিপোর্ট বড় করে দেখুন" })}</button>
      {open && <AppDialog open onClose={close} returnFocusTo={opener} labelledBy={title} className="!w-[min(98vw,70rem)] !max-w-none [scrollbar-gutter:stable]">
        <div lang={language} className="grid min-w-0 gap-3 p-3 sm:p-5">
          <header className="flex flex-wrap items-start justify-between gap-2">
            <h2 id={title} className="text-xl font-semibold">{t({ en: "Report source", bn: "মূল রিপোর্ট" })}</h2>
            <button type="button" className={button} onClick={close}>{t({ en: "Close viewer", bn: "রিপোর্টের দৃশ্য বন্ধ করুন" })}</button>
          </header>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={button} onClick={() => {
              const region = viewport.current;
              if (region) scroll.current = { left: region.scrollLeft, top: region.scrollTop };
              setTextOnly(!textOnly);
            }}>{textOnly ? t({ en: "Show source image", bn: "মূল ছবি দেখুন" }) : t({ en: "Read as text", bn: "লেখা হিসেবে পড়ুন" })}</button>
            <a className="inline-flex min-h-11 items-center underline" href={url} download={source.name}>{t({ en: "Download original", bn: "মূল ফাইল ডাউনলোড করুন" })}</a>
          </div>
          {isPdf && pdf && <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t({ en: "Report pages", bn: "রিপোর্টের পাতা" })}>
            <button type="button" className={button} disabled={currentPage <= 1} onClick={() => changePage(currentPage - 1)}>{t({ en: "Previous page", bn: "আগের পাতা" })}</button>
            <output>{currentPage} / {pdf.numPages}</output>
            <button type="button" className={button} disabled={currentPage >= pdf.numPages} onClick={() => changePage(currentPage + 1)}>{t({ en: "Next page", bn: "পরের পাতা" })}</button>
          </div>}
          {textOnly ? <section className="min-w-0 break-words" aria-label={t({ en: "Report values as text", bn: "রিপোর্টের মান লেখা হিসেবে" })}>
            {isPdf && <section className="mb-3 rounded-field border border-pro-border p-3">
              <h3 className="font-semibold">{t({ en: "Text from this page", bn: "এই পাতার লেখা" })}</h3>
              {pageText?.page === currentPage && pageText.text ? <div className="whitespace-pre-wrap">{pageText.text.split("\n").map((line, index) =>
                <p key={index} lang={/[\u0980-\u09ff]/u.test(line) ? "bn" : "en"}>{line.trim()}</p>)}</div> :
                <p role="status">{error || pageText?.page === currentPage ? t({ en: "No readable text from this PDF page.", bn: "PDF-এর এই পাতায় পড়ার মতো লেখা পাওয়া যায়নি।" }) : t({ en: "Reading the text on this page…", bn: "এই পাতার লেখা পড়া হচ্ছে…" })}</p>}
            </section>}
            {fields.length === 0 ? <p>{t({ en: "No extracted values are available to read.", bn: "পড়ার মতো কোনো আহরিত মান নেই।" })}</p> : <dl className="grid gap-3">
              {fields.map(field => <div className="rounded-field border border-pro-border p-3" key={field.id}>
                <dt className="font-semibold" lang={/[\u0980-\u09ff]/u.test(field.label) ? "bn" : "en"}>{field.label}</dt>
                <dd>
                  <p>{field.value || t({ en: "Unreadable value", bn: "মান পড়া যায়নি" })} {field.unit ? <span lang="en">{field.unit}</span> : t({ en: "Unit unavailable", bn: "একক পাওয়া যায়নি" })}</p>
                  {field.rawValue && field.rawValue !== field.value && <p>{t({ en: "Original extraction", bn: "প্রথমে পড়া মান" })} · {field.rawValue} {field.originalUnit ?? field.unit}</p>}
                  {field.referenceRange && <p>{t({ en: "Printed range", bn: "ছাপা সীমা" })} · {field.referenceRange}</p>}
                  {field.sourceLocation?.page && <p>{t({ en: "Source page", bn: "মূল রিপোর্টের পাতা" })} · {field.sourceLocation.page}</p>}
                  <p>{field.reviewStatus === "verified" ? t({ en: "Checked by you", bn: "আপনি যাচাই করেছেন" }) : field.reviewStatus === "rejected" ? t({ en: "Excluded", bn: "বাদ দেওয়া হয়েছে" }) : t({ en: "Needs review", bn: "যাচাই করা বাকি" })}</p>
                </dd>
              </div>)}
            </dl>}
          </section> : <>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t({ en: "Report magnification", bn: "রিপোর্টের আকার" })}>
              <button type="button" className={button} disabled={zoom <= 100} aria-label={t({ en: "Zoom out", bn: "ছোট করুন" })} onClick={() => resize(zoom - 25)}>−</button>
              <output>{zoom === 100 ? t({ en: "100% · Fit width", bn: "১০০% · প্রস্থ অনুযায়ী" }) : `${new Intl.NumberFormat(language).format(zoom)}%`}</output>
              <button type="button" className={button} disabled={zoom >= 400} aria-label={t({ en: "Zoom in", bn: "বড় করুন" })} onClick={() => resize(zoom + 25)}>+</button>
              <button type="button" className={button} disabled={zoom === 100} onClick={() => resize(100)}>{t({ en: "Fit width", bn: "প্রস্থ অনুযায়ী" })}</button>
              <button type="button" className={button} onClick={() => resize(100, true)}>{t({ en: "Reset", bn: "আগের অবস্থায়" })}</button>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t({ en: "Pan report", bn: "রিপোর্ট সরান" })}>
              {[
                { en: "Left", bn: "বামে", arrow: "←", left: -1, top: 0 },
                { en: "Right", bn: "ডানে", arrow: "→", left: 1, top: 0 },
                { en: "Up", bn: "উপরে", arrow: "↑", left: 0, top: -1 },
                { en: "Down", bn: "নিচে", arrow: "↓", left: 0, top: 1 },
              ].map(direction => <button key={direction.en} type="button" className={button} aria-label={t(direction)} onClick={() => viewport.current?.scrollBy(direction.left * 120, direction.top * 120)}>{direction.arrow}</button>)}
            </div>
            <div className="max-h-[50dvh] min-w-0 overflow-auto rounded-field border border-pro-control-border [scrollbar-gutter:stable]" ref={viewport} tabIndex={0} role="region" aria-label={t({ en: "Scrollable report source", bn: "স্ক্রল করা যায় এমন মূল রিপোর্ট" })} onScroll={event => {
              scroll.current = { left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop };
            }}>
              <div style={{ width: `${zoom}%` }}>
                {isPdf ? <canvas ref={canvas} className="block h-auto w-full" aria-hidden="true" /> : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="block h-auto w-full" src={url} alt={t({ en: "Uploaded report photo", bn: "আপলোড করা রিপোর্টের ছবি" })} onError={() => setError(true)} />
                )}
              </div>
            </div>
            <p role="status">{error ? t({ en: "Preview could not load. Read the values as text or download the original.", bn: "প্রিভিউ খোলা যায়নি। মানগুলো লেখা হিসেবে পড়ুন বা মূল ফাইল ডাউনলোড করুন।" }) : isPdf && !ready ? t({ en: "Loading report page…", bn: "রিপোর্টের পাতা খোলা হচ্ছে…" }) : ""}</p>
          </>}
        </div>
      </AppDialog>}
    </>
  );
}
