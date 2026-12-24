/** Birth preparedness plan, kept on this device like Poth's and Shonket's existing "where I'll give birth" plan.
 * The preferred facility and transport stay in Shonket's First 24 Hours record (one source of truth);
 * this file holds the rest. Practical preparation only: it never says anything about clinical safety. */
/** Legacy device-global key. Never read or adopted again (it leaked across accounts on a shared
 * phone); deleted on first read/write so the old plan stops being shown to anyone. */
export const PLAN_KEY = "prohor-birth-plan-v1";
export const planKey = (accountId: string) => `${PLAN_KEY}:${accountId}`;
export const statuses = ["not_prepared", "planned", "partly_prepared", "completed", "not_applicable", "needs_review"] as const;
export type PlanStatus = (typeof statuses)[number];

export const planItems = ["alt_facility", "alt_transport", "companion", "contacts", "money", "documents", "questions", "notes"] as const;
export type PlanItemId = (typeof planItems)[number];
/** amount: whole taka the mother sets aside (money item only); null means not entered, never zero. */
export type PlanItem = { status: PlanStatus; text: string; updatedAt: string | null; amount: number | null };

export const bagItems = ["id_card", "health_card", "reports", "mother_clothes", "baby_clothes", "cloths_pads", "money", "phone_charger", "food_water"] as const;
export type BagItemId = (typeof bagItems)[number];

export type BirthPlan = { items: Record<PlanItemId, PlanItem>; bag: Partial<Record<BagItemId, boolean>> };

const blank = (): PlanItem => ({ status: "not_prepared", text: "", updatedAt: null, amount: null });
export const emptyPlan = (): BirthPlan => ({ items: Object.fromEntries(planItems.map(id => [id, blank()])) as Record<PlanItemId, PlanItem>, bag: {} });

/** Whole taka from 0 to 10,000,000; anything else is "not entered". Bangla digits are accepted. */
export function cleanAmount(v: unknown): number | null {
  const text = typeof v === "string" ? v.trim().replace(/[০-৯]/g, d => String("০১২৩৪৫৬৭৮৯".indexOf(d))) : null;
  const n = text ? Number(text) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 10_000_000 ? n : null;
}

/** Accepts only known keys, known statuses and bounded text, so stored data cannot break the page. */
export function sanitizePlan(raw: unknown): BirthPlan {
  const plan = emptyPlan();
  if (!raw || typeof raw !== "object") return plan;
  const r = raw as { items?: Record<string, unknown>; bag?: Record<string, unknown> };
  for (const id of planItems) {
    const item = r.items?.[id] as Partial<PlanItem> | undefined;
    if (!item || typeof item !== "object") continue;
    plan.items[id] = {
      status: statuses.includes(item.status as PlanStatus) ? item.status as PlanStatus : "not_prepared",
      text: typeof item.text === "string" ? item.text.slice(0, 600) : "",
      updatedAt: typeof item.updatedAt === "string" && !Number.isNaN(Date.parse(item.updatedAt)) ? item.updatedAt : null,
      amount: id === "money" ? cleanAmount(item.amount) : null,
    };
  }
  for (const id of bagItems) if (r.bag?.[id] === true) plan.bag[id] = true;
  return plan;
}

/** Practical progress: done or not applicable count as settled. Never a safety or outcome measure. */
export function progress(plan: BirthPlan, extraSettled: number, extraTotal: number) {
  const settled = planItems.filter(id => ["completed", "not_applicable"].includes(plan.items[id].status)).length;
  return { settled: settled + extraSettled, total: planItems.length + extraTotal };
}

/** Account-scoped on this device. Without an account id nothing is read (empty plan) and
 * writing fails closed, so a plan can never land in a shared, unscoped slot. */
export function readPlan(accountId?: string | null): BirthPlan {
  try {
    localStorage.removeItem(PLAN_KEY);
    if (!accountId) return emptyPlan();
    const raw = localStorage.getItem(planKey(accountId));
    return raw ? sanitizePlan(JSON.parse(raw)) : emptyPlan();
  } catch { return emptyPlan(); }
}
export function writePlan(plan: BirthPlan, accountId?: string | null) {
  localStorage.removeItem(PLAN_KEY);
  if (!accountId) throw new Error("birth plan needs an account id");
  localStorage.setItem(planKey(accountId), JSON.stringify(plan));
}
