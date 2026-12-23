"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./poth.module.css";
import { useLanguage } from "@/i18n/use-language";
import type { GeoPoint } from "./nearbyCore";

type Point = GeoPoint;
const cities = [
  { name: "Dhaka", lat: 23.8103, lon: 90.4125 }, { name: "Chattogram", lat: 22.3569, lon: 91.7832 },
  { name: "Rajshahi", lat: 24.3745, lon: 88.6042 }, { name: "Khulna", lat: 22.8456, lon: 89.5403 },
  { name: "Barishal", lat: 22.7010, lon: 90.3535 }, { name: "Sylhet", lat: 24.8949, lon: 91.8687 },
  { name: "Rangpur", lat: 25.7439, lon: 89.2752 }, { name: "Mymensingh", lat: 24.7471, lon: 90.4203 },
] as const;
function clamp(n: number, lo: number, hi: number) { return Math.min(hi, Math.max(lo, n)); }
function mercator(p: Point, zoom: number) {
  const scale = 256 * 2 ** zoom;
  const lat = clamp(p.lat, -85.0511, 85.0511) * Math.PI / 180;
  return { x: (p.lon + 180) / 360 * scale, y: (1 - Math.log(Math.tan(Math.PI / 4 + lat / 2)) / Math.PI) / 2 * scale };
}
function mapZoom(radiusMetres: number) { return radiusMetres <= 2000 ? 13 : radiusMetres <= 5000 ? 12 : radiusMetres <= 10000 ? 11 : 10; }
export type PothMapPin = Point & { id: string; name: string; number?: number };
export const pothMapCities = cities;
export function TileMap<T extends PothMapPin>({ center, places, selected, onSelect, radius, onTileError }: {
  center: Point; places: T[]; selected: PothMapPin | null;
  onSelect: (p: T, trigger: HTMLButtonElement) => void; radius: number; onTileError?: () => void;
}) {
  const { language } = useLanguage();
  const t = (en: string, bn: string) => language === "bn" ? bn : en;
  const [zoomOffset, setZoomOffset] = useState(0);
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const [pan, setPan] = useState(() => {
    if (!selected) return { x: 0, y: 0 };
    const target = mercator(selected, mapZoom(radius));
    const origin = mercator(center, mapZoom(radius));
    return { x: target.x - origin.x, y: target.y - origin.y };
  });
  const zoom = clamp(mapZoom(radius) + zoomOffset, 8, 16);
  const origin = mercator(center, zoom);
  const mapCenter = { x: origin.x + pan.x, y: origin.y + pan.y };
  const tiles = [];
  const startX = Math.floor((mapCenter.x - 450) / 256);
  const endX = Math.floor((mapCenter.x + 450) / 256);
  const startY = Math.floor((mapCenter.y - 300) / 256);
  const endY = Math.floor((mapCenter.y + 300) / 256);
  for (let x = startX; x <= endX; x++) for (let y = startY; y <= endY; y++) {
    if (y < 0 || y >= 2 ** zoom) continue;
    tiles.push({ key: `${zoom}/${x}/${y}`, src: `https://tile.openstreetmap.org/${zoom}/${((x % (2 ** zoom)) + 2 ** zoom) % (2 ** zoom)}/${y}.png`, left: x * 256 - mapCenter.x + 450, top: y * 256 - mapCenter.y + 300 });
  }
  const metresPerPixel = 156543.03392 * Math.cos(center.lat * Math.PI / 180) / (2 ** zoom);
  const radiusPixels = radius / metresPerPixel;
  const pins = places.map((place) => {
    const p = mercator(place, zoom);
    return { place, x: p.x - mapCenter.x + 450, y: p.y - mapCenter.y + 300 };
  }).filter(({ x, y }) => Math.abs(x - 450) <= size.width / 2 - 22 && Math.abs(y - 300) <= size.height / 2 - 22)
    .filter(({ x, y }) => x < 450 + size.width / 2 - 155 || Math.abs(y - 300) < size.height / 2 - 152);
  const omittedPins = size.width ? places.length - pins.length : 0;
  const canZoomIn = zoom < 16 && zoomOffset < 3;
  const canZoomOut = zoom > 8 && zoomOffset > -3;
  return (
    <div className={`relative w-full overflow-hidden rounded-xl border ${styles.mapCanvas}`} style={{ borderColor: "var(--pro-border)" }}>
      <div ref={viewport} role="group" aria-label={t("Healthcare map with selectable place markers", "বাছাই করা যায় এমন স্থানসহ স্বাস্থ্যসেবার মানচিত্র")} className="relative h-[360px] w-full overflow-hidden sm:h-[430px]">
        <div className="absolute left-1/2 top-1/2" style={{ width: 900, height: 600, transform: "translate(-50%, -50%)" }}>
          {/* OSM tile policy needs a Referer; the page sends none, so tiles opt in to the origin only. next/image would proxy tiles, which OSM forbids. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {tiles.map(tile => <img key={tile.key} src={tile.src} alt="" aria-hidden="true" referrerPolicy="origin" onError={onTileError} loading="lazy" draggable={false} width={256} height={256} className={`absolute h-64 w-64 max-w-none ${styles.mapCanvas}`} style={{ left: tile.left, top: tile.top }} />)}
          <div aria-hidden="true" className={`pointer-events-none absolute rounded-full ${styles.mapRadius}`} style={{ left: 450 - pan.x - radiusPixels, top: 300 - pan.y - radiusPixels, width: radiusPixels * 2, height: radiusPixels * 2 }} />
          <div aria-hidden="true" className={`pointer-events-none absolute h-3 w-3 rounded-full ${styles.mapCenter}`} style={{ left: 444 - pan.x, top: 294 - pan.y }} />
          {pins.map(({ place, x, y }) => { const n = place.number ?? places.indexOf(place) + 1; const shown = n.toLocaleString(language); return <button type="button" key={place.id} title={place.name} aria-label={t(`${shown}. Select ${place.name} on map`, `${shown}। মানচিত্রে ${place.name} বাছুন`)}
            onClick={event => onSelect(place, event.currentTarget)} className={`absolute flex h-11 w-11 items-center justify-center rounded-full font-bold ${styles.mapMarker} ${selected?.id === place.id ? styles.mapSelected : ""}`}
            style={{ left: x - 22, top: y - 22 }}>{shown}</button>; })}
          <span aria-hidden="true" className={styles.mapYou} style={{ left: 450 - pan.x + 10, top: 300 - pan.y - 10 }}>{t("Search centre", "খোঁজার কেন্দ্র")}</span>
        </div>
        <div className="absolute right-2 top-2 flex flex-col gap-1" aria-label={t("Map controls", "মানচিত্রের নিয়ন্ত্রণ")}>
          <button type="button" disabled={!canZoomIn} onClick={() => setZoomOffset(z => clamp(z + 1, -3, 3))} aria-label={t("Zoom in", "জুম বাড়ান")} className={`h-11 w-11 rounded-lg font-bold ${styles.mapControl}`}>+</button>
          <button type="button" disabled={!canZoomOut} onClick={() => setZoomOffset(z => clamp(z - 1, -3, 3))} aria-label={t("Zoom out", "জুম কমান")} className={`h-11 w-11 rounded-lg font-bold ${styles.mapControl}`}>−</button>
          <button type="button" onClick={() => { setPan({ x: 0, y: 0 }); setZoomOffset(0); }} aria-label={t("Reset map position", "মানচিত্র আবার কেন্দ্রে আনুন")} className={`min-h-11 rounded-lg px-2 font-bold ${styles.mapControl}`}>{t("Reset", "রিসেট")}</button>
        </div>
        <div className={`absolute bottom-2 right-2 grid grid-cols-3 gap-1 rounded-lg p-1 ${styles.mapControl}`} aria-label={t("Pan map", "মানচিত্র সরান")}>
          <span/><button type="button" onClick={() => setPan(p => ({ ...p, y: p.y - 170 }))} aria-label={t("Move map north", "মানচিত্র উত্তরে সরান")} className={`h-11 w-11 rounded border ${styles.mapControl}`}>↑</button><span/>
          <button type="button" onClick={() => setPan(p => ({ ...p, x: p.x - 170 }))} aria-label={t("Move map west", "মানচিত্র পশ্চিমে সরান")} className={`h-11 w-11 rounded border ${styles.mapControl}`}>←</button>
          <button type="button" onClick={() => setPan({ x: 0, y: 0 })} aria-label={t("Recenter map", "মানচিত্র কেন্দ্রে আনুন")} className={`h-11 w-11 rounded border ${styles.mapControl}`}>◎</button>
          <button type="button" onClick={() => setPan(p => ({ ...p, x: p.x + 170 }))} aria-label={t("Move map east", "মানচিত্র পূর্বে সরান")} className={`h-11 w-11 rounded border ${styles.mapControl}`}>→</button>
          <span/><button type="button" onClick={() => setPan(p => ({ ...p, y: p.y + 170 }))} aria-label={t("Move map south", "মানচিত্র দক্ষিণে সরান")} className={`h-11 w-11 rounded border ${styles.mapControl}`}>↓</button><span/>
        </div>
      </div>
      <p className="px-3 py-2 text-sm">{t("Numbers match the list. Only facts checked by a PROHOR reviewer say “verified”.", "নম্বরগুলো তালিকার সঙ্গে মেলে। শুধু প্রহরের পর্যালোচকের যাচাই করা তথ্যে “যাচাইকৃত” লেখা থাকে।")} {t("Map data", "মানচিত্রের তথ্য")} © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors · ODbL</a> · {t("Pins are map positions, not verified entrances.", "পিনগুলো মানচিত্রের অবস্থান, যাচাইকৃত প্রবেশপথ নয়।")}
        {omittedPins > 0 && <> {t(`${omittedPins} place(s) are outside this view, so no pin is shown for them here; the list has every place. Zoom out or move the map to see more pins.`, `${omittedPins.toLocaleString("bn-BD")}টি জায়গা এই দৃশ্যের বাইরে, তাই এখানে তাদের পিন দেখানো হয়নি; তালিকায় সব জায়গা আছে। জুম কমালে বা মানচিত্র সরালে আরও পিন দেখা যাবে।`)}</>}
        {!canZoomIn && <> {t("Zoomed in as far as this map goes.", "এই মানচিত্রে এর বেশি জুম বাড়ানো যায় না।")}</>}
        {!canZoomOut && <> {t("Zoomed out as far as this map goes.", "এই মানচিত্রে এর বেশি জুম কমানো যায় না।")}</>}</p>
    </div>
  );
}
