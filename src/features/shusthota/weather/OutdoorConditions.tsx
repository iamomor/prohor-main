"use client";

import { AppButton } from "@/components/ui/AppButton";
import { useLanguage } from "@/i18n/use-language";
import { outdoorResponseSchema, type OutdoorResponse } from "@/lib/contracts/outdoor";
import { SunMedium, ThermometerSun, Wind } from "lucide-react";
import { useCallback, useEffect, useId, useState, useSyncExternalStore } from "react";
import { fieldClass, SectionHeader } from "../ShusthotaUi";
import { deviceKey, deviceOwnerId, ensureDeviceOwner, subscribeDeviceOwner } from "../device-prefs";
import { districtCentres, districtNames, isDistrictName, type DistrictName } from "./districts";
import { DISTRICT_TIME_ZONE, isStale, isTodayInDhaka } from "./outdoor";

// The district choice stays on this device; it is not health data and is never saved to her account.
// It is stored under a key namespaced to the signed-in user (see device-prefs),
// so the next user of a shared browser does not inherit it. Until the owner is
// verified nothing is read from or written to storage and the default shows.
const KEY = "prohor.shusthota.district";
const CHANGED = "prohor-district-change";
// In-memory choice, tagged with its owner; keeps the choice working when
// storage is blocked, without leaking it to a different signed-in user.
let chosen: { owner: string | null; district: DistrictName } | null = null;

export function readDistrict(): DistrictName {
  const owner = deviceOwnerId();
  if (chosen && chosen.owner === owner) return chosen.district;
  if (chosen && chosen.owner === null && owner) {
    // Picked before identity resolved, in this same session: adopt and persist.
    chosen = { owner, district: chosen.district };
    const key = deviceKey(KEY);
    try { if (key) window.localStorage.setItem(key, chosen.district); } catch { /* storage unavailable */ }
    return chosen.district;
  }
  const key = deviceKey(KEY);
  if (key) {
    try {
      const stored = window.localStorage.getItem(key);
      if (isDistrictName(stored)) return stored;
    } catch { /* storage unavailable */ }
  }
  return "Dhaka";
}
export function saveDistrict(next: DistrictName) {
  chosen = { owner: deviceOwnerId(), district: next };
  const key = deviceKey(KEY);
  if (key) {
    try { window.localStorage.setItem(key, next); } catch { /* storage unavailable */ }
  } else {
    // Persist once identity resolves, if this is still the current choice.
    void ensureDeviceOwner().then(owner => {
      const resolved = deviceKey(KEY);
      if (owner && resolved && chosen?.district === next && chosen.owner === null) {
        chosen = { owner, district: next };
        try { window.localStorage.setItem(resolved, next); } catch { /* storage unavailable */ }
      }
    });
  }
  window.dispatchEvent(new Event(CHANGED));
}
export function subscribeDistrict(callback: () => void) {
  void ensureDeviceOwner();
  window.addEventListener(CHANGED, callback);
  const unsubscribeOwner = subscribeDeviceOwner(callback);
  return () => { window.removeEventListener(CHANGED, callback); unsubscribeOwner(); };
}

const copy = {
  title: { en: "Outside today", bn: "আজ বাইরে" },
  lead: {
    en: "See modeled temperature and air quality for the district centre you select.",
    bn: "আপনার বেছে নেওয়া জেলার কেন্দ্রের তাপমাত্রা ও বাতাসের মানের মডেলভিত্তিক হিসাব দেখুন।",
  },
  district: { en: "District", bn: "জেলা" },
  feels: { en: "Feels-like temperature", bn: "অনুভূত তাপমাত্রা" },
  now: { en: "Air temperature", bn: "বাতাসের তাপমাত্রা" },
  peak: { en: "Today's highest feels-like", bn: "আজকের সর্বোচ্চ অনুভূত" },
  air: { en: "Air quality (US AQI)", bn: "বাতাসের মান (US AQI)" },
  noWeather: { en: "Temperature is unavailable right now.", bn: "এখন তাপমাত্রা পাওয়া যাচ্ছে না।" },
  noAir: { en: "Air quality is unavailable right now.", bn: "এখন বাতাসের মান পাওয়া যাচ্ছে না।" },
  loading: { en: "Checking conditions…", bn: "অবস্থা দেখা হচ্ছে…" },
  failed: { en: "Outdoor conditions could not be loaded.", bn: "বাইরের অবস্থা আনা যায়নি।" },
  loaded: { en: "Outdoor conditions loaded.", bn: "বাইরের অবস্থা দেখানো হয়েছে।" },
  refresh: { en: "Refresh conditions", bn: "বাইরের অবস্থা আবার দেখুন" },
  retry: { en: "Try again", bn: "আবার চেষ্টা করুন" },
  updated: { en: "Model time", bn: "মডেলের সময়" },
  dhakaTime: { en: "Bangladesh time", bn: "বাংলাদেশ সময়" },
  stale: { en: "Older estimate (2 hours or more)", bn: "পুরোনো অনুমান (২ ঘণ্টা বা তার বেশি)" },
  weatherSource: { en: "Weather and air quality data by Open-Meteo", bn: "আবহাওয়া ও বাতাসের তথ্য ওপেন-মেটিও থেকে" },
  airSource: { en: "Air quality model by CAMS, Copernicus", bn: "বাতাসের মানের মডেল ক্যামস, কোপার্নিকাস থেকে" },
  context: {
    en: "These are model estimates for the district centre, not a reading of your home or your health. PROHOR has no reviewed heat or air-quality advice yet, so it gives none here.",
    bn: "এগুলো জেলার কেন্দ্রের মডেলভিত্তিক অনুমান, আপনার বাড়ি বা স্বাস্থ্যের পরিমাপ নয়। গরম বা বাতাসের মান নিয়ে প্রহরের কাছে এখনও যাচাই করা পরামর্শ নেই, তাই এখানে কোনো পরামর্শ দেওয়া হচ্ছে না।",
  },
  hydration: { en: "Your water habit tracker", bn: "আপনার পানি পানের অভ্যাস" },
  safety: { en: "Warning signs and help (Shonket)", bn: "সতর্ক লক্ষণ ও সাহায্য (সংকেত)" },
  formatted: { en: "Values rounded for display.", bn: "দেখানোর জন্য মানগুলো পূর্ণ সংখ্যায় প্রকাশ করা হয়েছে।" },
} as const;

function ModelTime({ observedAt, now }: { observedAt: string; now: number }) {
  const { language, t } = useLanguage();
  const formatted = new Intl.DateTimeFormat(language === "bn" ? "bn-BD-u-nu-beng" : "en-BD", {
    dateStyle: "medium", timeStyle: "short", timeZone: DISTRICT_TIME_ZONE,
  }).format(new Date(observedAt));

  return (
    <p className="pro-muted text-sm">
      {t(copy.updated)}{" "}<time dateTime={observedAt}>{formatted}</time>{" "}({t(copy.dhakaTime)})
      {isStale(observedAt, now) && <strong className="block text-pro-text">{t(copy.stale)}</strong>}
    </p>
  );
}

type State = { key: string; data: OutdoorResponse | null };

export function OutdoorConditions() {
  const { language, t } = useLanguage();
  const id = useId();
  const district = useSyncExternalStore(subscribeDistrict, readDistrict, () => null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<State | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const key = `${district}:${attempt}`;
  const loading = !district || result?.key !== key;
  const data = loading ? null : result.data;

  useEffect(() => {
    if (!district) return;
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    void fetch(`/api/outdoor-conditions?district=${encodeURIComponent(district)}`, {
      signal: controller.signal,
      credentials: "omit",
    })
      .then(async response => {
        if (!response.ok) return null;
        const next = outdoorResponseSchema.parse(await response.json());
        return next.district === district ? next : null;
      })
      .catch(() => null)
      .then(next => {
        window.clearTimeout(timeout);
        if (!active) return;
        setNow(Date.now());
        setResult({ key: `${district}:${attempt}`, data: next });
      });
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [district, attempt]);

  useEffect(() => {
    if (!data) return;
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, [data]);

  const number = useCallback(
    (value: number) => Math.round(value).toLocaleString(language === "bn" ? "bn-BD-u-nu-beng" : "en-BD"),
    [language],
  );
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
          <label className="grid min-w-0 gap-1 sm:w-56">
            <span className="font-medium">{t(copy.district)}</span>
            <select
              className={fieldClass}
              value={district ?? "Dhaka"}
              onChange={event => {
                const next = event.target.value;
                if (!isDistrictName(next)) return;
                saveDistrict(next);
                setAttempt(value => value + 1);
              }}
            >
              {names.map(name => (
                <option key={name} value={name}>{language === "bn" ? districtCentres[name].bn : name}</option>
              ))}
            </select>
          </label>
        }
      />

      <p role="status" className={loading ? "pro-muted" : data ? "sr-only" : "text-pro-danger"}>
        {loading ? t(copy.loading) : !data ? t(copy.failed) : !data.weather ? t(copy.noWeather) : !data.air ? t(copy.noAir) : t(copy.loaded)}
      </p>
      {data && (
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
                  {isTodayInDhaka(data.weather.observedAt, now) && (
                    <div className="flex flex-wrap justify-between gap-x-4">
                      <dt className="pro-muted">{t(copy.peak)}</dt>
                      <dd className="tabular-nums">{number(data.weather.maxFeelsLikeC)}°C</dd>
                    </div>
                  )}
                </dl>
                <ModelTime observedAt={data.weather.observedAt} now={now} />
              </>
            ) : (
              <p className="pro-muted">{t(copy.noWeather)}</p>
            )}
          </div>
          <div className="grid content-start gap-3 rounded-card border border-pro-border bg-pro-elevated p-4 sm:p-5">
            {data.air ? (
              <>
                <p className="flex items-center gap-2 font-medium">
                  <Wind size={18} aria-hidden="true" className="text-pro-primary" />
                  {t(copy.air)}
                </p>
                <p className="pro-display mt-0! text-5xl tabular-nums">{number(data.air.usAqi)}</p>
                <p className="pro-muted text-sm">PM2.5: {number(data.air.pm25)} µg/m³</p>
                <ModelTime observedAt={data.air.observedAt} now={now} />
              </>
            ) : (
              <p className="pro-muted">{t(copy.noAir)}</p>
            )}
          </div>
        </div>
      )}

      {data && <div className="grid gap-2 text-sm">
        <p className="pro-muted max-w-prose">{t(copy.context)}</p>
        <p className="flex flex-wrap gap-x-5 gap-y-1">
          <a className="font-semibold text-pro-primary underline" href="#water">{t(copy.hydration)}</a>
          <a className="font-semibold text-pro-primary underline" href="/app/safety">{t(copy.safety)}</a>
        </p>
      </div>}

      <div>
        <AppButton variant="secondary" aria-disabled={loading} onClick={() => {
          if (!loading) setAttempt(value => value + 1);
        }}>
          {t(!loading && !data ? copy.retry : copy.refresh)}
        </AppButton>
      </div>
      <footer className="grid gap-1 border-t border-pro-border pt-3 text-sm">
        <p className="pro-muted">
          <a className="underline" href="https://open-meteo.com/">{t(copy.weatherSource)}</a>
          {" ("}<a className="underline" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>{"). "}
          <a className="underline" href="https://ads.atmosphere.copernicus.eu/datasets/cams-global-atmospheric-composition-forecasts?tab=overview">{t(copy.airSource)}</a>
          {". "}{t(copy.formatted)}
        </p>
      </footer>
    </section>
  );
}
