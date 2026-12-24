import {pdfValueBox} from "./source-preview-layout";
import { reportObservations } from "./report-contract";
import { parseOcrText } from "./ocr-parser";
import { recognizeReportImage } from "./ocr-service";
import { fileSha256 } from "./sha256";
import { inspectPhoto, preparePhoto } from "./image-preprocess";
import type { ExtractedReport } from "./types";
import { groupSourceRows, type PageGeometry } from "./source-geometry";

export const DOCUMENT_LIMITS = { pages: 12, bytes: 25 * 1024 * 1024, totalBytes: 50 * 1024 * 1024, edge: 1800 };
export type DocumentPage = {
  geometry?: PageGeometry;
  renderTransform?:number[];
  id: string; original: File; image: File; originalPage: number; fingerprint: string;
  text: string; turns: number; crop: boolean; method?: "embedded-text" | "image-reader";
  status: "ready" | "reading" | "complete" | "failed"; report?: ExtractedReport;
};
function cancelled(signal: AbortSignal) { signal.throwIfAborted(); }
export async function importDocument(files: File[], signal: AbortSignal): Promise<DocumentPage[]> {
  if (files.reduce((n, f) => n + f.size, 0) > DOCUMENT_LIMITS.totalBytes) throw new Error("Document exceeds 50 MB.");
  const pages: DocumentPage[] = [];
  for (const file of files) {
    cancelled(signal);
    if (file.size > DOCUMENT_LIMITS.bytes) throw new Error("Choose files smaller than 25 MB.");
    const fingerprint = await fileSha256(file);
    const prefix = new TextDecoder().decode(await file.slice(0, 5).arrayBuffer());
    if (prefix === "%PDF-") {
      const pdf = await import("pdfjs-dist");
      pdf.GlobalWorkerOptions.workerSrc = "/pdf/pdf.worker.min.mjs";
      const task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, useSystemFonts: true, disableFontFace: true, stopAtErrors: true });
      task.onPassword = () => { void task.destroy(); };
      const abort = () => { void task.destroy(); };
      signal.addEventListener("abort", abort, { once: true });
      try {
        const doc = await task.promise;
        if (pages.length + doc.numPages > DOCUMENT_LIMITS.pages) throw new Error("Choose at most 12 pages.");
        for (let n = 1; n <= doc.numPages; n++) {
          cancelled(signal);
          const page = await doc.getPage(n);
          const base = page.getViewport({ scale: 1 });
          if (!Number.isFinite(base.width + base.height) || base.width <= 0 || base.height <= 0) throw new Error("Unsupported page dimensions.");
          const viewport = page.getViewport({ scale: Math.min(2, DOCUMENT_LIMITS.edge / Math.max(base.width, base.height)) });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
          try {
            await page.render({ canvas, viewport }).promise;
            cancelled(signal);
            const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error("Page preview failed.")), "image/png"));
            const content = await page.getTextContent();
            const spans = content.items.flatMap((item, order) => "str" in item ? [{ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height, order }] : []);
            const geometry: PageGeometry = { width: page.view[2] - page.view[0], height: page.view[3] - page.view[1], coordinateSystem: "pdf-bottom-left", rotation: page.rotate, spans, rows: groupSourceRows(spans), structure: "uncertain" };
            const text = content.items.map(item => "str" in item ? item.str + (item.hasEOL ? "\n" : "  ") : "").join("");
            pages.push({ id: crypto.randomUUID(), geometry, renderTransform:[...viewport.transform], original: file, image: new File([blob], `page-${n}.png`, { type: "image/png" }), originalPage: n, fingerprint: `${fingerprint}:${n}`, text, turns: 0, crop: false, status: "ready" });
          } finally { canvas.width = 0; canvas.height = 0; page.cleanup(); }
        }
      } finally { signal.removeEventListener("abort", abort); await task.destroy(); }
    } else {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Choose PNG, JPEG, WebP or PDF files.");
      await inspectPhoto(file);
      cancelled(signal);
      pages.push({ id: crypto.randomUUID(), original: file, image: file, originalPage: 1, fingerprint, text: "", turns: 0, crop: false, status: "ready" });
    }
    if (pages.length > DOCUMENT_LIMITS.pages) throw new Error("Choose at most 12 pages.");
  }
  return pages;
}

export async function readDocumentPage(page: DocumentPage, signal: AbortSignal): Promise<DocumentPage> {
  cancelled(signal);
  let embedded = page.text.replace(/\s/g, "").length >= 30 && !page.crop;
  const image = page.turns || page.crop ? await preparePhoto(page.image, { turns: page.turns, crop: page.crop }) : page.image;
  let report = embedded ? parseOcrText(page.text, page.id, undefined, undefined, page.geometry?.rotation === 0 ? page.geometry.spans : undefined) : await recognizeReportImage(image, () => undefined, signal, page.original);
  if(embedded&&!reportObservations(report).some(field=>field.value.trim())){
    const fallback=await recognizeReportImage(image,()=>undefined,signal,page.original);
    if(reportObservations(fallback).some(field=>field.value.trim())){report={...fallback,ocrAttempts:[...(fallback.ocrAttempts??[]),{mode:"embedded-text-unstructured",text:page.text,confidence:0}]};embedded=false;}
  }
  cancelled(signal);
  return { ...page, report: { ...report, fields: reportObservations(report).map(field => ({ ...field, extractionMethod:embedded?"embedded-text":"ocr", reportId:report.id,id: `${page.id}-${field.id}`, sourcePageId: page.id, sourceLocation: embedded&&field.valueSource&&page.renderTransform?{page:page.originalPage,line:field.sourceLocation?.line,box:pdfValueBox(field.valueSource,page.renderTransform),description:"Value position on the original rendered PDF page."}:{...field.sourceLocation,page:page.originalPage,description:field.sourceLocation?.box?"Value position on the original page.":"Compare with original page; exact highlighting unavailable."} })) }, method: embedded ? "embedded-text" : "image-reader", status: "complete" };
}
