/* The sample facilities have schematic positions only. Keep their pins off the geographic map. */
(() => {
  const panel = document.querySelector("#map");
  const container = document.querySelector("#liveMap");
  const note = document.querySelector("#mapNote");
  const demoLabel = document.querySelector("#demoMapLabel");
  const sampleNote = note.textContent;
  const home = { center: [90.39, 23.8], zoom: 11 };
  const sdkUrl = "https://cdn.maptiler.com/maptiler-sdk-js/v5.0.0/";
  let session;
  let stylesheet;

  function close() {
    const current = session;
    session = undefined;
    if (current) {
      clearTimeout(current.timeout);
      current.map?.remove();
    }
    delete panel.dataset.live;
    demoLabel.textContent = "মানচিত্র";
  }

  async function open() {
    if (session) return;
    const current = {};
    session = current;
    const fail = () => {
      if (session !== current) return;
      close();
      note.textContent = "MapTiler মানচিত্র লোড হয়নি। নমুনা মানচিত্র ও তালিকা ব্যবহার করতে পারেন।";
    };
    note.textContent = "MapTiler মানচিত্র লোড হচ্ছে…";
    current.timeout = setTimeout(fail, 12000);
    try {
      const response = await fetch("/map-config");
      if (!response.ok) { fail(); return; }
      const { apiKey } = await response.json();
      if (!apiKey) { fail(); return; }
      if (session !== current) return;
      if (!stylesheet) {
        stylesheet = document.createElement("link");
        stylesheet.rel = "stylesheet";
        stylesheet.href = sdkUrl + "maptiler-sdk.css";
        document.head.append(stylesheet);
      }
      const sdk = await import(sdkUrl + "maptiler-sdk.min.mjs");
      if (session !== current) return;
      sdk.config.apiKey = apiKey;
      sdk.config.telemetry = false;
      const map = new sdk.Map({
        container, style: sdk.MapStyle.STREETS, ...home, interactive: false,
        navigationControl: false, geolocateControl: false, fullscreenControl: false,
        scaleControl: false, terrainControl: false,
      });
      current.map = map;
      map.once("error", fail);
      map.once("load", () => {
        if (session !== current) return;
        clearTimeout(current.timeout);
        panel.dataset.live = "";
        demoLabel.textContent = "পিন";
        note.textContent = "ঢাকার MapTiler মানচিত্র। নমুনা প্রতিষ্ঠানের পিন দেখতে তালিকা বাছুন।";
      });
    } catch {
      fail();
    }
  }

  document.querySelector("#mapBtn").addEventListener("click", open);
  document.querySelector("#listBtn").addEventListener("click", () => {
    close();
    note.textContent = sampleNote;
  });
  const actions = {
    in: map => map.zoomIn({ duration: 0 }),
    out: map => map.zoomOut({ duration: 0 }),
    north: map => map.panBy([0, -120], { duration: 0 }),
    south: map => map.panBy([0, 120], { duration: 0 }),
    reset: map => map.jumpTo(home),
  };
  document.querySelectorAll("[data-map-action]").forEach(button => {
    button.addEventListener("click", event => {
      if (!panel.hasAttribute("data-live")) return;
      event.stopPropagation();
      actions[button.dataset.mapAction](session.map);
    });
  });
})();
