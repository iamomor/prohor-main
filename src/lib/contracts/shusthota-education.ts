import { z } from "zod";
import { languageSchema } from "./common";
import { educationTopicIds } from "../../features/barta/education-topics";

export const educationFocuses = ["food", "movement", "gentle_rest", "breathing", "body_awareness", "mindful_calm"] as const;
export type EducationFocus = typeof educationFocuses[number];

export const shusthotaEducationRequest = z.strictObject({ language: languageSchema, focus: z.enum(educationFocuses) });
export const educationSelection = z.strictObject({ topic: z.enum([...educationTopicIds, "no_match"]) });
export const shusthotaEducationResponse = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("model"), topic: z.enum(educationTopicIds) }),
  z.strictObject({ mode: z.enum(["off", "no_match", "unavailable", "invalid", "forbidden", "busy"]) }),
]);
