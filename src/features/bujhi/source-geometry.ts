export type SourceSpan = { text: string; x: number; y: number; width: number; height: number; order: number };
export type PageGeometry = { width: number; height: number; coordinateSystem: "pdf-bottom-left"; rotation: number; spans: SourceSpan[]; structure: "uncertain"; rows: SourceSpan[][] };

/** Retains source spans; proximity is only a candidate row, never a medical association. */
export function groupSourceRows(spans: SourceSpan[]): SourceSpan[][] {
  const rows: SourceSpan[][] = [];
  for (const span of [...spans].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows.find(items => Math.abs(items[0].y - span.y) <= Math.max(2, Math.min(items[0].height, span.height) / 3));
    if (row) row.push(span); else rows.push([span]);
  }
  return rows.map(row => row.sort((a, b) => a.x - b.x));
}
