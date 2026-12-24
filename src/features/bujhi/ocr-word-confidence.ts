// Provisional threshold from the synthetic CLI comparison in the Bujhi playbook.
export const VALUE_WORD_MIN_CONFIDENCE = 85;

type OcrWord = { text: string; confidence: number };
type OcrLine = { text: string; words: OcrWord[] };

export function valueTokenConfidence(lines: OcrLine[], snippet: string, value: string): number | null {
  const source = snippet.trim().split(/\r?\n/).at(-1)?.trim();
  const normalized = (text: string) => text.trim().replace(/[০-৯]/gu,d=>String(d.charCodeAt(0)-0x09e6)).replace(/\s+/g, " ");
  const matches = lines.filter((line) => source !== undefined && normalized(line.text) === normalized(source));
  if (!value || matches.length !== 1) return null;
  if (/\s/.test(value.trim())) {
    const target = normalized(value);
    const count = target.split(" ").length;
    const windows = matches[0].words.flatMap((_,index,words) => {
      const selection = words.slice(index,index+count);
      return normalized(selection.map(word=>word.text).join(" ")) === target ? [selection] : [];
    });
    if (windows.length !== 1 || windows[0].some(word=>!Number.isFinite(word.confidence))) return null;
    return Math.min(...windows[0].map(word=>word.confidence));
  }
  const words = matches[0].words.filter((word) => normalized(word.text.replace(/^[|:=]+|[|:=]+$/g, "")) === normalized(value));
  return words.length === 1 && Number.isFinite(words[0].confidence) ? words[0].confidence : null;
}
