import { z } from "zod";

// Context Wallet (Adapt V1): the only personal context any model call may receive.
// Her switches decide; everything is off by default except language. Never in the wallet:
// diary, Barta chat history, report images, location, phone number, name, mood entries.
export const lifeStages = ["pregnant", "after_birth", "after_loss", "baby_in_hospital"] as const;
export type LifeStage = (typeof lifeStages)[number];

export const walletItem = z.discriminatedUnion("key", [
  z.strictObject({ key: z.literal("pregnancy_week"), value: z.number().int().min(0).max(45) }),
  z.strictObject({ key: z.literal("life_stage"), value: z.enum(lifeStages) }),
  z.strictObject({ key: z.literal("preferred_language"), value: z.enum(["bn", "en"]) }),
]);
export type WalletItem = z.infer<typeof walletItem>;
export type WalletKey = WalletItem["key"];
export const walletKeys = ["preferred_language", "pregnancy_week", "life_stage"] as const satisfies readonly WalletKey[];

export const contextWallet = z.strictObject({
  items: z.array(walletItem).max(5),
  enabled: z.record(z.string(), z.boolean()),
});
