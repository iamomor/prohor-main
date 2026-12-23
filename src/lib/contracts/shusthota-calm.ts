import { z } from "zod";
import { idSchema, languageSchema } from "./common";

export const calmPreferences = ["quiet_reading", "audio", "gentle_rest", "short_moment", "visual_captions"] as const;
export type CalmPreference = typeof calmPreferences[number];

export const calmMatchReasons = {
  quiet_reading: "reading_available",
  audio: "recorded_audio_available",
  gentle_rest: "rest_category",
  short_moment: "short_format",
  visual_captions: "transcript_available",
} as const satisfies Record<CalmPreference, string>;
const reasonSchema = z.enum(calmMatchReasons);

export const calmSearchRequest = z.strictObject({
  language: languageSchema,
  preference: z.enum(calmPreferences),
  category: z.enum(["breathing", "gentle_rest", "mindful_calm", "body_awareness"]).optional(),
  demo: z.literal(true).optional(),
  purpose: z.literal("finder").optional(),
});

export const calmSearchResponse = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.enum(["model", "demo"]), resourceId: idSchema, reason: reasonSchema }),
  z.strictObject({ mode: z.enum(["off", "no_match", "unavailable", "invalid", "forbidden", "busy"]),
    // Distinct, truthful cause: her consent is off, the server AI switch is
    // off, or the request was refused for another reason. Never conflated.
    reason: z.enum(["consent_off", "forbidden", "unavailable", "flag_off", "key_missing", "model_invalid"]).optional() }),
]);

const selection = z.strictObject({ resourceId: z.union([idSchema, z.literal("no_match")]) });

export function parseCalmSelection(text: string, ids: readonly string[]) {
  try {
    const value = selection.safeParse(JSON.parse(text));
    if (!value.success) return { mode: "unavailable" } as const;
    const { resourceId } = value.data;
    if (resourceId === "no_match") return { mode: "no_match" } as const;
    return ids.includes(resourceId) ? { mode: "model", resourceId } as const : { mode: "unavailable" } as const;
  } catch {
    return { mode: "unavailable" } as const;
  }
}
