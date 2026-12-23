// Diary text helpers. Her writing is kept exactly as written: line breaks,
// blank lines and the spacing between Bangla and English words are part of
// the page, whether she types, dictates or pastes.

/** Normalize only the line-ending style; never touch breaks or spacing. */
export function normalizePastedText(pasted: string): string {
  return pasted.replace(/\r\n?/g, "\n");
}

/**
 * Insert pasted text at the selection, replacing any selected range.
 * Pasted line breaks (including blank lines) survive verbatim, so words on
 * neighbouring lines are never joined together. The result is capped at
 * `max` characters, matching the editor limit.
 */
export function insertPastedText(
  current: string,
  pasted: string,
  selectionStart: number | null,
  selectionEnd: number | null,
  max: number,
): { text: string; caret: number } {
  const insert = normalizePastedText(pasted);
  const start = selectionStart === null ? current.length : Math.min(Math.max(selectionStart, 0), current.length);
  const end = selectionEnd === null ? start : Math.min(Math.max(selectionEnd, start), current.length);
  const next = (current.slice(0, start) + insert + current.slice(end)).slice(0, max);
  return { text: next, caret: Math.min(start + insert.length, next.length) };
}
