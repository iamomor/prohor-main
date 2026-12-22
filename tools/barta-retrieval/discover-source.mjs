import { createHash } from "node:crypto";
import { appendFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const allowedHosts = new Set(["www.who.int", "www.nhs.uk", "www.unicef.org", "dghs.gov.bd", "dgfp.gov.bd"]);

export function validateSourceUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.port || !allowedHosts.has(url.hostname)) {
    throw new Error("Use a direct HTTPS URL from the approved publisher allowlist");
  }
  return url;
}

/** Discovery candidates stay pending until a human checks the exact passage. */
export function extractReviewCandidates(html, sourceUrl, topic) {
  const url = validateSourceUrl(sourceUrl);
  if (!/^[A-Za-z][A-Za-z0-9]{1,60}$/u.test(topic)) throw new Error("Use a dataset topic identifier");
  const clean = value => value.replace(/<[^>]*>/gu, " ").replace(/&nbsp;/gu, " ")
    .replace(/&amp;/gu, "&").replace(/&#39;|&apos;/gu, "'").replace(/&quot;/gu, '"')
    .replace(/\s+/gu, " ").trim();
  const body = html.replace(/<(script|style|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/giu, "");
  const title = clean(/<title\b[^>]*>([\s\S]*?)<\/title>/iu.exec(body)?.[1] ?? "");
  const blocks = [...body.matchAll(/<(p|li)\b[^>]*>([\s\S]*?)<\/\1>/giu)]
    .map(match => clean(match[2])).filter(text => text.length >= 60 && text.length <= 1200);
  return [...new Set(blocks)].slice(0, 40).map(text => ({
    id: createHash("sha256").update(url.href + "\n" + text).digest("hex"),
    sourceUrl: url.href, title, topic, text,
    reviewStatus: "pending", reviewedBy: null, reviewedAt: null,
    locator: "HTML passage; reviewer must verify location and applicability",
  }));
}

async function discover(url) {
  for (let redirect = 0; redirect < 4; redirect++) {
    const checked = validateSourceUrl(url);
    const response = await fetch(checked, { redirect: "manual", signal: AbortSignal.timeout(10000) });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new Error("Missing redirect target");
      url = new URL(location, checked).href;
      continue;
    }
    if (!response.ok || !response.headers.get("content-type")?.includes("text/html") || !response.body) {
      throw new Error("Source must return an HTML document");
    }
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 2_000_000) throw new Error("Source exceeds the review import limit");
        chunks.push(value);
      }
    } finally {
      await reader.cancel();
    }
    return { url, html: Buffer.concat(chunks).toString("utf8") };
  }
  throw new Error("Too many source redirects");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [url, topic, queue] = process.argv.slice(2);
  if (!url || !topic || !queue) throw new Error("Pass an approved source URL, dataset topic, and local pending JSONL queue");
  const source = await discover(url);
  const candidates = extractReviewCandidates(source.html, source.url, topic);
  if (!candidates.length) throw new Error("No reviewable source passages found");
  await appendFile(queue, candidates.map(candidate => JSON.stringify(candidate)).join("\n") + "\n", { mode: 0o600 });
  console.info("Queued " + candidates.length + " source passages for human review.");
}
