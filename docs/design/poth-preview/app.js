/* PROHOR Poth design preview v2 — "Find care that fits you". Vanilla JS, no network, synthetic data only. */
(function () {
  const P = window.POTH;
  const { FAC, SRC, TYPES, DIV, DIST, NEEDS, FAMS, BIRTH_Q, CHECKS, GROUPS, BARTA_Q } = P;
  const TODAY = "2026-12-10";
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const langOf = (s) => (/[ঀ-৿]/.test(s) ? "bn" : "en");
  const fmtDate = (iso, lang) => new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: lang === "bn" ? "long" : "short", year: "numeric", timeZone: "Asia/Dhaka" }).format(new Date(iso + "T00:00:00+06:00"));
  const fmtN = (x, lang, d) => new Intl.NumberFormat(lang === "bn" ? "bn-BD" : "en-BD", { maximumFractionDigits: d || 0 }).format(x);
  const ICONS = {
    check: '<path d="M20 6 9 17l-5-5"/>', help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4.5M12 17.5h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 11v6M12 7.5h.01"/>', alert: '<path d="M12 3 2 21h20L12 3z"/><path d="M12 10v5M12 18h.01"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    pin: '<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>', back: '<path d="M15 18l-6-6 6-6"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>', map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>', print: '<path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M7 14h10v7H7z"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>', sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', up: '<path d="m6 15 6-6 6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
    left: '<path d="m15 6-6 6 6 6"/>', right: '<path d="m9 6 6 6-6 6"/>', ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    reset: '<path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    wheel: '<circle cx="12" cy="4.5" r="1.8"/><path d="M12 8v6h5l2 5M12 11h5"/><circle cx="10" cy="17" r="4"/>',
    lift: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 10l3-3 3 3M9 14l3 3 3-3"/>',
    toilet: '<path d="M7 3h10v5H7zM6 8h12c0 5-2 8-6 8s-6-3-6-8zM9 21h6M12 16v5"/>',
    bed: '<path d="M3 18V8M3 14h18v4M21 18v-4a3 3 0 0 0-3-3h-7v3"/><circle cx="7" cy="11" r="2"/>',
    car: '<path d="M5 16l1.5-5a2 2 0 0 1 2-1.5h7a2 2 0 0 1 2 1.5L19 16M4 16h16v3H4zM7 19v1M17 19v1"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    doc: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6"/>',
    ear: '<path d="M7 9a5 5 0 0 1 10 0c0 3-2 4-2 6a3 3 0 0 1-6 1"/><path d="M12 9a1.5 1.5 0 0 1 3 0"/>',
    hands: '<path d="M8 11V5a1.5 1.5 0 0 1 3 0v5M11 10V4a1.5 1.5 0 0 1 3 0v6M14 10V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6h-1a5 5 0 0 1-4-2l-2-3a1.5 1.5 0 0 1 2.5-1.5L8 14"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/>', book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM8 7h7"/>',
    moon: '<path d="M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z"/>', userplus: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/>',
    paw: '<circle cx="6" cy="11" r="2"/><circle cx="10" cy="6" r="2"/><circle cx="15" cy="6" r="2"/><circle cx="19" cy="11" r="2"/><path d="M12 12c-3 0-5 3-5 5.5 0 2 2 2 3 1.5s3-.5 4 0 3 .5 3-1.5C17 15 15 12 12 12z"/>',
    seat: '<path d="M7 4v8h9l2 8M7 12v8M7 20h11"/>', cross: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
    heart: '<path d="M12 21s-8-5.5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.5-8 11-8 11z"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>', clip: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM9 12l2 2 4-4"/>',
    home: '<path d="M4 11 12 4l8 7v9H4z"/>', leaf: '<path d="M5 19C5 9 11 4 20 4c0 9-5 15-15 15zM5 19c3-4 6-6 9-8"/>',
  };
  const ic = (n, c) => `<svg class="ic ${c || ""}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[n]}</svg>`;
  const nd = (id) => NEEDS.find((n) => n.id === id);
  let seq = 0;

  function fresh() {
    return {
      tab: "directory", adj: false, q: "", ap: { div: "", dist: "", mat: false, type: "", src: "", acc: "", text: "" }, intentQs: [], recog: "", more: false, exp: false, page: 0,
      needs: [], needsAll: false, simple: false, dict: "idle", voice: false, fx: "normal", evfx: "ok", storage: "ok", offline: false, clipfx: "ok", motion: true,
      sel: null, detail: false, listScroll: 0, pf: null, back: null, planned: null, notes: {}, edit: null, noteDraft: "", noteErr: false,
      checks: CHECKS.map(() => false), saved: null, bq: [{ lang: "bn", text: BARTA_Q.bn }, { lang: "en", text: BARTA_Q.en }], bqfx: "one",
      nb: { area: "", radius: 10, gps: "idle", gpsFx: "denied", searched: false, area_key: "", view: "list", tiles: "ok", live: "ok", msel: null, px: 0, py: 0, z: 1 },
      dlg: null, ret: null, dirId: null, sos: { name: "", phone: "", addr: "", own: "", saved: false, err: null, clip: null, call: false, cc: false }, focus: null, scrollTo: null, announce: "",
    };
  }

  function createApp(frame, opts) {
    const uid = "a" + ++seq;
    const S = Object.assign({ lang: "en", theme: "garden", contrast: false, scale: 1, shell: "public" }, fresh(), opts || {});
    const T = (en, bn) => (S.lang === "bn" ? bn : en);
    const L = (o) => o[S.lang];
    const N = (x, d) => fmtN(x, S.lang, d);
    const Dt = (iso) => fmtDate(iso, S.lang);
    const P_ = (id) => `${uid}-${id}`;
    const fac = (id) => FAC.find((f) => f.id === id);

    /* ---------- data helpers ---------- */
    function parseIntent(raw) {
      const s = raw.toLowerCase(), r = { dist: "", mat: false, qs: [] };
      [["gazipur", /গাজীপুর|gazipur|টঙ্গী|tongi/], ["dhaka", /ঢাকা|dhaka/], ["sylhet", /সিলেট|sylhet/], ["rajshahi", /রাজশাহী|rajshahi/]].some(([k, re]) => (re.test(s) ? ((r.dist = k), true) : false));
      if (/মাতৃ|maternity/.test(s)) r.mat = true;
      if (/রাতে|রাত|night/.test(s)) r.qs.push("night");
      if (/প্রসব|delivery|birth/.test(s)) r.qs.push("del");
      if (/সিজার|caesarean|c-section/.test(s)) r.qs.push("cs");
      if (/রক্ত|blood/.test(s)) r.qs.push("blood");
      if (/নবজাতক|newborn/.test(s)) r.qs.push("nb");
      return r;
    }
    const qText = (id) => (id === "del" ? T("Are deliveries done here, and who attends them?", "এখানে প্রসব করানো হয় কি? কারা উপস্থিত থাকেন?") : L(BIRTH_Q.find((q) => q.id === id).t));
    const needAsk = (n) => T(`${L(n.l)}: is it available, and how do I arrange it?`, `${L(n.l)}: পাওয়া যায় কি? কীভাবে ব্যবস্থা করব?`);
    const relevant = () => (S.needs.length ? S.needs : ["step", "wc", "loop"]);
    function tally(f, ids) {
      const t = { verified: 0, reported: 0, unknown: 0 };
      ids.forEach((id) => { const s = f.acc[id] ? f.acc[id].s : "unknown"; if (s === "verified") t.verified++; else if (s === "unknown") t.unknown++; else t.reported++; });
      return t;
    }
    function results() {
      const a = S.ap;
      let r = FAC.filter((f) => {
        if (a.div && DIST[f.dist].div !== a.div) return false;
        if (a.dist && f.dist !== a.dist) return false;
        if (a.mat && !f.mat) return false;
        if (a.type && f.type !== a.type) return false;
        if (a.src && f.src !== a.src) return false;
        if (a.acc === "verified" && !Object.values(f.acc).some((x) => x.s === "verified")) return false;
        if (a.text && !(f.name.en + f.name.bn + f.area.en + f.area.bn).toLowerCase().includes(a.text.toLowerCase())) return false;
        return true;
      });
      if (S.fx === "sparse") r = r.filter((f) => f.id === "f3" || f.id === "f6");
      if (S.fx === "nomatch") r = [];
      if (S.needs.length) { const sc = (f) => { const t = tally(f, S.needs); return t.verified * 2 + t.reported; }; r = r.map((f, i) => [f, i]).sort((x, y) => sc(y[0]) - sc(x[0]) || x[1] - y[1]).map((x) => x[0]); }
      return r;
    }
    function nearby() {
      const key = S.nb.area_key;
      return key ? FAC.filter((f) => f.km[key] != null && f.km[key] <= S.nb.radius).sort((x, y) => x.km[key] - y.km[key]) : [];
    }

    /* ---------- atoms ---------- */
    const GL = { verified: "check", reported: "info", limited: "info", unavailable: "info", unknown: "help", fetching: "reset", unavail: "alert" };
    function stateOf(a) { if (S.evfx === "fetching") return "fetching"; if (S.evfx === "unavail") return "unavail"; return a ? a.s : "unknown"; }
    function stateText(a, s) {
      s = s || stateOf(a);
      if (s === "verified") return T(`Verified on ${Dt(a.date)} · ${a.src.en}`, `যাচাই করা হয়েছে ${Dt(a.date)} · ${a.src.bn}`);
      if (s === "reported") return T("Reported available · not verified", "সুবিধা আছে বলে উল্লেখ আছে · যাচাই হয়নি");
      if (s === "limited") return T("Reported limited · not verified", "সীমিত বলে উল্লেখ আছে · যাচাই হয়নি");
      if (s === "unavailable") return T("Reported not available · not verified", "নেই বলে উল্লেখ আছে · যাচাই হয়নি");
      if (s === "fetching") return T("Checking for verified details…", "যাচাই করা তথ্য দেখা হচ্ছে…");
      if (s === "unavail") return T("Verification details unavailable right now", "যাচাইয়ের তথ্য এখন পাওয়া যাচ্ছে না");
      return T("No information recorded", "তথ্য নথিভুক্ত নেই");
    }
    const cls = (s) => ({ verified: "ok", reported: "rep", limited: "rep", unavailable: "rep", unknown: "unk", fetching: "unk", unavail: "warn" }[s]);
    const srcBadge = (f) => `<span class="src">${ic("list")}<span>${esc(L(SRC[f.src]))}</span></span>`;
    function notice(kind, msg, extra) {
      const role = kind === "err" || kind === "warn" ? "alert" : "status";
      return `<div class="note n-${kind}" role="${role}">${ic({ err: "alert", warn: "alert", ok: "check", info: "info" }[kind])}<div><p>${msg}</p>${extra || ""}</div></div>`;
    }
    const btn = (a, label, o) => {
      o = o || {};
      const data = Object.entries(o.d || {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join("");
      return `<button type="button" class="btn ${o.c || ""}" data-a="${a}"${data}${o.dis ? " disabled" : ""}${o.pressed != null ? ` aria-pressed="${o.pressed}"` : ""}${o.exp != null ? ` aria-expanded="${o.exp}"` : ""}${o.id ? ` id="${P_(o.id)}"` : ""}${o.label ? ` aria-label="${esc(o.label)}"` : ""}>${o.i ? ic(o.i) : ""}${label ? `<span>${label}</span>` : ""}</button>`;
    };
    function sel(id, label, opts, cur) {
      return `<div class="fld"><label for="${P_(id)}">${label}</label><select id="${P_(id)}" data-c="${id}">${opts.map(([v, l]) => `<option value="${v}"${cur === v ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></div>`;
    }

    /* ---------- chrome ---------- */
    const MODS = [["Adapt", "অ্যাডাপ্ট"], ["Barta", "বার্তা"], ["Shonket", "সংকেত"], ["Jibonrekha", "জীবনরেখা"], ["Bujhi", "বুঝি"], ["Shusthota", "সুস্থতা"], ["Poth", "পথ"], ["Bondhon", "বন্ধন"]];
    function topbar() {
      const mods = S.shell === "app" ? `<nav class="mods" aria-label="${T("PROHOR modules", "প্রহরের মডিউল")}"><ul>${MODS.map((m, i) => `<li><span class="mod${i === 6 ? " cur" : ""}"${i === 6 ? ' aria-current="page"' : ""}>${T(m[0], m[1])}</span></li>`).join("")}</ul></nav>` : "";
      return `<header class="top"><div class="top-row"><span class="brand"><span class="logo">${ic("leaf")}</span><span class="bt"><b>PROHOR</b><small>${T("Poth", "পথ")}</small></span></span>
        <div class="top-r">${btn("langq", S.lang === "bn" ? "EN" : "বাং", { c: "icon", label: T("Switch to Bangla", "English-এ বদলান") })}${btn("adj", "", { c: "icon", i: "sliders", exp: S.adj, id: "adjbtn", label: T("Adjust how you use PROHOR", "আপনার মতো করে সাজান") })}
        <button type="button" class="btn sos" data-a="sos" id="${P_("sosbtn")}">${ic("phone")}<span>${T("Emergency", "জরুরি")}<span class="lg"> ${T("help", "সহায়তা")}</span></span></button></div></div>${mods}${S.adj ? adjust() : ""}</header>`;
    }
    function adjust() {
      const rad = (name, val, cur, lab) => `<label class="seg"><input type="radio" name="${P_(name)}" data-c="${name}" value="${val}"${cur === val ? " checked" : ""}><span>${lab}</span></label>`;
      return `<section class="adj" aria-label="${T("Adjust how you use PROHOR", "আপনার মতো করে সাজান")}"><h2>${T("Adjust how you use PROHOR", "আপনার মতো করে সাজান")}</h2>
        <fieldset><legend>${T("Language", "ভাষা")}</legend><div class="segs">${rad("lang", "en", S.lang, "English")}${rad("lang", "bn", S.lang, "বাংলা")}</div></fieldset>
        <fieldset><legend>${T("Look", "চেহারা")}</legend><div class="segs">${rad("theme", "garden", S.theme, "Quiet Garden")}${rad("theme", "rose", S.theme, "Original Rose")}${rad("theme", "mist", S.theme, "Morning Mist")}</div></fieldset>
        <fieldset><legend>${T("Text size", "লেখার আকার")}</legend><div class="segs">${rad("scale", "1", String(S.scale), "100%")}${rad("scale", "1.25", String(S.scale), "125%")}${rad("scale", "1.5", String(S.scale), "150%")}</div></fieldset>
        <div class="checks"><label class="opt"><input type="checkbox" data-c="contrast"${S.contrast ? " checked" : ""}><span>${T("Higher contrast", "বেশি কনট্রাস্ট")}</span></label>
        <label class="opt"><input type="checkbox" data-c="motion"${S.motion ? "" : " checked"}><span>${T("Reduce motion", "নড়াচড়া কমান")}</span></label>
        <label class="opt"><input type="checkbox" data-c="simple"${S.simple ? " checked" : ""}><span>${T("Fewer details on screen", "পর্দায় কম তথ্য")}</span></label></div>
        <p class="muted sm-t">${T("Changing these never clears what you typed or your care rights.", "এগুলো বদলালে আপনার লেখা বা সেবার অধিকার মুছে যাবে না।")}</p></section>`;
    }
    function nav() {
      const items = [["directory", "compass", T("Find", "খুঁজুন")], ["nearby", "pin", T("Nearby", "কাছে")], ["plan", "clip", T("Plan", "প্রস্তুতি")]];
      const full = { directory: T("Directory", "তালিকা"), nearby: T("Nearby", "কাছের সেবা"), plan: T("Plan a visit", "ভিজিটের প্রস্তুতি") };
      return `<div class="nav" role="tablist" aria-label="${T("Find care sections", "সেবা খুঁজুন বিভাগ")}">${items.map(([k, i, l]) => `<button type="button" role="tab" id="${P_("tab-" + k)}" aria-selected="${S.tab === k}" aria-controls="${P_("panel")}" tabindex="${S.tab === k ? 0 : -1}" data-a="tab" data-v="${k}" aria-label="${full[k]}">${ic(i)}<span class="nl">${l}</span><span class="nl2">${full[k]}</span></button>`).join("")}</div>`;
    }

    /* ---------- FIND ---------- */
    function hero() {
      const ex = ["গাজীপুরে মাতৃসেবা", "গাজীপুরে রাতে প্রসব"];
      const dict = S.dict === "denied" ? notice("info", T("Microphone permission was declined. You can type instead.", "মাইক্রোফোনের অনুমতি দেওয়া হয়নি। আপনি লিখেও খুঁজতে পারেন।")) : "";
      const voice = S.voice ? `<div class="voice">${ic("mic")}<div><p><strong>${T("From Prohor Voice (you confirmed)", "প্রহর ভয়েস থেকে (আপনি নিশ্চিত করেছেন)")}</strong></p><p lang="bn" class="qv">গাজীপুরে মাতৃসেবা</p><p class="sm-t">${T("Held in memory for this one search only. Not in the address bar, history or saved data.", "শুধু এই একটি অনুসন্ধানের জন্য স্মৃতিতে আছে। ঠিকানা-বারে, ইতিহাসে বা সংরক্ষিত তথ্যে নেই।")}</p>${btn("usevoice", T("Search with these words", "এই কথাগুলো দিয়ে খুঁজুন"), { c: "light sm" })}</div></div>` : "";
      return `<section class="hero"><svg class="art" viewBox="0 0 260 170" aria-hidden="true" focusable="false"><circle cx="205" cy="48" r="52" class="a-sun"/><path d="M-6 160C50 138 44 96 104 92s84-18 62-70" class="a-path"/><path d="M-6 160C50 138 44 96 104 92s84-18 62-70" class="a-dash"/><path d="M166 22c0-9 7-16 16-16s16 7 16 16c0 12-16 28-16 28s-16-16-16-28z" class="a-pin"/><circle cx="182" cy="22" r="6" class="a-pinc"/><path d="M20 120c10-26 34-30 40-30-2 22-14 34-40 30z" class="a-leaf"/><path d="M226 120c-14-18-30-18-36-16 4 16 14 24 36 16z" class="a-leaf"/></svg>
        <p class="eye">${T("Poth · care directory", "পথ · সেবার তালিকা")}</p><h1>${T("Find care that fits you", "আপনার উপযোগী সেবা খুঁজুন")}</h1>
        <p class="hl">${T("See what is known about a place, and what to ask before you go.", "প্রতিষ্ঠান সম্পর্কে কী জানা আছে আর যাওয়ার আগে কী জিজ্ঞেস করবেন, দেখুন।")}</p>
        <form class="sbox" data-form="search" role="search" aria-label="${T("Search the directory", "তালিকায় খুঁজুন")}"><label class="vh" for="${P_("q")}">${T("Name or area, or say what you need in your own words", "নাম বা এলাকা লিখুন, অথবা নিজের কথায় বলুন কী প্রয়োজন")}</label>
          ${ic("search", "lead")}<input id="${P_("q")}" data-i="q" type="search" value="${esc(S.q)}" autocomplete="off" placeholder="${T("Name, area or your own words", "নাম, এলাকা বা নিজের কথায়")}">
          ${btn("dictate", "", { c: "icon plain", i: "mic", label: T("Dictate", "বলে লিখুন") })}<button type="submit" class="btn pri go"><span>${T("Search", "খুঁজুন")}</span></button></form>
        <div class="exs"><span class="sm-t">${T("Try", "যেমন")}</span>${ex.map((e) => `<button type="button" class="pillx" lang="bn" data-a="ex" data-v="${esc(e)}">${esc(e)}</button>`).join("")}</div>
        <div id="${P_("dstat")}">${dict}</div>${voice}</section>`;
    }
    function needsBlock() {
      const list = S.needsAll ? NEEDS : NEEDS.slice(0, 6);
      const tile = (n) => { const on = S.needs.includes(n.id); return `<li><button type="button" class="tile${on ? " on" : ""}" data-a="need" data-id="${n.id}" aria-pressed="${on}"><span class="tic">${ic(n.i)}</span><span class="tl">${esc(L(n.s))}</span>${on ? ic("check", "tk") : ""}</button></li>`; };
      const body = S.needsAll
        ? FAMS.map((fm, fi) => `<h3 class="fam">${esc(L(fm))}</h3><ul class="tiles">${NEEDS.filter((n) => n.f === fi).map(tile).join("")}</ul>`).join("")
        : `<ul class="tiles">${list.map(tile).join("")}</ul>`;
      return `<section class="needs" aria-labelledby="${P_("nh")}"><div class="sec-h"><h2 id="${P_("nh")}">${T("What would help you at a visit?", "ভিজিটে আপনার কী সাহায্য করবে?")}</h2><p class="muted">${T("Optional. Pick any. We show what is known about each, and what to ask. This stays on your device.", "ঐচ্ছিক। যা খুশি বাছুন। প্রতিটি সম্পর্কে কী জানা আছে আর কী জিজ্ঞেস করবেন তা দেখানো হবে। এটি আপনার ডিভাইসেই থাকে।")}</p></div>${body}
        <div class="needs-f">${btn("needsall", S.needsAll ? T("Show fewer", "কম দেখান") : T(`Show all ${N(NEEDS.length)}`, `সব ${N(NEEDS.length)}টি দেখুন`), { c: "link", exp: S.needsAll })}${S.needs.length ? `<span class="sel-n" role="status">${T(`${N(S.needs.length)} chosen`, `${N(S.needs.length)}টি বাছা হয়েছে`)}</span>${btn("needsclear", T("Clear", "মুছুন"), { c: "link" })}` : ""}</div></section>`;
    }
    function chips() {
      const a = S.ap, out = [];
      const chip = (k, lab) => `<li><span class="chip">${esc(lab)}<button type="button" class="chip-x" data-a="rmchip" data-k="${k}" aria-label="${T("Remove filter", "ফিল্টার সরান")}: ${esc(lab)}">${ic("x")}</button></span></li>`;
      if (a.text) out.push(chip("text", `“${a.text}”`));
      if (a.div) out.push(chip("div", L(DIV[a.div])));
      if (a.dist) out.push(chip("dist", L(DIST[a.dist].n)));
      if (a.mat) out.push(chip("mat", T("Women's / maternity", "নারী / মাতৃসেবা")));
      if (a.type) out.push(chip("type", L(TYPES[a.type])));
      if (a.src) out.push(chip("src", L(SRC[a.src])));
      if (a.acc) out.push(chip("acc", T("Has a verified fact", "যাচাই করা তথ্য আছে")));
      return out.length ? `<div class="chips"><ul>${out.join("")}</ul>${btn("clearall", T("Clear all", "সব মুছুন"), { c: "link" })}</div>` : "";
    }
    function filters() {
      const a = S.ap;
      const dists = Object.entries(DIST).filter(([, d]) => !a.div || d.div === a.div).map(([k, d]) => [k, L(d.n)]);
      const more = S.more ? `<div class="more">
        ${sel("f-div", T("Division", "বিভাগ"), [["", T("All divisions", "সব বিভাগ")]].concat(Object.entries(DIV).map(([k, v]) => [k, L(v)])), a.div)}
        ${sel("f-type", T("Facility type", "প্রতিষ্ঠানের ধরন"), [["", T("Any type", "যেকোনো ধরন")]].concat(Object.entries(TYPES).map(([k, v]) => [k, L(v)])), a.type)}
        ${sel("f-src", T("Source", "উৎস"), [["", T("Any source", "যেকোনো উৎস")]].concat(Object.entries(SRC).map(([k, v]) => [k, L(v)])), a.src)}
        ${sel("f-acc", T("Access information", "প্রবেশের তথ্য"), [["", T("Any", "যেকোনো")], ["verified", T("Has a verified fact", "যাচাই করা তথ্য আছে")]], a.acc)}
        <p class="muted sm-t">${T("District filters match only the district recorded in a listing.", "জেলা ফিল্টার শুধু তালিকায় নথিভুক্ত জেলার সঙ্গে মেলে।")}</p></div>` : "";
      return `<div class="filters"><div class="fsel">${sel("f-dist", T("District", "জেলা"), [["", T("All districts", "সব জেলা")]].concat(dists), a.dist)}</div>
        <button type="button" class="btn tog" data-a="mat" aria-pressed="${a.mat}">${a.mat ? ic("check") : ic("heart")}<span>${T("Women's / maternity", "নারী / মাতৃসেবা")}</span></button>
        ${btn("more", T("More", "আরও"), { c: "ghost", i: "sliders", exp: S.more })}</div>${more}`;
    }
    function intentBox() {
      if (!S.intentQs.length && !S.recog) return "";
      const qs = S.intentQs.length ? `<p><strong>${T("Questions to ask when you call", "ফোন করলে যা জিজ্ঞেস করবেন")}</strong></p><ul class="qs">${S.intentQs.map((q) => `<li>${esc(qText(q))}</li>`).join("")}</ul><p class="sm-t">${T("These are questions, not claims. No place in this list is confirmed to offer any of them.", "এগুলো প্রশ্ন, দাবি নয়। এই তালিকার কোনো প্রতিষ্ঠান এসব সেবা দেয় বলে নিশ্চিত করা নেই।")}</p>` : "";
      return `<div class="intent" role="status">${S.recog ? `<p>${esc(S.recog)}</p>` : ""}${qs}</div>`;
    }
    function needStrip(f, ids) {
      const t = tally(f, ids);
      const dots = ids.slice(0, 6).map((id) => { const n = nd(id), s = stateOf(f.acc[id]); return `<span class="nc nc-${cls(s)}" title="${esc(L(n.l))}: ${esc(stateText(f.acc[id], s))}">${ic(n.i)}${ic(GL[s], "g")}<span class="vh">${esc(L(n.l))}: ${esc(stateText(f.acc[id], s))}</span></span>`; }).join("");
      const sum = [t.verified ? T(`${N(t.verified)} verified`, `${N(t.verified)}টি যাচাই করা`) : "", t.reported ? T(`${N(t.reported)} reported`, `${N(t.reported)}টি উল্লেখিত`) : "", t.unknown ? T(`${N(t.unknown)} to ask`, `${N(t.unknown)}টি জিজ্ঞেস করুন`) : ""].filter(Boolean).join(" · ");
      return `<span class="ns"><span class="ncs">${dots}</span><span class="nsum">${sum}</span></span>`;
    }
    function card(f) {
      const on = S.sel === f.id;
      return `<li><button type="button" class="card${on ? " on" : ""}" data-a="sel" data-id="${f.id}" aria-current="${on}">
        <span class="c-h"><span class="c-ic">${ic("cross")}</span><span class="c-t"><span class="nm">${esc(L(f.name))}</span><span class="meta">${esc(L(f.area))} · ${esc(L(TYPES[f.type]))}</span></span></span>
        <span class="c-s">${srcBadge(f)}${f.emerg ? `<span class="src em">${T("Emergency (map tag)", "জরুরি (মানচিত্রের ট্যাগ)")}</span>` : ""}</span>
        ${needStrip(f, relevant())}
        <span class="c-a">${T("Details and access", "বিস্তারিত ও প্রবেশের সুবিধা")}${ic("right")}</span></button></li>`;
    }
    function listBlock() {
      if (S.fx === "loading") return `<div class="skel" role="status" aria-busy="true"><p>${T("Loading listings…", "তালিকা আনা হচ্ছে…")}</p>${"<i></i>".repeat(3)}</div>`;
      if (S.fx === "error") return notice("err", T("Couldn't load listings. Your search and filters are kept.", "তালিকা আনা যায়নি। আপনার অনুসন্ধান ও ফিল্টার রাখা আছে।"), btn("retry", T("Try again", "আবার চেষ্টা করুন"), { c: "pri sm" }));
      const r = results();
      if (!r.length) return `<div class="empty"><h3>${T("No match in these listings", "এই তালিকাগুলোতে কোনো মিল পাওয়া যায়নি")}</h3><p>${T("That does not mean there is no care nearby. Listings are incomplete.", "এর মানে এই নয় যে কাছে সেবা নেই। তালিকাগুলো অসম্পূর্ণ।")}</p><div class="acts">${btn("clearall", T("Clear filters", "ফিল্টার মুছুন"), { c: "pri" })}${btn("tab", T("Search nearby", "কাছের সেবা খুঁজুন"), { d: { v: "nearby" } })}<a class="btn" href="#" data-a="noop">${ic("ext")}<span>${T("Official registry", "সরকারি নিবন্ধন")}</span></a></div></div>`;
      const size = 6, shown = S.exp ? r.slice(S.page * size, S.page * size + size) : r.slice(0, size), pages = Math.ceil(r.length / size);
      const sparse = r.length <= 2 ? `<p class="muted sm-t">${T("Only a few listings match. These sources are incomplete, so try fewer filters.", "অল্প কয়েকটি তালিকা মিলেছে। এই উৎসগুলো অসম্পূর্ণ, তাই ফিল্টার কমিয়ে দেখুন।")}</p>` : "";
      const more = r.length > size ? (S.exp ? `<div class="pager">${btn("pg", T("Previous", "আগের"), { d: { d: -1 }, dis: S.page === 0 })}<span>${T(`Page ${N(S.page + 1)} of ${N(pages)}`, `পৃষ্ঠা ${N(S.page + 1)} / ${N(pages)}`)}</span>${btn("pg", T("Next", "পরের"), { d: { d: 1 }, dis: S.page >= pages - 1 })}${btn("exp", T("Show fewer", "কম দেখান"), { c: "link" })}</div>` : `<div class="pager">${btn("exp", T(`Show all ${N(r.length)}`, `সব ${N(r.length)}টি দেখুন`), {})}</div>`) : "";
      const fit = S.needs.length ? `<p class="muted sm-t">${T("Sorted by how much is known about what you chose. Nothing is hidden.", "আপনার বাছাই সম্পর্কে কতটা জানা আছে সেই অনুযায়ী সাজানো। কিছুই লুকানো হয়নি।")}</p>` : "";
      return `<p class="count" role="status">${T(`${N(r.length)} listings`, `${N(r.length)}টি তালিকা`)} <span class="muted">· ${T("a place may appear in more than one source", "একই প্রতিষ্ঠান একাধিক উৎসে থাকতে পারে")}</span></p>${fit}${sparse}<ul class="cards">${shown.map(card).join("")}</ul>${more}`;
    }

    /* ---------- detail ---------- */
    function needRow(id, f) {
      const n = nd(id), a = f.acc[id], s = stateOf(a), mine = S.needs.includes(id);
      const ask = s === "unknown" ? `<p class="ask"><span class="askl">${T("Ask:", "জিজ্ঞেস করুন:")}</span> ${esc(needAsk(n))}</p>` : "";
      return `<li class="nrow${mine ? " mine" : ""}"><span class="nic nic-${cls(s)}">${ic(n.i)}</span><div><p class="nl-t"><strong>${esc(L(n.l))}</strong>${mine ? ` <span class="mine-t">${T("chosen by you", "আপনার বাছাই")}</span>` : ""}</p><p class="ev ev-${cls(s)}">${ic(GL[s])}<span>${esc(stateText(a, s))}</span></p>${ask}</div></li>`;
    }
    function contactGroup(f) {
      const ph = f.phone, items = [];
      const none = `<p class="ev ev-unk">${ic("help")}<span>${T("No information recorded", "তথ্য নথিভুক্ত নেই")}</span></p>`;
      if (ph.s === "listed") items.push(`<li><span class="k">${T("Phone", "ফোন")}</span><b><bdi>${esc(ph.v)}</bdi></b><p class="ev ev-rep">${ic("info")}<span>${T("Listed by the source · not confirmed", "উৎসে তালিকাভুক্ত · নিশ্চিত করা হয়নি")}</span></p></li>`);
      else if (ph.s === "conflict") items.push(`<li><span class="k">${T("Phone", "ফোন")}</span><b><bdi>${esc(ph.v)}</bdi> ${T("or", "অথবা")} <bdi>${esc(ph.alt)}</bdi></b><p class="ev ev-warn">${ic("alert")}<span>${T(`Sources disagree: the registry lists one number, the ${L(ph.altSrc)} lists another. Ask which is right.`, `উৎসগুলো মেলে না: নিবন্ধনে এক নম্বর, ${L(ph.altSrc)}-এ অন্য নম্বর। কোনটি ঠিক তা জিজ্ঞেস করুন।`)}</span></p></li>`);
      else items.push(`<li><span class="k">${T("Phone", "ফোন")}</span>${none}</li>`);
      items.push(f.hours.s === "listed" ? `<li><span class="k">${T("Hours", "সময়")}</span><b>${esc(L(f.hours.v))}</b><p class="ev ev-rep">${ic("info")}<span>${T("Source-listed · may have changed", "উৎসে উল্লেখ · বদলে যেতে পারে")}</span></p></li>` : `<li><span class="k">${T("Hours", "সময়")}</span>${none}</li>`);
      items.push(f.addr.s === "listed" ? `<li><span class="k">${T("Address", "ঠিকানা")}</span><b>${esc(L(f.addr.v))}</b></li>` : `<li><span class="k">${T("Address", "ঠিকানা")}</span>${none}</li>`);
      return `<section class="grp tint-a" id="${P_("sec-c")}" aria-labelledby="${P_("g-c")}"><h3 id="${P_("g-c")}" tabindex="-1">${ic("phone")}${T("Contact", "যোগাযোগ")}</h3><ul class="kv">${items.join("")}</ul>
        <div class="acts">${ph.s !== "none" ? btn("callfac", T("Call (off in preview)", "ফোন (প্রিভিউতে বন্ধ)"), { c: "pri", i: "phone", dis: true }) : ""}${btn("dir", T("Directions", "দিকনির্দেশ"), { i: "pin", d: { id: f.id } })}</div>
        <p class="src-line">${srcBadge(f)} <span class="muted sm-t">${T(`Listed ${Dt(f.srcDate)}`, `তালিকাভুক্ত ${Dt(f.srcDate)}`)}</span></p></section>`;
    }
    function accessGroup(f) {
      const mine = S.needs.length ? `<h4 class="fam">${T("What you chose", "আপনার বাছাই")}</h4><ul class="nrows">${S.needs.map((id) => needRow(id, f)).join("")}</ul>` : "";
      const rest = NEEDS.filter((n) => !S.needs.includes(n.id));
      const groups = FAMS.map((fm, fi) => { const ns = rest.filter((n) => n.f === fi); return ns.length ? `<h4 class="fam">${esc(L(fm))}</h4><ul class="nrows">${ns.map((n) => needRow(n.id, f)).join("")}</ul>` : ""; }).join("");
      const retry = S.evfx === "unavail" ? `<div class="acts">${btn("evok", T("Try again", "আবার চেষ্টা করুন"), {})}</div>` : "";
      return `<section class="grp" id="${P_("sec-a")}" aria-labelledby="${P_("g-a")}"><h3 id="${P_("g-a")}" tabindex="-1">${ic("wheel")}${T("Access", "প্রবেশের সুবিধা")}</h3>${mine}${S.needs.length ? `<details class="allneeds"><summary>${T("All other access details", "অন্যান্য সব প্রবেশের তথ্য")}</summary>${groups}</details>` : groups}${retry}
        <p class="muted sm-t">${T("A verified fact describes one feature on the date shown. It does not promise the exact entrance, current staffing or availability.", "যাচাই করা তথ্য নির্দিষ্ট তারিখে একটি সুবিধার কথা বলে। এটি সঠিক প্রবেশদ্বার, বর্তমান কর্মী বা প্রাপ্যতার নিশ্চয়তা দেয় না।")}</p></section>`;
    }
    function askGroup(f) {
      const unknown = [];
      if (f.phone.s !== "listed") unknown.push(T("phone number", "ফোন নম্বর"));
      if (f.hours.s !== "listed") unknown.push(T("opening hours", "খোলার সময়"));
      if (f.addr.s !== "listed") unknown.push(T("address", "ঠিকানা"));
      const n = S.notes[f.id] || {};
      const qrows = BIRTH_Q.map((q) => {
        const note = n[q.id], ed = S.edit && S.edit.fid === f.id && S.edit.q === q.id;
        let body;
        if (ed) body = `<label for="${P_("nt-" + q.id)}">${T("What you were told by phone", "ফোনে যা জানলেন")}</label><textarea id="${P_("nt-" + q.id)}" data-i="note" rows="2">${esc(S.noteDraft)}</textarea>${S.noteErr ? notice("err", T("Couldn't save on this device. Your note stays on screen until you leave this page.", "এই ডিভাইসে সংরক্ষণ করা যায়নি। এই পাতা ছাড়ার আগে পর্যন্ত লেখাটি পর্দায় থাকবে।")) : ""}<div class="acts">${btn("notesave", T("Save note", "নোট রাখুন"), { c: "pri sm", d: { q: q.id } })}${btn("notecancel", T("Cancel", "বাতিল"), { c: "sm" })}</div>`;
        else if (note) body = `<p class="told"><strong>${T(`Told by phone on ${Dt(note.date)}`, `ফোনে জানা · ${Dt(note.date)}`)}</strong></p><p lang="${langOf(note.text)}">${esc(note.text)}</p><p class="muted sm-t">${T("Your own note, saved on this device only. It does not change the public record.", "আপনার নিজের নোট, শুধু এই ডিভাইসে রাখা। এটি জনসাধারণের তথ্য বদলায় না।")}</p><div class="acts">${btn("noteedit", T("Edit", "সম্পাদনা"), { c: "sm", d: { q: q.id } })}${btn("noterm", T("Remove note", "নোট সরান"), { c: "sm", d: { q: q.id } })}</div>`;
        else body = btn("noteadd", T("Add what you were told by phone", "ফোনে যা জানলেন লিখে রাখুন"), { c: "link", i: "plus", d: { q: q.id } });
        return `<li class="q"><p>${esc(L(q.t))}</p>${body}</li>`;
      }).join("");
      return `<section class="grp tint-b" id="${P_("sec-q")}" aria-labelledby="${P_("g-q")}"><h3 id="${P_("g-q")}" tabindex="-1">${ic("chat")}${T("Ask before you go", "যাওয়ার আগে জেনে নিন")}</h3>
        ${unknown.length ? `<p>${T("Not recorded for this place:", "এই প্রতিষ্ঠানের জন্য নথিভুক্ত নেই:")} <strong>${esc(unknown.join(T(", ", "، ")))}</strong></p>` : ""}<ul class="qlist">${qrows}</ul>
        <p class="links"><a href="#" data-a="noop">${T("First 24 hours (Shonket)", "প্রথম ২৪ ঘণ্টা (সংকেত)")}</a> · <a href="#" data-a="noop">${T("Transport and blood donors", "যাতায়াত ও রক্তদাতা")}</a></p></section>`;
    }
    function detail() {
      const f = fac(S.sel);
      if (!f) return `<div class="detail emptyd">${ic("compass", "big")}<p>${T("Choose a place to see what is known about it, and what to ask.", "কোনো প্রতিষ্ঠান বেছে নিন, দেখুন কী জানা আছে আর কী জিজ্ঞেস করবেন।")}</p></div>`;
      const isPlanned = S.planned === f.id, t = tally(f, relevant());
      return `<article class="detail" aria-labelledby="${P_("dn")}">
        <div class="d-h">${btn("back", T("Back", "ফিরুন"), { c: "ghost backbtn", i: "back" })}<span class="c-ic big">${ic("cross")}</span><h2 id="${P_("dn")}" tabindex="-1">${esc(L(f.name))}</h2>
        <p class="meta">${esc(L(f.area))} · ${esc(L(TYPES[f.type]))}${f.emerg ? ` · <span class="tagx">${T("Emergency (map tag)", "জরুরি (মানচিত্রের ট্যাগ)")}</span>` : ""}</p>
        <p class="fit">${S.needs.length ? T("For what you chose:", "আপনার বাছাই অনুযায়ী:") : T("At a glance:", "এক নজরে:")} <b>${T(`${N(t.verified)} verified`, `${N(t.verified)}টি যাচাই করা`)}</b> · ${T(`${N(t.reported)} reported`, `${N(t.reported)}টি উল্লেখিত`)} · ${T(`${N(t.unknown)} to ask`, `${N(t.unknown)}টি জিজ্ঞেস করুন`)}</p>
        <p class="cover sm-t">${f.src === "osm" ? T("From the community map. A map point may be the centre of a site, and tags describe the map record, not what the place can do.", "কমিউনিটি মানচিত্র থেকে। মানচিত্রের বিন্দু এলাকার কেন্দ্র হতে পারে, আর ট্যাগ মানচিত্রের তথ্য বোঝায়, প্রতিষ্ঠান কী পারে তা নয়।") : T("From the DGHS registry. A listing says the place exists, not what care it can give today.", "ডিজিএইচএস নিবন্ধন থেকে। তালিকা বলে প্রতিষ্ঠানটি আছে, আজ কী সেবা দিতে পারবে তা নয়।")}</p>
        <div class="jump" role="group" aria-label="${T("Jump to", "যান")}">${btn("jump", T("Contact", "যোগাযোগ"), { c: "pillb", d: { t: "g-c" } })}${btn("jump", T("Access", "প্রবেশ"), { c: "pillb", d: { t: "g-a" } })}${btn("jump", T("Ask", "জিজ্ঞাসা"), { c: "pillb", d: { t: "g-q" } })}</div></div>
        ${contactGroup(f)}${accessGroup(f)}${askGroup(f)}
        <div class="cta"><div class="cta-in">${btn("prep", T("Prepare a visit here", "এখানে ভিজিটের প্রস্তুতি নিন"), { c: "pri", i: "right" })}${btn("planned", isPlanned ? T("Remove planned birth facility", "বেছে রাখা প্রতিষ্ঠান সরান") : T("Plan birth here", "প্রসবের জন্য বেছে রাখুন"), { i: "heart", pressed: isPlanned })}</div>
        <p class="sm-t muted">${T("“Planned birth facility” is saved on this device only. It is not a booking, and the place has not been told.", "“প্রসবের জন্য বেছে রাখা প্রতিষ্ঠান” শুধু এই ডিভাইসে রাখা হয়। এটি বুকিং নয়, প্রতিষ্ঠানকে কিছু জানানো হয়নি।")}</p></div></article>`;
    }
    function directory() {
      return `<div class="dir${S.detail ? " show-detail" : ""}"><div class="listcol">${hero()}${needsBlock()}<div class="sec-h2"><h2 class="vh">${T("Results", "ফলাফল")}</h2>${filters()}${chips()}${intentBox()}</div><div id="${P_("res")}" tabindex="-1">${listBlock()}</div></div><div class="detailcol">${detail()}</div></div>`;
    }

    /* ---------- NEARBY ---------- */
    function gpsMsg() {
      const m = { asking: ["info", T("Waiting for your device to ask permission…", "আপনার ডিভাইসের অনুমতির জন্য অপেক্ষা করা হচ্ছে…")], denied: ["warn", T("Location was not shared. You can search by area instead.", "অবস্থান জানানো হয়নি। এলাকার নাম দিয়ে খুঁজতে পারেন।")], timeout: ["warn", T("Your device took too long to find your position. Search by area instead.", "আপনার অবস্থান খুঁজে পেতে ডিভাইসের অনেক সময় লাগছে। এলাকার নাম দিয়ে খুঁজুন।")], unavailable: ["warn", T("This device can't provide a position. Search by area instead.", "এই ডিভাইস অবস্থান দিতে পারছে না। এলাকার নাম দিয়ে খুঁজুন।")], ok: ["ok", T("Using your device position (about 40 m accuracy). It is not saved.", "আপনার ডিভাইসের অবস্থান ব্যবহার হচ্ছে (প্রায় ৪০ মিটার নির্ভুলতা)। এটি সংরক্ষণ হয় না।")] }[S.nb.gps];
      return m ? notice(m[0], m[1]) : "";
    }
    function srcLabel() {
      if (S.offline) return notice("warn", T("You're offline. Showing the saved snapshot already on this device.", "আপনি অফলাইনে আছেন। এই ডিভাইসে আগে থেকে থাকা সংরক্ষিত তথ্য দেখানো হচ্ছে।"));
      if (S.nb.live === "fail") return notice("warn", T(`Saved snapshot from ${Dt("2026-11-30")} only. Live community-map data couldn't be reached.`, `শুধু ${Dt("2026-11-30")} তারিখের সংরক্ষিত তথ্য। কমিউনিটি মানচিত্রের লাইভ তথ্য পাওয়া যায়নি।`), `<a class="btn sm" href="#" data-a="noop">${ic("ext")}<span>${T("Refresh live (opens external service)", "লাইভ তথ্য আনুন (বাইরের সেবা খুলবে)")}</span></a>`);
      return `<p class="srcl">${ic("info")}<span>${T(`Live community-map data plus saved snapshot (${Dt("2026-11-30")})`, `কমিউনিটি মানচিত্রের লাইভ তথ্য ও সংরক্ষিত তথ্য (${Dt("2026-11-30")})`)}</span></p>`;
    }
    function nbCard(f, i) {
      const k = S.nb.area_key, on = S.nb.msel === f.id;
      return `<li><button type="button" class="card${on ? " on" : ""}" data-a="nbsel" data-id="${f.id}" aria-current="${on}"><span class="c-h"><span class="pinn">${N(i + 1)}</span><span class="c-t"><span class="nm">${esc(L(f.name))}</span><span class="meta">${esc(L(TYPES[f.type]))}${f.emerg ? ` · ${T("Emergency (map tag)", "জরুরি (মানচিত্রের ট্যাগ)")}` : ""}</span></span><span class="dist">${N(f.km[k], 1)}<small>${T("km", "কিমি")}</small></span></span>
        <span class="c-s">${srcBadge(f)}</span>${needStrip(f, relevant())}<span class="c-a">${T("Details and access", "বিস্তারিত ও প্রবেশের সুবিধা")}${ic("right")}</span></button></li>`;
    }
    function mapBlock(res) {
      const { px, py, z } = S.nb, tf = S.nb.tiles === "fail";
      const pins = res.map((f, i) => `<button type="button" class="pin${S.nb.msel === f.id ? " on" : ""}" style="left:${(f.pos[0] - 180 + px) * z + 180}px;top:${(f.pos[1] - 120 + py) * z + 120}px" data-a="pin" data-id="${f.id}" aria-label="${esc(L(f.name))}, ${N(f.km[S.nb.area_key], 1)} ${T("km", "কিমি")}">${N(i + 1)}</button>`).join("");
      const ctl = (a, ico, lab, d) => `<button type="button" class="btn icon" data-a="${a}"${d ? ` data-d="${d}"` : ""} aria-label="${lab}">${ic(ico)}</button>`;
      const f = fac(S.nb.msel);
      return `<div class="mapw"><div class="mapbar" role="group" aria-label="${T("Map controls", "মানচিত্র নিয়ন্ত্রণ")}">${ctl("pan", "left", T("Pan left", "বাঁয়ে সরান"), "l")}${ctl("pan", "up", T("Pan up", "উপরে সরান"), "u")}${ctl("pan", "down", T("Pan down", "নিচে সরান"), "d")}${ctl("pan", "right", T("Pan right", "ডানে সরান"), "r")}${ctl("zoom", "plus", T("Zoom in", "বড় করুন"), "1")}${ctl("zoom", "minus", T("Zoom out", "ছোট করুন"), "-1")}${ctl("mapreset", "reset", T("Reset map", "মানচিত্র আগের অবস্থায়"))}<a class="btn" href="#" data-a="noop">${ic("ext")}<span>${T("Open full map", "পূর্ণ মানচিত্র")}</span></a></div>
        ${tf ? notice("warn", T("Map tiles couldn't load. The list has every place.", "মানচিত্রের ছবি আসেনি। তালিকায় সব প্রতিষ্ঠান আছে।")) : ""}
        <div class="map${tf ? " nt" : ""}" role="group" aria-label="${T("Schematic map. Every place here is also in the list.", "নকশা মানচিত্র। এখানকার সব প্রতিষ্ঠান তালিকায়ও আছে।")}"><span class="you">${T("Search centre", "অনুসন্ধানের কেন্দ্র")}</span>${pins}</div>
        <p class="attr-o">© OpenStreetMap contributors · ODbL <span class="muted">(${T("demo schematic, not real tiles", "ডেমো নকশা, আসল টাইল নয়")})</span></p>
        ${f ? `<div class="mcard"><p class="nm">${esc(L(f.name))}</p><p class="meta">${N(f.km[S.nb.area_key], 1)} ${T("km straight line · no travel time shown", "কিমি সরলরেখায় · যাতায়াতের সময় দেখানো হয় না")}</p><div class="acts">${btn("prepn", T("Prepare a visit here", "এখানে ভিজিটের প্রস্তুতি নিন"), { c: "pri", d: { id: f.id } })}${btn("dir", T("Directions", "দিকনির্দেশ"), { i: "pin", d: { id: f.id } })}${f.phone.s !== "none" ? btn("callfac", T("Call (off in preview)", "ফোন (প্রিভিউতে বন্ধ)"), { i: "phone", dis: true }) : ""}</div><p class="src-line">${srcBadge(f)}</p></div>` : ""}</div>`;
    }
    function nearbyView() {
      const res = nearby(), cap = 5, shown = res.slice(0, cap);
      let body;
      if (!S.nb.searched) body = `<div class="empty soft">${ic("pin", "big")}<p>${T("Enter an area or city, then search. Or use your location if you are comfortable.", "এলাকা বা শহরের নাম লিখে খুঁজুন। চাইলে আপনার অবস্থানও ব্যবহার করতে পারেন।")}</p></div>`;
      else if (!res.length) body = `<div class="empty"><h3>${T("No places found in this radius", "এই ব্যাসার্ধে কোনো প্রতিষ্ঠান পাওয়া যায়নি")}</h3><p>${T("Try a bigger radius or a nearby area.", "ব্যাসার্ধ বাড়ান বা আশপাশের এলাকা দিন।")}</p></div>`;
      else {
        const seg = `<div class="segs two" role="group" aria-label="${T("Show as", "দেখুন")}">${["list", "map"].map((v) => `<button type="button" class="seg-b" data-a="nbview" data-v="${v}" aria-pressed="${S.nb.view === v}">${ic(v === "list" ? "list" : "map")}<span>${v === "list" ? T("List", "তালিকা") : T("Map (optional)", "মানচিত্র (ঐচ্ছিক)")}</span></button>`).join("")}</div>`;
        body = `${srcLabel()}<p class="count" role="status">${T(`${N(res.length)} places within ${N(S.nb.radius)} km`, `${N(S.nb.radius)} কিমির মধ্যে ${N(res.length)}টি প্রতিষ্ঠান`)} <span class="muted">· ${T("nearest first, straight line, no travel time", "নিকটতম আগে, সরলরেখা, যাতায়াতের সময় নয়")}</span></p>${res.length > cap ? `<p class="muted sm-t">${T(`Showing the nearest ${N(cap)} of ${N(res.length)}. Narrow the radius to see others.`, `${N(res.length)}টির মধ্যে নিকটতম ${N(cap)}টি। অন্যগুলো দেখতে ব্যাসার্ধ কমান।`)}</p>` : ""}${seg}
          ${S.nb.view === "map" ? mapBlock(shown) : ""}<ul class="cards">${shown.map(nbCard).join("")}</ul>`;
      }
      return `<div class="nbv"><section class="head tint-a"><h1>${T("Care near you", "কাছের সেবা")}</h1><p class="muted">${T("Search around a place you choose. Results come from the community map plus a saved snapshot.", "আপনার বেছে নেওয়া জায়গার চারপাশে খুঁজুন। ফলাফল আসে কমিউনিটি মানচিত্র ও সংরক্ষিত তথ্য থেকে।")}</p>
        <form class="nbf" data-form="nb"><div class="fld"><label for="${P_("nb-area")}">${T("Area or city", "এলাকা বা শহর")}</label><div class="sbox light">${ic("pin", "lead")}<input id="${P_("nb-area")}" data-i="nbarea" value="${esc(S.nb.area)}" autocomplete="off" placeholder="${T("e.g. Gazipur", "যেমন: গাজীপুর")}"></div></div>
        ${sel("nb-r", T("Radius", "ব্যাসার্ধ"), [["5", T("5 km", "৫ কিমি")], ["10", T("10 km", "১০ কিমি")], ["25", T("25 km", "২৫ কিমি")]], String(S.nb.radius))}
        <div class="acts"><button type="submit" class="btn pri">${ic("search")}<span>${T("Search this area", "এই এলাকায় খুঁজুন")}</span></button>${btn("gps", T("Use my location", "আমার অবস্থান ব্যবহার করুন"), { i: "pin", id: "gps" })}</div></form>
        <div id="${P_("gpsst")}">${gpsMsg()}</div><p class="muted sm-t">${ic("lock", "inl")}${T("Your position is used only for this search. It is not saved or sent to anyone in this preview.", "আপনার অবস্থান শুধু এই অনুসন্ধানে ব্যবহার হয়। এই প্রিভিউতে এটি সংরক্ষণ বা কাউকে পাঠানো হয় না।")}</p></section>
        <div id="${P_("nbres")}" tabindex="-1">${body}</div></div>`;
    }

    /* ---------- PLAN ---------- */
    function ring(done) {
      const r = 30, c = 2 * Math.PI * r, off = c * (1 - done / 8);
      return `<svg class="ring" viewBox="0 0 80 80" role="img" aria-label="${T(`${done} of 8 done`, `${N(8)}টির মধ্যে ${N(done)}টি হয়েছে`)}"><circle cx="40" cy="40" r="${r}" class="r-bg"/><circle cx="40" cy="40" r="${r}" class="r-fg" stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 40 40)"/><text x="40" y="46" text-anchor="middle" class="r-t">${N(done)}/${N(8)}</text></svg>`;
    }
    function planView() {
      const f = fac(S.pf), done = S.checks.filter(Boolean).length;
      const place = f ? `<div class="pplace"><span class="c-ic big">${ic("cross")}</span><div><p class="nm">${esc(L(f.name))}</p><p class="meta">${esc(L(f.area))} · ${esc(L(TYPES[f.type]))}</p><p class="src-line">${srcBadge(f)}</p>${f.phone.s !== "none" ? `<p class="ev ev-rep">${ic("info")}<span>${T("Phone listed, not confirmed:", "ফোন তালিকাভুক্ত, নিশ্চিত নয়:")} <bdi>${esc(f.phone.v)}</bdi></span></p>` : ""}<div class="acts">${btn("rmplace", T("Remove place", "প্রতিষ্ঠান সরান"), { i: "x" })}${btn("callfac", T("Call (off in preview)", "ফোন (প্রিভিউতে বন্ধ)"), { i: "phone", dis: true })}</div></div></div>`
        : `<p class="muted">${T("No place chosen. You can prepare without one, or choose a place below.", "কোনো প্রতিষ্ঠান বাছা হয়নি। প্রতিষ্ঠান ছাড়াই প্রস্তুতি নিতে পারেন, অথবা নিচে থেকে বাছুন।")}</p>`;
      const choose = `<div class="fld"><label for="${P_("pf")}">${T("Choose a place for this visit", "এই ভিজিটের জন্য প্রতিষ্ঠান বাছুন")}</label><select id="${P_("pf")}" data-c="pf"><option value="">${T("No place yet", "এখনো বাছা হয়নি")}</option>${FAC.map((x) => `<option value="${x.id}"${S.pf === x.id ? " selected" : ""}>${esc(L(x.name))}</option>`).join("")}</select></div>`;
      const groups = GROUPS.map((g, gi) => `<fieldset class="cg"><legend>${esc(L(g))}</legend>${CHECKS.map((c, i) => (c.g === gi ? `<label class="chk"><input type="checkbox" data-c="chk" data-i="${i}"${S.checks[i] ? " checked" : ""}><span>${esc(L(c.t))}</span></label>` : "")).join("")}</fieldset>`).join("");
      const st = { saved: notice("ok", T("Saved in this tab. It is cleared when you close the tab.", "এই ট্যাবে রাখা হয়েছে। ট্যাব বন্ধ করলে মুছে যাবে।")), restored: notice("info", T("Restored your saved checks from this tab.", "এই ট্যাবে রাখা আপনার টিক ফিরিয়ে আনা হয়েছে।")), cleared: notice("info", T("Checks cleared.", "টিকগুলো মুছে ফেলা হয়েছে।")), failed: notice("err", T("Couldn't save in this tab because the browser blocks storage. Your ticks stay on screen only.", "ব্রাউজার সংরক্ষণ আটকে দেওয়ায় এই ট্যাবে রাখা যায়নি। টিকগুলো শুধু পর্দায় থাকবে।")) }[S.saved] || "";
      const bq = S.storage === "blocked" ? notice("warn", T("Saved questions can't be read because this browser blocks storage.", "এই ব্রাউজার সংরক্ষণ আটকে দেওয়ায় সংরক্ষিত প্রশ্ন পড়া যাচ্ছে না।")) : S.bqfx === "empty" || !S.bq.length ? `<p class="muted">${T("No saved questions in this tab yet. Save one from Barta and it will appear here.", "এই ট্যাবে এখনো কোনো প্রশ্ন রাখা নেই। বার্তা থেকে রাখলে এখানে দেখা যাবে।")}</p>` : `<ul class="bql">${S.bq.map((q, i) => `<li lang="${q.lang}" dir="auto"><p>${esc(q.text)}</p>${btn("bqrm", T("Remove", "সরান"), { c: "link", d: { i } })}</li>`).join("")}</ul>`;
      const needsCard = S.needs.length ? `<section class="grp tint-a"><h2>${T("Your access needs to ask about", "আপনার জানার বিষয়")}</h2><ul class="nrows">${S.needs.map((id) => { const n = nd(id); return `<li class="nrow"><span class="nic nic-unk">${ic(n.i)}</span><div><p class="nl-t"><strong>${esc(L(n.l))}</strong></p>${f ? `<p class="ev ev-${cls(stateOf(f.acc[id]))}">${ic(GL[stateOf(f.acc[id])])}<span>${esc(stateText(f.acc[id]))}</span></p>` : ""}</div></li>`; }).join("")}</ul></section>` : "";
      return `<div class="planv">${S.back ? btn("backres", T("Back to results", "ফলাফলে ফিরুন"), { c: "ghost", i: "back" }) : ""}
        <section class="head tint-a pl-h"><div><h1>${T("Get ready for your visit", "ভিজিটের জন্য প্রস্তুত হোন")}</h1><p class="muted">${T("This stays with you. Nothing is sent to the place.", "এটি আপনার কাছেই থাকে। প্রতিষ্ঠানকে কিছু পাঠানো হয় না।")}</p></div>${ring(done)}</section>
        <section class="grp"><h2>${T("Place", "প্রতিষ্ঠান")}</h2>${place}${choose}<p class="muted sm-t">${S.planned ? T(`Planned birth facility (saved on this device): ${L(fac(S.planned).name)}. This is separate from the place for this visit, and it is not a booking.`, `প্রসবের জন্য বেছে রাখা প্রতিষ্ঠান (এই ডিভাইসে রাখা): ${L(fac(S.planned).name)}। এটি এই ভিজিটের প্রতিষ্ঠান থেকে আলাদা, আর এটি বুকিং নয়।`) : T("The place above is only for this visit. It is not your planned birth facility and not a booking.", "উপরের প্রতিষ্ঠান শুধু এই ভিজিটের জন্য। এটি আপনার প্রসবের জন্য বেছে রাখা প্রতিষ্ঠান নয়, বুকিংও নয়।")}</p></section>${needsCard}
        <section class="grp"><h2>${T("Checks", "যা দেখে নেবেন")} <span class="cnt" role="status">${T(`${N(done)} of ${N(8)} done`, `${N(8)}টির মধ্যে ${N(done)}টি হয়েছে`)}</span></h2>${groups}
          <div class="acts">${btn("save", T("Save in this tab", "এই ট্যাবে রাখুন"), { c: "pri" })}${btn("clear", T("Clear checks", "টিক মুছুন"), {})}${btn("prt", T("Preview print", "প্রিন্টের আগে দেখুন"), { i: "print" })}</div><div id="${P_("pst")}" tabindex="-1">${st}</div>
          <p class="muted sm-t">${T("Only the eight ticks are saved, not the place, your questions or health details.", "শুধু আটটি টিক রাখা হয়। প্রতিষ্ঠান, আপনার প্রশ্ন বা স্বাস্থ্যতথ্য রাখা হয় না।")}</p></section>
        <section class="grp"><h2>${T("Your saved questions from Barta", "বার্তা থেকে রাখা আপনার প্রশ্ন")}</h2>${bq}<p class="links"><a href="#" data-a="noop">${T("Back to Barta", "বার্তায় ফিরুন")}</a></p></section></div>`;
    }

    /* ---------- dialogs ---------- */
    const phoneOk = (p) => /^01[3-9]\d{8}$/.test(p.replace(/[\s-]/g, "").replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d)));
    const dlgHead = (t) => `<div class="dlg-h"><h2 id="${P_("dh")}" tabindex="-1">${t}</h2><button type="button" class="btn icon" data-a="dlgx" aria-label="${T("Close", "বন্ধ করুন")}">${ic("x")}</button></div>`;
    function sosDlg() {
      const s = S.sos, err = s.err || {};
      const fld = (k, lab, ph) => `<div class="fld"><label for="${P_("s-" + k)}">${lab}</label><input id="${P_("s-" + k)}" data-i="s-${k}" value="${esc(s[k])}" ${err[k] ? `aria-invalid="true" aria-describedby="${P_("e-" + k)}"` : ""} autocomplete="off" placeholder="${ph}">${err[k] ? `<p class="fe" id="${P_("e-" + k)}">${err[k]}</p>` : ""}</div>`;
      const msg = `${T("I need help.", "আমার সাহায্য দরকার।")} ${s.own || ""}`.trim();
      return `<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="${P_("dh")}"><div class="dlg-in">${dlgHead(T("Emergency help in Bangladesh", "বাংলাদেশে জরুরি সহায়তা"))}
        <div class="alertbox"><p class="big-t"><strong>${T("If you or your baby may be in danger, call 999 now.", "আপনি বা আপনার শিশু বিপদে আছেন মনে হলে এখনই ৯৯৯-এ ফোন করুন।")}</strong></p><p>${T("Do not wait to use this app. Go to the nearest emergency service if you can.", "এই অ্যাপ ব্যবহারের জন্য অপেক্ষা করবেন না। পারলে নিকটতম জরুরি সেবায় যান।")}</p>
          ${btn("call999", T("Call 999", "৯৯৯-এ ফোন করুন"), { c: "sos lg", i: "phone", id: "c999" })}${s.call ? notice("info", T("Preview only: nothing was dialled. In the live product this is a phone link to 999.", "শুধু প্রিভিউ: কোনো ফোন করা হয়নি। আসল পণ্যে এটি ৯৯৯-এর ফোন লিংক।")) : ""}
          <p class="sm-t">${T("Source:", "সূত্র:")} <a href="https://www.police.gov.bd/en/hot_line_number" target="_blank" rel="noopener">${T("Bangladesh Police hotline list", "বাংলাদেশ পুলিশের হটলাইন তালিকা")}</a> · <span class="tagx">${T("Wording pending clinical review", "ভাষা চিকিৎসা-পর্যালোচনার অপেক্ষায়")}</span></p></div>
        <h3>${T("Your own emergency contact (optional)", "আপনার নিজের জরুরি যোগাযোগ (ঐচ্ছিক)")}</h3>
        <p class="privacy">${ic("lock", "inl")}<span><strong>${T("Before you save:", "সংরক্ষণের আগে:")}</strong> ${T("this is kept only in this browser. On a shared device, other people using it could see it.", "এটি শুধু এই ব্রাউজারে থাকে। অন্যের সঙ্গে ডিভাইস ব্যবহার করলে তারা এটি দেখতে পারেন।")}</span></p>
        <form data-form="sos" novalidate>${fld("name", T("Name", "নাম"), "")}${fld("phone", T("Mobile number", "মোবাইল নম্বর"), "01XXXXXXXXX")}${fld("addr", T("Their address or landmark", "তাঁর ঠিকানা বা চেনা জায়গা"), "")}${fld("own", T("Your own address or landmark", "আপনার নিজের ঠিকানা বা চেনা জায়গা"), "")}
          <div class="acts"><button type="submit" class="btn pri">${T("Save on this device", "এই ডিভাইসে রাখুন")}</button>${btn("sosclear", T("Clear", "মুছুন"), {})}</div></form>
        <div id="${P_("sst")}">${s.err && s.err.storage ? notice("err", s.err.storage) : s.saved ? notice("ok", T("Saved in this browser only.", "শুধু এই ব্রাউজারে রাখা হয়েছে।")) : ""}</div>
        ${s.saved ? `<div class="acts">${btn("callsaved", T(`Call ${s.name || "contact"}`, `${s.name || "যোগাযোগ"}-কে ফোন করুন`), { i: "phone", dis: !phoneOk(s.phone) })}<a class="btn" href="#" data-a="noop">${ic("ext")}<span>${T("Address on map (external)", "ঠিকানা মানচিত্রে (বাইরের)")}</span></a></div>${s.cc ? notice("info", T("Preview only: nothing was dialled.", "শুধু প্রিভিউ: কোনো ফোন করা হয়নি।")) : ""}` : ""}
        <h3>${T("Message to send yourself", "নিজের জন্য বার্তা")}</h3><p class="msgbox" lang="${S.lang}">${esc(msg)}</p><div class="acts">${btn("sosclip", T("Copy message", "বার্তা কপি করুন"), { i: "copy" })}</div>
        <div id="${P_("cl")}">${s.clip === "ok" ? notice("ok", T("Copied. You still need to send it.", "কপি হয়েছে। এটি আপনাকেই পাঠাতে হবে।")) : s.clip === "fail" ? notice("err", T("Couldn't copy. Select the message above and copy it yourself.", "কপি করা যায়নি। উপরের বার্তাটি নির্বাচন করে নিজে কপি করুন।")) : ""}</div>
        <p class="muted sm-t">${T("This help works without sign-in, AI, a map or your location.", "এই সহায়তা সাইন-ইন, এআই, মানচিত্র বা অবস্থান ছাড়াই কাজ করে।")}</p></div></div>`;
    }
    function printDlg() {
      const f = fac(S.pf);
      return `<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="${P_("dh")}"><div class="dlg-in">${dlgHead(T("Print preview", "প্রিন্টের আগে দেখুন"))}
        <p class="muted sm-t">${T("This prints the whole preparation section exactly as shown, including the chosen place and saved questions. Choosing fields to print is a future idea.", "এখানে দেখানো পুরো প্রস্তুতির অংশ যেমন আছে তেমনই প্রিন্ট হবে, বাছা প্রতিষ্ঠান ও সংরক্ষিত প্রশ্নসহ। কী কী প্রিন্ট হবে তা বাছাই করা ভবিষ্যতের ভাবনা।")}</p>
        <div class="paper"><h3>${T("Visit preparation", "ভিজিটের প্রস্তুতি")}</h3><p>${f ? esc(L(f.name)) + " · " + esc(L(f.area)) : T("No place chosen", "কোনো প্রতিষ্ঠান বাছা হয়নি")}</p>${f ? `<p class="meta">${esc(L(SRC[f.src]))}</p>` : ""}
          <ul class="pchk">${CHECKS.map((c, i) => `<li>${S.checks[i] ? "☑" : "☐"} ${esc(L(c.t))}</li>`).join("")}</ul><p><strong>${T("My questions", "আমার প্রশ্ন")}</strong></p><ul>${S.bq.map((q) => `<li lang="${q.lang}" dir="auto">${esc(q.text)}</li>`).join("")}</ul><p class="sm-t">${T("Demo data. Printed on", "ডেমো তথ্য। প্রিন্টের তারিখ")} ${Dt(TODAY)}</p></div>
        <div class="acts">${btn("noop", T("Print (off in preview)", "প্রিন্ট (প্রিভিউতে বন্ধ)"), { c: "pri", i: "print", dis: true })}${btn("dlgx", T("Close", "বন্ধ করুন"), {})}</div></div></div>`;
    }
    function dirDlg() {
      const f = fac(S.dirId);
      return `<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="${P_("dh")}"><div class="dlg-in sm">${dlgHead(T("Open directions?", "দিকনির্দেশ খুলবেন?"))}
        <p>${T("This leaves PROHOR and opens an external map for:", "এটি প্রহর ছেড়ে একটি বাইরের মানচিত্র খুলবে, গন্তব্য:")}</p><p class="nm">${esc(L(f.name))}</p><p class="meta">${esc(L(f.area))}</p>
        <p class="muted sm-t">${T("Only the place is shared with the map service, not your notes or checks. The map point may be the centre of the site, not the exact entrance.", "মানচিত্র সেবার সঙ্গে শুধু প্রতিষ্ঠান শেয়ার হয়, আপনার নোট বা টিক নয়। মানচিত্রের বিন্দু এলাকার কেন্দ্র হতে পারে, সঠিক প্রবেশদ্বার নয়।")}</p>
        <div class="acts">${btn("noop", T("Open external map (off in preview)", "বাইরের মানচিত্র খুলুন (প্রিভিউতে বন্ধ)"), { c: "pri", i: "ext", dis: true })}${btn("dlgx", T("Cancel", "বাতিল"), {})}</div></div></div>`;
    }

    /* ---------- render ---------- */
    function render() {
      const app = frame.querySelector(".app"), sc = app ? app.scrollTop : 0;
      frame.setAttribute("lang", S.lang);
      frame.dataset.theme = S.theme; frame.dataset.contrast = S.contrast ? "more" : ""; frame.dataset.motion = S.motion ? "" : "reduced"; frame.dataset.simple = S.simple ? "1" : "";
      frame.style.setProperty("--scale", S.scale);
      const view = S.tab === "directory" ? directory() : S.tab === "nearby" ? nearbyView() : planView();
      const off = S.offline ? notice("warn", T("You're offline. Searches that need the internet will wait; saved details on this device still work.", "আপনি অফলাইনে আছেন। ইন্টারনেট লাগে এমন অনুসন্ধান অপেক্ষা করবে; এই ডিভাইসে রাখা তথ্য কাজ করবে।")) : "";
      const dlg = S.dlg === "sos" ? sosDlg() : S.dlg === "print" ? printDlg() : S.dlg === "dir" ? dirDlg() : "";
      frame.innerHTML = `<div class="shell"${dlg ? " inert" : ""}><div class="app">${topbar()}<main class="main"><div class="demo">${T("Preview with synthetic demo data. Calls, messages and account saving are switched off.", "সিনথেটিক ডেমো তথ্য দিয়ে প্রিভিউ। ফোন, বার্তা ও অ্যাকাউন্টে সংরক্ষণ বন্ধ আছে।")}</div>${off}<div role="tabpanel" id="${P_("panel")}" aria-labelledby="${P_("tab-" + S.tab)}">${view}</div></main></div>${nav()}</div>${dlg}<div class="sr" aria-live="polite">${esc(S.announce)}</div>`;
      const na = frame.querySelector(".app");
      if (na) na.scrollTop = S.scrollTo != null ? S.scrollTo : sc;
      S.scrollTo = null;
      if (S.focus) { const el = frame.querySelector(S.focus); if (el) el.focus(); S.focus = null; }
    }
    const live = (m) => { S.announce = m; };

    /* ---------- actions ---------- */
    function openDlg(kind, ret) { S.dlg = kind; S.ret = ret; S.focus = `#${P_("dh")}`; }
    function closeDlg() { S.dlg = null; S.focus = S.ret || null; S.ret = null; S.dirId = null; }
    function setFilter(k, v) { S.ap[k] = v; S.page = 0; S.exp = false; }
    const persist = () => S.storage !== "blocked";
    const acts = {
      noop() {},
      adj() { S.adj = !S.adj; S.focus = `#${P_("adjbtn")}`; },
      langq() { S.lang = S.lang === "bn" ? "en" : "bn"; S.focus = `[data-a=langq]`; },
      tab(d) { if (S.tab !== d.v) { S.tab = d.v; S.focus = `#${P_("tab-" + d.v)}`; S.scrollTo = 0; } },
      sos() { openDlg("sos", `#${P_("sosbtn")}`); },
      dlgx() { closeDlg(); },
      search() { runSearch(S.q); },
      ex(d) { S.q = d.v; runSearch(d.v); },
      usevoice() { S.q = "গাজীপুরে মাতৃসেবা"; S.voice = false; runSearch(S.q); },
      dictate() { S.dict = "denied"; S.focus = `#${P_("q")}`; live(T("Microphone declined. Type instead.", "মাইক্রোফোন বন্ধ। লিখে খুঁজুন।")); },
      need(d) { S.needs = S.needs.includes(d.id) ? S.needs.filter((x) => x !== d.id) : S.needs.concat(d.id); S.focus = `[data-a=need][data-id=${d.id}]`; live(T(`${S.needs.length} chosen`, `${N(S.needs.length)}টি বাছা হয়েছে`)); },
      needsall() { S.needsAll = !S.needsAll; S.focus = `[data-a=needsall]`; },
      needsclear() { S.needs = []; S.focus = `[data-a=needsall]`; },
      mat() { setFilter("mat", !S.ap.mat); S.focus = `[data-a=mat]`; },
      more() { S.more = !S.more; S.focus = `[data-a=more]`; },
      rmchip(d) { setFilter(d.k, d.k === "mat" ? false : ""); if (d.k === "text") S.q = ""; S.focus = `#${P_("q")}`; },
      clearall() { S.ap = { div: "", dist: "", mat: false, type: "", src: "", acc: "", text: "" }; S.q = ""; S.intentQs = []; S.recog = ""; if (S.fx === "nomatch") S.fx = "normal"; S.page = 0; S.exp = false; S.focus = `#${P_("q")}`; },
      exp() { S.exp = !S.exp; S.page = 0; S.focus = `[data-a=exp]`; },
      pg(d) { S.page = Math.max(0, S.page + Number(d.d)); },
      retry() { S.fx = "normal"; live(T("Listings loaded", "তালিকা এসেছে")); },
      evok() { S.evfx = "ok"; },
      sel(d) { const app = frame.querySelector(".app"); S.listScroll = app ? app.scrollTop : 0; S.sel = d.id; S.detail = true; S.scrollTo = 0; S.focus = `#${P_("dn")}`; },
      back() { S.detail = false; S.scrollTo = S.listScroll; S.focus = `[data-a=sel][data-id="${S.sel}"]`; },
      jump(d) { S.focus = `#${P_(d.t)}`; S.scrollTo = null; },
      noteadd(d) { S.edit = { fid: S.sel, q: d.q }; S.noteDraft = ""; S.noteErr = false; S.focus = `#${P_("nt-" + d.q)}`; },
      noteedit(d) { S.edit = { fid: S.sel, q: d.q }; S.noteDraft = (S.notes[S.sel] || {})[d.q].text; S.noteErr = false; S.focus = `#${P_("nt-" + d.q)}`; },
      notecancel() { const q = S.edit && S.edit.q; S.edit = null; S.noteErr = false; S.focus = q ? `[data-a=noteadd][data-q=${q}],[data-a=noteedit][data-q=${q}]` : null; },
      notesave(d) {
        if (!S.noteDraft.trim()) return;
        if (!persist()) { S.noteErr = true; S.focus = `#${P_("nt-" + d.q)}`; return; }
        S.notes[S.sel] = Object.assign({}, S.notes[S.sel], { [d.q]: { text: S.noteDraft.trim(), date: TODAY } });
        S.edit = null; S.noteErr = false; S.focus = `[data-a=noteedit][data-q=${d.q}]`; live(T("Note saved on this device", "নোট এই ডিভাইসে রাখা হয়েছে"));
      },
      noterm(d) { const n = Object.assign({}, S.notes[S.sel]); delete n[d.q]; S.notes[S.sel] = n; S.focus = `[data-a=noteadd][data-q=${d.q}]`; live(T("Note removed", "নোট সরানো হয়েছে")); },
      planned() { S.planned = S.planned === S.sel ? null : S.sel; S.focus = `[data-a=planned]`; live(S.planned ? T("Planned birth facility set on this device", "প্রসবের জন্য প্রতিষ্ঠান এই ডিভাইসে বেছে রাখা হয়েছে") : T("Planned birth facility removed", "প্রসবের জন্য বেছে রাখা প্রতিষ্ঠান সরানো হয়েছে")); },
      prep() { S.back = { fid: S.sel, scroll: S.listScroll, detail: S.detail }; S.pf = S.sel; S.tab = "plan"; S.scrollTo = 0; S.focus = `#${P_("tab-plan")}`; },
      prepn(d) { S.back = null; S.pf = d.id; S.tab = "plan"; S.scrollTo = 0; S.focus = `#${P_("tab-plan")}`; },
      backres() { const b = S.back; S.tab = "directory"; S.detail = b ? b.detail : false; S.scrollTo = b ? b.scroll : 0; S.focus = b ? (b.detail && frame.clientWidth < 820 ? `#${P_("dn")}` : `[data-a=sel][data-id="${b.fid}"]`) : null; S.back = null; },
      rmplace() { S.pf = null; S.focus = `#${P_("pf")}`; },
      save() { S.saved = persist() ? "saved" : "failed"; S.focus = `#${P_("pst")}`; },
      clear() { S.checks = CHECKS.map(() => false); S.saved = "cleared"; S.focus = `#${P_("pst")}`; },
      prt() { openDlg("print", `[data-a=prt]`); },
      bqrm(d) { S.bq = S.bq.filter((_, i) => i !== Number(d.i)); },
      dir(d) { S.dirId = d.id || S.sel; openDlg("dir", `[data-a=dir][data-id="${d.id}"]`); },
      gps() { S.nb.gps = S.nb.gpsFx; if (S.nb.gps === "ok") { S.nb.area = ""; S.nb.area_key = "gazipur"; S.nb.searched = true; } else S.focus = `#${P_("nb-area")}`; },
      nbview(d) { S.nb.view = d.v; S.focus = `[data-a=nbview][data-v=${d.v}]`; },
      nbsel(d) { S.nb.msel = d.id; },
      pin(d) { S.nb.msel = d.id; S.focus = `[data-a=pin][data-id=${d.id}]`; },
      pan(d) { const st = 40, n = S.nb; if (d.d === "l") n.px = Math.min(120, n.px + st); if (d.d === "r") n.px = Math.max(-120, n.px - st); if (d.d === "u") n.py = Math.min(120, n.py + st); if (d.d === "d") n.py = Math.max(-120, n.py - st); S.focus = `[data-a=pan][data-d=${d.d}]`; },
      zoom(d) { S.nb.z = Math.max(0.6, Math.min(2, S.nb.z + 0.4 * Number(d.d))); S.focus = `[data-a=zoom][data-d="${d.d}"]`; },
      mapreset() { Object.assign(S.nb, { px: 0, py: 0, z: 1 }); S.focus = `[data-a=mapreset]`; },
      call999() { S.sos.call = true; S.focus = `#${P_("c999")}`; },
      callsaved() { S.sos.cc = true; },
      sosclear() { Object.assign(S.sos, { name: "", phone: "", addr: "", own: "", saved: false, err: null, clip: null, cc: false }); S.focus = `#${P_("s-name")}`; },
      sosclip() { S.sos.clip = S.clipfx === "ok" ? "ok" : "fail"; },
    };
    function runSearch(raw) {
      raw = raw.trim(); S.page = 0; S.exp = false; S.detail = false;
      const it = parseIntent(raw);
      S.intentQs = it.qs; S.recog = "";
      if (it.dist || it.mat || it.qs.length) {
        S.ap.text = "";
        if (it.dist) { S.ap.dist = it.dist; S.ap.div = ""; }
        if (it.mat) S.ap.mat = true;
        const bits = [it.dist ? L(DIST[it.dist].n) : "", it.mat ? T("Women's / maternity", "নারী / মাতৃসেবা") : ""].filter(Boolean);
        S.recog = bits.length ? T(`We understood: ${bits.join(" + ")}. Check the filters below.`, `আমরা বুঝেছি: ${bits.join(" + ")}। নিচের ফিল্টার দেখে নিন।`) : "";
      } else S.ap.text = raw;
      live(T(`${results().length} listings`, `${N(results().length)}টি তালিকা`));
      S.focus = `#${P_("res")}`;
    }
    function nbSearch() {
      const raw = S.nb.area.trim(), it = parseIntent(raw);
      S.nb.area_key = it.dist || (raw ? "none" : ""); S.nb.searched = !!raw; S.nb.msel = null; S.focus = `#${P_("nbres")}`;
    }
    function sosSave() {
      const s = S.sos, e = {};
      if (s.phone && !phoneOk(s.phone)) e.phone = T("Enter an 11-digit Bangladesh mobile number starting with 01.", "০১ দিয়ে শুরু ১১ সংখ্যার বাংলাদেশি মোবাইল নম্বর দিন।");
      if (!s.phone && !s.addr && !s.name && !s.own) e.name = T("Add at least one detail to save, or leave this empty.", "রাখতে অন্তত একটি তথ্য দিন, নয়তো খালি রাখুন।");
      if (Object.keys(e).length) { s.err = e; s.saved = false; S.focus = `#${P_("s-" + Object.keys(e)[0])}`; return; }
      if (!persist()) { s.err = { storage: T("Couldn't save because this browser blocks storage. Nothing was saved.", "ব্রাউজার সংরক্ষণ আটকে দেওয়ায় রাখা যায়নি। কিছুই রাখা হয়নি।") }; s.saved = false; return; }
      s.err = null; s.saved = true;
    }

    /* ---------- events ---------- */
    frame.addEventListener("click", (e) => {
      const b = e.target.closest("[data-a]");
      if (!b || b.disabled) return;
      if (b.tagName === "A") e.preventDefault();
      const fn = acts[b.dataset.a];
      if (fn) { fn(b.dataset); render(); }
    });
    frame.addEventListener("change", (e) => {
      const el = e.target, c = el.dataset.c;
      if (!c) return;
      if (c === "lang") S.lang = el.value; else if (c === "theme") S.theme = el.value; else if (c === "scale") S.scale = Number(el.value);
      else if (c === "contrast") S.contrast = el.checked; else if (c === "motion") S.motion = !el.checked; else if (c === "simple") S.simple = el.checked;
      else if (c === "f-dist") setFilter("dist", el.value); else if (c === "f-div") setFilter("div", el.value); else if (c === "f-type") setFilter("type", el.value);
      else if (c === "f-src") setFilter("src", el.value); else if (c === "f-acc") setFilter("acc", el.value);
      else if (c === "nb-r") S.nb.radius = Number(el.value);
      else if (c === "pf") { S.pf = el.value || null; S.back = null; }
      else if (c === "chk") { S.checks[Number(el.dataset.i)] = el.checked; S.saved = null; S.focus = `[data-c=chk][data-i="${el.dataset.i}"]`; render(); return; }
      if (["f-dist", "f-div", "f-type", "f-src", "f-acc", "nb-r", "pf"].includes(c)) S.focus = "#" + el.id;
      if (["lang", "theme", "scale"].includes(c)) S.focus = `[data-c=${c}][value="${el.value}"]`;
      if (["contrast", "motion", "simple"].includes(c)) S.focus = `[data-c=${c}]`;
      render();
    });
    frame.addEventListener("input", (e) => {
      const el = e.target, i = el.dataset.i;
      if (!i) return;
      if (i === "q") S.q = el.value; else if (i === "note") S.noteDraft = el.value; else if (i === "nbarea") S.nb.area = el.value; else if (i.startsWith("s-")) S.sos[i.slice(2)] = el.value;
    });
    frame.addEventListener("submit", (e) => {
      e.preventDefault();
      const k = e.target.dataset.form;
      if (k === "search") runSearch(S.q); else if (k === "nb") nbSearch(); else if (k === "sos") sosSave();
      render();
    });
    frame.addEventListener("keydown", (e) => {
      if (S.dlg) {
        if (e.key === "Escape") { closeDlg(); render(); return; }
        if (e.key === "Tab") {
          const f = [...frame.querySelector(".dlg").querySelectorAll("button:not([disabled]),input,select,textarea,a[href]")];
          if (!f.length) return;
          const first = f[0], last = f[f.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
        return;
      }
      const tab = e.target.closest('[role="tab"]');
      if (tab && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) {
        const ks = ["directory", "nearby", "plan"];
        let i = ks.indexOf(tab.dataset.v);
        i = e.key === "Home" ? 0 : e.key === "End" ? 2 : (i + (e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 2)) % 3;
        e.preventDefault(); S.tab = ks[i]; S.focus = `#${P_("tab-" + ks[i])}`; render();
      }
    });

    render();
    return {
      S, render,
      set(patch) { Object.assign(S, patch); render(); },
      reset(patch) { const keep = { lang: S.lang, theme: S.theme, contrast: S.contrast, scale: S.scale, shell: S.shell }; Object.keys(S).forEach((k) => delete S[k]); Object.assign(S, fresh(), keep, patch || {}); render(); },
    };
  }
  window.PothCreate = createApp;
})();
