"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoPoint } from "./nearbyCore";
import styles from "./poth.module.css";

export type MapPin = GeoPoint & { id: string; name: string; number: number };

const MAPTILER_STYLE = "streets-v4-pastel";
/** Free vector tiles: no key, no billing (https://openfreemap.org). */
const FREE_STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
const WATER_TINT = "#cfe2ea";

export type MapProvider = "maptiler" | "free";
const MAX_FIT_ZOOM = 15;

/**
 * Interactive vector map (MapTiler when a valid key exists, otherwise OpenFreeMap).
 * Each pin is a real button that matches the numbered list.
 */
export function PothMapLibre<T extends MapPin>({ provider, apiKey, center, places, selectedId, language, onSelect, onHover, onError }: {
  provider: MapProvider; apiKey: string; center: GeoPoint; places: T[]; selectedId: string | null; language: "bn" | "en";
  onSelect: (pin: T, trigger: HTMLButtonElement) => void; onHover: (id: string | null) => void; onError: () => void;
}) {
  const node = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const markers = useRef<Map<string, { marker: Marker; el: HTMLButtonElement }>>(new Map());
  const handlers = useRef({ onSelect, onHover, onError });
  const [ready, setReady] = useState(false);
  const t = (en: string, bn: string) => language === "bn" ? bn : en;

  useEffect(() => { handlers.current = { onSelect, onHover, onError }; });

  useEffect(() => {
    let cancelled = false;
    const pins = markers.current;
    void import("maplibre-gl").then(({ default: maplibregl }) => {
      if (cancelled || !node.current) return;
      const instance = new maplibregl.Map({
        container: node.current,
        style: provider === "maptiler" ? `https://api.maptiler.com/maps/${MAPTILER_STYLE}/style.json?key=${encodeURIComponent(apiKey)}` : FREE_STYLE_URL,
        center: [center.lon, center.lat], zoom: 11, attributionControl: { compact: true },
        dragRotate: false, pitchWithRotate: false,
      });
      instance.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      instance.on("error", event => {
        const status = (event.error as { status?: number } | undefined)?.status;
        if (status === 401 || status === 403 || !instance.isStyleLoaded()) handlers.current.onError();
      });
      instance.on("load", () => {
        if (cancelled) return;
        localiseLabels(instance, language);
        if (provider === "free") softenPalette(instance, node.current);
        // Keep the credit as a small (i) button instead of a wide open banner over the pins.
        node.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
        setReady(true);
      });
      map.current = instance;
    }).catch(() => handlers.current.onError());
    return () => {
      cancelled = true;
      pins.forEach(({ marker }) => marker.remove());
      pins.clear();
      map.current?.remove();
      map.current = null;
    };
    // The map instance is created once per key; centre and language changes are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider, apiKey]);

  useEffect(() => {
    if (ready && map.current) localiseLabels(map.current, language);
  }, [ready, language]);

  const pinKey = places.map(place => `${place.id}:${place.number}`).join("|");
  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    let alive = true;
    void import("maplibre-gl").then(({ default: maplibregl }) => {
      if (!alive) return;
      const keep = new Set(places.map(place => place.id));
      markers.current.forEach(({ marker }, id) => { if (!keep.has(id)) { marker.remove(); markers.current.delete(id); } });
      for (const place of places) {
        const label = language === "bn" ? `${place.number}. ${place.name}। বিস্তারিত খুলুন` : `${place.number}. ${place.name}. Open details`;
        const existing = markers.current.get(place.id);
        if (existing) {
          existing.el.textContent = place.number.toLocaleString(language);
          existing.el.setAttribute("aria-label", label);
          existing.marker.setLngLat([place.lon, place.lat]);
          continue;
        }
        const el = document.createElement("button");
        el.type = "button";
        el.className = styles.mapPin;
        el.textContent = place.number.toLocaleString(language);
        el.setAttribute("aria-label", label);
        el.title = place.name;
        el.addEventListener("click", event => { event.stopPropagation(); handlers.current.onSelect(place, el); });
        el.addEventListener("pointerenter", () => handlers.current.onHover(place.id));
        el.addEventListener("pointerleave", () => handlers.current.onHover(null));
        el.addEventListener("focus", () => handlers.current.onHover(place.id));
        el.addEventListener("blur", () => handlers.current.onHover(null));
        const marker = new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([place.lon, place.lat]).addTo(instance);
        markers.current.set(place.id, { marker, el });
      }
      const duration = reduceMotion() ? 0 : 450;
      if (places.length === 1) instance.easeTo({ center: [places[0].lon, places[0].lat], zoom: 14, duration });
      else if (places.length > 1) {
        const bounds = new maplibregl.LngLatBounds();
        places.forEach(place => bounds.extend([place.lon, place.lat]));
        instance.fitBounds(bounds, { padding: 64, maxZoom: MAX_FIT_ZOOM, duration });
      } else instance.easeTo({ center: [center.lon, center.lat], zoom: 11, duration: 0 });
    });
    return () => { alive = false; };
    // Rebuild only when the pins, the centre or the language change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, pinKey, center.lat, center.lon, language]);

  useEffect(() => {
    markers.current.forEach(({ el, marker }, id) => {
      const on = id === selectedId;
      el.dataset.active = on ? "true" : "false";
      marker.getElement().style.zIndex = on ? "3" : "1";
    });
  }, [selectedId, ready, pinKey]);

  return <div className={styles.mapShell}>
    <div ref={node} className={styles.mapCanvasLive} role="region"
      aria-label={t("Map of the places in the list. Each numbered pin is a button.", "তালিকার জায়গাগুলোর মানচিত্র। প্রতিটি নম্বর-পিন একটি বোতাম।")} />
    {!ready && <p className={styles.mapLoading} role="status">{t("Loading map…", "মানচিত্র আসছে…")}</p>}
  </div>;
}

function reduceMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Show Bangla place names where the map data has them, then fall back to the default name. */
/** Warm the neutral free style toward the PROHOR surface tokens so it reads like the pastel map. */
function softenPalette(instance: MapLibreMap, host: HTMLElement | null) {
  const css = host ? getComputedStyle(host) : null;
  const paint: Record<string, [string, string]> = {
    background: ["background-color", css?.getPropertyValue("--pro-bg").trim() || ""],
    park: ["fill-color", css?.getPropertyValue("--pro-surface").trim() || ""],
    water: ["fill-color", WATER_TINT],
  };
  for (const [layerId, [property, value]] of Object.entries(paint)) {
    if (!value || !instance.getLayer(layerId)) continue;
    try { instance.setPaintProperty(layerId, property, value); } catch { /* Style without this paint property. */ }
  }
}

function localiseLabels(instance: MapLibreMap, language: "bn" | "en") {
  const field = language === "bn"
    ? ["coalesce", ["get", "name:bn"], ["get", "name"]]
    : ["coalesce", ["get", "name:en"], ["get", "name:latin"], ["get", "name"]];
  for (const layer of instance.getStyle()?.layers ?? []) {
    if (layer.type !== "symbol" || !layer.layout || !("text-field" in layer.layout)) continue;
    try { instance.setLayoutProperty(layer.id, "text-field", field); } catch { /* Some layers use fixed labels. */ }
  }
}
