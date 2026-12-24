import {chromium,expect} from '@playwright/test';import {AxeBuilder} from '@axe-core/playwright';import {mkdirSync,writeFileSync} from 'node:fs';
const out='docs/bujhi/qa/extraction-repair/after';mkdirSync(out,{recursive:true});
const browser=await chromium.launch();const passed=[];
try {
 for(const id of (process.env.REPAIR_ADAPT_ONLY ? [] : ['placeholder-form','dense-completed','chemistry-photo','unknown-screenshot','geometry-table','written-visit','serif-lab','unfilled-clinic'])){
  if(process.env.REPAIR_CASE_ONLY && process.env.REPAIR_CASE_ONLY!==id)continue;
  const context=await browser.newContext({locale:'en',viewport:{width:1440,height:1000}});const page=await context.newPage();const requests=[];let workers=0;page.on('request',request=>{if(request.url().endsWith('/ocr/worker.min.js'))workers++;});
  page.on('request',request=>{if(['POST','PUT','PATCH'].includes(request.method()))requests.push(request.url());});
  await page.goto('http://127.0.0.1:3000/demo/bujhi/legacy',{waitUntil:'domcontentloaded',timeout:120000});await page.getByRole('button',{name:/Scan Report/}).click();
  const upload=page.getByTestId('bujhi-image-entry');await expect(upload).toBeVisible();await upload.getByRole('checkbox',{name:/report reader|রিপোর্ট রিডার/}).uncheck();await expect(upload.getByRole('checkbox',{name:/report reader|রিপোর্ট রিডার/})).not.toBeChecked();await upload.locator('#bujhi-photo-gallery').setInputFiles(`tests/fixtures/bujhi/repair/${["written-visit","serif-lab","unfilled-clinic"].includes(id)?"holdout/":""}reports/${id}.png`);
  await expect(upload.locator('img').first()).toBeVisible();await page.screenshot({path:`${out}/${id}-upload.png`,fullPage:true});
  await upload.getByRole('checkbox',{name:/report reader|রিপোর্ট রিডার/}).check();
  await expect(page.getByRole('heading',{name:'Check what was read',exact:true})).toBeVisible({timeout:240000});
  const verify=page.getByRole('checkbox',{name:/I checked this information/});await expect(verify).toBeVisible();await expect(page.getByRole('img',{name:/uploaded report|আপনার আপলোড/})).toBeVisible();
  await page.screenshot({path:`${out}/${id}-verify.png`,fullPage:true});
  await verify.focus();await page.keyboard.press('Space');await page.getByRole('button',{name:'Explain it',exact:true}).click();
  const explanation=page.getByRole('region',{name:'Complete document explanation'});await expect(explanation).toBeVisible();
  if(id==='placeholder-form'||id==='unfilled-clinic'){await expect(explanation).toContainText('Blank or sample form');await expect(explanation).toContainText('does not establish pregnancy status');expect(await explanation.locator('dt').count()).toBe(0);}
  if(id==='dense-completed')await expect(explanation).toContainText('Pregnancy recorded by clinic');
  await page.screenshot({path:`${out}/${id}-understand.png`,fullPage:true});
  const beforeBack=workers;await page.goBack();await expect(page.getByRole('heading',{name:'Check what was read',exact:true})).toBeVisible();await expect(verify).toBeChecked();
  if(id==='dense-completed'){
   await page.getByRole('button',{name:'Show on source image',exact:true}).first().click();await expect(page.getByText(/selected wording is highlighted/)).toBeVisible();
   const correction=page.getByLabel('Written finding',{exact:true}).locator('xpath=ancestor::details[1]');await correction.locator('summary').click();await correction.getByLabel('Written finding',{exact:true}).fill('Revised source note for review');await expect(verify).not.toBeChecked();
   await verify.check();await page.getByRole('button',{name:'Explain it',exact:true}).click();await expect(explanation).toContainText('Revised source note for review');
   await page.getByRole('button',{name:'Back to check',exact:true}).click();await page.getByRole('button',{name:'Back to upload',exact:true}).click();await expect(upload.locator('img').first()).toBeVisible();await page.goBack();await expect(page.getByRole('heading',{name:'Check what was read',exact:true})).toBeVisible();await expect(page.getByLabel('Written finding',{exact:true})).toHaveValue('Revised source note for review');
  }
  if(id==='chemistry-photo'){
   const raw=await page.locator('aside[aria-label="Report source"] pre').first().textContent();
   const editor=page.getByLabel('ALT',{exact:true}).locator('xpath=ancestor::details[1]');await editor.locator('summary').click();await editor.getByLabel('ALT',{exact:true}).fill('21.6 U/L');await expect(verify).not.toBeChecked();await verify.check();await page.getByRole('button',{name:'Explain it',exact:true}).click();await expect(explanation).toContainText('21.6 U/L');await page.getByRole('button',{name:'Back to check',exact:true}).click();expect(await page.locator('aside[aria-label="Report source"] pre').first().textContent()).toBe(raw);await page.screenshot({path:`${out}/corrected-decimal-unit.png`,fullPage:true});
  }
  expect(requests).toEqual([]);expect(workers).toBe(beforeBack);passed.push(id);console.log('PASS',id,'automatic consented OCR, source review, safe summary, browser Back retains review');await context.close();
 }
 for(const [language,width,theme] of (process.env.REPAIR_CASE_ONLY?[]:[['bn',320,'quiet-garden'],['en',390,'morning-mist'],['en',1440,'original-rose']])){
  const context=await browser.newContext({locale:language,viewport:{width,height:1000},reducedMotion:'reduce'});await context.addInitScript(({language,theme})=>localStorage.setItem('prohor-access-preferences-v1',JSON.stringify({language,theme,highContrast:true,textScale:'extra-large',focusedView:true,reducedMotion:true})),{language,theme});const page=await context.newPage();await page.goto('http://127.0.0.1:3000/demo/bujhi/legacy',{waitUntil:'domcontentloaded',timeout:120000});await page.getByRole('button',{name:/Scan Report/}).click();const upload=page.getByTestId('bujhi-image-entry');await expect(upload).toBeVisible();await upload.getByRole('checkbox',{name:/report reader|রিপোর্ট রিডার/}).uncheck();await expect(upload.getByRole('checkbox',{name:/report reader|রিপোর্ট রিডার/})).not.toBeChecked();await upload.locator('#bujhi-photo-gallery').setInputFiles('tests/fixtures/bujhi/repair/reports/placeholder-form.png');await expect(upload.locator('img').first()).toBeVisible();await upload.getByRole('checkbox',{name:/report reader|রিপোর্ট রিডার/}).check();await expect(page.getByLabel(/Language ·/)).toBeVisible({timeout:240000});await page.getByLabel(/Language ·/).selectOption(language);await page.getByRole('checkbox',{name:/I checked this information|মূল নথির সঙ্গে তথ্য/}).check();await page.getByRole('button',{name:/^Explain it$|^বুঝে নিন$/}).click();const region=page.getByRole('region',{name:/Complete document explanation|সম্পূর্ণ নথির ব্যাখ্যা/});await expect(region).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);const axe=await new AxeBuilder({page}).include('section[aria-label="Complete document explanation"],section[aria-label="সম্পূর্ণ নথির ব্যাখ্যা"]').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();expect(axe.violations.map(v=>v.id)).toEqual([]);await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:`${out}/${language}-${width}-adapt.png`,fullPage:true});console.log('PASS',language,width,theme,'Adapt and scoped axe');await context.close();
 }
 writeFileSync('tmp/repair-browser-results.json',JSON.stringify({passed},null,2));
}finally{await browser.close();}
