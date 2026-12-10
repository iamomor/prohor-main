/* Reviewer boards: state fixtures, proposed visit brief, inventory + rationale. Not part of the product UI. */
(function () {
  const IC = {
    check: '<path d="M20 6 9 17l-5-5"/>', info: '<circle cx="12" cy="12" r="10"/><path d="M12 11v6M12 7.5h.01"/>', help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4.5M12 17.5h.01"/>',
    alert: '<path d="M12 3 2 21h20L12 3z"/><path d="M12 10v5M12 18h.01"/>', reset: '<path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5"/>',
  };
  const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
  const note = (k, t, role) => `<div class="note n-${k}" role="${role || (k === "err" || k === "warn" ? "alert" : "status")}">${ic({ ok: "check", info: "info", warn: "alert", err: "alert" }[k])}<div><p>${t}</p></div></div>`;
  const ev = (c, i, t) => `<p class="ev ev-${c}">${ic(i)}<span>${t}</span></p>`;
  const btn = (t, c) => `<span class="btn sm ${c || ""}" aria-hidden="true">${t}</span>`;
  const row = (nm, meta) => `<div class="row" style="cursor:default"><span class="row-t"><span class="nm">${nm}</span><span class="meta">${meta}</span></span></div>`;
  const S = [
    ["Directory loading", "ডিরেক্টরি লোড হচ্ছে", (e) => note("info", e ? "Loading listings…" : "তালিকা আনা হচ্ছে…") + '<div class="skel"><i style="height:3em"></i></div>'],
    ["Load failed, input kept", "লোড ব্যর্থ, লেখা রাখা আছে", (e) => note("err", e ? "Couldn't load listings. Your search and filters are kept." : "তালিকা আনা যায়নি। আপনার অনুসন্ধান ও ফিল্টার রাখা আছে।") + `<p><strong>${e ? "Search:" : "খোঁজ:"}</strong> <span lang="bn">গাজীপুরে মাতৃসেবা</span></p>${btn(e ? "Try again" : "আবার চেষ্টা করুন", "pri")}`],
    ["Sparse results", "অল্প ফলাফল", (e) => `<p class="count">${e ? "2 listings" : "২টি তালিকা"}</p><p class="muted sm-t">${e ? "Only a few listings match. These sources are incomplete, so try fewer filters." : "অল্প কয়েকটি তালিকা মিলেছে। এই উৎসগুলো অসম্পূর্ণ, তাই ফিল্টার কমিয়ে দেখুন।"}</p>`],
    ["No match", "কোনো মিল নেই", (e) => `<h3>${e ? "No match in these listings" : "এই তালিকাগুলোতে কোনো মিল পাওয়া যায়নি"}</h3><p>${e ? "That does not mean there is no care nearby." : "এর মানে এই নয় যে কাছে সেবা নেই।"}</p>${btn(e ? "Clear filters" : "ফিল্টার মুছুন", "pri")} ${btn(e ? "Search nearby" : "কাছের সেবা খুঁজুন")} ${btn(e ? "Official registry ↗" : "সরকারি নিবন্ধন ↗")}`],
    ["Verified fact", "যাচাই করা তথ্য", (e) => `<strong>${e ? "Wheelchair access" : "হুইলচেয়ারে প্রবেশ"}</strong>${ev("ok", "check", e ? "Verified on 12 Nov 2026 · Demo reviewer visit" : "যাচাই করা হয়েছে ১২ নভেম্বর ২০২৬ · ডেমো পর্যালোচকের পরিদর্শন")}`],
    ["Reported, not verified", "উল্লেখিত, যাচাই হয়নি", (e) => `<strong>${e ? "Hearing loop" : "শ্রবণ লুপ"}</strong>${ev("rep", "info", e ? "Reported available · not verified" : "সুবিধা আছে বলে উল্লেখ আছে · যাচাই হয়নি")}`],
    ["Unknown becomes a question", "অজানা মানে প্রশ্ন", (e) => `<strong>${e ? "Accessible toilet" : "প্রবেশযোগ্য শৌচাগার"}</strong>${ev("unk", "help", e ? "No information recorded" : "তথ্য নথিভুক্ত নেই")}<p class="ask"><b class="askl">${e ? "Ask:" : "জিজ্ঞেস করুন:"}</b> ${e ? "Is there a toilet a wheelchair user can use?" : "হুইলচেয়ার ব্যবহারকারী ব্যবহার করতে পারেন এমন শৌচাগার আছে কি?"}</p>`],
    ["Contradictory phone", "পরস্পরবিরোধী ফোন", (e) => ev("warn", "alert", e ? "Sources disagree: the registry lists one number, the community map another. Ask which is right." : "উৎসগুলো মেলে না: নিবন্ধনে এক নম্বর, কমিউনিটি মানচিত্রে অন্য নম্বর। কোনটি ঠিক তা জিজ্ঞেস করুন।")],
    ["Verification outage", "যাচাই সেবা বন্ধ", (e) => ev("warn", "alert", e ? "Verification details unavailable right now" : "যাচাইয়ের তথ্য এখন পাওয়া যাচ্ছে না") + ev("unk", "reset", e ? "Checking for verified details…" : "যাচাই করা তথ্য দেখা হচ্ছে…") + `<p class="muted sm-t">${e ? "Listings and contact details stay visible." : "তালিকা ও যোগাযোগের তথ্য দেখা যায়।"}</p>`],
    ["Location denied or timed out", "অবস্থান অনুমতি নেই বা সময় শেষ", (e) => note("warn", e ? "Location was not shared. You can search by area instead." : "অবস্থান জানানো হয়নি। এলাকার নাম দিয়ে খুঁজতে পারেন।") + note("warn", e ? "Your device took too long to find your position. Search by area instead." : "আপনার অবস্থান খুঁজে পেতে ডিভাইসের অনেক সময় লাগছে। এলাকার নাম দিয়ে খুঁজুন।")],
    ["Map tiles or live data failed", "মানচিত্র বা লাইভ তথ্য ব্যর্থ", (e) => note("warn", e ? "Map tiles couldn't load. The list still has every place." : "মানচিত্রের ছবি আসেনি। তালিকায় সব প্রতিষ্ঠান আছে।") + note("warn", e ? "Saved snapshot from 30 Nov 2026 only. Live data couldn't be reached." : "শুধু ৩০ নভেম্বর ২০২৬-এর সংরক্ষিত তথ্য। লাইভ তথ্য পাওয়া যায়নি।")],
    ["Offline", "অফলাইন", (e) => note("warn", e ? "You're offline. Showing the saved snapshot already on this device." : "আপনি অফলাইনে আছেন। এই ডিভাইসে আগে থেকে থাকা সংরক্ষিত তথ্য দেখানো হচ্ছে।")],
    ["Storage blocked", "সংরক্ষণ আটকানো", (e) => note("err", e ? "Couldn't save in this tab because the browser blocks storage. Your ticks stay on screen only." : "ব্রাউজার সংরক্ষণ আটকে দেওয়ায় এই ট্যাবে রাখা যায়নি। টিকগুলো শুধু পর্দায় থাকবে।") + note("warn", e ? "Saved questions can't be read because this browser blocks storage." : "এই ব্রাউজার সংরক্ষণ আটকে দেওয়ায় সংরক্ষিত প্রশ্ন পড়া যাচ্ছে না।")],
    ["Saved, restored, cleared", "রাখা, ফেরানো, মোছা", (e) => note("ok", e ? "Saved in this tab. It is cleared when you close the tab." : "এই ট্যাবে রাখা হয়েছে। ট্যাব বন্ধ করলে মুছে যাবে।") + note("info", e ? "Restored your saved checks from this tab." : "এই ট্যাবে রাখা আপনার টিক ফিরিয়ে আনা হয়েছে।") + note("info", e ? "Checks cleared." : "টিকগুলো মুছে ফেলা হয়েছে।")],
    ["Phone note, dated", "ফোনে জানা নোট", (e) => `<p><strong>${e ? "Told by phone on 10 Dec 2026" : "ফোনে জানা · ১০ ডিসেম্বর ২০২৬"}</strong></p><p lang="bn">রাতে ধাত্রী থাকেন, ফোনে বলেছে।</p><p class="muted sm-t">${e ? "Your own note, saved on this device only. It does not change the public record." : "আপনার নিজের নোট, শুধু এই ডিভাইসে রাখা। এটি জনসাধারণের তথ্য বদলায় না।"}</p>`],
    ["Planned vs selected vs booked", "বেছে রাখা বনাম নির্বাচিত", (e) => `<p><strong>${e ? "Planned birth facility" : "প্রসবের জন্য বেছে রাখা প্রতিষ্ঠান"}</strong> — ${e ? "this device only. Not a booking." : "শুধু এই ডিভাইসে। বুকিং নয়।"}</p><p><strong>${e ? "Place for this visit" : "এই ভিজিটের প্রতিষ্ঠান"}</strong> — ${e ? "temporary, in this tab." : "সাময়িক, এই ট্যাবে।"}</p><p><strong>${e ? "Booking" : "বুকিং"}</strong> — ${e ? "not offered in Poth." : "পথে নেই।"}</p>`],
    ["SOS: copy ok / copy failed", "জরুরি: কপি সফল / ব্যর্থ", (e) => note("ok", e ? "Copied. You still need to send it." : "কপি হয়েছে। এটি আপনাকেই পাঠাতে হবে।") + note("err", e ? "Couldn't copy. Select the message and copy it yourself." : "কপি করা যায়নি। বার্তাটি নির্বাচন করে নিজে কপি করুন।")],
    ["SOS: validation", "জরুরি: যাচাই", (e) => `<p class="fe">${e ? "Enter an 11-digit Bangladesh mobile number starting with 01." : "০১ দিয়ে শুরু ১১ সংখ্যার বাংলাদেশি মোবাইল নম্বর দিন।"}</p><p class="privacy" style="display:flex;gap:.4em"><span><b>${e ? "Before you save:" : "সংরক্ষণের আগে:"}</b> ${e ? "kept only in this browser. On a shared device others could see it." : "শুধু এই ব্রাউজারে থাকে। শেয়ার করা ডিভাইসে অন্যরা দেখতে পারেন।"}</span></p>`],
    ["Dictation denied", "বলে লেখা অনুমতি নেই", (e) => note("info", e ? "Microphone permission was declined. You can type your words instead." : "মাইক্রোফোনের অনুমতি দেওয়া হয়নি। আপনি লিখেও খুঁজতে পারেন।")],
  ];
  function states() {
    return `<section class="board" aria-labelledby="b-s"><h2 id="b-s">State board — every card shows English and Bangla</h2><p>Static renders of states the prototype can also enter via the Fixtures bar. Colour is never the only signal: each state has an icon and words.</p><div class="sgrid frame-lite">${S.map((s, i) => `<article class="scard"><h4>${i + 1}. ${s[0]} / <span lang="bn">${s[1]}</span></h4><div class="two"><div lang="en">${s[2](true)}</div><div lang="bn">${s[2](false)}</div></div></article>`).join("")}</div></section>`;
  }
  function proposed() {
    return `<section class="board frame-lite" aria-labelledby="b-p"><h2 id="b-p">Proposed: private visit brief <span class="tag-new st-p">Proposed — not built</span></h2>
      <p>Starts from the facility and the eight checks already in Poth. Nothing is added to search. Everything below is a future concept behind the design approval gate: no schema, account persistence or other-module changes until approved.</p>
      <table><thead><tr><th>Brief row</th><th>Appears only when…</th><th>If missing</th><th>Dependency</th></tr></thead><tbody>
      <tr><td>Place, source, last listed date</td><td>always (exists today)</td><td>—</td><td>none</td></tr>
      <tr><td>District / upazila</td><td>recorded in listing</td><td>“No information recorded”</td><td>upazila field in registry data</td></tr>
      <tr><td>Documented service (e.g. maternity)</td><td>a source documents it</td><td>shown as a question to ask</td><td>reviewed service categories</td></tr>
      <tr><td>Last verification (per access fact)</td><td>verified attribute exists</td><td>unknown + question</td><td>existing access-evidence route</td></tr>
      <tr><td>Lift, communication support</td><td>documented, dated, sourced</td><td>unknown + question</td><td>new attributes in evidence model</td></tr>
      <tr><td>Distance</td><td>user ran Nearby (straight line)</td><td>hidden</td><td>none</td></tr>
      <tr><td>Fee in BDT</td><td>a documented fee record exists</td><td>hidden (never estimated)</td><td>fee data contract</td></tr>
      <tr><td>Transport plan, preferred communication, chosen questions</td><td>user typed them</td><td>empty</td><td>user entry only; same storage as the 8 checks unless approved otherwise</td></tr>
      <tr><td>Physiotherapy, lactation, mental-health referrals</td><td>later: provider evidence + dates + reviewed categories</td><td>not shown</td><td>PDF P2 card, priority P1: separate verification program</td></tr></tbody></table>
      <h3>Print / export concept</h3><p>Pick fields with checkboxes, see a preview, then print. Any sharing is the existing consent-based Bondhon handoff or an explicit user action. Poth never sends a brief in the background.</p>
      <div class="two" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px">
      <div class="scard"><h4>Choose fields</h4><div style="padding:8px 10px"><label class="chk"><input type="checkbox" checked> Place and source</label><label class="chk"><input type="checkbox" checked> Access facts and dates</label><label class="chk"><input type="checkbox"> My phone notes</label><label class="chk"><input type="checkbox" checked> My chosen questions</label><label class="chk"><input type="checkbox"> Transport plan</label></div></div>
      <div class="scard"><h4>Preview (demo)</h4><div style="padding:8px 10px;font-size:.88rem"><b>Sample Upazila Health Complex</b> · DGHS listing<br>✔ Wheelchair access — verified 12 Nov 2026<br>? Accessible toilet — no information, ask<br>Questions: 2 chosen<br><span class="muted">Fee: hidden — no documented fee data</span></div></div></div></section>
      <section class="board frame-lite" aria-labelledby="b-r"><h2 id="b-r">Inactive surfaces — design boards only <span class="tag-new st-l">Code present, not mounted</span></h2>
      <p>Kept out of the main demo. Owner approval and implementation verification are needed before either is exposed.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px">
      <article class="scard"><h4>Authorised access review (PothAccessReviewer)</h4><div style="padding:8px 10px;font-size:.88rem"><p><b>Attribute</b> Accessible toilet &nbsp; <b>Finding</b> Available</p><p><b>Evidence</b> “Photographed 10 Dec 2026, demo.” <span class="muted">(required)</span></p><p>${btn("Verify and publish", "pri")} ${btn("Withdraw verification")}</p>${note("info", "Publishing… (in flight; controls disabled)")}${note("err", "Couldn't confirm the result. It may or may not be published. Check before trying again.")}${note("ok", "Published. It now shows as Verified with date and source.")}<p class="fe">Evidence text is required.</p></div></article>
      <article class="scard"><h4>Draft call script (PothCallAhead)</h4><div style="padding:8px 10px;font-size:.88rem"><p>“Hello, I am planning a visit. Is there a step-free entrance?”</p><p>${btn("Dictate")} ${btn("Add symbols (AAC)")} ${btn("Read aloud")} ${btn("Plain text")}</p>${note("warn", "AAC merge overflow: 2 symbols were left out. Use plain text to see everything.")}<p class="muted">Draft you can edit. Nothing is sent.</p></div></article></div></section>`;
  }
  function inventory() {
    const st = { w: '<span class="tag-new st-w">Working</span>', l: '<span class="tag-new st-l">Limited</span>', p: '<span class="tag-new st-p">Proposed</span>', g: '<span class="tag-new st-f">Gap</span>' };
    const rows = [
      ["Public + app entry", "app/poth/page.tsx, app/app/poth/page.tsx, find-care redirect", st.w, "Shell toggle, Adjust panel, 3 destinations", "—"],
      ["Directory explorer", "PothFacilityExplorer.tsx, directoryCore.ts, /api/poth/facilities", st.w, "v4 sentence form, needs dialog, Your plan with closest fit, plain list", "Real API in implementation"],
      ["Own words + voice handoff", "poth-intent.ts, voice-handoff.ts", st.l, "Intent chips, call-ahead questions, dictation fallback, handoff card", "Needs unit + browser tests"],
      ["Evidence + facility details", "PothFacilityExplorer.tsx, /api/poth/access-evidence", st.w, "Contact / Access / Ask groups; 7 evidence states", "—"],
      ["Birth readiness + phone notes", "PothBirthReady.tsx", st.w, "4 questions, dated notes, planned facility", "Planned-facility link to First 24 Hours"],
      ["Nearby + optional map", "PothNearbyMap.tsx, /api/poth/nearby, nearbyCore.ts", st.l, "Area/radius, GPS outcomes, list-first, opt-in map, failures", "Current code opens map by default; this design closes it"],
      ["Visit preparation + print", "PothVisitPreparation.tsx, visitChecklist.ts, PothSavedVisitQuestions.tsx", st.w, "8 checks, save/clear/restore, storage failure, print preview", "Selective print is proposed"],
      ["Emergency + SOS", "PothEmergencySOS.tsx", st.w, "999 call state, saved contact, copy states, privacy first", "Clinical wording needs approved review"],
      ["Care coverage + handoffs", "PothCareCoverage.tsx, PothDirectoryMvp.tsx", st.w, "Links shown; coverage text on demand", "Full coverage page not redrawn"],
      ["Access reviewer", "PothAccessReviewer.tsx, /api/poth/access-evidence/review", st.g, "Inactive design board only", "Not rendered in explorer; owner decision"],
      ["Call-ahead script", "PothCallAhead (in explorer file)", st.g, "Inactive design board only", "Defined but not mounted"],
      ["Visit brief (PDF P0/P1)", "—", st.p, "Proposed board", "Data contracts for fee, lift, upazila, referrals"],
    ];
    const tests = [
      ["Keyboard-only: tabs, search, filters, dialogs, map pins", "Checked in browser pane (see report)", st.w],
      ["Focus return after dialog / back from details / back from plan", "Checked", st.w],
      ["Reflow at 320, 360, 390, 430, tablet, desktop", "Checked layouts; 400% zoom untested", st.l],
      ["200% text (150% control + browser zoom)", "150% control checked; browser 200% untested", st.l],
      ["Contrast 4.5:1 / 3:1 for all themes + high contrast", "Token pairs from repo; computed spot checks only", st.l],
      ["Screen reader (NVDA / VoiceOver / TalkBack)", "Untested. Names, roles and live regions are in markup", st.g],
      ["Forced colors, reduced motion", "CSS present; reduced-motion toggle checked; forced colors untested", st.l],
      ["Long Bangla strings, low bandwidth, offline", "Long labels visually checked; no network is used", st.l],
      ["Disabled mothers and caregivers in usability testing", "Untested. Required before any accessibility claim", st.g],
    ];
    return `<section class="board" aria-labelledby="b-i"><h2 id="b-i">Code-to-screen inventory</h2><p>Baseline: <code>prohor-finalist-build</code> @ <code>94e21eb</code> (main <code>cc9bc9e</code>). Status is about the real code; every screen here is a prototype.</p>
      <div style="overflow-x:auto"><table><thead><tr><th>Flow</th><th>Code</th><th>Status</th><th>Shown in preview</th><th>Missing / dependency</th></tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div></section>
      <section class="board" aria-labelledby="b-d"><h2 id="b-d">Rationale</h2>
      <h3>Hierarchy changes from the finalist build</h3><ul><li>v4 starts with one sentence (stage, district, what would help) instead of search and filters. Typing or dictating is a fallback under it.</li><li>A 3-card <i>Why Poth</i> intro explains the purpose; one shared legend (Confirmed, Reported, Not known) explains every mark.</li><li>The plan shows the closest fit with one plain verdict per chosen need, then Ask them and Bring with you. Closest fit means how much is known, never best care.</li><li>The facility evidence panel splits <b>Contact</b>, <b>Access</b>, <b>Ask before you go</b>, each with source and date.</li><li>Directory is typed filters on registry listings. Nearby is a place + radius over a community map. They look and behave differently.</li><li>Map is closed until asked for. The list has everything the map has.</li></ul>
      <h3>Component tree</h3><pre style="white-space:pre-wrap;background:#eef3ef;padding:10px;border-radius:8px">PothShell (public | app)
├─ PothHeader → EmergencyButton, AdjustPanel (shared Adapt controls), ModuleNav
├─ WhyPoth (3 cards, skippable) → LegendDialog
├─ FindCareTabs (Directory | Nearby | Plan a visit)
│  ├─ DirectoryView → SentenceForm (StageSelect, DistrictSelect, NeedsDialog), TypeItFallback, YourPlan (BestCard, SnapRow, AskThem, BringList), FacilityDetail
│  │  └─ FacilityDetail → ContactGroup, AccessGroup (EvidenceRow×3), AskGroup (BirthQuestion×4, PhoneNote, PlannedFacility)
│  ├─ NearbyView → AreaForm, GpsStatus, SourceLabel, NearbyList, OptionalMap (Pins, Controls, Card)
│  └─ PlanView → PlacePicker, ChecklistGroups×3, SaveBar, SavedBartaQuestions
└─ Dialogs → NeedsDialog, LegendDialog, EmergencySheet, PrintPreview, DirectionsConfirm</pre>
      <h3>Tokens used</h3><p><code>--pro-bg</code> <code>--pro-surface</code> <code>--pro-elevated</code> <code>--pro-text</code> <code>--pro-muted</code> <code>--pro-primary</code> <code>--pro-on-primary</code> <code>--pro-border</code> <code>--pro-control-border</code> <code>--pro-focus</code> and status tokens <code>success/warning/danger/info</code> (+ <code>-soft</code>). Themes: Quiet Garden, Original Rose, Morning Mist. High contrast is a separate switch. Verified styling (green, check, “Verified on …”) is reserved for individual facts; DGHS source badges stay neutral.</p>
      <h3>Open decisions for the owner</h3><ol><li>Approve the sentence-first home, new type pairing (Fraunces, Plus Jakarta Sans and Bangla partners) and the mother illustrations?</li><li>Close the map by default in code (today it opens)?</li><li>Expose the access reviewer and call script, or keep them hidden?</li><li>Approve Bangla and English copy and the emergency wording through clinical review.</li><li>Is “Planned birth facility” the right name beside “place for this visit”?</li><li>Which Proposed brief rows are worth a data contract first?</li></ol></section>
      <section class="board" aria-labelledby="b-t"><h2 id="b-t">Checked / failed / untested</h2><p>No accessibility certification is claimed.</p><table><thead><tr><th>Behaviour</th><th>Result</th><th>Status</th></tr></thead><tbody>${tests.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join("")}</tbody></table>
      <h3>Implementation checklist (later, after approval)</h3><ul><li>Re-check HEAD against <code>94e21eb</code>; port to <code>src/features/poth</code> using existing components and tokens.</li><li>Keep <code>poth-intent.test.mjs</code> and the 20 unit tests green; extend for typed/voice intent, planned facility, print scope, reviewer reachability, preference preservation.</li><li>Run typecheck, lint, unit tests, <code>playwright.poth.config.ts</code>, role checks for reviewer.</li><li>Screen-reader pass (NVDA, VoiceOver, TalkBack) and Bangla copy review.</li></ul></section>`;
  }
  window.PothBoards = { states, proposed, inventory };
})();
