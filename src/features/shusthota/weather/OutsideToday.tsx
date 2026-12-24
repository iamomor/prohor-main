"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLanguage } from "@/i18n/use-language";
import { outdoorResponseSchema, type OutdoorResponse } from "@/lib/contracts/outdoor";
import { createHabit, getHabits, habitDisplayLabel, normalizeHabitLabel, type HabitRecord } from "../api";
import { setAiFeature, useAiDemo } from "../ai-demo-store";
import { StatusLabel } from "../V6Ui";
import { HABITS_CHANGED } from "../WaterHabits";
import { districtCentres, districtNames, isDistrictName, type DistrictName } from "./districts";
import { readDistrict, saveDistrict, subscribeDistrict } from "./OutdoorConditions";
import { OutdoorExplanation, PlainExplanation } from "./OutdoorExplanation";
import { DISTRICT_TIME_ZONE, isStale, isTodayInDhaka } from "./outdoor";
import { temperatureC } from "../format";

/** v6 "Outside today": Sourced readings and an optional AI explanation. */
export type OutsideSummary = { district: DistrictName; feels: number | null; aqi: number | null; observedAt: string | null };

// Sample ideas only. They are not reviewed advice, so they are labelled Future and are never shown as health guidance.
// `habit` is the stored English canonical label; KNOWN_HABIT_LABELS in
// ../api maps it (and its Bangla pair) to the display name per language,
// and dedupe treats the pair as one habit.
// Each idea carries its own habit icon (matching WaterHabits' symbols), so
// added habits are not all the same leaf.
const templates = [
  { en: "A glass of water before going out", bn: "বাইরে যাওয়ার আগে এক গ্লাস পানি", habit: "Water before going out", icon: "water", mark: "💧" },
  { en: "Rest indoors in the hottest hours", bn: "সবচেয়ে গরম সময়ে ঘরে বিশ্রাম", habit: "Rest indoors in the hottest hours", icon: "rest", mark: "🛏" },
  { en: "Keep a damp cloth for your neck", bn: "ঘাড়ের জন্য একটি ভেজা কাপড় রাখা", habit: "Damp cloth ready", icon: "custom", mark: "🌿" },
] as const;
// Sample ideas only appear on a genuinely hot-feeling day, never as
// everyday advice: feels-like at/above this, now or at today's peak.
const HOT_FEELS_LIKE_C = 32;

// US EPA AQI bands: a public scale, not advice.
function aqiBand(aqi: number): { en: string; bn: string } {
  if (aqi <= 50) return { en: "Good", bn: "ভালো" };
  if (aqi <= 100) return { en: "Moderate", bn: "মাঝারি" };
  if (aqi <= 150) return { en: "Unhealthy for sensitive groups", bn: "সংবেদনশীলদের জন্য অস্বাস্থ্যকর" };
  if (aqi <= 200) return { en: "Unhealthy", bn: "অস্বাস্থ্যকর" };
  if (aqi <= 300) return { en: "Very unhealthy", bn: "অত্যন্ত অস্বাস্থ্যকর" };
  return { en: "Hazardous", bn: "বিপজ্জনক" };
}

export function OutsideToday({ onSummary }: { onSummary?: (summary: OutsideSummary | null) => void }) {
  const { language, t } = useLanguage();
  const ai = useAiDemo();
  const district = useSyncExternalStore(subscribeDistrict, readDistrict, () => null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data: OutdoorResponse | null } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [added, setAdded] = useState<string[]>([]);
  const [adding, setAdding] = useState<string | null>(null);
  const addingRef = useRef<string | null>(null);
  // One stable retry key per heat-idea habit, reused on retry of the same
  // add and dropped after success, so a double-tap cannot duplicate it.
  const addAttempts = useRef(new Map<string, string>());
  const [addError, setAddError] = useState(false);
  const key = `${district}:${attempt}`;
  const loading = !district || result?.key !== key;
  const data = loading ? null : result.data;
  const locale = language === "bn" ? "bn-BD-u-nu-beng" : "en-BD";
  const number = (value: number) => Math.round(value).toLocaleString(locale);

  useEffect(() => {
    if (!district) return;
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    void fetch(`/api/outdoor-conditions?district=${encodeURIComponent(district)}`, { signal: controller.signal, credentials: "omit" })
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
    return () => { active = false; window.clearTimeout(timeout); controller.abort(); };
  }, [district, attempt]);
  useEffect(() => {
    if (!data) return;
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, [data]);
  // Stale readings refetch themselves: every 15 minutes, when the reading
  // crosses the stale threshold, and when she returns to the tab. A header
  // value hours old with no refresh was a live bug.
  useEffect(() => {
    const refresh = () => { if (!document.hidden) setAttempt(value => value + 1); };
    const timer = window.setInterval(refresh, 15 * 60_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const staleRefetchedFor = useRef<string | null>(null);
  useEffect(() => {
    const observedAt = data?.weather?.observedAt;
    if (!observedAt || !isStale(observedAt, now)) return;
    if (staleRefetchedFor.current === observedAt) return;
    staleRefetchedFor.current = observedAt;
    setAttempt(value => value + 1);
  }, [data, now]);
  useEffect(() => {
    onSummary?.(district && data ? { district, feels: data.weather ? Math.round(data.weather.feelsLikeC) : null, aqi: data.air ? Math.round(data.air.usAqi) : null, observedAt: data.weather?.observedAt ?? data.air?.observedAt ?? null } : null);
  }, [district, data, onSummary]);
  const names = [...districtNames].sort((a, b) => (language === "bn" ? districtCentres[a].bn.localeCompare(districtCentres[b].bn, "bn") : a.localeCompare(b)));
  const aqi = data?.air?.usAqi ?? null;
  const warnAir = aqi !== null && aqi > 100;
  const hotDay = Boolean(data?.weather && (data.weather.feelsLikeC >= HOT_FEELS_LIKE_C || data.weather.maxFeelsLikeC >= HOT_FEELS_LIKE_C + 3));

  // An idea counts as added only when a matching active habit really exists,
  // including after a page refresh, so it cannot be added twice.
  useEffect(() => {
    let active = true;
    const syncAdded = () => {
      void getHabits().then(habits => {
        if (active) setAdded(templates.filter(item => habits.some(habit => normalizeHabitLabel(habit.label) === normalizeHabitLabel(item.habit))).map(item => item.habit));
      }).catch(() => { /* habits list itself reports load errors */ });
    };
    syncAdded();
    window.addEventListener(HABITS_CHANGED, syncAdded);
    return () => { active = false; window.removeEventListener(HABITS_CHANGED, syncAdded); };
  }, []);
  async function addTemplate(habit: string, icon: HabitRecord["icon"]) {
    if (added.includes(habit) || adding || addingRef.current) return;
    addingRef.current = habit;
    setAddError(false);
    setAdding(habit);
    try {
      const matches = (item: HabitRecord) => normalizeHabitLabel(item.label) === normalizeHabitLabel(habit);
      let record: Pick<HabitRecord, "id" | "label" | "icon"> | undefined = (await getHabits()).find(matches);
      if (!record) {
        if (!addAttempts.current.has(habit)) addAttempts.current.set(habit, crypto.randomUUID());
        const created = await createHabit(habit, icon, { retryKey: addAttempts.current.get(habit) as string });
        record = { id: created.id, label: habit, icon };
        // Reconcile with the stored record when possible (a duplicate reply
        // means her own label/icon may differ), but a failed or stale
        // refetch must not hide a habit the server just confirmed.
        try {
          const after = await getHabits();
          const stored = after.find(item => item.id === created.id) ?? after.find(matches);
          if (stored) record = stored;
        } catch { /* keep the confirmed created record */ }
      }
      addAttempts.current.delete(habit);
      setAdded(list => (list.includes(habit) ? list : [...list, habit]));
      // Carry the habit itself so the list below shows it immediately,
      // without waiting for (or depending on) its background refetch.
      window.dispatchEvent(new CustomEvent(HABITS_CHANGED, { detail: { id: record.id, label: record.label, icon: record.icon } }));
    } catch {
      setAddError(true);
    } finally {
      addingRef.current = null;
      setAdding(null);
    }
  }

  return (
    <div id="outside" style={{ marginTop: 30 }} lang={language}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3>{t({ en: "Outside today", bn: "আজ বাইরে" })}</h3>
        <label className="row sm mu">{t({ en: "District", bn: "জেলা" })}
          <select aria-label={t({ en: "District", bn: "জেলা" })} disabled={!district} value={district ?? "Dhaka"} onChange={event => {
            const next = event.target.value;
            if (!isDistrictName(next)) return;
            saveDistrict(next);
            setAttempt(value => value + 1);
          }}>
            {names.map(name => <option key={name} value={name}>{language === "bn" ? districtCentres[name].bn : name}</option>)}
          </select>
        </label>
      </div>
      <p role="status" className={loading ? "sm mu" : data ? "sr-only" : "note w"} style={{ marginTop: 10 }}>
        {loading ? t({ en: "Checking conditions…", bn: "অবস্থা দেখা হচ্ছে…" }) : !data ? t({ en: "Outdoor conditions could not be loaded.", bn: "বাইরের অবস্থা আনা যায়নি।" }) : t({ en: "Outdoor conditions loaded.", bn: "বাইরের অবস্থা দেখানো হয়েছে।" })}
      </p>
      {data && (
        <>
          <div className="wx" style={{ marginTop: 10 }}>
            <div><span className="xs mu">{t({ en: "Feels like", bn: "অনুভূত" })}</span><b>{data.weather ? `${number(data.weather.feelsLikeC)}°` : "—"}</b></div>
            <div><span className="xs mu">{t({ en: "Air", bn: "বাতাস" })}</span><b>{data.weather ? `${number(data.weather.temperatureC)}°` : "—"}</b></div>
            <div><span className="xs mu">{t({ en: "Hottest today", bn: "আজ সর্বোচ্চ" })}</span><b>{data.weather && isTodayInDhaka(data.weather.observedAt, now) ? `${number(data.weather.maxFeelsLikeC)}°` : "—"}</b></div>
            <div><span className="xs mu">{t({ en: "Air quality", bn: "বাতাসের মান" })}</span><b style={warnAir ? { color: "var(--warn)" } : undefined}>{data.air ? number(data.air.usAqi) : "—"}</b>{data.air && <span className="xs" style={warnAir ? { color: "var(--warn)" } : undefined}>{t(aqiBand(data.air.usAqi))}</span>}</div>
          </div>
          <p className="sm mu" style={{ marginTop: 10 }}>
            {t({ en: "District estimates, not a reading of your home or your health. ", bn: "জেলার অনুমান, আপনার বাড়ি বা স্বাস্থ্যের পরিমাপ নয়। " })}
            <a href="/app/safety">{t({ en: "Warning signs", bn: "সতর্ক লক্ষণ" })}</a>
          </p>
        </>
      )}
      <details className="more outside-more"><summary>{t({ en: "What this means today", bn: "আজ এর মানে কী" })}</summary>
      <div className="explain">
          <p className="sm">
            {t({ en: "These are model estimates for the district centre, not a reading of your home or your health. PROHOR has no reviewed heat or air-quality advice yet, so it gives none here. ", bn: "এগুলো জেলার কেন্দ্রের মডেলভিত্তিক অনুমান, আপনার বাড়ি বা স্বাস্থ্যের পরিমাপ নয়। গরম বা বাতাসের মান নিয়ে প্রহরের কাছে এখনও যাচাই করা পরামর্শ নেই, তাই এখানে কোনো পরামর্শ দেওয়া হচ্ছে না। " })}
          </p>
        <div aria-live="polite">
          {!ai.consentLoaded ? (
            <p className="sm mu" role="status">{t({ en: "Loading your AI choice… The numbers above still work without AI.", bn: "আপনার এআই বাছাই আনা হচ্ছে… ওপরের সংখ্যাগুলো এআই ছাড়াই চলবে।" })}</p>
          ) : !ai.enabled.outdoor ? (
            <><p className="sm mu">{t({ en: "AI explanation is turned off. The numbers above are still correct and sourced.", bn: "এআই ব্যাখ্যা বন্ধ আছে। ওপরের সংখ্যাগুলো ঠিকই আছে ও উৎসসহ।" })}</p>
              <PlainExplanation facts={data?.weather && !data?.air ? ["current_temperature"] : ["us_aqi"]} />
              <button type="button" className="link plain xs" aria-pressed={false} onClick={() => setAiFeature("outdoor", true)}>{t({ en: "Turn AI explanation on", bn: "এআই ব্যাখ্যা চালু করুন" })}</button></>
          ) : !data?.weather || !data.air ? (
            <><p className="sm mu">{t({ en: "The AI explanation needs both the temperature and the air quality, and one of them is not available right now.", bn: "এআই ব্যাখ্যার জন্য তাপমাত্রা ও বাতাসের মান দুটোই লাগে, এখন একটি পাওয়া যাচ্ছে না।" })}</p>
            <PlainExplanation facts={data?.weather && !data?.air ? ["current_temperature"] : ["us_aqi"]} /></>
          ) : (
            <>
              <p className="sm" style={{ marginTop: 6 }}>
                {t({ en: "It feels like ", bn: "অনুভূত তাপমাত্রা " })}<a href="#outside" className="cite">{temperatureC(data.weather.feelsLikeC, language)}</a>{t({ en: ", compared with an air temperature of ", bn: ", বাতাসের তাপমাত্রা " })}<span className="num">{temperatureC(data.weather.temperatureC, language)}</span>.{" "}
                {t({ en: "The US air quality index is ", bn: "বাতাসের মান (US AQI) " })}<a href="#outside" className="cite">{number(data.air.usAqi)}</a>{t({ en: ", in the “", bn: ", যা “" })}{t(aqiBand(data.air.usAqi))}{t({ en: "” band.", bn: "” ধাপে।" })}
              </p>
            </>
          )}
          {ai.consentLoaded && ai.enabled.outdoor && <>
            <OutdoorExplanation data={data} now={now} />
            <p className="xs mu"><button type="button" className="link plain xs" aria-pressed={true} onClick={() => setAiFeature("outdoor", false)}>{t({ en: "Turn explanation off", bn: "ব্যাখ্যা বন্ধ করুন" })}</button></p>
          </>}
        </div>
      </div></details>
      <details className="more outside-more"><summary>{t({ en: "Ideas for hot days", bn: "গরমের দিনের কিছু ধারণা" })}</summary>
      <div className="explain">
        <p className="sm"><StatusLabel kind="future">{t({ en: "Samples shown now · awaiting approval", bn: "নমুনা এখন দেখানো হচ্ছে · অনুমোদনের অপেক্ষায়" })}</StatusLabel></p>
        {hotDay ? <div>
          {templates.map((item, index) => (
            <div key={item.habit} className="tick" style={{ gridTemplateColumns: "minmax(0,1fr) auto", border: index === templates.length - 1 ? 0 : undefined }}>
              <span className="sm"><span aria-hidden="true" style={{ marginInlineEnd: 8 }}>{item.mark}</span>{t(item)}</span>
              <button type="button" className="link plain sm" style={{ minHeight: 44 }} aria-label={`${t({ en: "Add as habit", bn: "অভ্যাস হিসেবে যোগ করুন" })}: ${habitDisplayLabel(item.habit, language)}`} disabled={added.includes(item.habit) || adding !== null} onClick={() => void addTemplate(item.habit, item.icon)}>{added.includes(item.habit) ? t({ en: "Added", bn: "যোগ হয়েছে" }) : adding === item.habit ? t({ en: "Adding…", bn: "যোগ হচ্ছে…" }) : t({ en: "Add as habit", bn: "অভ্যাস হিসেবে যোগ করুন" })}</button>
            </div>
          ))}
        </div> : <p className="sm mu" style={{ marginTop: 6 }}>{data?.weather
          ? t({ en: `It does not feel that hot today (under ${temperatureC(HOT_FEELS_LIKE_C, language)} feels-like), so the hot-day sample ideas stay hidden. They appear on hotter days.`, bn: `আজ তেমন গরম অনুভূত হচ্ছে না (অনুভূত তাপমাত্রা ${temperatureC(HOT_FEELS_LIKE_C, language)}-এর কম), তাই গরমের দিনের নমুনা ধারণাগুলো লুকানো আছে। বেশি গরমের দিনে এগুলো দেখা যাবে।` })
          : t({ en: "Hot-day sample ideas appear only when the temperature is known and it feels hot, so they are hidden right now.", bn: "তাপমাত্রা জানা থাকলে ও গরম অনুভূত হলেই কেবল গরমের দিনের নমুনা ধারণা দেখা যায়, তাই এখন এগুলো লুকানো আছে।" })}</p>}
        {addError && <p className="xs" role="alert" style={{ color: "var(--warn)" }}>{t({ en: "The habit could not be added. Try again.", bn: "অভ্যাসটি যোগ করা যায়নি। আবার চেষ্টা করুন।" })}</p>}
        <p className="xs mu">{t({ en: "These sample ideas are shown now, before approval, so you can see them — they are not reviewed advice and a midwife has not approved them yet. Adding one only saves it as your own habit.", bn: "এই নমুনা ধারণাগুলো অনুমোদনের আগেই এখন দেখানো হচ্ছে, যাতে আপনি দেখতে পারেন — এগুলো যাচাই করা পরামর্শ নয় এবং মিডওয়াইফ এখনও অনুমোদন দেননি। একটি যোগ করলে তা শুধু আপনার নিজের অভ্যাস হিসেবে সংরক্ষিত হয়।" })}</p>
      </div></details>
      <p className="src" style={{ marginTop: 6 }}>
        {data?.weather && <>{t({ en: "Modelled for the district centre, ", bn: "জেলার কেন্দ্রের জন্য মডেল, " })}<time dateTime={data.weather.observedAt}>{new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: DISTRICT_TIME_ZONE }).format(new Date(data.weather.observedAt))}</time> {t({ en: "Bangladesh time", bn: "বাংলাদেশ সময়" })}
          {isStale(data.weather.observedAt, now) && <strong> · {t({ en: "Older estimate (2 hours or more)", bn: "পুরোনো অনুমান (২ ঘণ্টা বা তার বেশি)" })}</strong>} · </>}
        <b><a href="https://open-meteo.com/">Open-Meteo</a></b> (CC BY 4.0), <a href="https://ads.atmosphere.copernicus.eu/datasets/cams-global-atmospheric-composition-forecasts?tab=overview">CAMS Copernicus</a> · <button type="button" className="link plain xs" style={{ minHeight: 44 }} aria-disabled={loading} onClick={() => { if (!loading) setAttempt(value => value + 1); }}>{!loading && !data ? t({ en: "Try again", bn: "আবার চেষ্টা করুন" }) : t({ en: "Refresh", bn: "আবার দেখুন" })}</button>
      </p>
    </div>
  );
}
