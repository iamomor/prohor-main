// Bondhon family role preview. IMPORTANT: these roles are an idea/preview
// only — they are NOT implemented sharing grants. Connecting a supporter
// today happens in Account → Supporters (account ID + one-time invitation
// code, help areas, 7/14/30 days she chooses) and opens no records; sharing
// specific record fields with a provider happens separately in Bondhon.
// The copy below must never promise role-based sharing, replies, or
// durations that the product does not implement. No model touches this.
type Words = { en: string; bn: string };
export const roleIds = ["driver", "blood_donor", "night_helper", "health_worker"] as const;
export type RoleId = (typeof roleIds)[number];

const field = {
  "birth_plan.facility": { en: "where you plan to give birth", bn: "কোথায় প্রসব করবেন" },
  "birth_plan.transport": { en: "the transport plan", bn: "যাতায়াতের পরিকল্পনা" },
  "donor.self": { en: "that they are listed as a blood donor, with the group they told you", bn: "তাঁকে রক্তদাতা হিসেবে রাখা হয়েছে, তাঁর বলা গ্রুপসহ" },
  "shonket.family_card": { en: "the danger signs and 999 card", bn: "বিপদচিহ্ন ও ৯৯৯-এর কার্ড" },
  "first24h.watch": { en: "the First 24 Hours screen", bn: "প্রথম ২৪ ঘণ্টার পাতা" },
} as const satisfies Record<string, Words>;
export type RoleField = keyof typeof field;

export const roles: Record<RoleId, { name: Words; fields: readonly RoleField[]; canReply: boolean; defaultDays: number }> = {
  driver: { name: { en: "Driver", bn: "গাড়িচালক" }, fields: ["birth_plan.facility", "birth_plan.transport"], canReply: false, defaultDays: 60 },
  blood_donor: { name: { en: "Blood donor", bn: "রক্তদাতা" }, fields: ["birth_plan.facility", "donor.self"], canReply: false, defaultDays: 60 },
  night_helper: { name: { en: "Night helper", bn: "রাতের সহায়ক" }, fields: ["shonket.family_card", "first24h.watch"], canReply: true, defaultDays: 14 },
  health_worker: { name: { en: "Health worker", bn: "স্বাস্থ্যকর্মী" }, fields: [], canReply: true, defaultDays: 30 },
};

// Never part of any role, whatever the role.
export const neverShared: Words[] = [
  { en: "your diary", bn: "আপনার ডায়েরি" },
  { en: "your conversations with Barta", bn: "বার্তার সঙ্গে আপনার কথা" },
  { en: "your reports and records", bn: "আপনার রিপোর্ট ও নথি" },
  { en: "letters to your baby", bn: "বাবুর জন্য চিঠি" },
];

/** "Before you share", in plain words. */
export function describeRole(id: RoleId, lang: "bn" | "en") {
  const role = roles[id];
  const w = (x: Words) => x[lang];
  const sees = role.fields.map((f) => w(field[f]));
  const join = (items: string[]) => items.join(lang === "bn" ? ", " : ", ");
  return {
    name: w(role.name),
    sees: sees.length ? sees : [lang === "bn" ? "শুরুতে কিছুই না। আপনি নিজে নির্দিষ্ট তথ্য বাছবেন।" : "Nothing at first. You choose exact rows yourself."],
    never: neverShared.map(w),
    summary: lang === "bn"
      ? `এটি শুধু একটি ধারণা — প্রহর এই দায়িত্ব অনুযায়ী কিছু শেয়ার করে না। চাইলে ${w(role.name)}কে নিজে জানাতে পারেন: ${sees.length ? join(sees) : "আপনি যা বাছবেন শুধু তা"}। এই আগাম দেখা থেকে তিনি উত্তর দিতে পারবেন না, আর কোনো মেয়াদও চালু হয় না।`
      : `This is only an idea — PROHOR does not share anything by this role. If you wish, you can tell the ${w(role.name).toLowerCase()} yourself: ${sees.length ? join(sees) : "only what you choose"}. They cannot reply through this preview, and no access period starts.`,
  };
}
