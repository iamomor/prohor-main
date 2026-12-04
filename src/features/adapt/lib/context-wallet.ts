// Context Wallet storage on this device. Values she typed or chose; nothing is inferred.
// Life stage also sets the page mode (html[data-life-stage]) whether or not AI may use it.
import { lifeStages, walletItem, type LifeStage, type WalletItem, type WalletKey } from "@/lib/contracts/context-wallet";

export const WALLET_KEY = "prohor-context-wallet-v1";
const CHANGE = "prohor-context-wallet-change";

export type Wallet = {
  lifeStage: LifeStage | null;
  pregnancyWeek: number | null;
  enabled: Record<WalletKey, boolean>;
  /** Which module last used each item, and when. Keys and module names only, never values. */
  lastUsed: Partial<Record<WalletKey, { by: string; at: number }>>;
};
export const EMPTY_WALLET: Wallet = {
  lifeStage: null,
  pregnancyWeek: null,
  enabled: { preferred_language: true, pregnancy_week: false, life_stage: false },
  lastUsed: {},
};

export function sanitizeWallet(value: unknown): Wallet {
  const v = (typeof value === "object" && value !== null ? value : {}) as Partial<Wallet>;
  const week = typeof v.pregnancyWeek === "number" && Number.isInteger(v.pregnancyWeek) && v.pregnancyWeek >= 0 && v.pregnancyWeek <= 45 ? v.pregnancyWeek : null;
  const enabled = (v.enabled ?? {}) as Partial<Record<WalletKey, unknown>>;
  const lastUsed: Wallet["lastUsed"] = {};
  for (const [key, use] of Object.entries(v.lastUsed ?? {})) {
    if ((key === "preferred_language" || key === "pregnancy_week" || key === "life_stage") && use && typeof use.by === "string" && typeof use.at === "number") lastUsed[key] = { by: use.by.slice(0, 40), at: use.at };
  }
  return {
    lifeStage: lifeStages.includes(v.lifeStage as LifeStage) ? v.lifeStage as LifeStage : null,
    pregnancyWeek: week,
    enabled: {
      preferred_language: enabled.preferred_language !== false,
      pregnancy_week: enabled.pregnancy_week === true,
      life_stage: enabled.life_stage === true,
    },
    lastUsed,
  };
}

let cacheRaw: string | null | undefined;
let cache = EMPTY_WALLET;
export function readWallet(): Wallet {
  if (typeof window === "undefined") return EMPTY_WALLET;
  try {
    const raw = localStorage.getItem(WALLET_KEY);
    if (raw !== cacheRaw) { cacheRaw = raw; cache = sanitizeWallet(JSON.parse(raw ?? "null")); }
  } catch { cacheRaw = undefined; cache = EMPTY_WALLET; }
  return cache;
}

export function saveWallet(next: Wallet) {
  const clean = sanitizeWallet(next);
  try { localStorage.setItem(WALLET_KEY, JSON.stringify(clean)); } catch { /* private mode: this visit only */ cache = clean; }
  applyLifeStage(clean.lifeStage);
  window.dispatchEvent(new Event(CHANGE));
}

export function subscribeWallet(listener: () => void) {
  const onStorage = (event: StorageEvent) => { if (event.key === WALLET_KEY || event.key === null) { applyLifeStage(readWallet().lifeStage); listener(); } };
  window.addEventListener(CHANGE, listener);
  window.addEventListener("storage", onStorage);
  return () => { window.removeEventListener(CHANGE, listener); window.removeEventListener("storage", onStorage); };
}

export function applyLifeStage(stage: LifeStage | null) {
  if (typeof document === "undefined") return;
  if (stage) document.documentElement.dataset.lifeStage = stage;
  else delete document.documentElement.dataset.lifeStage;
}

/** The only context a model call may receive: switched-on items, validated by the contract. */
export function walletItemsForModel(wallet: Wallet, language: "bn" | "en"): WalletItem[] {
  const items: unknown[] = [];
  if (wallet.enabled.preferred_language) items.push({ key: "preferred_language", value: language });
  if (wallet.enabled.pregnancy_week && wallet.pregnancyWeek !== null) items.push({ key: "pregnancy_week", value: wallet.pregnancyWeek });
  if (wallet.enabled.life_stage && wallet.lifeStage) items.push({ key: "life_stage", value: wallet.lifeStage });
  return items.flatMap((item) => { const parsed = walletItem.safeParse(item); return parsed.success ? [parsed.data] : []; });
}

/** Record which items a module actually used (keys only), for the wallet's "last used by" column. */
export function noteWalletUse(keys: readonly WalletKey[], by: string, now = Date.now()) {
  if (!keys.length || typeof window === "undefined") return;
  const wallet = readWallet();
  const lastUsed = { ...wallet.lastUsed };
  for (const key of keys) lastUsed[key] = { by, at: now };
  saveWallet({ ...wallet, lastUsed });
}

/** Topics that would hurt in a chosen life stage; hidden, never asked about. */
export const hiddenTopicsFor = (stage: LifeStage | null): ReadonlySet<string> =>
  stage === "after_loss"
    ? new Set(["breastfeeding", "newborn", "breastfeedingPosition", "milkSupply", "feedingAtWork", "solidFood", "babyWater", "babySleep", "babyBath", "cordCare", "diaper", "babyPlay", "babyCrying", "babyHygiene", "fetalMovement", "birthPlan", "birthCompanion", "pregnancyBasics", "ultrasound", "pregnancyTest"])
    : stage === "baby_in_hospital"
      ? new Set(["breastfeeding", "breastfeedingPosition", "milkSupply", "feedingAtWork", "solidFood", "babyWater"])
      : new Set();
