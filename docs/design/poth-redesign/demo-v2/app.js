/* Poth demo v2 ("ভোর" theme). Prototype: synthetic data, no network, no storage. AI outputs are canned demos. */
(function () {
  "use strict";
  const D = window.POTH;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const html = document.documentElement;
  const bn = (v) => String(v).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d]);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const byId = (id) => D.places.find((p) => p.id === id);

  const S = {
    q: "", area: "", division: "", gps: false, need: "", asks: new Set(),
    access: new Set(), verifiedOnly: false, kinds: new Set(), h24: false, emerg: false, src: "",
    sort: "near", mode: "list", saved: new Set(),
    plan: { visit: null, birth: null, backup: null, purpose: "", checks: new Set(), bag: new Set(), qs: D.bartaQuestions.map((x) => ({ ...x })) },
  };

  /* ---------------- utilities ---------------- */
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast.t);
    toast.t = setTimeout(() => t.classList.remove("show"), 2800);
  }
  function openDialog(d, opener) { d._opener = opener || document.activeElement; d.showModal(); }
  const needObj = () => D.needs.find((n) => n.id === S.need) || D.needs[0];
  const hasLoc = () => S.gps || !!S.area;
  const listenBtn = (label) => `<button type="button" class="btn ghost sm listen" data-demo="পড়ে শোনানো: ${esc(label)}"><span aria-hidden="true">🔊</span> শুনুন</button>`;

  /* ---------------- find: parse & filter ---------------- */
  function parse(raw) {
    let rest = raw.trim();
    const hit = (re, fn) => { if (re.test(rest)) { fn(); rest = rest.replace(re, " "); } };
    hit(/প্রসব(ের)?|ডেলিভারি/g, () => (S.need = "birth"));
    hit(/চেকআপ/g, () => (S.need = "checkup"));
    hit(/আল্ট্রাসাউন্ড|স্ক্যান|পরীক্ষা/g, () => (S.need = "scan"));
    hit(/শিশু|নবজাতক/g, () => { S.need = "baby"; S.asks.add("newborn"); });
    hit(/ওষুধ|ফার্মেসি/g, () => (S.need = "medicine"));
    hit(/রাতে/g, () => S.asks.add("night"));
    hit(/সিজার(িয়ান)?/g, () => S.asks.add("caesarean"));
    hit(/রক্ত/g, () => S.asks.add("blood"));
    hit(/হুইলচেয়ার|সিঁড়ি/g, () => S.access.add("wheelchair"));
    D.areas.forEach((a) => hit(new RegExp(a + "(ে|এ)?", "g"), () => { S.area = a; $("#area").value = a; }));
    rest = rest.replace(/\b(হাসপাতাল|এমন|করায়|কাছে|আমার|জন্য|যেখানে)\b/g, " ").replace(/(হাসপাতাল|এমন|করায়|কাছে|আমার|জন্য|যেখানে)/g, " ");
    S.q = rest.replace(/\s+/g, " ").trim();
  }

  function results() {
    const n = needObj();
    const list = D.places.filter((p) => {
      if (S.q && !(p.name.includes(S.q) || p.area.includes(S.q))) return false;
      if (S.area && p.area !== S.area) return false;
      if (S.division && p.district !== S.division && !(S.division === "ঢাকা" && ["ঢাকা", "গাজীপুর"].includes(p.district))) return false;
      if (n.kinds && !n.kinds.includes(p.kind)) return false;
      if (S.kinds.size && !S.kinds.has(p.kind)) return false;
      if (S.h24 && p.h24 !== true) return false;
      if (S.emerg && !p.emergency) return false;
      if (S.src && p.src !== S.src) return false;
      if (S.verifiedOnly && S.access.size && ![...S.access].every((a) => p.verified.includes(a))) return false;
      return true;
    });
    return list.sort((a, b) => (S.sort === "name" ? a.name.localeCompare(b.name, "bn") : a.km - b.km));
  }

  /* ---------------- find: render ---------------- */
  function metaLine(p) {
    const where = hasLoc() ? `${bn(p.km.toFixed(1))} কিমি দূরে` : `${p.district} জেলা`;
    const hrs = p.h24 === true ? "২৪ ঘণ্টা খোলা বলে উল্লেখ" : p.h24 === false ? "নির্দিষ্ট সময়ে খোলা" : "সময় জানা নেই";
    return `<span class="kind">${esc(D.kinds[p.kind].label)}</span><span>${where}</span><span>${hrs}</span>`;
  }
  function srcTag(p) {
    return p.src === "registry"
      ? `<span class="src ok"><span aria-hidden="true">✓</span> DGHS রেজিস্ট্রি</span>`
      : `<span class="src com"><span aria-hidden="true">◐</span> কমিউনিটি মানচিত্র · যাচাই হয়নি</span>`;
  }
  function accTag(p, k) {
    const s = D.status[p.access[k]];
    const v = p.verified.includes(k) ? " · যাচাইকৃত" : "";
    return `<span class="acc ${s.cls}"><b aria-hidden="true">${s.mark}</b>${esc(D.access[k].short)}: ${esc(s.text)}${v}</span>`;
  }
  function matchLine(p) {
    if (!S.access.size) return "";
    const ks = [...S.access];
    const yes = ks.filter((k) => p.access[k] === "yes").length;
    const unk = ks.filter((k) => p.access[k] === "unknown").length;
    return `<p class="match">আপনার ${bn(ks.length)}টি প্রয়োজনের ${bn(yes)}টি আছে বলে উল্লেখ, ${bn(unk)}টি জানা নেই — ফোনে জেনে নিন</p>`;
  }
  function row(p, i) {
    const keys = S.access.size ? [...S.access] : ["wheelchair"];
    const saved = S.saved.has(p.id);
    return `<li class="ri" id="ri-${p.id}" data-pid="${p.id}">
      <span class="ri-num" aria-hidden="true">${bn(i + 1)}</span>
      <div>
        <p class="ri-meta">${metaLine(p)}</p>
        <h3>${esc(p.name)} <span class="sr-only">(নমুনা)</span></h3>
        <p class="ri-addr">${esc(p.area)}, ${esc(p.district)}</p>
        <p class="facts-line">${srcTag(p)}${keys.map((k) => accTag(p, k)).join("")}${p.emergency ? '<span class="tag-emerg">✚ জরুরি (মানচিত্রের ট্যাগ)</span>' : ""}</p>
        ${matchLine(p)}
      </div>
      <div class="ri-act">
        ${p.phone ? `<button type="button" class="btn line sm" data-demo="কল">কল করুন</button>` : `<span class="nophone">ফোন নম্বর নেই</span>`}
        <button type="button" class="btn ghost sm" data-save="${p.id}" aria-pressed="${saved}">${saved ? "♥ রাখা হয়েছে" : "♡ রাখুন"}</button>
        ${listenBtn(p.name)}
        <button type="button" class="btn primary sm push" data-open="${p.id}">বিস্তারিত ও প্রস্তুতি →</button>
      </div>
    </li>`;
  }

  function renderNeeds() {
    $("#needRow").innerHTML = D.needs.map((n) => `<button type="button" class="need" data-need="${n.id}" aria-pressed="${S.need === n.id}"><span class="aac" aria-hidden="true">${n.aac}</span>${esc(n.label)}</button>`).join("");
  }
  function renderRail() {
    const counts = (k) => D.places.filter((p) => p.kind === k).length;
    $("#kindList").innerHTML = Object.entries(D.kinds).map(([k, v]) => `<label class="check"><input type="checkbox" data-kind="${k}" ${S.kinds.has(k) ? "checked" : ""}> ${esc(v.label)} <span class="cnt">${bn(counts(k))}</span></label>`).join("");
    $("#needAccess").innerHTML = Object.entries(D.access).map(([k, v]) => `<label class="check"><input type="checkbox" data-access="${k}" ${S.access.has(k) ? "checked" : ""}> ${esc(v.label)}</label>`).join("");
    $("#verifiedOnly").checked = S.verifiedOnly; $("#h24").checked = S.h24; $("#emerg").checked = S.emerg;
    $$('[name="src"]').forEach((r) => (r.checked = r.value === S.src));
  }
  function renderUnderstood() {
    const chips = [];
    if (S.area) chips.push(["area", `এলাকা: ${S.area}`]);
    if (S.need) chips.push(["need", `কিসের জন্য: ${needObj().label}`]);
    S.asks.forEach((a) => chips.push(["ask:" + a, `জিজ্ঞেস করবেন: ${D.asks[a].replace(/[?।]/g, "")}`]));
    S.access.forEach((a) => chips.push(["acc:" + a, `প্রয়োজন: ${D.access[a].short}`]));
    if (S.q) chips.push(["q", `নাম: “${S.q}”`]);
    $("#understood").hidden = !chips.length || !$("#q").value.trim();
    $("#uChips").innerHTML = chips.map(([k, l]) => `<button type="button" class="u-chip" data-unchip="${esc(k)}" aria-label="${esc(l)} — সরান">${esc(l)} <span aria-hidden="true">✕</span></button>`).join("");
  }
  function renderApplied() {
    const a = [];
    S.access.forEach((k) => a.push(["acc:" + k, D.access[k].short]));
    if (S.verifiedOnly) a.push(["verified", "শুধু যাচাইকৃত"]);
    S.kinds.forEach((k) => a.push(["kind:" + k, D.kinds[k].label]));
    if (S.h24) a.push(["h24", "২৪ ঘণ্টা"]);
    if (S.emerg) a.push(["emerg", "জরুরি ট্যাগ"]);
    if (S.src) a.push(["src", S.src === "registry" ? "DGHS রেজিস্ট্রি" : "কমিউনিটি মানচিত্র"]);
    if (S.gps) a.push(["gps", "আমার অবস্থান"]);
    $("#applied").innerHTML = a.map(([k, l]) => `<button type="button" data-unchip="${esc(k)}" aria-label="${esc(l)} ফিল্টার সরান">${esc(l)} ✕</button>`).join("");
    const fc = a.length - (S.gps ? 1 : 0);
    $("#fCount").hidden = !fc; $("#fCount").textContent = bn(fc);
  }
  function renderResults() {
    const list = results();
    const where = S.gps ? "আপনার আশেপাশে" : S.area ? `${S.area} এলাকায়` : S.division ? `${S.division} বিভাগে` : "সব এলাকায়";
    $("#resCount").textContent = `${where} ${bn(list.length)}টি জায়গা`;
    $("#rows").innerHTML = list.length ? list.map(row).join("") : `<li class="empty"><h3>এই খোঁজে কিছু পাওয়া যায়নি</h3><p class="note">কোন ফিল্টার বেশি কড়া হয়েছে দেখে নিন, অথবা পুরো এলাকায় দেখুন।</p><div class="row"><button type="button" class="btn line" data-reset="filters">ফিল্টার কমান</button><button type="button" class="btn line" data-reset="all">সব এলাকায় দেখুন</button></div></li>`;
    $("#pins").innerHTML = list.map((p, i) => `<button type="button" class="pin" style="left:${p.x}%;top:${p.y}%" data-open="${p.id}" data-pin="${p.id}" aria-label="${bn(i + 1)}. ${esc(p.name)}, ${bn(p.km.toFixed(1))} কিমি">${bn(i + 1)}</button>`).join("");
    $("#me").hidden = !S.gps;
    $("#moreBtn").hidden = !list.length;
    renderApplied(); renderUnderstood();
  }
  function renderFind() {
    renderNeeds(); renderResults();
    $("#workspace").dataset.mode = S.mode;
    $("#listBtn").setAttribute("aria-pressed", S.mode === "list");
    $("#mapBtn").setAttribute("aria-pressed", S.mode === "map");
  }

  /* ---------------- detail panel ---------------- */
  function scriptQuestions(p) {
    const qs = [];
    (needObj().asks || []).forEach((a) => S.asks.add(a));
    S.asks.forEach((a) => qs.push(D.asks[a]));
    const ak = S.access.size ? [...S.access] : Object.keys(p.access).filter((k) => p.access[k] !== "yes");
    ak.forEach((k) => qs.push(D.accessAsks[k]));
    if (!qs.length) qs.push(D.asks.delivery, D.asks.night);
    return [...new Set(qs)];
  }
  function openDetail(id, opener) {
    const p = byId(id);
    const srcName = p.src === "registry" ? "DGHS রেজিস্ট্রি" : "OpenStreetMap";
    const accRows = Object.keys(p.access).map((k) => {
      const s = D.status[p.access[k]];
      const how = p.verified.includes(k) ? "যাচাইকৃত (পর্যালোচক)" : p.access[k] === "unknown" ? "—" : "কমিউনিটির উল্লেখ";
      return `<tr><th scope="row">${esc(D.access[k].label)}</th><td>${accTag(p, k).replace(D.access[k].short + ": ", "")}</td><td>${how}</td></tr>`;
    }).join("");
    const script = scriptQuestions(p).map((q) => "• " + q).join("\n");
    const saved = S.saved.has(p.id);
    $("#detailIn").innerHTML = `
      <div class="p-head"><button type="button" class="link" data-close>← ফলাফলে ফিরুন</button><button type="button" class="x" data-close aria-label="বন্ধ করুন">✕</button></div>
      <p class="ri-meta">${metaLine(p)}</p>
      <h2 id="dName" class="d-name" tabindex="-1">${esc(p.name)}</h2>
      <p class="facts-line">${srcTag(p)}${p.reviewed ? `<span class="acc">পর্যালোচনা: ${esc(p.reviewed)}</span>` : ""}</p>
      <div class="d-actions">
        ${p.phone ? `<button type="button" class="btn line" data-demo="কল">কল করুন</button>` : `<span class="nophone">ফোন নম্বর নেই</span>`}
        <button type="button" class="btn line" data-demo="অন্য সাইটে পথ নির্দেশনা">পথ দেখুন ↗<span class="sr-only"> (অন্য সাইটে খুলবে)</span></button>
        <button type="button" class="btn ghost" data-save="${p.id}" aria-pressed="${saved}">${saved ? "♥ রাখা হয়েছে" : "♡ রাখুন"}</button>
        ${listenBtn(p.name)}
      </div>
      <div class="choose">
        <p><b>এই জায়গা বেছে নিন</b> — আপনার প্রস্তুতিতে যোগ হবে</p>
        <div class="row">
          <button type="button" class="btn primary" data-choose="visit" data-id="${p.id}">পরের সাক্ষাতের জন্য</button>
          <button type="button" class="btn line" data-choose="birth" data-id="${p.id}">এখানেই প্রসব</button>
          <button type="button" class="btn ghost" data-choose="backup" data-id="${p.id}">বিকল্প হিসেবে</button>
        </div>
      </div>
      <table class="tbl"><caption>যা জানা আছে</caption><thead><tr><th scope="col">তথ্য</th><th scope="col">মান</th><th scope="col">উৎস</th></tr></thead><tbody>
        <tr><th scope="row">ঠিকানা</th><td>${esc(p.area)}, ${esc(p.district)}</td><td>${srcName}</td></tr>
        <tr><th scope="row">ফোন</th><td>${p.phone ? "০১৭০০-০০০০০০ (নমুনা)" : "জানা নেই"}</td><td>${p.phone ? srcName : "—"}</td></tr>
        <tr><th scope="row">সময়</th><td>${p.h24 === true ? "২৪ ঘণ্টা বলে উল্লেখ" : p.h24 === false ? "সকাল ৯টা–রাত ৮টা (নমুনা)" : "জানা নেই"}</td><td>${p.h24 === null ? "—" : srcName}</td></tr>
      </tbody></table>
      <table class="tbl"><caption>প্রবেশ ও যোগাযোগ</caption><thead><tr><th scope="col">সুবিধা</th><th scope="col">অবস্থা</th><th scope="col">কে বলেছে</th></tr></thead><tbody>${accRows}</tbody></table>
      <p class="note">“জানা নেই” মানে নেই এমন নয়। যাওয়ার আগে ফোনে জেনে নিন।</p>
      <div class="ai-card">
        <p class="ai-tag"><span aria-hidden="true">✦</span> AI খসড়া · আপনার খোঁজ ও প্রয়োজন থেকে · বদলাতে পারেন</p>
        <label for="script">ফোনে যা জিজ্ঞেস করবেন</label>
        <textarea id="script" rows="6">${esc(script)}</textarea>
        <div class="row"><button type="button" class="btn line sm" data-demo="স্ক্রিপ্ট কপি">কপি করুন</button><button type="button" class="btn line sm" data-addscript>প্রস্তুতির প্রশ্নে যোগ করুন</button></div>
        <p class="note">এটা চিকিৎসার পরামর্শ নয়। শুধু কী জিজ্ঞেস করবেন তার তালিকা।</p>
      </div>
      <details class="source-note"><summary>উৎস ও সীমাবদ্ধতা</summary><p>উৎস: ${srcName} (নমুনা)। বাস্তবে উৎসের লিংক ও পর্যালোচনার তারিখ এখানে থাকবে। ভুল তথ্য দেখলে জানান — একজন পর্যালোচক যাচাই করবেন।</p></details>`;
    $$(".ri").forEach((r) => r.classList.toggle("hl", r.dataset.pid === id));
    $$(".pin").forEach((b) => b.classList.toggle("on", b.dataset.pin === id));
    openDialog($("#detail"), opener);
    $("#dName").focus();
  }

  /* ---------------- plan ---------------- */
  function slot(role, label, hint) {
    const id = S.plan[role];
    if (id) {
      const p = byId(id);
      return `<div class="slot on"><div><p class="slot-l">${label}</p><p class="slot-n">${esc(p.name)}${role === "birth" ? " ✓" : ""}</p><p class="ri-meta">${metaLine(p)}</p></div><button type="button" class="link" data-unset="${role}">বদলান</button></div>`;
    }
    const opts = [...S.saved].map((s) => `<option value="${s}">${esc(byId(s).name)}</option>`).join("");
    return `<div class="slot"><div><p class="slot-l">${label}</p><p class="note">${hint}</p></div><div class="row">${opts ? `<label class="sr-only" for="pk-${role}">${label}: রাখা জায়গা থেকে বাছুন</label><select id="pk-${role}" data-pick="${role}"><option value="">রাখা জায়গা থেকে</option>${opts}</select>` : ""}<a class="btn line sm" href="#find">খুঁজে বাছুন</a></div></div>`;
  }
  function checks(groups, set, prefix) {
    let i = 0;
    return groups.map((g) => `<fieldset class="ckg"><legend>${esc(g.group)}</legend>${g.items.map((t) => { const k = prefix + i++; return `<label class="check"><input type="checkbox" data-ck="${k}" ${set.has(k) ? "checked" : ""}> ${esc(t)}</label>`; }).join("")}</fieldset>`).join("");
  }
  function renderPlan() {
    const P = S.plan;
    $("#slots").innerHTML = slot("visit", "পরের সাক্ষাৎ", "চেকআপ বা পরীক্ষার জায়গা") + slot("birth", "প্রসবের স্থান", "যেখানে প্রসব করাতে চান") + slot("backup", "বিকল্প স্থান · ঐচ্ছিক", "প্রথমটিতে সমস্যা হলে");
    $("#purposeRow").innerHTML = '<legend class="sr-only">সাক্ষাতের কারণ</legend>' + D.purposes.map((p) => `<button type="button" class="need" data-purpose="${p.id}" aria-pressed="${P.purpose === p.id}">${esc(p.label)}</button>`).join("");
    $("#qs").innerHTML = P.qs.map((q, i) => `<li><span>${esc(q.q)}</span><small>${esc(q.src)}</small><button type="button" class="link" data-delq="${i}" aria-label="মুছুন: ${esc(q.q)}">মুছুন</button></li>`).join("") || `<li><span class="note">এখনো কোনো প্রশ্ন নেই।</span></li>`;
    $("#ck").innerHTML = checks(D.checklist, P.checks, "c");
    $("#bag").innerHTML = `<h3 class="h3">হাসপাতালের ব্যাগ <span class="count-pill">চিকিৎসকের পর্যালোচনা বাকি</span></h3>` + checks(D.bag, P.bag, "b");
    progress();
  }
  function progress() {
    const P = S.plan;
    const c = `${bn(P.checks.size)}/৮`;
    $("#planPill").textContent = c; $("#t4").textContent = c;
    $("#meter").style.width = `${(P.checks.size / 8) * 100}%`;
    const nm = (id) => (id ? byId(id).name : "—");
    $("#t1").textContent = P.visit || P.birth ? "✓" : "—";
    $("#t2").textContent = P.purpose ? D.purposes.find((x) => x.id === P.purpose).label : "—";
    $("#t3").textContent = bn(P.qs.length);
    $("#t6").textContent = $("#cName").value.trim() ? "✓" : "ঐচ্ছিক";
    $("#briefDl").innerHTML = [["পরের সাক্ষাৎ", nm(P.visit)], ["প্রসবের স্থান", nm(P.birth)], ["বিকল্প", nm(P.backup)], ["কারণ", $("#t2").textContent], ["প্রশ্ন", `${bn(P.qs.length)}টি`], ["তালিকা", c]].map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join("");
    const chosen = P.visit || P.birth;
    $("#pbSub").textContent = `${chosen ? byId(chosen).name : "কোনো জায়গা বাছা হয়নি"} · ${c}`;
  }
  const dirty = () => { $("#saveState").textContent = "খসড়া · পরিবর্তন এখনো রাখা হয়নি"; };

  function aiBrief(en) {
    const P = S.plan;
    const place = P.visit || P.birth;
    const out = $("#briefOut");
    out.hidden = false;
    out.innerHTML = `<p class="note">তৈরি হচ্ছে…</p>`;
    setTimeout(() => {
      const qs = P.qs.map((q) => `<li>${esc(en ? "[EN] " + q.q : q.q)}</li>`).join("");
      out.innerHTML = `<p><b>${en ? "Visit note (draft)" : "সাক্ষাতের নোট (খসড়া)"}</b> — ${place ? esc(byId(place).name) : en ? "place not chosen" : "জায়গা বাছা হয়নি"}</p>
        <p>${en ? "Reason" : "কারণ"}: ${esc($("#t2").textContent)}</p><ul>${qs}</ul>
        <p class="warn">AI খসড়া — শুধু আপনার লেখা প্রশ্ন সাজানো হয়েছে, নতুন চিকিৎসা তথ্য যোগ হয়নি। দেখে নিন।${en ? " Translation is a demo placeholder." : ""}</p>
        <div class="row"><button type="button" class="btn line sm" data-demo="নোট প্রিন্ট">প্রিন্ট</button><button type="button" class="btn line sm" data-demo="নোট কপি">কপি</button></div>`;
    }, 600);
  }
  function aiTold() {
    const t = $("#told").value.trim();
    const out = $("#toldOut");
    if (!t) { toast("আগে লিখুন বা বলুন, তারপর গুছিয়ে নিন"); $("#told").focus(); return; }
    const rules = [["রাতে প্রসব", /রাতে/], ["সিজারিয়ান", /সিজার/], ["রক্ত", /রক্ত/], ["নবজাতকের সেবা", /NICU|নবজাতক|শিশু/], ["হুইলচেয়ার প্রবেশ", /হুইলচেয়ার|সিঁড়ি|লিফট/]];
    const rows = rules.filter(([, re]) => re.test(t)).map(([k, re]) => {
      const seg = t.split(/[,،।]/).find((s) => re.test(s)) || "";
      const val = /না|নেই|বাইরে/.test(seg) ? "না / বাইরে থেকে" : "হ্যাঁ";
      return `<tr><th scope="row">${k}</th><td>${val}</td><td><label class="check"><input type="checkbox"> ঠিক আছে</label></td></tr>`;
    }).join("");
    out.hidden = false;
    out.innerHTML = rows
      ? `<table><thead><tr><th>বিষয়</th><th>তাঁরা যা বললেন</th><th>নিশ্চিত?</th></tr></thead><tbody>${rows}</tbody></table><p class="warn">AI আপনার লেখা থেকে সাজিয়েছে। প্রতিটি সারি মিলিয়ে টিক দিন — টিক না দিলে রাখা হবে না।</p>`
      : `<p>লেখা থেকে নির্দিষ্ট কিছু খুঁজে পাইনি। আপনার লেখাটাই নোট হিসেবে থাকবে।</p>`;
  }

  /* ---------------- emergency ---------------- */
  function openSos(opener) {
    const out = [];
    const name = $("#cName").value.trim();
    if (name) out.push(`<button type="button" class="btn line block" data-demo="কল">📞 ${esc(name)}-কে কল করুন (রাখা যোগাযোগ)</button>`);
    if (S.plan.birth) out.push(`<button type="button" class="btn line block" data-demo="কল">📞 প্রসবের স্থান: ${esc(byId(S.plan.birth).name)}</button>`);
    const addr = $("#addr").value.trim();
    if (addr) out.push(`<p class="saved-line"><b>আমার ঠিকানা:</b> ${esc(addr)}</p>`);
    if (!out.length) out.push(`<p class="note">বিশ্বস্ত মানুষ ও ঠিকানা রাখলে এখানে এক চাপে পাবেন — <button type="button" class="link" id="sosGoEdit">এখন যোগ করুন</button></p>`);
    $("#sosSaved").innerHTML = out.join("");
    openDialog($("#sos"), opener);
  }

  /* ---------------- adapt ---------------- */
  const prefsDefault = { theme: "bhor", contrast: "device", size: "default", layout: "comfortable", comm: "text", lang: "bn" };
  function seg(id, items, current, attr) {
    $(id).innerHTML = items.map(([v, l]) => `<button type="button" data-${attr}="${v}" aria-pressed="${current === v}">${l}</button>`).join("");
  }
  function renderAdapt() {
    const th = html.dataset.theme;
    const sw = [["bhor", "ভোর", ["#FAF6F1", "#5C2D62", "#F0A273"]], ["sabuj", "সবুজ শান্ত", ["#F7F8F3", "#2F6B54", "#E8B75A"]], ["raat", "রাত (গাঢ়)", ["#16131A", "#E3BCE6", "#F0A273"]]];
    $("#themes").innerHTML = sw.map(([k, l, c]) => `<button type="button" class="sw" data-theme-pick="${k}" aria-pressed="${th === k}"><i aria-hidden="true">${c.map((x) => `<b style="background:${x}"></b>`).join("")}</i>${l}</button>`).join("");
    seg("#contrastSeg", [["device", "ডিভাইস অনুসরণ"], ["normal", "সাধারণ"], ["more", "বেশি"]], html.dataset.contrastPref || "device", "contrast");
    seg("#sizeSeg", [["default", "স্বাভাবিক"], ["large", "বড়"], ["extra-large", "আরও বড়"]], html.dataset.textScale, "size");
    seg("#layoutSeg", [["compact", "ঘন"], ["comfortable", "স্বাভাবিক"], ["spacious", "বেশি জায়গা"]], html.dataset.layout, "layout");
    seg("#commSeg", [["text", "লেখা"], ["aac", "ছবি ও লেখা (AAC)"]], html.dataset.comm || "text", "comm");
    seg("#langSeg", [["bn", "বাংলা"], ["en", "English"]], html.lang, "lang");
  }
  function applySimple(on) {
    $$("[data-simple]").forEach((el) => {
      if (!el.dataset.full) el.dataset.full = el.textContent;
      el.textContent = on ? el.dataset.simple : el.dataset.full;
    });
  }

  /* ---------------- routing ---------------- */
  function route() {
    const h = location.hash;
    const plan = h === "#plan" || /^#s\d$/.test(h);
    $("#view-find").hidden = plan;
    $("#view-plan").hidden = !plan;
    $("#planbar").hidden = plan;
    $$(".steps a").forEach((a) => a.removeAttribute("aria-current"));
    $(plan ? '.steps a[href="#plan"]' : '.steps a[href="#find"]').setAttribute("aria-current", "step");
    $$(".tabbar a").forEach((a) => (a.getAttribute("href") === (plan ? "#plan" : "#find") ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
    if (plan) renderPlan();
    if (/^#s\d$/.test(h)) { $(h).scrollIntoView(); return; }
    const t = plan ? $("#planH") : $("#findH");
    t.setAttribute("tabindex", "-1"); t.focus({ preventScroll: true }); window.scrollTo(0, 0);
  }

  /* ---------------- mobile filter dialog ---------------- */
  const railDlg = document.createElement("dialog");
  railDlg.className = "panel right rail-dialog";
  railDlg.setAttribute("aria-labelledby", "railH");
  railDlg.innerHTML = '<div class="panel-in"></div>';
  document.body.appendChild(railDlg);
  function openRail(opener) { $(".panel-in", railDlg).appendChild($("#rail")); openDialog(railDlg, opener); }
  railDlg.addEventListener("close", () => { $("#workspace").prepend($("#rail")); renderFind(); });

  /* ---------------- events ---------------- */
  function unchip(k) {
    if (k === "area") { S.area = ""; $("#area").value = ""; }
    else if (k === "need") S.need = "";
    else if (k === "q") S.q = "";
    else if (k === "gps") { S.gps = false; $("#gpsBtn").setAttribute("aria-pressed", "false"); }
    else if (k === "verified") S.verifiedOnly = false;
    else if (k === "h24") S.h24 = false;
    else if (k === "emerg") S.emerg = false;
    else if (k === "src") S.src = "";
    else if (k.startsWith("ask:")) S.asks.delete(k.slice(4));
    else if (k.startsWith("acc:")) S.access.delete(k.slice(4));
    else if (k.startsWith("kind:")) S.kinds.delete(k.slice(5));
    renderRail(); renderFind();
    $("#resCount").setAttribute("tabindex", "-1"); $("#resCount").focus();
  }
  function onClick(e) {
    const t = e.target.closest("button, a");
    if (!t) return;
    const d = t.dataset;
    if (d.demo !== undefined) { e.preventDefault(); toast(`ডেমো: “${d.demo}” — বাস্তব সংস্করণে কাজ করবে`); return; }
    if (d.close !== undefined) { t.closest("dialog").close(); return; }
    if (d.need !== undefined) { S.need = d.need; renderFind(); return; }
    if (d.open) { openDetail(d.open, t); return; }
    if (d.save) {
      S.saved.has(d.save) ? S.saved.delete(d.save) : S.saved.add(d.save);
      const on = S.saved.has(d.save);
      $$(`[data-save="${d.save}"]`).forEach((b) => { b.setAttribute("aria-pressed", on); b.textContent = on ? "♥ রাখা হয়েছে" : "♡ রাখুন"; });
      toast(on ? "রাখা হয়েছে · শুধু এই ডিভাইসে" : "রাখা জায়গা সরানো হয়েছে");
      return;
    }
    if (d.choose) {
      S.plan[d.choose] = d.id; S.saved.add(d.id);
      if (d.choose === "birth" && !S.plan.purpose) S.plan.purpose = "birth";
      $("#detail").close(); location.hash = "#plan"; dirty();
      toast("প্রস্তুতিতে যোগ হয়েছে");
      return;
    }
    if (d.addscript !== undefined) {
      $("#script").value.split("\n").map((s) => s.replace(/^•\s*/, "").trim()).filter(Boolean).forEach((q) => { if (!S.plan.qs.some((x) => x.q === q)) S.plan.qs.push({ q, src: "ফোনের তালিকা থেকে" }); });
      progress(); dirty(); toast("প্রশ্নগুলো প্রস্তুতিতে যোগ হয়েছে"); return;
    }
    if (d.unchip) { unchip(d.unchip); return; }
    if (d.reset) { S.access.clear(); S.kinds.clear(); S.verifiedOnly = S.h24 = S.emerg = false; S.src = ""; if (d.reset === "all") { S.area = S.division = S.q = S.need = ""; $("#area").value = $("#division").value = ""; } renderRail(); renderFind(); return; }
    if (d.purpose) { S.plan.purpose = d.purpose; dirty(); renderPlan(); return; }
    if (d.unset) { S.plan[d.unset] = null; dirty(); renderPlan(); return; }
    if (d.delq) { S.plan.qs.splice(+d.delq, 1); dirty(); renderPlan(); return; }
    if (d.themePick) { html.dataset.theme = d.themePick; renderAdapt(); return; }
    if (d.contrast) { html.dataset.contrastPref = d.contrast; html.dataset.contrast = d.contrast === "more" ? "more" : (d.contrast === "device" && matchMedia("(prefers-contrast: more)").matches ? "more" : ""); renderAdapt(); return; }
    if (d.size) { html.dataset.textScale = d.size; renderAdapt(); return; }
    if (d.layout) { html.dataset.layout = d.layout; renderAdapt(); return; }
    if (d.comm) { html.dataset.comm = d.comm; renderAdapt(); return; }
    if (d.lang) { if (d.lang === "en") toast("ডেমো: ইংরেজি অনুবাদ বাস্তব সংস্করণে আসবে"); return; }
    if (t.id === "sosGoEdit") { $("#sos").close(); location.hash = "#s6"; setTimeout(() => $("#addr").focus(), 50); }
  }

  function wire() {
    document.addEventListener("click", onClick);
    D.areas.forEach((a) => $("#area").insertAdjacentHTML("beforeend", `<option>${a}</option>`));
    D.divisions.forEach((a) => $("#division").insertAdjacentHTML("beforeend", `<option>${a}</option>`));
    $("#askForm").addEventListener("submit", (e) => { e.preventDefault(); S.asks.clear(); parse($("#q").value); renderRail(); renderFind(); });
    $("#micBtn").addEventListener("click", (e) => {
      const b = e.currentTarget, st = $("#micState");
      b.setAttribute("aria-pressed", "true"); st.hidden = false; st.textContent = "শুনছি… (ডেমো)";
      setTimeout(() => { $("#q").value = "মিরপুরে রাতে প্রসব করায় এমন হাসপাতাল"; st.textContent = "লেখা হয়েছে — দেখে নিয়ে “খুঁজুন” চাপুন"; b.setAttribute("aria-pressed", "false"); $("#q").focus(); }, 1200);
    });
    $("#area").addEventListener("change", (e) => { S.area = e.target.value; renderFind(); });
    $("#division").addEventListener("change", (e) => { S.division = e.target.value; renderFind(); });
    $("#gpsBtn").addEventListener("click", (e) => { S.gps = !S.gps; e.currentTarget.setAttribute("aria-pressed", S.gps); if (S.gps) { S.area = ""; $("#area").value = ""; } toast(S.gps ? "ডেমো: নমুনা অবস্থান ব্যবহার হচ্ছে" : "অবস্থান বন্ধ"); renderFind(); });
    $("#coordBtn").addEventListener("click", () => { $("#coords").hidden = !$("#coords").hidden; });
    $("#sort").addEventListener("change", (e) => { S.sort = e.target.value; renderResults(); });
    $("#listBtn").addEventListener("click", () => { S.mode = "list"; renderFind(); });
    $("#mapBtn").addEventListener("click", () => { S.mode = "map"; renderFind(); });
    $("#rail").addEventListener("change", (e) => {
      const t = e.target;
      if (t.dataset.kind) t.checked ? S.kinds.add(t.dataset.kind) : S.kinds.delete(t.dataset.kind);
      if (t.dataset.access) t.checked ? S.access.add(t.dataset.access) : S.access.delete(t.dataset.access);
      if (t.id === "verifiedOnly") S.verifiedOnly = t.checked;
      if (t.id === "h24") S.h24 = t.checked;
      if (t.id === "emerg") S.emerg = t.checked;
      if (t.name === "src") S.src = t.value;
      if (!railDlg.open) renderFind(); else renderApplied();
    });
    $("#clearAll").addEventListener("click", () => { S.access.clear(); S.kinds.clear(); S.verifiedOnly = S.h24 = S.emerg = false; S.src = ""; renderRail(); if (!railDlg.open) renderFind(); });
    $("#railOpen").addEventListener("click", (e) => openRail(e.currentTarget));
    $("#railClose").addEventListener("click", () => railDlg.close());
    $("#railApply").addEventListener("click", () => railDlg.close());
    $("#rows").addEventListener("mouseover", (e) => { const r = e.target.closest(".ri"); $$(".pin").forEach((b) => b.classList.toggle("on", !!r && b.dataset.pin === r.dataset.pid)); });
    $("#typesBtn").addEventListener("click", (e) => openDialog($("#types"), e.currentTarget));
    $("#commBtn").addEventListener("click", (e) => openDialog($("#comm"), e.currentTarget));
    $("#adaptBtn").addEventListener("click", (e) => { renderAdapt(); openDialog($("#adapt"), e.currentTarget); });
    $("#sosBtn").addEventListener("click", (e) => openSos(e.currentTarget));
    $("#sosBtn2").addEventListener("click", (e) => openSos(e.currentTarget));
    $("#sosEdit").addEventListener("click", () => { $("#sos").close(); location.hash = "#s6"; setTimeout(() => $("#addr").focus(), 50); });
    $("#motion").addEventListener("change", (e) => (html.dataset.motion = e.target.checked ? "reduce" : ""));
    $("#simple").addEventListener("change", (e) => applySimple(e.target.checked));
    $("#focusV").addEventListener("change", (e) => (html.dataset.focused = e.target.checked ? "on" : ""));
    $("#listen").addEventListener("change", (e) => { html.dataset.listen = e.target.checked ? "on" : "off"; });
    $("#quiet").addEventListener("change", (e) => toast(e.target.checked ? "শান্ত মোড চালু: কিছু নিজে থেকে বাজবে না" : "শান্ত মোড বন্ধ"));
    $("#resetPrefs").addEventListener("click", () => {
      Object.assign(html.dataset, { theme: prefsDefault.theme, textScale: "default", layout: "comfortable", comm: "text", contrast: "", contrastPref: "device", motion: "", focused: "", listen: "off" });
      ["#motion", "#simple", "#focusV", "#listen", "#quiet"].forEach((s) => ($(s).checked = false));
      applySimple(false); renderAdapt(); toast("আগের মতো করা হয়েছে");
    });
    $$("dialog").forEach((dl) => {
      dl.addEventListener("close", () => { if (dl._opener && dl._opener.isConnected) dl._opener.focus(); });
      dl.addEventListener("click", (e) => { if (e.target === dl) dl.close(); });
    });
    railDlg.addEventListener("click", (e) => { if (e.target === railDlg) railDlg.close(); });
    document.addEventListener("change", (e) => {
      const t = e.target;
      if (t.dataset.ck) { const set = t.dataset.ck[0] === "b" ? S.plan.bag : S.plan.checks; t.checked ? set.add(t.dataset.ck) : set.delete(t.dataset.ck); dirty(); progress(); }
      if (t.dataset.pick && t.value) { S.plan[t.dataset.pick] = t.value; dirty(); renderPlan(); }
    });
    ["#cName", "#cPhone", "#addr", "#transport"].forEach((s) => $(s).addEventListener("input", () => { dirty(); progress(); }));
    $("#addQ").addEventListener("submit", (e) => { e.preventDefault(); const v = $("#newQ").value.trim(); if (!v) { toast("প্রশ্ন লিখে তারপর যোগ করুন"); $("#newQ").focus(); return; } S.plan.qs.push({ q: v, src: "আমার প্রশ্ন" }); $("#newQ").value = ""; dirty(); renderPlan(); });
    $("#briefBtn").addEventListener("click", () => aiBrief(false));
    $("#briefEnBtn").addEventListener("click", () => aiBrief(true));
    $("#toldBtn").addEventListener("click", aiTold);
    $("#saveTab").addEventListener("click", () => toast("টিক চিহ্ন এই ট্যাবে রাখা হয়েছে। কোনো অনুরোধ পাঠানো হয়নি।"));
    $("#clearCk").addEventListener("click", () => { S.plan.checks.clear(); renderPlan(); toast("টিক চিহ্ন মুছে গেছে"); });
    $("#sosSave").addEventListener("click", () => toast("জরুরি তথ্য এই ডিভাইসে রাখা হয়েছে (ডেমো)"));
    $("#sosClear").addEventListener("click", () => { ["#cName", "#cPhone", "#addr"].forEach((s) => ($(s).value = "")); progress(); toast("রাখা জরুরি তথ্য মুছে গেছে"); });
    $("#saveAll").addEventListener("click", () => { $("#saveState").textContent = "✓ এই ডিভাইসে রাখা হয়েছে (ডেমো)"; toast("রাখা হয়েছে। কিছুই পাঠানো হয়নি।"); });
    window.addEventListener("hashchange", route);
  }

  html.dataset.listen = "off";
  wire(); renderRail(); renderFind(); route();
})();
