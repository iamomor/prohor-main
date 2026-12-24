import { AxeBuilder } from "@axe-core/playwright";
﻿import { chromium, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const out=process.env.BUJHI_QA_DIR ?? 'docs/bujhi/qa/accuracy-sprint/explainer'; mkdirSync(out,{recursive:true});
const stream='BT /F1 18 Tf 40 700 Td (SYNTHETIC REPORT - fictional person) Tj 0 -30 Td (Hemoglobin 11.2 g/dL) Tj 0 -30 Td (Platelets 250 10^9/L) Tj ET';
const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 3 0 R] /Count 2 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
let pdf='%PDF-1.4\n', offsets=[0]; for(let i=0;i<objects.length;i++){offsets.push(Buffer.byteLength(pdf));pdf+=`${i+1} 0 obj\n${objects[i]}\nendobj\n`;} const start=Buffer.byteLength(pdf);pdf+=`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n ').join('\n')}\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
mkdirSync('tests/fixtures/bujhi/phase2b',{recursive:true});writeFileSync('tests/fixtures/bujhi/phase2b/digital.pdf',pdf);
const browser=await chromium.launch({}); const context=await browser.newContext({viewport:{width:390,height:900}}); const page=await context.newPage();
try {
await page.goto('http://127.0.0.1:3000/demo/bujhi/legacy',{timeout:120000});
await page.getByRole('button',{name:/Enter Information/}).click();await page.getByRole('button',{name:/Scan Report/}).click();
const panel=page.locator('details').filter({has:page.locator('summary', {hasText:/PDF/})}).first();await panel.locator('summary').click();
await panel.locator('input[multiple]').setInputFiles('tests/fixtures/bujhi/phase2b/digital.pdf');
await expect(panel.locator('ol > li')).toHaveCount(2,{timeout:90000});
await page.screenshot({path:out+'/pdf-pages-390.png',fullPage:true});
await panel.getByRole('checkbox').check();await panel.getByRole('button',{name:/Read report pages|রিপোর্টের পৃষ্ঠা পড়ুন/}).click();
await expect(panel.getByText('embedded-text',{exact:false}).first()).toBeVisible({timeout:60000});
await panel.getByText(/Edit field|সংশোধন করুন/).first().click(); await expect(panel.getByLabel(/extracted value/).first()).toHaveValue('11.2'); await panel.getByLabel(/extracted value/).first().fill('11.3'); await panel.getByRole('button',{name:/Show source page/}).first().click();

for (const button of await panel.getByRole('button', {name:/Mark .* as checked/}).all()) {
  const group = button.locator('xpath=ancestor::fieldset[1]');
  const date = group.getByLabel(/observation date/);
  if (!await date.isVisible()) await group.locator('summary').filter({hasText:/Edit field|সংশোধন করুন/}).click();
  await date.fill('2026-12-14');
  await button.click();
}
await panel.getByRole('button', {name:/Explain it|বুঝে নিন/}).click();
await expect(panel.getByRole('region', {name:/Your report explained|আপনার রিপোর্টের ব্যাখ্যা/})).toBeVisible();
await page.screenshot({path:out+'/explanation-390.png',fullPage:true});
await panel.getByLabel('Language · ভাষা').selectOption('bn'); await expect(panel.getByRole('region', {name:'আপনার রিপোর্টের ব্যাখ্যা'})).toBeVisible(); await page.screenshot({path:out+'/explanation-bn-390.png',fullPage:true}); await panel.getByLabel('Language · ভাষা').selectOption('en'); console.log('PASS reviewed multipage explanation in Bangla and English');
await page.screenshot({path:out+'/digital-review-390.png',fullPage:true});
for (const width of [320,360,390,768,1366,1440]) { await page.setViewportSize({width,height:1000}); await page.screenshot({path:out+'/review-'+width+'.png',fullPage:true}); if(await page.evaluate(()=>document.documentElement.scrollWidth > window.innerWidth)) (() => { throw new Error('Page overflow at '+width); })(); } const results=await new AxeBuilder({page}).include('details:has(input[multiple])').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze(); console.log('AXE',JSON.stringify(results.violations.map(v=>({id:v.id,count:v.nodes.length})))); if(results.violations.length) throw new Error('Accessibility violations'); console.log('PASS shared correction, source navigation, six viewport reflow and axe');
}finally{await browser.close();}








