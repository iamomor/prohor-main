// Outdoor card: thresholds, honest handling of missing provider values, district list.
import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const { heatLevel, airLevel, readWeather, readAir } = await loadTs(new URL("../../src/features/shusthota/weather/outdoor.ts", import.meta.url));
const { districtCentres, isDistrictName } = await loadTs(new URL("../../src/features/shusthota/weather/districts.ts", import.meta.url));

test("all 64 districts have a point inside Bangladesh", () => {
  assert.equal(Object.keys(districtCentres).length, 64);
  for (const [name, { lat, lon, bn }] of Object.entries(districtCentres)) {
    assert.ok(lat > 20.5 && lat < 26.7 && lon > 88 && lon < 92.7, name);
    assert.match(bn, /[\u0980-\u09ff]/u, name);
  }
  assert.equal(isDistrictName("Dhaka"), true);
  assert.equal(isDistrictName("toString"), false);
});

test("heat uses the hotter of now and today's peak", () => {
  assert.equal(heatLevel({ feelsLikeC: 28, maxFeelsLikeC: 34.9 }), "usual");
  assert.equal(heatLevel({ feelsLikeC: 28, maxFeelsLikeC: 35 }), "hot");
  assert.equal(heatLevel({ feelsLikeC: 41, maxFeelsLikeC: 38 }), "very_hot");
});

test("US AQI boundaries", () => {
  assert.deepEqual([0, 50, 51, 100, 101, 150, 151, 200, 201, 300, 301].map(airLevel),
    ["good", "good", "moderate", "moderate", "sensitive", "sensitive", "unhealthy", "unhealthy", "very_unhealthy", "very_unhealthy", "hazardous"]);
});

test("a missing value is unavailable, never zero", () => {
  const weather = { current: { time: "2026-12-11T14:00", temperature_2m: 27, apparent_temperature: 29 }, daily: { apparent_temperature_max: [31] } };
  assert.equal(readWeather(weather).observedAt, "2026-12-11T14:00:00+06:00");
  assert.equal(readWeather({ ...weather, daily: { apparent_temperature_max: [null] } }), null);
  assert.equal(readAir({ current: { time: "2026-12-11T14:00", us_aqi: null, pm2_5: 80 } }), null);
  assert.equal(readAir(null), null);
});
