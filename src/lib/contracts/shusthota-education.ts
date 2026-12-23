import { z } from "zod";
import { languageSchema } from "./common";
import { educationTopicIds } from "../../features/barta/education-topics";

// Finder focuses are fixed category ids chosen on-device from her words
// (the words themselves are never sent). "back_pain" is separate from
// "body_awareness" (body rest / tiredness) so back pain reaches the
// reviewed backache topic instead of a generic wellbeing pick, and a
// tired mother is not sent to backache information.
export const educationFocuses = ["food", "movement", "gentle_rest", "breathing", "body_awareness", "back_pain", "mindful_calm"] as const;
export type EducationFocus = typeof educationFocuses[number];

export const educationPurposes = ["finder", "stage"] as const;
export type EducationPurpose = typeof educationPurposes[number];

// purpose names which AI consent authorises the call: the calm finder
// fallback ("finder") or the food/movement stage pick ("stage"). New clients
// must send it, and the route then requires that exact consent — a mother who
// turned the finder off but left stage picks on (or the reverse) is honoured
// per feature. Optional only so older clients keep working; without it the
// route falls back to accepting either consent, exactly as before the split.
export const shusthotaEducationRequest = z.strictObject({ language: languageSchema, focus: z.enum(educationFocuses), purpose: z.enum(educationPurposes).optional() });
export const educationSelection = z.strictObject({ topic: z.enum([...educationTopicIds, "no_match"]) });
export const shusthotaEducationResponse = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("model"), topic: z.enum(educationTopicIds) }),
  z.strictObject({ mode: z.enum(["off", "no_match", "unavailable", "invalid", "forbidden", "busy"]),
    // Distinct, truthful cause: her consent is off, the server AI switch is
    // off, or the request was refused for another reason. Never conflated.
    reason: z.enum(["consent_off", "forbidden", "unavailable", "flag_off", "key_missing", "model_invalid"]).optional() }),
]);
