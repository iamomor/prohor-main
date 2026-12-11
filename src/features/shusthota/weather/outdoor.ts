// Pure rules for the Shusthota outdoor card. Dependency-free so Node tests can load it.

export type Weather = { temperatureC: number; feelsLikeC: number; maxFeelsLikeC: number; observedAt: string };
export type Air = { usAqi: number; pm25: number; observedAt: string };

export const DISTRICT_TIME_ZONE = "Asia/Dhaka";
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const STALE_AFTER_MS = 2 * 60 * 60 * 1000;

export function isStale(observedAt: string, now: number) {
  return now - Date.parse(observedAt) >= STALE_AFTER_MS;
}

export function isTodayInDhaka(observedAt: string, now: number) {
  return observedAt.slice(0, 10) === new Date(now + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

const num = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
type ProviderBody = {
  utc_offset_seconds?: unknown;
  current?: Record<string, unknown>;
  current_units?: Record<string, unknown>;
  daily?: Record<string, unknown>;
  daily_units?: Record<string, unknown>;
};

// Open-Meteo returns local wall-clock time without an offset.
function dhakaTime(data: ProviderBody | null) {
  const value = data?.current?.time;
  if (data?.utc_offset_seconds !== DHAKA_OFFSET_MS / 1000 || typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;

  const wallClock = Date.parse(`${value}:00Z`);
  if (!Number.isFinite(wallClock) || new Date(wallClock).toISOString().slice(0, 16) !== value) return null;
  return `${value}:00+06:00`;
}

/** Returns null rather than guessing when the provider omits a value. */
export function readWeather(body: unknown): Weather | null {
  const data = body as ProviderBody | null;
  if (data?.current_units?.temperature_2m !== "°C" || data.current_units.apparent_temperature !== "°C" ||
    data.daily_units?.apparent_temperature_max !== "°C") return null;
  const temperatureC = data?.current?.temperature_2m;
  const feelsLikeC = data?.current?.apparent_temperature;
  const dailyMax = data.daily?.apparent_temperature_max;
  const dailyTime = data.daily?.time;
  const maxFeelsLikeC = Array.isArray(dailyMax) ? dailyMax[0] : null;
  const observedAt = dhakaTime(data);
  if (!num(temperatureC) || !num(feelsLikeC) || !num(maxFeelsLikeC) || !observedAt) return null;
  if (!Array.isArray(dailyTime) || dailyTime[0] !== observedAt.slice(0, 10)) return null;
  return { temperatureC, feelsLikeC, maxFeelsLikeC, observedAt };
}

export function readAir(body: unknown): Air | null {
  const data = body as ProviderBody | null;
  if (data?.current_units?.us_aqi !== "USAQI" || data.current_units.pm2_5 !== "μg/m³") return null;
  const current = data.current;
  const usAqi = current?.us_aqi;
  const pm25 = current?.pm2_5;
  const observedAt = dhakaTime(data);
  if (!num(usAqi) || !num(pm25) || usAqi < 0 || pm25 < 0 || !observedAt) return null;
  return { usAqi, pm25, observedAt };
}
