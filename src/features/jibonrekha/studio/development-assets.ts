/** Every developmental picture Jibonrekha can show. One entry per illustration form.
 * Nothing here is a scan, a model of a real baby or a measured value. */
export type DevelopmentAsset = {
  id: string;
  weeks: readonly [number, number];
  format: "inline-svg" | "webp" | "avif" | "glb";
  path: string;
  poster: string | null;
  source: string;
  license: string;
  attribution: string | null;
  clinicalReview: "not-reviewed" | "reviewed";
  description: { en: string; bn: string };
  fallback: string;
};

export const developmentAssets: readonly DevelopmentAsset[] = [
  {
    id: "early-cells", weeks: [1, 4], format: "inline-svg", path: "src/features/jibonrekha/BabyGrowthVisual.tsx", poster: null,
    source: "Original PROHOR illustration, drawn in code for this project", license: "Project-owned", attribution: null, clinicalReview: "not-reviewed",
    description: { en: "A soft glowing circle with a small dot: the very start of pregnancy. No baby shape is shown.", bn: "নরম আলোর বৃত্তে একটি ছোট বিন্দু: গর্ভের একেবারে শুরু। শিশুর কোনো আকৃতি দেখানো হয় না।" },
    fallback: "Text description only",
  },
  {
    id: "embryo", weeks: [5, 9], format: "inline-svg", path: "src/features/jibonrekha/BabyGrowthVisual.tsx", poster: null,
    source: "Original PROHOR illustration, drawn in code for this project", license: "Project-owned", attribution: null, clinicalReview: "not-reviewed",
    description: { en: "A small curved shape in a soft sac: an early stage, simplified.", bn: "নরম থলের মধ্যে ছোট বাঁকা আকৃতি: শুরুর দিকের সময়, সরলভাবে আঁকা।" },
    fallback: "Text description only",
  },
  {
    id: "fetus", weeks: [10, 41], format: "inline-svg", path: "src/features/jibonrekha/BabyGrowthVisual.tsx", poster: null,
    source: "Original PROHOR illustration, drawn in code for this project", license: "Project-owned", attribution: null, clinicalReview: "not-reviewed",
    description: { en: "A curled baby shape that is drawn larger in later weeks. Proportions are artistic, not measured.", bn: "গুটিয়ে থাকা শিশুর আকৃতি, পরের সপ্তাহে বড় করে আঁকা। অনুপাত শিল্পভিত্তিক, মাপা নয়।" },
    fallback: "Text description only",
  },
];

/** No reviewed 3D models exist in the project yet, so no interactive 3D view is offered. */
export const reviewed3dModels: readonly DevelopmentAsset[] = developmentAssets.filter(asset => asset.format === "glb" && asset.clinicalReview === "reviewed");

export function assetForWeek(week: number) {
  return developmentAssets.find(asset => week >= asset.weeks[0] && week <= asset.weeks[1]) ?? developmentAssets[developmentAssets.length - 1];
}
