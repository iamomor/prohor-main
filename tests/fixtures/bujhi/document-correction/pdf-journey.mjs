import {chromium,expect} from '@playwright/test';import {readFileSync} from 'node:fs';
const root='tests/fixtures/bujhi/document-correction';const browser=await chromium.launch();
try {
 const maker=await browser.newPage();const cases=JSON.parse(readFileSync(root+'/cases.json','utf8')).slice(0,2);
 await maker.setContent('<style>body{font:22px Arial}section{break-after:page}</style>'+cases.map(item=>'<section>'+item.lines.map(line=>'<p>'+line+'</p>').join('')+'</section>').join(''));
 await maker.pdf({path:root+'/reports/written-digital.pdf',format:'A4'});
 await maker.setContent('<style>body{margin:0}section{break-after:page}img{width:100%;display:block}</style>'+cases.map(item=>`<section><img src="data:image/png;base64,${readFileSync(`${root}/reports/${item.id}.png`).toString('base64')}"></section>`).join(''));
 await maker.pdf({path:root+'/reports/written-scanned.pdf',format:'A4'});await maker.close();
 for(const format of ['digital','scanned']) {
  const page=await browser.newPage({viewport:{width:1440,height:1000}});await page.goto('http://127.0.0.1:3000/demo/bujhi/legacy');await page.getByRole('button',{name:/Scan Report/}).click();
  const panel=page.locator('details').filter({has:page.locator('summary',{hasText:/PDF/})}).first();await panel.locator('summary').click();
  await panel.locator('input[multiple]').setInputFiles(`${root}/reports/written-${format}.pdf`);await expect(panel.locator('ol>li')).toHaveCount(2,{timeout:30000});
  await panel.getByRole('checkbox',{name:/I checked that these pages|পৃষ্ঠা একই/}).check();await panel.getByRole('button',{name:/Read report pages|রিপোর্টের পৃষ্ঠা পড়ুন/}).click();
  await expect(panel.getByRole('heading',{name:'Check what was read',exact:true})).toBeVisible({timeout:180000});
  const text=panel.getByLabel('Review and correct the complete document text');if(!await text.isVisible())await panel.getByText('Review complete document text',{exact:true}).click();
  await expect(text).not.toHaveValue('');expect(await text.inputValue()).toContain('PREGNANCY');expect(await text.inputValue()).toContain('CLINICAL');
  const selector=panel.getByLabel(/Source page/);await selector.selectOption({index:1});await expect(selector).toHaveValue(await selector.locator('option').nth(1).getAttribute('value'));
  while(await panel.getByRole('button',{name:/^Exclude /}).count())await panel.getByRole('button',{name:/^Exclude /}).first().click();
  await panel.getByRole('checkbox',{name:/I checked this text against/}).check();await panel.getByRole('button',{name:'Explain it',exact:true}).click();await expect(panel.getByRole('region',{name:'Complete document explanation'})).toContainText('Pregnancy confirmed');
  await page.screenshot({path:`docs/bujhi/qa/document-correction/after/${format}-pdf.png`,fullPage:true});console.log('PASS',format,'PDF: two pages, source navigation, retained wording, local review and explanation');await page.close();
 }
}finally{await browser.close();}
