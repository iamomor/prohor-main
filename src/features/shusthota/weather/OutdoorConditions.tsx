"use client";

import { AppButton } from "@/components/ui/AppButton";
import { useLanguage } from "@/i18n/use-language";
import { outdoorResponseSchema, type OutdoorResponse } from "@/lib/contracts/outdoor";
import { Droplets, SunMedium, ThermometerSun, Wind } from "lucide-react";
import { useCallback, useEffect, useId, useState, useSyncExternalStore } from "react";
import { fieldClass, SectionHeader } from "../ShusthotaUi";
import { districtCentres, districtNames, isDistrictName, type DistrictName } from "./districts";
import { airLevel, airLevels, heatLevel, type AirLevel, type HeatLevel } from "./outdoor";

// The district choice stays on this device; it is not health data and is never saved to her account.
const KEY = "prohor.shusthota.district";
const CHANGED = "prohor-district-change";
let chosen: DistrictName | null = null; // keeps the choice working when storage is blocked

function readDistrict(): DistrictName {
  if (chosen) return chosen;
  try {
    const stored = window.localStorage.getItem(KEY);
    if (isDistrictName(stored)) return stored;
  } catch { /* storage unavailable */ }
  return "Dhaka";
}
function saveDistrict(next: DistrictName) {
  chosen = next;
  try { window.localStorage.setItem(KEY, next); } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(CHANGED));
}
function subscribe(callback: () => void) {
  window.addEventListener(CHANGED, callback);
  return () => window.removeEventListener(CHANGED, callback);
}

const copy = {
  title: { en: "Outside today", bn: "আজ বাইরে" },
  lead: {
    en: "Heat and air for your district. Only the district centre is used, never your location.",
    bn: "আপনার জেলার গরম ও বাতাস। শুধু জেলার কেন্দ্র ব্যবহার করা হয়, আপনার অবস্থান কখনো নয়।",
  },
  district: { en: "District", bn: "জেলা" },
  feels: { en: "Feels like now", bn: "এখন অনুভূত হচ্ছে" },
  now: { en: "Air temperature", bn: "বাতাসের তাপমাত্রা" },
  peak: { en: "Today's highest feels-like", bn: "আজকের সর্বোচ্চ অনুভূত" },
  air: { en: "Air quality (US AQI)", bn: "বাতাসের মান (US AQI)" },
  noWeather: { en: "Temperature is unavailable right now.", bn: "এখন তাপমাত্রা পাওয়া যাচ্ছে না।" },
  noAir: { en: "Air quality is unavailable right now.", bn: "এখন বাতাসের মান পাওয়া যাচ্ছে না।" },
  loading: { en: "Checking conditions…", bn: "অবস্থা দেখা হচ্ছে…" },
  failed: { en: "Outdoor conditions could not be loaded.", bn: "বাইরের অবস্থা আনা যায়নি।" },
  retry: { en: "Try again", bn: "আবার চেষ্টা করুন" },
  note: {
    en: "These are model estimates for the district, not a reading where you are. This is not medical advice.",
    bn: "এগুলো জেলার জন্য মডেলের অনুমান, আপনার জায়গার মাপা মান নয়। এটি চিকিৎসা-পরামর্শ নয়।",
  },
  updated: { en: "Model time", bn: "মডেলের সময়" },
} as const;

// Pointers to the water note only, no health advice. Clinician-reviewed guidance can replace these.
const heatPrompt: Record<Exclude<HeatLevel, "usual">, { en: string; bn: string }> = {
  hot: {
    en: "It is a hot day in your district. Your water note is just below, if you want it.",
    bn: "আজ আপনার জেলায় গরম পড়েছে। চাইলে ঠিক নিচেই আপনার পানির নোট আছে।",
  },
  very_hot: {
    en: "It is a very hot day in your district. Your water note is just below, if you want it.",
    bn: "আজ আপনার জেলায় খুব গরম পড়েছে। চাইলে ঠিক নিচেই আপনার পানির নোট আছে।",
  },
};

const airName: Record<AirLevel, { en: string; bn: string }> = {
  good: { en: "Good", bn: "ভালো" },
  moderate: { en: "Moderate", bn: "মাঝারি" },
  sensitive: { en: "Unhealthy for sensitive groups", bn: "সংবেদনশীলদের জন্য অস্বাস্থ্যকর" },
  unhealthy: { en: "Unhealthy", bn: "অস্বাস্থ্যকর" },
  very_unhealthy: { en: "Very unhealthy", bn: "খুব অস্বাস্থ্যকর" },
  hazardous: { en: "Hazardous", bn: "বিপজ্জনক" },
};

type State = { key: string; data: OutdoorResponse | null };

export function OutdoorConditions() {
  const { language, t } = useLanguage();
  const id = useId();
  const district = useSyncExternalStore(subscribe, readDistrict, () => null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<State | null>(null);
  const key = `${district}:${attempt}`;
  const loading = !district || result?.key !== key;
  const data = loading ? null : result.data;

  useEffect(() => {
    if (!district) return;
    const controller = new AbortController();
    void fetch(`/api/outdoor-conditions?district=${encodeURIComponent(district)}`, { signal: controller.signal, credentials: "omit" })
      .then(async response => (response.ok ? outdoorResponseSchema.parse(await response.json()) : null))
      .catch(() => null)
      .then(next => { if (!controller.signal.aborted) setResult({ key: `${district}:${attempt}`, data: next }); });
    return () => controller.abort();
  }, [district, attempt]);

  const number = useCallback(
    (value: number) => Math.round(value).toLocaleString(language === "bn" ? "bn-BD" : "en-BD"),
    [language],
  );
  const heat = data?.weather ? heatLevel(data.weather) : "usual";
  const level = data?.air ? airLevel(data.air.usAqi) : null;
  const observed = data?.weather?.observedAt ?? data?.air?.observedAt;
  const names = [...districtNames].sort((a, b) =>
    language === "bn" ? districtCentres[a].bn.localeCompare(districtCentres[b].bn, "bn") : a.localeCompare(b));

  return (
    <section
      lang={language}
      aria-labelledby={`${id}-title`}
      className="grid gap-5 rounded-hero border border-pro-border bg-pro-surface p-5 sm:p-7"
    >
      <SectionHeader
        id={`${id}-title`}
        title={t(copy.title)}
        lead={t(copy.lead)}
        Icon={SunMedium}
        badge={
          <label className="grid gap-1 sm:w-56">
            <span className="font-medium">{t(copy.district)}</span>
            <select
              className={fieldClass}
              value={district ?? "Dhaka"}
              onChange={event => { if (isDistrictName(event.target.value)) saveDistrict(event.target.value); }}
            >
              {names.map(name => (
                <option key={name} value={name}>{language === "bn" ? districtCentres[name].bn : name}</option>
              ))}
            </select>
          </label>
        }
      />

      {loading ? (
        <p role="status" className="pro-muted min-h-40">{t(copy.loading)}</p>
      ) : !data ? (
        <div className="grid justify-items-start gap-3">
          <p role="alert" className="text-pro-danger">{t(copy.failed)}</p>
          <AppButton variant="secondary" onClick={() => setAttempt(value => value + 1)}>{t(copy.retry)}</AppButton>
        </div>
      ) : (
        <div aria-live="polite" className="grid gap-4">
          {heat !== "usual" && (
            <p className="flex items-start gap-3 rounded-control border-2 border-pro-warning bg-pro-warning-soft p-4 font-semibold leading-relaxed">
              <Droplets size={22} aria-hidden="true" className="mt-0.5 shrink-0 text-pro-warning" />
              {t(heatPrompt[heat])}
            </p>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="grid content-start gap-3 rounded-card border border-pro-border bg-pro-elevated p-4 sm:p-5">
              {data.weather ? (
                <>
                  <p className="flex items-center gap-2 font-medium">
                    <ThermometerSun size={18} aria-hidden="true" className="text-pro-primary" />
                    {t(copy.feels)}
                  </p>
                  <p className="pro-display mt-0! text-5xl tabular-nums">{number(data.weather.feelsLikeC)}°C</p>
                  <dl className="grid gap-1">
                    <div className="flex flex-wrap justify-between gap-x-4">
                      <dt className="pro-muted">{t(copy.now)}</dt>
                      <dd className="tabular-nums">{number(data.weather.temperatureC)}°C</dd>
                    </div>
                    <div className="flex flex-wrap justify-between gap-x-4">
                      <dt className="pro-muted">{t(copy.peak)}</dt>
                      <dd className="tabular-nums">{number(data.weather.maxFeelsLikeC)}°C</dd>
                    </div>
                  </dl>
                </>
              ) : (
                <p className="pro-muted">{t(copy.noWeather)}</p>
              )}
            </div>
            <div className="grid content-start gap-3 rounded-card border border-pro-border bg-pro-elevated p-4 sm:p-5">
              {data.air && level ? (
                <>
                  <p className="flex items-center gap-2 font-medium">
                    <Wind size={18} aria-hidden="true" className="text-pro-primary" />
                    {t(copy.air)}
                  </p>
                  <p className="mt-0! flex flex-wrap items-baseline gap-x-3">
                    <span className="pro-display mt-0! text-5xl tabular-nums">{number(data.air.usAqi)}</span>
                    <strong className="text-lg">{t(airName[level])}</strong>
                  </p>
                  {/* Position on the scale; the category is always written above, so colour is not needed. */}
                  <div aria-hidden="true" className="grid grid-cols-6 gap-1">
                    {airLevels.map(item => (
                      <span
                        key={item.level}
                        className={`h-3 rounded-pill border border-pro-control-border ${item.level === level ? "bg-pro-primary" : "bg-pro-bg"}`}
                      />
                    ))}
                  </div>
                  <p className="pro-muted text-sm">PM2.5: {number(data.air.pm25)} µg/m³</p>
                </>
              ) : (
                <p className="pro-muted">{t(copy.noAir)}</p>
              )}
            </div>
          </div>
        </div>
      )}

      <footer className="grid gap-1 border-t border-pro-border pt-3 text-sm">
        <p className="pro-muted">{t(copy.note)}</p>
        <p className="pro-muted">
          {observed && (
            <>
              {t(copy.updated)}:{" "}
              <time dateTime={observed}>
                {new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-BD", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" }).format(new Date(observed))}
              </time>
              {". "}
            </>
          )}
          <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather data by Open-Meteo.com</a>
          {" (CC BY 4.0). "}
          <a className="underline" href="https://atmosphere.copernicus.eu/" target="_blank" rel="noreferrer">CAMS, Copernicus</a>
        </p>
      </footer>
    </section>
  );
}
