/**
 * Dependency-free visit-plan PDF download.
 *
 * Why not window.print(): printing cloned the whole plan DOM into the page
 * and called window.print() synchronously, then removed the clone in a
 * finally block. On the live site that hung / produced no file at all
 * (BLOCKERS L22-L24), and a print dialog is not a downloadable PDF.
 *
 * Why not a PDF library: package.json has no PDF generator (pdfjs-dist is a
 * reader for Bujhi uploads). Adding one (jspdf/pdf-lib + a Bangla font to
 * embed, since the standard PDF fonts have no Bangla glyphs) would be a
 * heavy dependency + lockfile change for one button.
 *
 * Instead the already-computed plain-text plan summary is drawn with the
 * browser's own text shaping (so Bangla renders correctly with the fonts
 * the page already uses) onto A4-sized canvases, and each page is embedded
 * as a JPEG image XObject in a minimal PDF 1.4 file assembled here. The
 * work is bounded (fixed page size, capped line count), touches no live
 * DOM, and cannot hang on print layout. Trade-off: PDF text is an image,
 * not selectable/searchable.
 */

const PAGE_WIDTH_PT = 595; // A4
const PAGE_HEIGHT_PT = 842;
const SCALE = 2; // canvas pixels per point, for legible text
const MARGIN_PT = 48;
const TITLE_SIZE_PT = 20;
const BODY_SIZE_PT = 12.5;
const LINE_HEIGHT_PT = 19;
const ENTRY_GAP_PT = 7;
const MAX_LINES = 400;

type PageImage = { jpeg: Uint8Array; widthPx: number; heightPx: number };

function wrapLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidthPx: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const lines: string[] = [];
  let current = "";
  const pushLongWord = (word: string) => {
    // A single word wider than the page (e.g. a long phone/URL string):
    // split it by character so it can never overflow or loop forever.
    let chunk = "";
    for (const char of word) {
      if (chunk && ctx.measureText(chunk + char).width > maxWidthPx) {
        lines.push(chunk);
        chunk = char;
      } else {
        chunk += char;
      }
    }
    current = chunk;
  };
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidthPx) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = "";
      if (ctx.measureText(word).width > maxWidthPx) pushLongWord(word);
      else current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

async function renderPages(
  title: string,
  entries: string[],
): Promise<PageImage[]> {
  const widthPx = PAGE_WIDTH_PT * SCALE;
  const heightPx = PAGE_HEIGHT_PT * SCALE;
  const marginPx = MARGIN_PT * SCALE;
  const maxWidthPx = widthPx - marginPx * 2;
  const font = (sizePt: number, weight: number) =>
    `${weight} ${sizePt * SCALE}px system-ui, "Noto Sans Bengali", "Hind Siliguri", sans-serif`;

  // Measure/wrap first on a scratch context so pagination is exact.
  const scratch = document.createElement("canvas").getContext("2d");
  if (!scratch) throw new Error("canvas unavailable");
  scratch.font = font(BODY_SIZE_PT, 400);
  const wrapped = entries
    .slice(0, MAX_LINES)
    .map((entry) => wrapLine(scratch, entry, maxWidthPx));

  const pages: PageImage[] = [];
  let entryIndex = 0;
  let lineIndex = 0;
  let firstPage = true;
  // Bounded loop: every iteration either consumes a line or starts a page
  // that then consumes lines, and total lines are capped above.
  while (firstPage || entryIndex < wrapped.length) {
    const canvas = document.createElement("canvas");
    canvas.width = widthPx;
    canvas.height = heightPx;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas unavailable");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, widthPx, heightPx);
    ctx.fillStyle = "#111111";
    ctx.textBaseline = "top";
    let y = marginPx;
    if (firstPage) {
      ctx.font = font(TITLE_SIZE_PT, 700);
      ctx.fillText(title, marginPx, y, maxWidthPx);
      y += (TITLE_SIZE_PT + 14) * SCALE;
    }
    ctx.font = font(BODY_SIZE_PT, 400);
    const bottomPx = heightPx - marginPx;
    while (entryIndex < wrapped.length) {
      const lines = wrapped[entryIndex];
      if (lineIndex >= lines.length) {
        entryIndex += 1;
        lineIndex = 0;
        y += ENTRY_GAP_PT * SCALE;
        continue;
      }
      if (y + LINE_HEIGHT_PT * SCALE > bottomPx) break;
      ctx.fillText(lines[lineIndex], marginPx, y, maxWidthPx);
      y += LINE_HEIGHT_PT * SCALE;
      lineIndex += 1;
    }
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.92),
    );
    if (!blob) throw new Error("pdf page render failed");
    pages.push({
      jpeg: new Uint8Array(await blob.arrayBuffer()),
      widthPx,
      heightPx,
    });
    firstPage = false;
    if (pages.length > 20) break; // unreachable given MAX_LINES; hard stop
  }
  return pages;
}

/** Assemble a minimal multi-page PDF with one full-page JPEG per page. */
export function buildPdf(pages: PageImage[]): Blob {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (data: Uint8Array | string) => {
    const bytes = typeof data === "string" ? encoder.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, body: () => void) => {
    offsets[id] = length;
    push(`${id} 0 obj\n`);
    body();
    push("\nendobj\n");
  };

  // Object layout: 1 = catalog, 2 = pages, then per page:
  // page object, content stream, image XObject.
  const pageObjectId = (index: number) => 3 + index * 3;
  push("%PDF-1.4\n");
  object(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  object(2, () =>
    push(
      `<< /Type /Pages /Kids [${pages
        .map((_, index) => `${pageObjectId(index)} 0 R`)
        .join(" ")}] /Count ${pages.length} >>`,
    ),
  );
  pages.forEach((page, index) => {
    const pageId = pageObjectId(index);
    const contentId = pageId + 1;
    const imageId = pageId + 2;
    object(pageId, () =>
      push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH_PT} ${PAGE_HEIGHT_PT}] ` +
          `/Resources << /XObject << /Im${index} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`,
      ),
    );
    const content = `q ${PAGE_WIDTH_PT} 0 0 ${PAGE_HEIGHT_PT} 0 0 cm /Im${index} Do Q`;
    object(contentId, () =>
      push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`),
    );
    object(imageId, () => {
      push(
        `<< /Type /XObject /Subtype /Image /Width ${page.widthPx} /Height ${page.heightPx} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
      );
      push(page.jpeg);
      push("\nendstream");
    });
  });

  const objectCount = 3 + pages.length * 3;
  const xrefStart = length;
  push(`xref\n0 ${objectCount}\n0000000000 65535 f \n`);
  for (let id = 1; id < objectCount; id += 1) {
    push(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  }
  push(
    `trailer\n<< /Size ${objectCount} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`,
  );
  return new Blob(chunks as unknown as BlobPart[], { type: "application/pdf" });
}

/**
 * Generate the plan PDF and trigger a normal browser download.
 * Resolves after the download has been handed to the browser; throws if
 * rendering failed so the caller can show its existing status line.
 */
export async function downloadPlanPdf({
  title,
  lines,
  filename,
}: {
  title: string;
  lines: string[];
  filename: string;
}): Promise<void> {
  const pages = await renderPages(title, lines);
  const blob = buildPdf(pages);
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    // Give the browser a tick to start the download before revoking.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
