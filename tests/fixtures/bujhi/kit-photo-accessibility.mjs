import {chromium,expect} from '@playwright/test';
import {AxeBuilder} from '@axe-core/playwright';
const browser=await chromium.launch();
try {
 for(const [language,width,theme,doubleText] of [['bn',320,'quiet-garden',false],['en',1440,'original-rose',false],['en',390,'morning-mist',false],['bn',320,'quiet-garden',true]]) {
  const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'});
  await context.addInitScript(({language,theme})=>localStorage.setItem('prohor-access-preferences-v1',JSON.stringify({language,theme,highContrast:true,textScale:'extra-large',focusedView:true,reducedMotion:true})),{language,theme});
  const page=await context.newPage();
  await page.goto('http://127.0.0.1:3000/demo/bujhi/qa-preview?kit=1',{timeout:120000});
  for(let step=0;step<4;step++){await page.getByRole('radio').first().focus();await page.keyboard.press('Space');await page.getByRole('button',{name:/পরের প্রশ্ন/}).focus();await page.keyboard.press('Enter');}
  const panel=page.locator('details:has(input[type=file])');
  await expect(panel).toHaveAttribute('lang',language);
  await panel.locator('summary').focus();await page.keyboard.press('Enter');
  const consent=panel.getByRole('checkbox',{name:/I agree|সম্মতি/});
  await consent.focus();await page.keyboard.press('Space');
  const beforeStorage=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));
  const transfers=[];
  page.on('request',request=>{const url=new URL(request.url());if(/^https?:$/.test(url.protocol)&&(['POST','PUT','PATCH'].includes(request.method())||url.search.includes('synthetic-geometry.png')||/image\/(png|jpeg)|data:image|filename=/i.test(request.postData()??'')))transfers.push(request.method()+' '+url.pathname);});
  await panel.locator('input[type=file]').last().setInputFiles('tests/fixtures/bujhi/kit/synthetic-geometry.png');
  await expect(panel.locator('img')).toBeVisible();
  await panel.getByLabel(/Exact product|সঠিক মডেল/).selectOption('');
  await expect(panel.getByRole('status').filter({hasText:/Device unknown|কিট অজানা/})).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
  await expect(page.locator('html')).toHaveAttribute('data-contrast','more');
  await expect(page.locator('html')).toHaveAttribute('data-motion','reduce');
  await expect(page.locator('html')).toHaveAttribute('data-text-scale','extra-large');
  await expect(page.locator('html')).toHaveAttribute('data-focused','true');
  if(doubleText) { await page.evaluate(()=>{document.documentElement.style.setProperty('font-size','200%','important');});expect(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize))).toBeGreaterThanOrEqual(32); }
  if(doubleText) {
   const reflow=await page.evaluate(()=>{const panel=document.querySelector('details:has(input[type=file])');panel.style.display='none';const withoutPhoto=document.documentElement.scrollWidth;panel.style.display='';return {withoutPhoto,total:document.documentElement.scrollWidth,photoOverflow:[...panel.querySelectorAll('*')].map(el=>({tag:el.tagName,left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right})).filter(item=>item.right>innerWidth||item.left<0)};});
   expect(reflow.photoOverflow).toEqual([]);
   expect(reflow.total).toBeLessThanOrEqual(Math.max(width,reflow.withoutPhoto));
   if(reflow.withoutPhoto>width) console.log(`LIMIT: full-page 200% text reflow is ${reflow.withoutPhoto}px at ${width}px with the photo panel hidden; new photo controls fit and do not increase overflow`);
  } else expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const audit=await new AxeBuilder({page}).include('details:has(input[type=file])').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
  expect(audit.violations.map(issue=>issue.id)).toEqual([]);
  expect(await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}))).toBe(beforeStorage);
  expect(transfers).toEqual([]);
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:`docs/bujhi/qa/kit-foundation/${language}-${width}-${theme}-adapt${doubleText?'-200-text':''}.png`,fullPage:true,animations:'disabled'});
  await consent.focus();await page.keyboard.press('Space');await expect(panel.locator('img')).toHaveCount(0);
  console.log(`PASS ${language} ${width} ${theme}${doubleText?' 200% text':''}: keyboard, enlarged text, contrast, reduced motion, reflow, scoped axe; no upload request/storage mutation (existing font CSS requests are outside photo processing)`);
  await context.close();
 }
} finally {await browser.close();}
