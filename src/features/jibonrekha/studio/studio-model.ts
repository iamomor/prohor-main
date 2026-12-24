/** Pure rules for the baby development explorer. No React, no browser objects: tested in tests/unit. */
export const WEEK_FIRST = 1;
export const WEEK_LAST = 41;

export type AssetLike = {
  id: string;
  weeks: readonly [number, number];
  format: "inline-svg" | "webp" | "avif" | "glb";
  clinicalReview: "not-reviewed" | "reviewed";
};

export const clampWeek = (week: number) => Number.isFinite(week) ? Math.min(Math.max(Math.floor(week), WEEK_FIRST), WEEK_LAST) : WEEK_FIRST;

/** The record's week stays the single source of truth; null "explored" means "showing my week". */
export function explore(currentWeek: number | null, target: number): number | null {
  const next = clampWeek(target);
  return currentWeek !== null && next === currentWeek ? null : next;
}

export function shownWeek(currentWeek: number | null, explored: number | null) {
  return explored ?? (currentWeek === null ? 12 : clampWeek(currentWeek));
}

/** The illustration for a week, or null when no asset covers it (the page then shows text only). */
export function assetFor<T extends AssetLike>(assets: readonly T[], week: number): T | null {
  return assets.find(asset => asset.format !== "glb" && week >= asset.weeks[0] && week <= asset.weeks[1]) ?? null;
}

/** A 3D model is offered only when it is reviewed and covers the week. */
export function modelFor<T extends AssetLike>(assets: readonly T[], week: number): T | null {
  return assets.find(asset => asset.format === "glb" && asset.clinicalReview === "reviewed" && week >= asset.weeks[0] && week <= asset.weeks[1]) ?? null;
}

export type Device = { webgl: boolean; saveData: boolean; lowMemory: boolean; online: boolean };
export type ViewerChoice =
  | { mode: "3d" }
  | { mode: "2d"; reason: "no-reviewed-model" | "no-webgl" | "save-data" | "low-memory" | "offline" }
  | { mode: "text"; reason: "missing-asset" };

/** 3D only with a reviewed model and a capable, online device that is not saving data; otherwise 2D, or text. */
export function chooseViewer<T extends AssetLike>(assets: readonly T[], week: number, device: Device): ViewerChoice {
  const model = modelFor(assets, week);
  const picture = assetFor(assets, week);
  if (model) {
    if (!device.webgl) return picture ? { mode: "2d", reason: "no-webgl" } : { mode: "text", reason: "missing-asset" };
    if (!device.online) return picture ? { mode: "2d", reason: "offline" } : { mode: "text", reason: "missing-asset" };
    if (device.saveData) return picture ? { mode: "2d", reason: "save-data" } : { mode: "text", reason: "missing-asset" };
    if (device.lowMemory) return picture ? { mode: "2d", reason: "low-memory" } : { mode: "text", reason: "missing-asset" };
    return { mode: "3d" };
  }
  return picture ? { mode: "2d", reason: "no-reviewed-model" } : { mode: "text", reason: "missing-asset" };
}

/** Which illustration form a week uses; earliest weeks never show a baby shape. */
export const illustrationForm = (week: number) => week < 5 ? "early" : week < 10 ? "embryo" : "fetus";
