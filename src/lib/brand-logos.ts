import {
  DEFAULT_PROHOR_PREFERENCES,
  themeIds,
  type ProhorTheme,
} from "./access-preferences";

export type BrandLogoAsset = {
  theme: ProhorTheme;
  src: string;
  width: number;
  height: number;
};

const SVG_WIDTH = 1868;
const SVG_HEIGHT = 345;

export const BRAND_LOGO_MAP: Record<ProhorTheme, BrandLogoAsset> = {
  "quiet-garden": {
    theme: "quiet-garden",
    src: "/brand/PROHOR_Gold_Dot_quiet-garden.svg",
    width: SVG_WIDTH,
    height: SVG_HEIGHT,
  },
  "original-rose": {
    theme: "original-rose",
    src: "/brand/PROHOR_Gold_Dot_original-rose.svg",
    width: SVG_WIDTH,
    height: SVG_HEIGHT,
  },
  "morning-mist": {
    theme: "morning-mist",
    src: "/brand/PROHOR_Gold_Dot_morning-mist.svg",
    width: SVG_WIDTH,
    height: SVG_HEIGHT,
  },
};

export const BRAND_LOGOS: readonly BrandLogoAsset[] = themeIds.map(
  (theme) => BRAND_LOGO_MAP[theme],
);

export const DEFAULT_BRAND_LOGO: BrandLogoAsset =
  BRAND_LOGO_MAP[DEFAULT_PROHOR_PREFERENCES.theme];

/** Resolve a theme identifier to its brand lockup, falling back safely to the default theme. */
export function getBrandLogoForTheme(theme: unknown): BrandLogoAsset {
  if (typeof theme === "string" && Object.hasOwn(BRAND_LOGO_MAP, theme)) {
    return BRAND_LOGO_MAP[theme as ProhorTheme];
  }
  return DEFAULT_BRAND_LOGO;
}
