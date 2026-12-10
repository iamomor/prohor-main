// Pure rules for the Shusthota outdoor card. Dependency-free so Node tests can load it.

/** Display thresholds on "feels like" °C. A product choice, not a clinical one: needs clinician review. */
export const WARM_FROM_C = 35;
export const VERY_HOT_FROM_C = 41;

export type HeatLevel = "usual" | "hot" | "very_hot";
export type AirLevel = "good" | "moderate" | "sensitive" | "unhealthy" | "very_unhealthy" | "hazardous";

export type Weather = { temperatureC: number; feelsLikeC: number; maxFeelsLikeC: number; observedAt: string };
export type Air = { usAqi: number; pm25: number; observedAt: string };

export function heatLevel(weather: Pick<Weather, "feelsLikeC" | "maxFeelsLikeC">): HeatLevel {
  const peak = Math.max(weather.feelsLikeC, weather.maxFeelsLikeC);
  if (peak >= VERY_HOT_FROM_C) return "very_hot";
  return peak >= WARM_FROM_C ? "hot" : "usual";
}

/** US AQI category boundaries. */
export const airLevels: readonly { level: AirLevel; upTo: number }[] = [
  { level: "good", upTo: 50 },
  { level: "moderate", upTo: 100 },
  { level: "sensitive", upTo: 150 },
  { level: "unhealthy", upTo: 200 },
  { level: "very_unhealthy", upTo: 300 },
  { level: "hazardous", upTo: Infinity },
];

export function airLevel(usAqi: number): AirLevel {
  return airLevels.find(item => usAqi <= item.upTo)!.level;
}

const num = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
// Open-Meteo returns local wall-clock time without an offset; we always request Asia/Dhaka.
const dhakaTime = (value: unknown) =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? `${value}:00+06:00` : null;

/** Returns null rather than guessing when the provider omits a value. */
export function readWeather(body: unknown): Weather | null {
  const data = body as { current?: Record<string, unknown>; daily?: Record<string, unknown> } | null;
  const temperatureC = data?.current?.temperature_2m;
  const feelsLikeC = data?.current?.apparent_temperature;
  const maxFeelsLikeC = (data?.daily?.apparent_temperature_max as unknown[] | undefined)?.[0];
  const observedAt = dhakaTime(data?.current?.time);
  if (!num(temperatureC) || !num(feelsLikeC) || !num(maxFeelsLikeC) || !observedAt) return null;
  return { temperatureC, feelsLikeC, maxFeelsLikeC, observedAt };
}

export function readAir(body: unknown): Air | null {
  const current = (body as { current?: Record<string, unknown> } | null)?.current;
  const usAqi = current?.us_aqi;
  const pm25 = current?.pm2_5;
  const observedAt = dhakaTime(current?.time);
  if (!num(usAqi) || !num(pm25) || usAqi < 0 || pm25 < 0 || !observedAt) return null;
  return { usAqi, pm25, observedAt };
}
