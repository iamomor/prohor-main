import {chromium,expect} from '@playwright/test';
import {AxeBuilder} from '@axe-core/playwright';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
const out='docs/bujhi/qa/document-correction/after';mkdirSync(out,{recursive:true});
const browser=await chromium.launch();const results=[];
async function upload(page,file,root="tests/fixtures/bujhi/document-correction"){const panel=page.getByTestId('bujhi-image-entry');await panel.getByRole('checkbox',{name:/report reader|রিপোর্ট রিডার/}).check();await panel.locator('#bujhi-photo-gallery').setInputFiles(`${root}/reports/${file}.png`);await expect(panel.locator('img').first()).toBeVisible();const acknowledgement=panel.getByRole('checkbox',{name:/I checked the photo|ছবিটি দেখে/});if(await acknowledgement.count())await acknowledgement.check();await panel.getByRole('button',{name:/Read my report|রিপোর্ট পড়ুন/}).click();}
try {
 const examples=['verification','written','unknown','incomplete','chemistry','urine','no-hb','ultrasound','cbc-history','multi-column'].map(id=>({id,root:'tests/fixtures/bujhi/document-correction'})).concat(JSON.parse(readFileSync('tests/fixtures/bujhi/document-correction/unseen/cases.json','utf8')).map(item=>({id:item.id,root:'tests/fixtures/bujhi/document-correction/unseen'})));
 for(const {id,root} of (process.env.CORRECTION_ONLY_FINAL ? [] : examples)){
  const context=await browser.newContext({viewport:{width:1440,height:1000},locale:'en'});const page=await context.newPage();const transfers=[];page.on('request',request=>{if(['POST','PUT','PATCH'].includes(request.method()))transfers.push(request.method()+' '+new URL(request.url()).pathname);});
  await page.goto('http://127.0.0.1:3000/demo/bujhi/legacy');await page.getByRole('button',{name:/Scan Report/}).click();const storageBefore=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));await upload(page,id,root);
  await expect(page.getByRole('heading',{name:'Check what was read',exact:true})).toBeVisible({timeout:180000});
  await page.getByLabel(/Language ·/).selectOption('en');
  const review=page.getByLabel('Review and correct the complete document text');
  if(!await review.isVisible())await page.getByText('Review complete document text',{exact:true}).click();
  await expect(review).not.toHaveValue('');
  while(await page.getByRole('button',{name:/^Exclude /}).count())await page.getByRole('button',{name:/^Exclude /}).first().click();
  await page.getByRole('checkbox',{name:/I checked this text against/}).check();
  await page.getByRole('button',{name:'Explain it',exact:true}).click();
  const explanation=page.getByRole('region',{name:'Complete document explanation'});await expect(explanation).toBeVisible();
  if(id==='verification'){
   await expect(explanation).toContainText('Pregnancy confirmed');await expect(explanation).toContainText('2026-12-20');
   await page.screenshot({path:`${out}/verification-explained-en.png`,fullPage:true});
   await page.getByRole('button',{name:'Back to check',exact:true}).click();await review.fill((await review.inputValue()).replace('Pregnancy confirmed','Status remains unconfirmed in this synthetic example'));
   await expect(page.getByRole('button',{name:'Explain it',exact:true})).toBeDisabled();await page.getByRole('checkbox',{name:/I checked this text against/}).check();await page.getByRole('button',{name:'Explain it',exact:true}).click();await expect(explanation).toContainText('Status remains unconfirmed');
   await page.getByLabel(/Language ·/).selectOption('bn');await expect(page.getByRole('heading',{name:'নথির সারকথা',exact:true})).toBeVisible();await page.screenshot({path:`${out}/verification-corrected-bn.png`,fullPage:true});
   const axe=await new AxeBuilder({page}).include('section[aria-label="সম্পূর্ণ নথির ব্যাখ্যা"]').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();expect(axe.violations.map(item=>item.id)).toEqual([]);
  }
  if(id==='cbc-history')await expect(explanation).toContainText('Multiple date columns');
  if(['incomplete','multi-column'].includes(id))await expect(explanation).toContainText('incomplete or pending');
  expect(transfers).toEqual([]);expect(await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}))).toBe(storageBefore);results.push({id,realOcr:true,review:true,explanation:true,uploadRequests:transfers.length});console.log('PASS',id,'actual UI OCR, retained text, checked explanation');await context.close();
 }
 const context=await browser.newContext({viewport:{width:390,height:1000}});const page=await context.newPage();await page.goto('http://127.0.0.1:3000/demo/bujhi/qa-preview#report-review');await upload(page,'verification');const review=page.getByLabel(/Review and correct|পড়া সম্পূর্ণ লেখা/);await expect(review).toBeVisible({timeout:180000});await page.getByRole('checkbox',{name:/I checked this text against|মূল নথির সঙ্গে এই/}).check();await expect(page.getByRole('region',{name:/Complete document explanation|সম্পূর্ণ নথির ব্যাখ্যা/})).toContainText('Pregnancy confirmed');await page.screenshot({path:`out/account-verification-390.png`.replace('out/',out+'/'),fullPage:true});results.push({id:'account-component',realOcr:true,review:true,explanation:true});console.log('PASS account production component: explanation independent of hemoglobin saving');
 const blankPage=await browser.newPage();await blankPage.goto('http://127.0.0.1:3000/demo/bujhi/legacy');await blankPage.getByRole('button',{name:/Scan Report/}).click();
 const blank=await blankPage.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=800;const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1000,800);return canvas.toDataURL('image/png').split(',')[1];});writeFileSync('tests/fixtures/bujhi/document-correction/reports/unreadable.png',Buffer.from(blank,'base64'));
 await upload(blankPage,'unreadable');await expect(blankPage.getByRole('heading',{name:/No reliable document text|নথির নির্ভরযোগ্য লেখা/})).toBeVisible({timeout:180000});await expect(blankPage.getByRole('region',{name:/Complete document explanation|সম্পূর্ণ নথির ব্যাখ্যা/})).toHaveCount(0);await blankPage.screenshot({path:out+'/unreadable-fallback.png',fullPage:true});results.push({id:'unreadable',realOcr:true,fallback:true});console.log('PASS unreadable image: real OCR and bounded retry, no fabricated summary');
 writeFileSync('tmp/correction-browser-results.json',JSON.stringify(results,null,2)+'\n');
}finally{await browser.close();}
