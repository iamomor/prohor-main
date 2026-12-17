import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';

const reference = await readFile(process.env.JIBONREKHA_PROTOTYPE ?? 'C:/Users/omorf/Downloads/jibonrekha-redesign-prototype.html', 'utf8');
const start = reference.indexOf('function barChart(');
const end = reference.indexOf('/* ============ NAV', start);
assert(start >= 0 && end > start, 'the supplied v4 chart is present');
const referenceChart = new Function('bn', reference.slice(start, end) + '; return barChart;')(String);
const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL ?? 'msedge'});
try {
  const context = await browser.newContext({viewport:{width:1440,height:1100}, reducedMotion:'reduce'});
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on('pageerror',e=>console.log('Browser error:',e.message));
  const today = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka'}).format(new Date());
  const date = offset => new Date(Date.parse(today) + offset*86400000).toISOString().slice(0,10);
  const series = [6, 0, null, 7.5, 8, 5, 6.5];
  const scope = 'test.sleep.readonly';
  let failSync = true;
  await page.route('**/api/jibonrekha', route => route.fulfill({json:{pregnancies:[{id:'p', label:'Synthetic pregnancy',estimated_due_date:date(97)}], babies:[], observations:[], conditions:[], symptomNotes:[], corrections:[], visits:[]}}));
  await page.route('**/api/jibonrekha/daily?*',route=>route.fulfill({json:{entries:[{local_date:today,metric:'sleep_minutes',value:990}]}}));
  await page.route('**/api/google-health/connection',route=>route.fulfill({json:{connection:{granted_scopes:[scope,'test.activity_and_fitness.readonly'],last_sync_at:new Date().toISOString()}}}));
  await page.route('**/api/google-health/wellbeing**',route=>{
    if(route.request().method()==='POST') {const failed=failSync;failSync=false;return route.fulfill({status:failed?503:200,json:failed?{error:'Synthetic retry'}:{status:'synced'}});}
    const span=Number(new URL(route.request().url()).searchParams.get('days'));
    return route.fulfill({json:{days:series.flatMap((hours,i)=>hours===null?[]:[{date:date(i-6),minutes:hours*60,start:date(i-7)+'T22:00:00Z',end:date(i-6)+'T06:00:00Z'}]).filter(day=>day.date>=date(1-span)),steps:[{date:today,steps:1234,activeMinutes:22}],heart:[],weight:[],resting:[]}});
  });
  await page.goto((process.env.PROHOR_TEST_URL ?? 'http://localhost:3000')+'/qa-jibonrekha-local?mode=connected&area=wellbeing',{waitUntil:'domcontentloaded',timeout:180000});
  const hub=page.locator('#google-health');
  await expect(hub).toBeVisible({timeout:30000}).catch(async e=>{console.log(await page.locator('body').innerText());throw e;});
  await expect(hub.locator('.jr-device-chart')).toHaveCount(2).catch(async e=>{console.log(await page.locator("body").innerText());throw e;});
  const expectedHtml=referenceChart(series,series.map((_,i)=>String(i)),{fmt:String});
  const expected=await page.evaluate(html=>Array.from(new DOMParser().parseFromString(html,'text/html').querySelectorAll('svg rect')).map(el=>Object.fromEntries(['x','y','width','height','rx'].map(key=>[key,el.getAttribute(key)]))),expectedHtml);
  const actual=await hub.locator('.jr-device-chart').first().locator('rect').evaluateAll(els=>els.map(el=>Object.fromEntries(['x','y','width','height','rx'].map(key=>[key,el.getAttribute(key)]))));
  assert.deepEqual(actual,expected,'every sleep bar and missing marker matches the supplied HTML geometry');
  await expect(hub).not.toContainText('১৬.৫');
  await hub.getByRole('button',{name:'সংখ্যার তালিকায় দেখুন',exact:true}).press('Enter');
  await expect(hub.locator('.jr-device-table')).toContainText('৬.৫');
  await expect(hub.locator('.jr-device-table')).not.toContainText('১৬.৫');
  await hub.getByRole('button',{name:'চার্টে দেখুন',exact:true}).press('Enter');
  await hub.getByRole('button',{name:'৩০ দিন',exact:true}).press('Enter');
  await expect(hub.locator('.jr-device-chart').first().locator('rect')).toHaveCount(30);
  await hub.getByRole('button',{name:'আজ',exact:true}).press('Enter');
  await expect(hub.locator('.jr-device-chart')).toHaveCount(0);
  await hub.getByRole('button',{name:'৭ দিন',exact:true}).press('Enter');
  await expect(hub.locator('.jr-device-chart')).toHaveCount(2);
  await hub.getByText('সংযোগ পরিচালনা',{exact:true}).click();
  await hub.getByRole('button',{name:'এখন সিঙ্ক করুন',exact:true}).press('Enter');
  await expect(hub.getByRole('alert')).toContainText('আবার চেষ্টা করুন');
  await expect(hub.locator('.jr-device-chart')).toHaveCount(2);
  await hub.getByRole('button',{name:'এখন সিঙ্ক করুন',exact:true}).press('Enter');
  await expect(hub.getByRole('status').first()).toContainText('সিঙ্ক শেষ হয়েছে');
  await hub.getByText('সংযোগ পরিচালনা',{exact:true}).click();
  const audit=await new AxeBuilder({page}).include('#google-health').withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
  assert.deepEqual(audit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[]);
  await mkdir('test-results/jibonrekha-redesign',{recursive:true});
  for(const width of [320,390,768,1440]) {
    await page.setViewportSize({width,height:1100});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'chart fits '+width);
    await hub.screenshot({path:'test-results/jibonrekha-redesign/google-health-'+width+'.png',animations:'disabled'});
  }
  await page.goto((process.env.PROHOR_TEST_URL ?? 'http://localhost:3000')+'/qa-jibonrekha-local?mode=connected&area=care',{waitUntil:'domcontentloaded'});
  await expect(page.locator('.jr-rail .jr-google-state')).toHaveText('আংশিক যুক্ত');
  await page.locator('.jr-areas a[href="?area=today"]').click();
  await expect(page.locator('.jr-rail .jr-google-state')).toHaveText('আংশিক যুক্ত');
  await page.route('**/api/google-health/connection',route=>route.fulfill({status:503,json:{error:'Synthetic unavailable'}}));
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('.jr-rail').waitFor();
  await expect(page.locator('.jr-rail .jr-google-state')).toHaveText('সংযোগের অবস্থা জানা যাচ্ছে না');
  await page.route('**/api/google-health/connection',route=>route.fulfill({json:{connection:null}}));
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('.jr-rail').waitFor();
  await expect(page.locator('.jr-rail .jr-google-state')).toHaveText('যুক্ত নয়');
  await page.locator('.jr-rail').getByRole('button',{name:'যুক্ত করুন',exact:true}).click();
  await expect(page.getByText('প্রহর কোন তথ্য পড়বে?',{exact:true})).toBeVisible();
  console.log('Exact HTML SVG geometry, zero/missing values, source separation, ranges, keyboard table, sync retry, axe, reflow and sidebar connection/error/consent paths passed.');
} finally {await browser.close();}
