import { DEFAULT_PROHOR_PREFERENCES, themeIds } from "@/lib/access-preferences";

/**
 * Pre-paint bootstrap. Enum values and defaults are interpolated from the
 * shared preference module (never hand-copied), and
 * tests/unit/adapt-bootstrap-equivalence.test.mjs proves the bootstrap sanitizer matches the
 * runtime sanitizer for old, invalid and current records, so the two
 * cannot silently drift. No user text is interpolated.
 */
const validatorSource = `
  const themeIds = ${JSON.stringify(themeIds)};
  const defaults = ${JSON.stringify(DEFAULT_PROHOR_PREFERENCES)};
  const sanitizePreferences = (value) => {
    const v = value && typeof value === "object" ? value : {};
    const highContrast = typeof v._schemaVersion === "number" && v._schemaVersion >= 2
      ? (typeof v.highContrast === "boolean" ? v.highContrast : null)
      : (v.highContrast === true ? true : null);
    const layoutDensity = ["comfortable","compact","spacious"].includes(v.layoutDensity)
      ? v.layoutDensity
      : v.spaciousLayout === true ? "spacious" : "comfortable";
    return {
      theme: themeIds.includes(v.theme) ? v.theme : defaults.theme,
      highContrast,
      textScale: ["default","large","extra-large","huge"].includes(v.textScale) ? v.textScale : "default",
      layoutDensity,
      spaciousLayout: layoutDensity === "spacious",
      reducedMotion: v.reducedMotion === true,
      simplifiedContent: v.simplifiedContent === true,
      communication: v.communication === "aac" ? "aac" : "text",
      language: v.language === "en" ? "en" : "bn",
      focusedView: v.focusedView === true,
      readAloud: typeof v.readAloud === "boolean" ? v.readAloud : null,
      quietMode: v.quietMode === true,
      screenReaderSummaries: v.screenReaderSummaries === true,
      visualAlerts: v.visualAlerts === true,
      largeControls: v.largeControls === true,
      surfaces: v.surfaces === "solid" ? "solid" : "system",
      feedbackSeconds: v.feedbackSeconds === 10 || v.feedbackSeconds === 30 ? v.feedbackSeconds : 0,
      highlightControl: v.highlightControl === true,
      simplifiedLayout: v.simplifiedLayout === true,
    };
  };
`;

export const homepagePreferenceBootstrap = `(() => {
  try {
    const root = document.documentElement;
    if (root.dataset.prohorBootstrapped === "true") return;
    root.dataset.prohorBootstrapped = "true";
    ${validatorSource}
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem('prohor-access-preferences-v1') || 'null'); } catch {}
    const p = sanitizePreferences(raw);
    const hasSaved = raw && typeof raw === "object";

    root.dataset.theme = p.theme;
    const path = window.location.pathname;
    if (hasSaved && (raw.language === 'en' || raw.language === 'bn')) {
      try { document.cookie = 'prohor-language=' + raw.language + '; path=/; max-age=31536000; samesite=lax'; } catch {}
      root.lang = raw.language;
    } else {
      root.lang = path === '/' ? 'en' : 'bn';
    }

    if (p.highContrast === true) root.dataset.contrast = 'more';
    else if (p.highContrast === false) root.dataset.contrast = 'standard';
    else if (window.matchMedia?.('(prefers-contrast: more)').matches) root.dataset.contrast = 'more';
    else delete root.dataset.contrast;

    if (p.textScale !== 'default') root.dataset.textScale = p.textScale;
    else delete root.dataset.textScale;

    const hasCanonicalLayout = hasSaved &&
      ['comfortable','compact','spacious'].includes(raw.layoutDensity);
    root.dataset.layout = p.layoutDensity;

    if (p.reducedMotion || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      root.dataset.motion = 'reduce';
    } else delete root.dataset.motion;
    if (p.surfaces === 'solid' || window.matchMedia?.('(prefers-reduced-transparency: reduce)').matches) {
      root.dataset.surfaces = 'solid';
    } else delete root.dataset.surfaces;
    for (const key of ['screenReaderSummaries','visualAlerts','largeControls','simplifiedLayout','highlightControl']) {
      if (p[key]) root.dataset[key] = 'true'; else delete root.dataset[key];
    }
    if (p.quietMode) root.dataset.quiet = 'true'; else delete root.dataset.quiet;
    if (p.focusedView) root.dataset.focused = 'true'; else delete root.dataset.focused;

    try {
      const wallet = JSON.parse(localStorage.getItem('prohor-context-wallet-v1') || 'null');
      if (wallet && ['pregnant','after_birth','after_loss','baby_in_hospital'].includes(wallet.lifeStage)) root.dataset.lifeStage = wallet.lifeStage;
    } catch { /* invalid wallet data is ignored */ }

    const r = JSON.parse(localStorage.getItem('prohor-home-reading-v1') || 'null');
    if (r && typeof r === 'object') {
      if (['default','rubik','noto-serif','roboto-slab'].includes(r.font)) {
        root.dataset.font = r.font;
      }
      if (r.textSpacing === 'relaxed') root.dataset.textSpacing = 'relaxed';
      if (!hasCanonicalLayout && ['comfortable','compact','spacious'].includes(r.density)) {
        root.dataset.layout = r.density;
      }
    }
  } catch { /* Blocked storage must not prevent public access. */ }
})();`;
