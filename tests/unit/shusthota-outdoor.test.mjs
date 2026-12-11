// Outdoor card: provider data, district coverage and model-time display rules.
import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const { isStale, isTodayInDhaka, readWeather, readAir } = await loadTs(new URL("../../src/features/shusthota/weather/outdoor.ts", import.meta.url));
const { districtCentres, isDistrictName } = await loadTs(new URL("../../src/features/shusthota/weather/districts.ts", import.meta.url));
const { bdDistricts } = await loadTs(new URL("../../src/features/poth/bdDistricts.ts", import.meta.url));

test("all 64 districts have a point inside Bangladesh", () => {
  assert.equal(Object.keys(districtCentres).length, 64);
  assert.deepEqual(Object.keys(districtCentres).sort(), Object.values(bdDistricts).flat().sort());
  for (const [name, { lat, lon, bn }] of Object.entries(districtCentres)) {
    assert.ok(lat > 20.5 && lat < 26.7 && lon > 88 && lon < 92.7, name);
    assert.match(bn, /[\u0980-\u09ff]/u, name);
  }
  assert.equal(isDistrictName("Dhaka"), true);
  assert.equal(isDistrictName("toString"), false);
});

test("model age is marked independently of the Bangladesh date rollover", () => {
  const observed = "2026-12-11T23:30:00+06:00";
  assert.equal(isTodayInDhaka(observed, Date.parse("2026-12-11T17:59:59Z")), true);
  assert.equal(isTodayInDhaka(observed, Date.parse("2026-12-11T18:00:00Z")), false);
  assert.equal(isStale(observed, Date.parse("2026-12-11T19:29:59Z")), false);
  assert.equal(isStale(observed, Date.parse("2026-12-11T19:30:00Z")), true);
});

const weather = {
  utc_offset_seconds: 21600,
  current_units: { temperature_2m: "°C", apparent_temperature: "°C" },
  current: { time: "2026-12-11T14:00", temperature_2m: 27, apparent_temperature: 29 },
  daily_units: { apparent_temperature_max: "°C" },
  daily: { time: ["2026-12-11"], apparent_temperature_max: [31] },
};
const air = {
  utc_offset_seconds: 21600,
  current_units: { us_aqi: "USAQI", pm2_5: "μg/m³" },
  current: { time: "2026-12-11T13:00", us_aqi: 0, pm2_5: 0 },
};

test("valid weather and air use their own model timestamps and preserve zero", () => {
  assert.equal(readWeather(weather).observedAt, "2026-12-11T14:00:00+06:00");
  assert.deepEqual(readAir(air), { usAqi: 0, pm25: 0, observedAt: "2026-12-11T13:00:00+06:00" });
});

test("missing values, wrong units and invalid model times are unavailable", () => {
  assert.equal(readWeather({ ...weather, daily: { ...weather.daily, apparent_temperature_max: [null] } }), null);
  assert.equal(readWeather({ ...weather, daily: { ...weather.daily, time: ["2026-12-10"] } }), null);
  assert.equal(readWeather({ ...weather, current_units: { ...weather.current_units, temperature_2m: "°F" } }), null);
  assert.equal(readWeather({ ...weather, current: { ...weather.current, time: "2026-02-30T14:00" } }), null);
  assert.equal(readAir({ ...air, current: { ...air.current, us_aqi: null } }), null);
  assert.equal(readAir({ ...air, current: { ...air.current, pm2_5: -1 } }), null);
  assert.equal(readAir({ ...air, utc_offset_seconds: 0 }), null);
  assert.equal(readAir(null), null);
});
