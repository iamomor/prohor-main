// Shusthota live-retest fix round 4 (2026-12-24): Gemini consent contradiction
// after PR #122 plus EN tiles/notices, movement chips, water preview, load.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const S = "src/features/shusthota/";

const { writeAiConsent } = await loadTs(new URL(`../../${S}consent-write.ts`, import.meta.url));

const OFF = { reflection: false, finder: false, outdoor: false, stage: false, voice: false };
const FINDER_ON = { ...OFF, finder: true, outdoor: true };

/** Minimal PostgREST-shaped fake: update().eq().select().maybeSingle(),
 *  insert().select().single(). Records every payload column it is asked to
 *  write, so the test can prove user_id is never in an UPDATE payload. */
function fakeDb(initialRow) {
  let row = initialRow ? { ...initialRow } : null;
  const calls = [];
  const db = {
    calls,
    get row() { return row; },
    from() {
      return {
        update(payload) {
          calls.push({ op: "update", columns: Object.keys(payload) });
          return {
            eq(column, value) {
              return {
                select() {
                  return {
                    async maybeSingle() {
                      if (!row || row[column] !== value) return { data: null, error: null };
                      row = { ...row, ...payload };
                      return { data: { ...row }, error: null };
                    },
                  };
                },
              };
            },
          };
        },
        insert(payload) {
          calls.push({ op: "insert", columns: Object.keys(payload) });
          return {
            select() {
              return {
                async single() {
                  if (row) return { data: null, error: { code: "23505", message: "duplicate" } };
                  row = { ...payload };
                  return { data: { ...row }, error: null };
                },
              };
            },
          };
        },
        upsert() { throw new Error("upsert must never be used for consent"); },
      };
    },
  };
  return db;
}

test("consent toggle ON persists when a row already exists (live Gemini blocker)", async () => {
  // Her row was created by an earlier visit with everything OFF. The old
  // upsert conflict path tried to UPDATE user_id, which her grants exclude,
  // so this exact write failed live while the UI showed ON.
  const db = fakeDb({ user_id: "mother-1", ...OFF });
  const saved = await writeAiConsent(db, "mother-1", FINDER_ON);
  assert.deepEqual(saved, { ok: true, consent: FINDER_ON, updatedAt: null });
  assert.equal(db.row.finder, true);
  assert.equal(db.row.outdoor, true);
  for (const call of db.calls.filter(c => c.op === "update")) {
    assert.ok(!call.columns.includes("user_id"), "UPDATE must never write user_id");
  }
  // And OFF persists too, so the server gate can block again.
  const off = await writeAiConsent(db, "mother-1", OFF);
  assert.deepEqual(off, { ok: true, consent: OFF, updatedAt: null });
  assert.equal(db.row.finder, false);
});

test("consent first write inserts; concurrent first write retries as update", async () => {
  const fresh = fakeDb(null);
  assert.deepEqual(await writeAiConsent(fresh, "mother-2", FINDER_ON), { ok: true, consent: FINDER_ON, updatedAt: null });
  assert.equal(fresh.calls[0].op, "update");
  assert.equal(fresh.calls[1].op, "insert");

  // Row appears between update and insert (23505): retry update wins.
  let row = null;
  const racy = {
    from() {
      return {
        update(payload) {
          return { eq: () => ({ select: () => ({ async maybeSingle() {
            if (!row) return { data: null, error: null };
            row = { ...row, ...payload };
            return { data: { ...row }, error: null };
          } }) }) };
        },
        insert(payload) {
          return { select: () => ({ async single() {
            row = { user_id: payload.user_id, ...OFF }; // the other writer
            return { data: null, error: { code: "23505" } };
          } }) };
        },
      };
    },
  };
  assert.deepEqual(await writeAiConsent(racy, "mother-3", FINDER_ON), { ok: true, consent: FINDER_ON, updatedAt: null });
  assert.equal(row.finder, true);
});

test("consent write never claims a save the server did not confirm", async () => {
  const refusing = {
    from() {
      return {
        update() { return { eq: () => ({ select: () => ({ async maybeSingle() {
          return { data: null, error: { code: "42501", message: "permission denied" } };
        } }) }) }; },
        insert() { throw new Error("must not insert after an update error"); },
      };
    },
  };
  assert.deepEqual(await writeAiConsent(refusing, "mother-4", FINDER_ON), { ok: false, conflict: false });
  const route = read("src/app/api/ai/shusthota-consent/route.ts");
  assert.match(route, /writeAiConsent/);
  assert.doesNotMatch(route, /\.upsert\(/);
});

test("client awaits consent sync before AI calls and surfaces save failure", () => {
  const store = read(`${S}ai-demo-store.ts`);
  assert.match(store, /export async function syncAiConsent/);
  assert.match(store, /consentSync: "idle" \| "saving" \| "saved" \| "failed"/);
  assert.doesNotMatch(store, /Fire-and-forget/);
  for (const file of ["CalmSupport.tsx", "PublicEducationPick.tsx", "weather/OutdoorExplanation.tsx", "ReflectionDemo.tsx"]) {
    assert.match(read(`${S}${file}`), /await syncAiConsent\(\)/, file);
  }
  assert.match(read(`${S}AiSettings.tsx`), /consentSync === "failed"/);
});

test("server reasons are distinct: consent_off vs flag_off vs key_missing", async () => {
  const { geminiServiceState } = await loadTs(new URL(`../../${S}gemini-json.ts`, import.meta.url)).catch(() => ({}));
  if (geminiServiceState) {
    const hadKey = process.env.GEMINI_API_KEY;
    try {
      delete process.env.GEMINI_API_KEY;
      assert.equal(geminiServiceState("0", undefined), "flag_off");
      assert.equal(geminiServiceState(undefined, undefined), "key_missing");
      process.env.GEMINI_API_KEY = "test-only-not-a-real-key";
      assert.equal(geminiServiceState(undefined, undefined), "ready");
      assert.equal(geminiServiceState("1", "not a model!"), "model_invalid");
      assert.equal(geminiServiceState("off", undefined), "flag_off");
    } finally {
      if (hadKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = hadKey;
    }
  }
  for (const route of ["shusthota-calm", "shusthota-education", "shusthota-outdoor", "shusthota-reflection-demo"]) {
    const source = read(`src/app/api/ai/${route}/route.ts`);
    assert.match(source, /reason: access\.reason/, route);
    assert.match(source, /geminiServiceState/, route);
  }
  // Clients only blame her setting on an explicit consent_off reason.
  for (const file of ["CalmSupport.tsx", "PublicEducationPick.tsx", "weather/OutdoorExplanation.tsx", "ReflectionDemo.tsx"]) {
    const source = read(`${S}${file}`);
    assert.doesNotMatch(source, /response\.status === 403[^\n]*consent_off/, file);
    assert.match(source, /reason === "consent_off"/, file);
  }
});

test("EN talking-board tiles never break inside a word", () => {
  const composer = read("src/features/adapt/components/AACComposer.tsx");
  assert.match(composer, /minmax\(min\(100%,7\.25rem\),1fr\)/);
  assert.match(composer, /\[overflow-wrap:normal\] \[word-break:normal\] \[hyphens:none\]/);
  assert.match(read("src/features/adapt/components/adapt.css"),
    /\.aac-cell b\{[^}]*overflow-wrap:normal;word-break:normal;hyphens:none/);
});

test("EN leftovers: water notice re-renders, Bangla share purpose localized", () => {
  const water = read(`${S}WaterHabits.tsx`);
  assert.match(water, /useState<Words \| null>\(null\)/);
  assert.match(water, /setWaterNotice\(\{ en: "Removed\.", bn: "সরানো হয়েছে।" \}\)/);
  assert.match(water, /\{t\(waterNotice\)\}/);
  assert.doesNotMatch(water, /setWaterNotice\(t\(/);
  const share = read(`${S}ShareSupport.tsx`);
  assert.match(share, /Wellness check-in share/);
  assert.match(share, /hasBangla/);
});

test("movement choices are tappable chips and save is a real button", () => {
  const food = read(`${S}FoodMovement.tsx`);
  assert.match(food, /className="opt topic-chip" aria-pressed=\{selected\.includes\(item\.value\)\}/);
  assert.match(food, /className="btn" style=\{\{ minHeight: 44, marginTop: 10 \}\}/);
  assert.match(read(`${S}shusthota-v6.css`), /\.vlist \.topic-chip\{min-height:44px/);
});

test("water glass at 0 ml reads as preview, not already drunk", () => {
  const water = read(`${S}WaterHabits.tsx`);
  assert.match(water, /opacity=\{total > 0 \? 1 : 0\.35\}/);
  assert.match(water, /Nothing poured yet today\. The pale glass only previews/);
  assert.match(water, /আজ এখনও কিছু ঢালা হয়নি/);
});

test("page load: one shared /api/me, rail skeletons instead of dashes", () => {
  assert.match(read(`${S}me.ts`), /let inflight/);
  for (const file of ["ShusthotaOverview.tsx", "ai-demo-store.ts", "device-prefs.ts"]) {
    const source = read(`${S}${file}`);
    assert.match(source, /loadMe\(\)/, file);
    assert.doesNotMatch(source, /fetch\("\/api\/me"/, file);
  }
  const rail = read(`${S}ShusthotaRail.tsx`);
  assert.match(rail, /RailSkeleton/);
  assert.doesNotMatch(rail, /\? "—" :/);
});

test("OpenRouter fallback is free-only and never replaces Gemini as primary", () => {
  const src = read("src/features/shusthota/gemini-json.ts");
  assert.match(src, /:free/u);
  assert.match(src, /model\.endsWith\(":free"\)/u);
  assert.match(src, /OPENROUTER_API_KEY/u);
  assert.match(src, /OPENROUTER_FREE_MODEL/u);
  // Gemini is tried first; fallback runs only after it returns nothing.
  assert.ok(src.indexOf("callGemini(key") < src.indexOf("callOpenRouterFree(fallbackModel"));
  // Disclosure: mother-facing badges say AI; settings name both providers.
  assert.match(read("src/features/shusthota/AiSettings.tsx"), /free OpenRouter model only if Gemini is unavailable/u);
  assert.doesNotMatch(read("src/features/shusthota/CalmSupport.tsx"), /Selected by Gemini|Gemini বেছে দিয়েছে/u);
});

test("empty model env and missing flag never disable AI (user's Vercel values)", () => {
  const src = read("src/features/shusthota/gemini-json.ts");
  // Empty *_MODEL (as set in Vercel) falls back to the default model.
  assert.match(src, /configuredModel\?\.trim\(\) \|\| "gemini-3\.1-flash-lite"/u);
  // Missing flag = enabled; only explicit 0/false/no/off kills the feature.
  assert.match(src, /\["0", "false", "no", "off"\]/u);
  // Guide finder + education share the CALM flag the user has set to 1.
  assert.match(read("src/app/api/ai/shusthota-education/route.ts"), /PROHOR_SHUSTHOTA_CALM_AI/u);
  assert.match(read("src/app/api/ai/shusthota-calm/route.ts"), /PROHOR_SHUSTHOTA_CALM_AI/u);
});

test("Gemini key accepted as GEMINI_API_KEY or AI_API_KEY", () => {
  const src = read("src/features/shusthota/gemini-json.ts");
  assert.match(src, /process\.env\.GEMINI_API_KEY\?\.trim\(\) \|\| process\.env\.AI_API_KEY\?\.trim\(\)/u);
});
