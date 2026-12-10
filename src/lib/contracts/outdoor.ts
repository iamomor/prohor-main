import { z } from "zod";
import { districtNames, type DistrictName } from "../../features/shusthota/weather/districts";

// Only a district name is accepted: coordinates and anything about the person are rejected.
export const outdoorQuerySchema = z.strictObject({
  district: z.enum(districtNames as [DistrictName, ...DistrictName[]]),
});

export const outdoorResponseSchema = z.strictObject({
  district: z.enum(districtNames as [DistrictName, ...DistrictName[]]),
  weather: z.strictObject({
    temperatureC: z.number(), feelsLikeC: z.number(), maxFeelsLikeC: z.number(), observedAt: z.string(),
  }).nullable(),
  air: z.strictObject({ usAqi: z.number().min(0), pm25: z.number().min(0), observedAt: z.string() }).nullable(),
});

export type OutdoorResponse = z.infer<typeof outdoorResponseSchema>;
