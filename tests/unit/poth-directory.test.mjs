import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const base = new URL('../../src/features/poth/', import.meta.url);
const url = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const textSource = stripTypeScriptTypes(readFileSync(new URL('poth-text.ts', base), 'utf8'));
const coreSource = stripTypeScriptTypes(readFileSync(new URL('nearbyCore.ts', base), 'utf8'))
  .replace('"./poth-text"', JSON.stringify(url(textSource)));
const districtSource = stripTypeScriptTypes(readFileSync(new URL('bdDistricts.ts', base), 'utf8'));
const centresSource = stripTypeScriptTypes(readFileSync(new URL('districtCentres.ts', base), 'utf8'))
  .replace('"./bdDistricts"', JSON.stringify(url(districtSource)));
const geoSource = stripTypeScriptTypes(readFileSync(new URL('geoLabels.ts', base), 'utf8'))
  .replace('"./bdDistricts"', JSON.stringify(url(districtSource)));
const source = stripTypeScriptTypes(readFileSync(new URL('directoryCore.ts', base), 'utf8'))
  .replace('"./nearbyCore"', JSON.stringify(url(coreSource))).replace('"./bdDistricts"', JSON.stringify(url(districtSource)))
  .replace('"./poth-text"', JSON.stringify(url(textSource)))
  .replace('"./districtCentres"', JSON.stringify(url(centresSource)))
  .replace('"./geoLabels"', JSON.stringify(url(geoSource)));
const { buildDirectory, parseDirectoryQuery, searchDirectory, safePhone, safeWebsite, normalizeSearch, searchRelevance, PAGE_SIZE } = await import(url(source));
const { normalizeOsm, distanceInKm, categoriesFromTags, isSamePlace, balancedCap } = await import(url(coreSource));
const discoverySchema = stripTypeScriptTypes(readFileSync(new URL('../../src/lib/contracts/poth-discovery.ts', import.meta.url), 'utf8'))
  .replace('"zod"', JSON.stringify(import.meta.resolve('zod')));
const planSource = stripTypeScriptTypes(readFileSync(new URL('poth-plan.ts', base), 'utf8'))
  .replace('"zod"', JSON.stringify(import.meta.resolve('zod')))
  .replace('"@/lib/contracts/poth-discovery"', JSON.stringify(url(discoverySchema)))
  .replace('"./nearbyCore"', JSON.stringify(url(coreSource)))
  .replace('"./poth-text"', JSON.stringify(url(textSource)));
const { mergePlaces, mergePlans, setPlanRole, parsePlan, parsePlanWithReport, sanitizePlanWithReport, isSeededDemoQuestion, emptyPlan } = await import(url(planSource));
const registry = JSON.parse(readFileSync(new URL('registry-records.json', base), 'utf8'));
const snapshot = JSON.parse(readFileSync(new URL('community-facilities.json', base), 'utf8'));
const entries = buildDirectory(registry, snapshot);
const query = value => parseDirectoryQuery(new URLSearchParams(value));
const point = { lat: 23.8103, lon: 90.4125 };
const osm = (id, tags, extra = {}) => ({ type: 'node', id, ...point, tags: { amenity: 'hospital', name: 'Example', ...tags }, ...extra });

test('a facility present in both sources keeps its evidence and one result identity', () => {
 const [listed] = buildDirectory([], [osm(1, { wheelchair: 'yes' })]);
 const nearby = normalizeOsm([osm(1, { emergency: 'yes' })], point, 1000);
 const merged = mergePlaces([listed], nearby, point);
 assert.equal(merged.length, 1);
 assert.equal(merged[0].accessibility.wheelchair, 'reported_available');
 assert.equal(merged[0].emergencyTagged, true);
});

test('one saved facility can hold several roles at once', () => {
 const [place] = mergePlaces(buildDirectory([], [osm(1, {})]), [], null);
 const next = setPlanRole(setPlanRole(emptyPlan, 'visit', place), 'birth', place);
 assert.deepEqual(next.roles, { visit: 'node/1', birth: 'node/1', backup: '' });
 assert.deepEqual(parsePlan(JSON.stringify(next)).roles, next.roles);
 // A plan saved when one place held two roles must not be wiped on load.
 assert.deepEqual(parsePlan(JSON.stringify({ ...next, roles: { ...next.roles, visit: 'node/1' } })).roles, next.roles);
});

test('source profiles cover all eight divisions without inventing access, entrances or phone verification', () => {
 assert.equal(new Set(registry.map(p => p.division)).size, 8);
 const official = entries.filter(p => p.source === 'registry'); assert.equal(official.length, registry.length);
 for (const p of official) { assert.ok(Object.values(p.accessibility).every(x => x === 'unknown')); assert.match(p.sourceUrl, /^https:\/\/hrm\.dghs\.gov\.bd\/public\/facility-registry\/facilities\/\d+\/profile$/); }
 // A registry hospital also mapped in the community snapshot is one card,
 // enriched with the map point; the community id survives as an alias.
 const merged = official.filter(p => p.aliasIds?.length);
 assert.ok(merged.length >= 1 && merged.every(p => p.lat !== null && p.lon !== null));
});
test('community index preserves nationwide records with stable OSM pointers, not a 300-entry directory cap', () => {
 assert.equal(snapshot.length, 7535); assert.ok(entries.filter(p => p.source === 'community').length > 7000);
 assert.equal(new Set(entries.map(p => p.id)).size, entries.length);
});
test('district comes from the tag when present, else is inferred from coordinates and marked', () => {
 const data = buildDirectory([], [osm(1, { name: 'Dhaka Hospital', 'addr:city': 'Dhaka' }), osm(2, { name: 'Other Hospital', 'addr:district': 'Dhaka' })]);
 const inferred = data.find(p => p.id === 'node/1');
 assert.equal(inferred.district, 'Dhaka');
 assert.equal(inferred.districtEstimated, true);
 assert.equal(data.find(p => p.id === 'node/2').districtEstimated, undefined);
 assert.equal(searchDirectory(data, query({ district: 'Dhaka' })).total, 2);
});
test('canonical and legacy district names map to existing administrative labels', () => {
 const data = buildDirectory([], [osm(1, { name: 'Alpha Hospital', 'addr:district': 'Chittagong' }), osm(2, { name: 'Beta Hospital', 'addr:district': 'Barisal District' })]);
 assert.equal(data.find(p => p.id === 'node/1').district, 'Chattogram'); assert.equal(data.find(p => p.id === 'node/2').division, 'Barishal');
});
test('invalid and duplicate filters, prototypes, impossible district/division pairs and bad pages are rejected', () => {
 for (const q of ['division=constructor', 'division=Dhaka&district=Sylhet', 'page=0', 'page=-1', 'page=1.5', 'page=0001', 'q=a&q=b', 'lat=0', 'source=verified', 'access=all', 'kind=emergency', 'q='+'x'.repeat(121)]) assert.equal(query(q), null, q);
});
test('pagination is bounded, stable, complete and clamps a stale last page after filtering', () => {
 const first = searchDirectory(entries, query('')); assert.equal(first.places.length, PAGE_SIZE);
 const ids = new Set(); for (let page=1;page<=first.pages;page++) for (const p of searchDirectory(entries, query({ page: String(page) })).places) { assert.ok(!ids.has(p.id)); ids.add(p.id); }
 assert.equal(ids.size, first.total); assert.equal(searchDirectory(entries, query({ source: 'registry', page: '99999' })).page, 1);
});
test('Bangla names and word-order-independent queries match published names', () => {
 assert.ok(searchDirectory(entries, query({ q: 'ঢাকা মেডিকেল', source: 'registry' })).total > 0);
 assert.ok(searchDirectory(entries, query({ q: 'hospital chattogram', source: 'registry' })).total > 0);
 assert.equal(normalizeSearch('  DHAKA\u200b   Hospital  '), 'dhaka hospital');
});
test('OSM access tags stay reported and unverified; a missing tag is unknown, not inaccessible', () => {
 const data=buildDirectory([], [osm(1,{name:'Alpha',wheelchair:'yes'}), osm(2,{name:'Beta',wheelchair:'limited'}), osm(3,{name:'Gamma',wheelchair:'no'}), osm(4,{name:'Delta'})]);
 // Ticking a need keeps available + limited, removes unknown + unavailable.
 assert.equal(searchDirectory(data, query({ access:'wheelchair' })).total,2);
 assert.equal(searchDirectory(data, query({ access:'wheelchair,hearingLoop' })).total,0);
 assert.equal(query('access=wheelchair,wheelchair'),null);
 assert.equal(query('access=wheelchair,all'),null);
 assert.equal(data.find(p=>p.id==='node/4').accessibility.wheelchair,'unknown');
 assert.equal(data.find(p=>p.id==='node/2').accessibility.wheelchair,'reported_limited');
});
test('malformed tags, deleted/abandoned/private features and duplicate IDs cannot break or pollute results', () => {
 const data=buildDirectory([], [osm(1,{name:44,healthcare:{}}), osm(2,{disused:'yes'}),osm(3,{access:'private'}),osm(4,{abandoned:'yes'}),osm(5,{}),osm(5,{}),osm(6,{}, {lat:0})]);
 assert.equal(data.length,2);assert.ok(!data.some(p=>['node/2','node/3','node/4','node/6'].includes(p.id)));
});
test('unsafe URLs, credential URLs and malformed telephone values are withheld', () => {
 for(const x of ['javascript:alert(1)','data:text/html,a','https://user:secret@example.com','file:///tmp/x',5])assert.equal(safeWebsite(x),null);
 assert.equal(safeWebsite('https://hospital.example.org'),'https://hospital.example.org/');
 assert.equal(safePhone('+880 1712345678;01799999999'),'+8801712345678 / 01799999999');
 assert.equal(safePhone('০১৭১২৩৪৫৬৭৮ / ০১৮৯৯৯৯৯৯৯৯'),'01712345678 / 01899999999');
 assert.equal(safePhone('123456'),null);assert.equal(safePhone('Call 999 now'),null);
});
test('nearby normalization rejects stale/unsafe records, preserves source precision and caps at 300', () => {
 const data=normalizeOsm([osm(1,{name:'A',website:'javascript:x'}),osm(2,{disused:'yes'}),osm(3,{name:55}),{...osm(4,{}),type:'way',center:point}],point,1000);
 assert.equal(data.length,3);assert.equal(data.find(p=>p.id==='node/1').website,null);assert.equal(data.find(p=>p.id==='way/4').locationPrecision,'feature-center');
 assert.equal(normalizeOsm(Array.from({length:400},(_,i)=>osm(i+100,{name:'Place '+i},{lat:point.lat+(i%20)*0.001,lon:point.lon+Math.floor(i/20)*0.001})),point,20000).length,300);
});
test('nearby distance uses the actual radius before display rounding', () => {
 const outside={...point,lat:point.lat+1.01/111.195};assert.ok(distanceInKm(point,outside)>1);
 assert.equal(normalizeOsm([osm(1,{},outside)],point,1000).length,0);
});
test('every source/category filter returns only its requested records and empty results do not alter coverage totals', () => {
 const data=searchDirectory(entries,query({source:'registry',kind:'hospital'}));assert.ok(data.places.every(p=>p.source==='registry'&&p.kind==='hospital'));
 const empty=searchDirectory(entries,query({q:'no-match-abcdefghijk'}));assert.equal(empty.total,0);assert.equal(empty.registryCount,registry.length);
});
console.log(`Indexed records: ${entries.length}; registry profiles: ${registry.length}; usable community records: ${entries.length-registry.length}; community records with district tags: ${entries.filter(p=>p.source==='community'&&p.district).length}.`);

test('nearby-only places keep their Bangla name and extra kinds through the merge', () => {
 const nearby = normalizeOsm([osm(7, { name: 'Maternity Home', 'name:bn': 'মাতৃসদন', healthcare: 'hospital', 'healthcare:speciality': 'gynaecology' })], point, 1000);
 const [merged] = mergePlaces([], nearby, point);
 assert.equal(merged.nameBn, 'মাতৃসদন');
 assert.ok(Array.isArray(merged.alsoKinds));
 const [listed] = buildDirectory([], [osm(8, { name: 'Listed', 'name:bn': 'তালিকাভুক্ত' })]);
 const nearbySame = normalizeOsm([osm(8, { name: 'Listed' })], point, 1000);
 assert.equal(mergePlaces([listed], nearbySame, point)[0].nameBn, 'তালিকাভুক্ত');
});
test('plan recovery reports what it trimmed and rejects credential URLs and impossible coordinates', () => {
 const longName = 'ক'.repeat(400);
 const { plan, notices } = sanitizePlanWithReport({
   version: 1, purpose: 'checkup', transport: 'x'.repeat(400), donor: '', bag: [],
   checklist: [true, true],
   questions: ['প্রশ্ন '.repeat(400), 'ঠিক প্রশ্ন'],
   nightNotes: [], roles: { visit: 'node/9', birth: '', backup: '' },
   places: [{ id: 'node/9', name: longName, nameBn: null, kind: 'hospital', source: 'community',
     sourceUrl: 'https://user:secret@example.com/x', website: 'https://user:secret@example.com',
     reviewedOn: 'not-a-date', division: null, district: null, area: null, phone: null, email: null,
     hours: null, lat: 999, lon: -999, accessibility: {}, distanceKm: null, emergencyTagged: false }],
 });
 assert.equal(plan.places.length, 1);
 assert.ok(plan.places[0].name.length <= 300);
 assert.equal(plan.places[0].website, null);
 assert.ok(!plan.places[0].sourceUrl.includes('secret'));
 assert.equal(plan.places[0].lat, null); assert.equal(plan.places[0].lon, null);
 assert.equal(plan.places[0].reviewedOn, null);
 assert.equal(plan.roles.visit, 'node/9');
 assert.ok(notices.includes('question-shortened'));
 assert.ok(notices.includes('checklist-adjusted'));
 assert.deepEqual(parsePlanWithReport('{broken').notices, ['unreadable']);
 assert.deepEqual(parsePlanWithReport(null).notices, []);
});
test('guest plan merges into the account plan without losing either side', () => {
 const [place] = mergePlaces(buildDirectory([], [osm(11, {})]), [], null);
 const account = { ...emptyPlan, questions: ['অ্যাকাউন্টের প্রশ্ন'], checklist: [true,false,false,false,false,false,false,false] };
 const guest = { ...emptyPlan, places: [place], roles: { visit: place.id, birth: '', backup: '' },
   questions: ['অতিথির প্রশ্ন'], transport: 'রিকশা', checklist: [false,true,false,false,false,false,false,false] };
 const merged = mergePlans(account, guest);
 assert.deepEqual(merged.questions, ['অ্যাকাউন্টের প্রশ্ন', 'অতিথির প্রশ্ন']);
 assert.equal(merged.roles.visit, place.id);
 assert.equal(merged.transport, 'রিকশা');
 assert.deepEqual(merged.checklist.slice(0, 2), [true, true]);
});
test('seeded demo questions are recognisable so they are never shown as her own', () => {
 assert.equal(isSeededDemoQuestion('সাক্ষাতে কী কী কাগজ নিয়ে আসব?'), true);
 assert.equal(isSeededDemoQuestion('আমার নিজের প্রশ্ন'), false);
});

test('same-name branches survive; only a conservative same-place match merges', () => {
 const branchA = { name: 'City Hospital', nameBn: null, kind: 'hospital', lat: 23.81, lon: 90.41, phone: '01711111111', address: '1 Main Road' };
 const branchB = { ...branchA, lat: 23.90, lon: 90.50, phone: '01722222222', address: '9 Other Road' };
 assert.equal(isSamePlace(branchA, branchB), false);
 // Shared call-centre phone + shared building address, different names: no merge.
 const neighbour = { name: 'Eye Care Centre', nameBn: null, kind: 'hospital', lat: 23.8101, lon: 90.4101, phone: '01711111111', address: '1 Main Road' };
 assert.equal(isSamePlace(branchA, neighbour), false);
 // Bangla + English double-map with a shared phone: one place.
 const bangla = { name: 'সিটি হাসপাতাল', nameBn: null, kind: 'hospital', lat: 23.8101, lon: 90.4101, phone: '01711111111', address: null };
 assert.equal(isSamePlace(branchA, bangla), true);
 // Cross-script neighbours with no shared phone/address: kept apart.
 assert.equal(isSamePlace({ ...branchA, phone: null, address: null }, { ...bangla, phone: null }), false);
 // Directory build keeps both same-name branches in one district.
 const data = buildDirectory([], [
   osm(1, { name: 'City Hospital', 'addr:district': 'Dhaka' }),
   osm(2, { name: 'City Hospital', 'addr:district': 'Dhaka' }, { lat: point.lat + 0.05, lon: point.lon + 0.05 }),
 ]);
 assert.equal(data.filter(p => p.name === 'City Hospital').length, 2);
});

test('registry and community copies of one hospital become one card; another branch stays', () => {
 const reg = [{ id: 7, code: 'x', name: 'Example Medical College Hospital', nameBn: 'উদাহরণ হাসপাতাল', division: 'Dhaka', district: 'Dhaka', area: 'Shahbag', phone: '01711111111', email: null, reviewedOn: '2026-11-19' }];
 const data = buildDirectory(reg, [
   osm(1, { name: 'Example Medical College Hospital', 'addr:district': 'Dhaka', wheelchair: 'yes' }),
   osm(2, { name: 'Example Medical College Hospital', 'addr:district': 'Dhaka' }, { lat: point.lat + 0.05, lon: point.lon + 0.05 }),
 ]);
 const cards = data.filter(p => p.name === 'Example Medical College Hospital');
 assert.equal(cards.length, 2);
 const registryCard = cards.find(p => p.source === 'registry');
 assert.deepEqual(registryCard.aliasIds, ['node/1']);
 assert.equal(registryCard.lat, point.lat);
 assert.equal(registryCard.accessibility.wheelchair, 'reported_available');
 assert.equal(registryCard.phone, '01711111111');
});

test('eye/dental/veterinary-only places are demoted, not removed, and never maternity-inferred', () => {
 const data = buildDirectory([], [
   osm(1, { name: 'Aaa Eye Hospital' }),
   osm(2, { name: 'Zzz General Hospital' }),
   osm(3, { name: 'Bbb Dental Maternity Hospital' }),
 ]);
 const ordered = searchDirectory(data, query({ kind: 'hospital' })).places.map(p => p.name);
 assert.ok(ordered.indexOf('Zzz General Hospital') < ordered.indexOf('Aaa Eye Hospital'));
 assert.ok(ordered.includes('Aaa Eye Hospital'));
 // Searching the specialty itself brings it back to the top.
 assert.equal(searchDirectory(data, query({ q: 'eye' })).places[0].name, 'Aaa Eye Hospital');
 const dental = data.find(p => p.name.startsWith('Bbb'));
 assert.equal(dental.specialtyOnly, undefined); // maternity name = general care signal
 assert.equal(categoriesFromTags({ amenity: 'hospital', name: 'City Eye Maternity Hospital' }).alsoKinds.includes('maternity'), true);
 assert.equal(categoriesFromTags({ amenity: 'clinic', name: 'City Dental Clinic' }).specialtyOnly, true);
});

test('category precedence keeps the real kind: pharmacy/doctor/midwife are not overwritten', () => {
 assert.equal(categoriesFromTags({ amenity: 'pharmacy', 'healthcare:speciality': 'gynaecology' }).kind, 'pharmacy');
 assert.deepEqual(categoriesFromTags({ amenity: 'pharmacy', healthcare: 'birthing_centre' }).alsoKinds, []);
 const doctor = categoriesFromTags({ amenity: 'doctors', 'healthcare:speciality': 'gynaecology' });
 assert.equal(doctor.kind, 'doctor'); assert.ok(doctor.alsoKinds.includes('maternity'));
 const hospital = categoriesFromTags({ amenity: 'hospital', healthcare: 'midwife' });
 assert.equal(hospital.kind, 'hospital'); assert.ok(hospital.alsoKinds.includes('midwife'));
 assert.equal(categoriesFromTags({ amenity: 'clinic', name: 'City Ambulance Service' }), null);
 assert.equal(categoriesFromTags({ healthcare: 'hospital', name: '28m Anandi Bridge' }), null);
 assert.ok(categoriesFromTags({ amenity: 'hospital', name: 'General Hospital, Babubazar Bridge, Dhaka' }));
});

test('nearby kind filter matches alsoKinds and Bangla-digit phones survive', () => {
 const maternityHospital = osm(1, { name: 'Example Hospital', 'healthcare:speciality': 'gynaecology', phone: '০১৭১২৩৪৫৬৭৮ / ০১৮৯৯৯৯৯৯৯৯' });
 const found = normalizeOsm([maternityHospital], point, 1000, undefined, 'hospital');
 assert.equal(found.length, 1);
 assert.equal(found[0].phone, '01712345678 / 01899999999');
 assert.equal(normalizeOsm([maternityHospital], point, 1000, undefined, 'maternity').length, 1);
 assert.equal(normalizeOsm([osm(2, { name: 'Fake Phone Hospital', phone: '123456' })], point, 1000)[0].phone, null);
});

test('balanced cap protects rare maternity/midwife places from hospital/pharmacy crowds', () => {
 const many = [
   ...Array.from({ length: 400 }, (_, i) => ({ id: 'h' + i, kind: 'hospital' })),
   ...Array.from({ length: 400 }, (_, i) => ({ id: 'p' + i, kind: 'pharmacy' })),
   { id: 'mat1', kind: 'maternity' }, { id: 'mid1', kind: 'midwife' },
 ];
 const capped = balancedCap(many);
 assert.equal(capped.length, 300);
 assert.ok(capped.some(p => p.id === 'mat1') && capped.some(p => p.id === 'mid1'));
});

test('seeded demo plan is marked sample until the mother confirms or removes it', async () => {
  const { planHasUnconfirmedDemoSample, confirmPlanAsOwn, removeDemoSampleFromPlan } = await import(url(planSource));
  const seeded = { ...emptyPlan, demoSample: true, purpose: 'checkup',
    questions: ['সাক্ষাতে কী কী কাগজ নিয়ে আসব?', 'আমার নিজের প্রশ্ন'],
    checklist: [true, true, true, true, false, false, false, false], bag: ['records'] };
  assert.equal(planHasUnconfirmedDemoSample(seeded), true);
  // Older seeded rows without a marker are recognised by their demo text.
  assert.equal(planHasUnconfirmedDemoSample({ ...emptyPlan, transport: 'ডেমো: রিকশা' }), true);
  assert.equal(planHasUnconfirmedDemoSample({ ...emptyPlan, checklist: seeded.checklist }), false);
  const own = confirmPlanAsOwn(seeded);
  assert.equal(planHasUnconfirmedDemoSample(own), false);
  assert.deepEqual(own.checklist, seeded.checklist);
  const fresh = removeDemoSampleFromPlan(seeded);
  assert.equal(planHasUnconfirmedDemoSample(fresh), false);
  assert.deepEqual(fresh.checklist, emptyPlan.checklist);
  assert.deepEqual(fresh.places, []);
  assert.deepEqual(fresh.questions, ['আমার নিজের প্রশ্ন']);
});

test('name-variant copies of one hospital become one card; distinct branches stay', () => {
 // Real snapshot: Universal x2, Green Life (Dhaka) x3, Holy Family (Dhaka)
 // x3 and the BRAC Korail pair were duplicate cards; the same-name places
 // in other districts are branches and must survive.
 const universal = searchDirectory(entries, query({ q: 'Universal Medical College Hospital' }));
 assert.equal(universal.total, 1);
 const greenLife = searchDirectory(entries, query({ q: 'Green Life', district: 'Dhaka' }));
 assert.equal(greenLife.total, 1);
 assert.ok(searchDirectory(entries, query({ q: 'Green Life' })).total > 1);
 const holy = searchDirectory(entries, query({ q: 'Holy Family', district: 'Dhaka' }));
 assert.equal(holy.total, 1);
 assert.ok(searchDirectory(entries, query({ q: 'Holy Family' })).total > 1);
 // Korail clinic+maternity copies merge; the two Mirpur centres are
 // distinct branches (different house numbers) and stay.
 const brac = searchDirectory(entries, query({ q: 'BRAC Maternity', district: 'Dhaka' }));
 assert.equal(brac.total, 3);
 // Synthetic: conflicting phone/address = branch, never merged on name.
 const branch = { name: 'City Hospital', nameBn: null, kind: 'hospital', lat: 23.81, lon: 90.41, phone: '01711111111', address: '1 Main Road' };
 assert.equal(isSamePlace(branch, { ...branch, lat: 23.813, phone: '01722222222', address: '9 Other Road' }), false);
 assert.equal(isSamePlace(branch, { ...branch, lat: 23.813, phone: null, address: null }), true);
 // A one-token core is not an identity: Dhaka Hospital is not DMCH.
 assert.equal(isSamePlace(
   { name: 'Dhaka Hospital', nameBn: null, kind: 'hospital', lat: 23.726, lon: 90.398, phone: null, address: null },
   { name: 'Dhaka Medical College Hospital', nameBn: null, kind: 'hospital', lat: 23.7261, lon: 90.3981, phone: null, address: null }), false);
 // Unnamed neighbours are not duplicates of each other.
 assert.equal(isSamePlace(
   { name: 'Unnamed community-mapped place', nameBn: null, kind: 'pharmacy', lat: 23.81, lon: 90.41, phone: null, address: null },
   { name: 'Unnamed community-mapped place', nameBn: null, kind: 'pharmacy', lat: 23.8101, lon: 90.4101, phone: null, address: null }), false);
});

test('registry card absorbs its OSM name variant; a unit inside it stays separate', () => {
 const dmch = entries.find(p => p.id === 'dghs/31');
 assert.ok(dmch.aliasIds?.includes('node/11821823342'));
 assert.ok(dmch.lat !== null && dmch.lon !== null);
 assert.ok(entries.some(p => p.name.startsWith('Burn & Plastic Surgery Unit')));
 assert.equal(entries.filter(p => p.name.startsWith('Dhaka Medical College Hospital')).length, 1);
});

test('exact and near-exact name search ranks first in English and Bangla', () => {
 const centre = { lat: '23.810', lon: '90.413', district: 'Dhaka', kind: 'hospital' };
 for (const q of ['Dhaka Medical College Hospital', 'dhaka medical college', 'ঢাকা মেডিকেল']) {
   const result = searchDirectory(entries, query({ ...centre, q }));
   assert.equal(result.places[0].id, 'dghs/31', q);
 }
 assert.equal(searchRelevance({ name: 'Dhaka Medical College Hospital', nameBn: null }, 'dhaka medical college hospital'), 0);
 assert.ok(searchRelevance({ name: 'Dhaka Medical College Hospital', nameBn: null }, 'dhaka medical college') <
   searchRelevance({ name: 'Dhaka Central International Medical College & Hospital', nameBn: null }, 'dhaka medical college'));
});

test('need chips and emergency exclude specialty-only places, search still finds them', () => {
 const data = buildDirectory([], [
   osm(1, { name: 'Laser Treat', amenity: 'doctors', healthcare: 'doctor', 'healthcare:speciality': 'dermatology' }),
   osm(2, { name: 'General Doctor', amenity: 'doctors', healthcare: 'doctor' }),
   osm(3, { name: 'Tooth Fairy', emergency: 'yes', 'healthcare:speciality': 'dentist;dental_oral_maxillo_facial_surgery;dentistry' }),
   osm(4, { name: 'City Rehabilitation Clinic', amenity: 'clinic', healthcare: 'clinic', emergency: 'yes' }),
   osm(5, { name: 'Advanced Laser Skin Care Center', amenity: 'clinic', healthcare: 'clinic' }),
 ]);
 assert.equal(data.find(p => p.name === 'Laser Treat').specialtyOnly, true);
 assert.equal(data.find(p => p.name === 'Tooth Fairy').specialtyOnly, true);
 const checkup = searchDirectory(data, query({ kind: 'doctor', intent: 'checkup' }));
 assert.deepEqual(checkup.places.map(p => p.name), ['General Doctor']);
 const scan = searchDirectory(data, query({ kind: 'clinic', intent: 'scan' }));
 assert.ok(!scan.places.some(p => p.name.includes('Laser')));
 // Without a chip the specialty place is still findable by type and name.
 assert.ok(searchDirectory(data, query({ kind: 'doctor' })).places.some(p => p.name === 'Laser Treat'));
 assert.equal(searchDirectory(data, query({ q: 'laser', kind: 'doctor', intent: 'checkup' })).total, 1);
 // Real snapshot: no dermatology/laser doctor on a check-up page.
 const real = searchDirectory(entries, query({ kind: 'doctor', intent: 'checkup', lat: '23.810', lon: '90.413' }));
 assert.ok(!real.places.some(p => /dermatolog|laser/i.test(p.name)));
});

test('name sort is a true A-Z across pages; near and default rank by centre', () => {
 const page1 = searchDirectory(entries, query({ sort: 'name', page: '1' })).places.map(p => p.name);
 const page2 = searchDirectory(entries, query({ sort: 'name', page: '2' })).places.map(p => p.name);
 const sorted = [...page1, ...page2].sort((a, b) => a.localeCompare(b));
 // Junk names sink last within the whole order, never interleaved.
 const junk = name => /^[_\s(]/.test(name) || !/[a-zA-Z\u0980-\u09FF]/.test(name);
 assert.deepEqual([...page1, ...page2].filter(name => !junk(name)), sorted.filter(name => !junk(name)));
 // Default with a centre: first page is nearby Dhaka care, not far districts.
 const local = searchDirectory(entries, query({ lat: '23.810', lon: '90.413' }));
 assert.ok(local.places.every(p => p.district === 'Dhaka'));
 assert.ok(local.places.every(p => p.kind !== 'pharmacy'));
 const near = searchDirectory(entries, query({ sort: 'near', lat: '23.810', lon: '90.413' }));
 const distances = near.places.filter(p => p.lat !== null)
   .map(p => distanceInKm({ lat: 23.81, lon: 90.413 }, p));
 assert.deepEqual(distances, [...distances].sort((a, b) => a - b));
 // Query validation for the new parameters.
 for (const bad of ['sort=price', 'intent=whatever', 'lat=23.810', 'lat=10&lon=90.413', 'lat=23.8101234&lon=90.413']) {
   assert.equal(query(bad), null, bad);
 }
 assert.ok(query('sort=name&intent=checkup&lat=23.810&lon=90.413'));
});
