import { chromium, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
(async () => {
  await mkdir("test-results/jibonrekha-redesign", {recursive:true});
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "msedge" });
  try {
    const context = await browser.newContext({ viewport: {width:320,height:850}, locale:'bn-BD' }); const page = await context.newPage();
    page.setDefaultNavigationTimeout(180000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const day = offset => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka'}).format(new Date(Date.now()+offset*86400000));
    const empty = {pregnancies:[],babies:[],observations:[],conditions:[],symptomNotes:[],corrections:[],visits:[]};
    let data = empty;
    const posts = [];
    const observationRequests = [];
    let failObservation = true;
    let failDiary = true;
    await page.route('**/api/diary', async route => {
      assert.equal(route.request().postDataJSON().text,'মনের অবস্থা: ভালো');
      if (failDiary) { failDiary=false; return route.fulfill({status:503,json:{message:'Unavailable'}}); }
      return route.fulfill({status:201,json:{saved:true,id:'11111111-1111-4111-a111-111111111111'}});
    });
    await page.route('**/api/jibonrekha', async route => {
      if (route.request().method() === 'GET') return route.fulfill({json:data});
      const post = route.request().postDataJSON();
      posts.push(post);
      if(post.type === "observation") {
        observationRequests.push({body:post,key:route.request().headers()["idempotency-key"]});
        if(failObservation) { failObservation=false; return route.abort("failed"); }
        const { destination, measurement, observedAt } = post.record;
        if (measurement.kind === "weight") {
          data = {...data, observations:[{id:'saved-weight',subject:destination.subject,pregnancy_id:destination.pregnancyId,
            ...measurement,value:String(measurement.value),observed_at:observedAt,source:'self_reported',verification:'unverified'}]};
        }
      }
      if (post.type === 'pregnancy') data={...data,pregnancies:[{id:'p1',label:post.record.label,estimated_due_date:post.record.estimatedDueDate,last_menstrual_period_date:post.record.lastMenstrualPeriodDate}]};
      return route.fulfill({status:201,json:{saved:true,id:'saved-fixture'}});
    });
    const url=(process.env.PROHOR_TEST_URL ?? "http://localhost:3000")+"/qa-jibonrekha-local";
    const wide=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'document fits viewport');
    const scan=async(label)=>{
      const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
      assert.deepEqual(result.violations.map(issue=>issue.id),[],label+' axe');
      console.log(label,'axe',JSON.stringify(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))));
    };
    const shot=(name)=>page.screenshot({path:'test-results/jibonrekha-redesign/'+name+'.png',fullPage:true});
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.locator('a[href="?area=journey"]').click();
    await page.getByRole('button',{name:'গর্ভকালের তারিখ দিন',exact:true}).click();
    await page.locator('input[value=month]').focus();
    await page.keyboard.press('Space');
    await page.getByRole('button',{name:'৯ মাস',exact:true}).click();
    await expect(page.getByRole('status').filter({hasText:'৩৯ সপ্তাহ'})).toBeVisible();
    await page.getByRole('button',{name:'৬ মাস',exact:true}).click();
    await expect(page.getByRole('status').filter({hasText:'২৬ সপ্তাহ'})).toBeVisible();
    await wide();
    await scan('setup');
    await shot('setup-320');
    await page.getByRole('button',{name:'শুরু করুন',exact:true}).click();
    await expect(page.getByRole('status').filter({hasText:'সংরক্ষিত'})).toBeVisible();
    assert.equal(posts[0].type,'pregnancy');
    assert.ok(posts[0].record.estimatedDueDate);
    assert.equal(posts[0].record.estimatedDueDate,day(98));
    console.log('pregnancy preview and synthetic save passed');
    await page.goto(url,{waitUntil:'domcontentloaded'});
    const feeling = page.getByRole('button',{name:'ভালো',exact:true});
    await feeling.focus();
    await feeling.press('Enter');
    await expect(page.locator('.jr-feelings + [role=status] + [role=alert]')).toBeVisible();
    await expect(feeling).toHaveAttribute('aria-pressed','false');
    await feeling.click();
    await expect(feeling).toHaveAttribute('aria-pressed','true');
    await expect(page.getByRole('status').filter({hasText:'সুস্থতায় রাখা হয়েছে'})).toBeVisible();
    await page.locator('.jr-track-grid').getByRole('button',{name:/^রক্তচাপ/}).click();
    await expect(page.locator('.jr-areas [aria-current=page]')).toHaveAttribute('href','?area=wellbeing');
    await expect(page.getByRole('heading',{name:'মাপ বা নোট যোগ করুন',exact:true})).toBeFocused();
    await expect(page.locator('input[name=systolic]')).toBeVisible();
    await expect(page.locator('input[name=diastolic]')).toBeVisible();
    await page.getByRole('button',{name:'বাতিল',exact:true}).click();
    await expect(page.locator('#jr-daily-tracker')).toBeVisible();
    console.log('blood pressure shortcut opens both pressure fields');
    await page.locator('a[href="?area=today"]').click();
    await page.getByRole('button',{name:'উপসর্গ বা নোট',exact:true}).press('Enter');
    await expect(page.locator('.jr-areas [aria-current=page]')).toHaveAttribute('href','?area=history');
    const notes = page.getByRole('form',{name:'নতুন নোট'});
    await expect(notes.getByRole('textbox')).toBeFocused();
    await notes.getByRole('textbox').fill('Synthetic note for an earlier day');
    await notes.getByRole('button',{name:'তারিখ বা গর্ভকাল বদলে লিখুন',exact:true}).press('Enter');
    await expect(page.locator('textarea[name=note]')).toHaveValue('Synthetic note for an earlier day');
    await page.getByRole('button',{name:'বাতিল',exact:true}).press('Enter');
    await expect(notes.getByRole('textbox')).toHaveValue('Synthetic note for an earlier day');
    await notes.getByRole('button',{name:'বাতিল',exact:true}).press('Enter');
    await expect(page.getByRole('button',{name:'নতুন নোট লিখুন',exact:true})).toBeFocused();
    await page.locator('a[href="?area=today"]').click();
    await page.getByRole('button',{name:'+ মাপ লিখুন',exact:true}).click();
    await expect(page.locator('input[name=systolic]')).toBeVisible();
    await page.getByLabel('কী লিখবেন').selectOption('weight');
    await page.locator('input[name=value]').fill('61.2');
    await page.getByRole('button',{name:'দেখে নিন →',exact:true}).click();
    await expect(page.getByRole('heading',{name:'সংরক্ষণের আগে দেখুন'})).toBeFocused();
    await expect(page.locator('dd').filter({hasText:'61.2 kg'})).toBeVisible();
    assert.equal(posts.length,1,'review does not save');
    await page.getByRole('button',{name:'বদলাতে ফিরে যান'}).click();
    await expect(page.locator('input[name=value]')).toHaveValue('61.2');
    await expect(page.getByLabel('কী লিখবেন')).toBeFocused();
    console.log('measurement review retains draft and returns keyboard focus');
    for (const theme of ['quiet-garden','original-rose','morning-mist']) {
      for (const contrast of ['standard','more']) {
        await page.evaluate(({theme,contrast})=>{document.documentElement.dataset.theme=theme;document.documentElement.dataset.contrast=contrast;},{theme,contrast});
        await expect(page.locator('input[name=value]')).toHaveValue('61.2');
        await wide();
      }
    }
    await page.getByRole('button',{name:'দেখে নিন →',exact:true}).click();
    const saveMeasurement=page.getByRole('button',{name:'অ্যাকাউন্টে সংরক্ষণ করুন',exact:true});
    await saveMeasurement.focus(); await page.keyboard.press('Enter');
    await expect(page.getByRole('alert').filter({hasText:'সংরক্ষণ নিশ্চিত হয়নি'})).toBeVisible();
    await saveMeasurement.click();
    await expect(page.getByRole('button',{name:'আরেকটি মাপ',exact:true})).toBeVisible();
    assert.equal(observationRequests.length,2);
    assert.deepEqual(observationRequests[0].body,observationRequests[1].body);
    assert.ok(observationRequests[0].key);
    assert.equal(observationRequests[0].key,observationRequests[1].key);
    console.log('reviewed save, retained theme/contrast draft and uncertain retry idempotency passed');
    for (const width of [320,360,390,430,768,1024,1440]) {
      await page.setViewportSize({width,height:950});
      for (const area of ['today','journey','wellbeing','history','care']) {
        await page.goto(url+'?area='+area,{waitUntil:'domcontentloaded'});
        await expect(page.locator('a[aria-current=page][href="?area='+area+'"]')).toBeVisible();
        await wide();
        if (width===1440) await shot(area+'-'+width);
      }
    }
    console.log('all five maternal areas fit at 320, 360, 390, 430, 768, 1024 and 1440 pixels');
    await page.goto(url+'?area=wellbeing',{waitUntil:'domcontentloaded'});
    const tracker = page.locator('#jr-daily-tracker');
    await expect(tracker.getByRole('heading',{name:'আজকের সুস্থতা',exact:true})).toBeVisible();
    await expect(tracker.locator('.jr-track-grid > li')).toHaveCount(5);
    await expect(tracker.locator('.jr-track-grid')).toContainText('রক্তচাপ');
    await expect(tracker.getByRole('group',{name:'দিন বাছুন',exact:true})).toHaveCount(0);
    await tracker.getByRole('button',{name:/আগের দিনের তথ্য/}).click();
    await page.getByRole('gridcell').locator('button:not([disabled])').last().click();
    await expect(tracker.getByRole('button',{name:/আগের দিনের তথ্য/})).toBeFocused();
    await expect(tracker.getByText('আগের দিনের মান লিখছেন বা সংশোধন করছেন — সেভ হলে সেই দিনের তারিখেই থাকবে।',{exact:true})).toBeVisible();
    await tracker.getByRole('button',{name:'আজকে ফিরুন',exact:true}).click();
    await expect(tracker.getByRole('button',{name:/আগের দিনের তথ্য/})).toBeFocused();
    await expect(tracker.getByRole('button',{name:'আজকে ফিরুন',exact:true})).toHaveCount(0);
    await expect(page.getByRole('heading',{name:/এই পর্যায়ে আরও যা লেখা যায়/})).toBeVisible();
    const stageChoices = page.getByRole('heading',{name:/এই পর্যায়ে আরও যা লেখা যায়/}).locator('..');
    await expect(stageChoices.getByRole('list').first().getByRole('button').first()).toBeVisible();
    await page.route('**/api/jibonrekha/daily**',route=>route.fulfill({json:{entries:[{local_date:day(0),metric:'sleep_minutes',value:390}]}}));
    await page.goto(url+'?area=wellbeing',{waitUntil:'domcontentloaded'});
    const sleep = page.getByRole('region',{name:/ঘুম \(ঘণ্টা\).*শেষ ৭ দিন/});
    await expect(sleep).toBeVisible();
    assert.equal(await sleep.locator('.jr-sleep-manual').first().evaluate(bar => bar.getBoundingClientRect().width <= 34 && bar.getBoundingClientRect().height > 6),true,'recorded sleep bar retains the reference width and has height');
    await sleep.getByRole('button',{name:'টেবিল দেখুন',exact:true}).press('Enter');
    await expect(sleep.getByRole('table')).toContainText('৬.৫');
    await page.unroute('**/api/jibonrekha/daily**');
    await page.locator('a[href="?area=history"]').click();
    await expect(page.getByRole('searchbox',{name:'খুঁজুন',exact:true})).toBeVisible();
    await expect(page.getByRole('combobox',{name:'গর্ভকাল',exact:true})).toBeVisible();
    await page.setViewportSize({width:320,height:850});
    await page.goto(url+'?area=care',{waitUntil:'domcontentloaded'});
    await expect(page.locator('#plan-tab-birth')).toBeVisible();
    await page.locator('#plan-tab-birth').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#plan-tab-visit')).toBeFocused();
    await expect(page.locator('#plan-tab-visit')).toHaveAttribute('aria-selected','true');
    await wide();
    await page.locator('#plan-tab-visit').press('End');
    await expect(page.locator('#plan-tab-pack')).toHaveAttribute('aria-selected','true');
    const printColumns = () => page.locator('.jr-pack-grid').evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length);
    assert.equal(await printColumns(),1);
    await page.setViewportSize({width:1440,height:950});
    assert.equal(await printColumns(),2);
    await expect(page.getByRole('region',{name:'প্রিন্টের পূর্বরূপ'})).toBeVisible();
    await page.setViewportSize({width:320,height:850});
    console.log('care keyboard tabs passed');
    data={...empty,pregnancies:[{id:'p1',label:'Synthetic pregnancy',estimated_due_date:day(-10),last_menstrual_period_date:null}],babies:[
      {id:'baby-one',label:'Synthetic baby one',pregnancy_id:'p1',birth_date:day(-14)},
      {id:'baby-two',label:'Synthetic baby two',pregnancy_id:'p1',birth_date:day(-14)},
    ]};
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:/শিশুর তথ্য/}).click();
    await expect(page.getByRole('heading',{name:'শিশুর তথ্য',exact:true})).toBeVisible();
    await expect(page.locator('a[href="?area=journey"]')).toHaveCount(0);
    await page.locator('.jr-subject').getByRole('button',{name:'Synthetic baby two',exact:true}).click();
    await page.getByRole('button',{name:'ঘুম',exact:true}).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('input[name=value]')).toBeFocused();
    await page.locator('input[name=value]').fill('40');
    await page.locator('input[name=at]').fill(day(-1)+'T09:00');
    await page.getByRole('button',{name:'শিশুর নথিতে সংরক্ষণ',exact:true}).click();
    await expect(page.getByRole('status').filter({hasText:'Synthetic baby two'})).toBeVisible();
    assert.equal(posts.at(-1).record.destination.babyId,'baby-two');
    await page.getByRole('button',{name:'টিকা',exact:true}).click();
    await page.getByRole('button',{name:'+ টিকা লিখুন',exact:true}).click();
    await page.locator('input[name=text]').fill('Synthetic vaccine');
    await page.getByRole('radio',{name:'জানা নেই',exact:true}).check();
    await page.locator('input[name=at]').fill(day(-1)+'T09:00');
    await page.getByRole('button',{name:'টিকার তথ্য সংরক্ষণ',exact:true}).click();
    await expect.poll(()=>posts.at(-1)?.record.measurement?.kind).toBe('vaccine_unknown');
    assert.equal(posts.at(-1).record.destination.babyId,'baby-two');
    await page.locator('.jr-baby-tab').first().click();
    await wide();
    await scan('baby');
    await page.setViewportSize({width:1440,height:1000});
    const babyAgeDiameter = await page.locator('.jr-baby-age').evaluate(el =>
      el.firstElementChild.getBoundingClientRect().width / el.getBoundingClientRect().width);
    assert.ok(babyAgeDiameter > .82 && babyAgeDiameter < .85, 'age ring keeps the reference proportions in the desktop grid');
    await shot('baby-1440');
    await page.getByRole('button',{name:'ভিজিট ও জানার বিষয়',exact:true}).click();
    await page.getByRole('button',{name:'ভিজিট লিখুন',exact:true}).click();
    await expect(page.getByRole('combobox',{name:/কোন শিশুর নথি/})).toHaveValue('baby-two');
    console.log('baby switch, keyboard log and visit destination passed');
    data={...empty,pregnancies:[{id:'p1',label:'Synthetic overdue',estimated_due_date:day(-2),last_menstrual_period_date:null}]};
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await expect(page.getByRole('button',{name:'শিশু জন্মেছে — তথ্য লিখুন',exact:true})).toBeVisible();
    console.log('past due date retains birth action');
    await page.setViewportSize({width:320,height:900});
    await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
    await wide();
    await scan('200% text');
    for (const area of ['journey','wellbeing','history','care']) {
      await page.locator('a[href="?area='+area+'"]').click();
      if (area === 'journey') {
        const weekPicker = page.locator('.jr-viewer .jr-week-controls button[aria-expanded]');
        await expect(weekPicker).toContainText('সপ্তাহ ৪০');
        await weekPicker.press('Enter');
        await expect(page.getByRole('group',{name:'সপ্তাহ বাছুন',exact:true})).toBeVisible();
        await wide();
        await weekPicker.press('Escape');
        await expect(weekPicker).toHaveAttribute('aria-expanded','false');
        await expect(weekPicker).toBeFocused();
      }
      await wide();
    }
    console.log('all five maternal areas fit at 320px with 200% text');
    await page.locator('a[href="?area=journey"]').click();
    await page.getByRole('button',{name:'এই সপ্তাহে কী করবেন',exact:true}).click();
    await expect(page.getByRole('combobox',{name:'অন্য সপ্তাহে যান'})).toHaveValue('40');
    await page.goto(url+'?mode=shell',{waitUntil:'domcontentloaded'});
    for (const width of [320, 760, 761, 980, 981, 1280, 1440]) {
      await page.setViewportSize({width,height:900});
      await expect(page.locator('.jr-shell-sidebar')).toBeVisible({visible:width>=761});
      await expect(page.locator('.jr-shell-top button[aria-label="মেনু খুলুন"]')).toBeVisible({visible:width<761});
      await wide();
    }
    const access = page.getByRole('button',{name:'অ্যাক্সেসিবিলিটি · লেখার আকার',exact:true});
    await expect(page.locator('.jr-communication-actions button')).toHaveCount(3);
    await access.press('Enter');
    const accessDrawer = page.getByRole('dialog',{name:'প্রহর নিজের মতো করে নিন'});
    await expect(accessDrawer).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(accessDrawer).toHaveCount(0);
    await expect(access).toBeFocused();
    console.log('signed-in shell reflows and switches navigation at the prototype breakpoint');
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
