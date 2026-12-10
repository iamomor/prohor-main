import { jsonNoStore } from "@/lib/api-response";
import { outdoorQuerySchema } from "@/lib/contracts/outdoor";
import { districtCentres } from "@/features/shusthota/weather/districts";
import { readAir, readWeather } from "@/features/shusthota/weather/outdoor";

/** Open-Meteo free tier: non-commercial use only, CC BY 4.0. The URL carries a district centre, nothing else. */
async function fetchProvider(url: string): Promise<unknown> {
  try {
    // Cached 30 minutes per district, so at most 64 keys reach the provider however busy we are.
    const response = await fetch(url, { signal: AbortSignal.timeout(6000), next: { revalidate: 1800 } });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const query = outdoorQuerySchema.safeParse(Object.fromEntries(params));
  if (!query.success || params.getAll("district").length !== 1)
    return jsonNoStore({ message: "Choose a district from the list." }, 400);
  const { district } = query.data;
  const { lat, lon } = districtCentres[district];
  const place = `latitude=${lat}&longitude=${lon}&timezone=Asia%2FDhaka`;
  const [weatherBody, airBody] = await Promise.all([
    fetchProvider(`https://api.open-meteo.com/v1/forecast?${place}&current=temperature_2m,apparent_temperature&daily=apparent_temperature_max&forecast_days=1`),
    fetchProvider(`https://air-quality-api.open-meteo.com/v1/air-quality?${place}&current=us_aqi,pm2_5`),
  ]);
  const weather = readWeather(weatherBody);
  const air = readAir(airBody);
  if (!weather && !air) return jsonNoStore({ message: "Outdoor conditions are temporarily unavailable." }, 503);
  return jsonNoStore({ district, weather, air }, 200);
}
