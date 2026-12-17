import {chromium} from '@playwright/test';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
const baseUrl=process.env.PROHOR_TEST_URL ?? 'http://localhost:3000';
const out='test-results/jibonrekha-parity-current';await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
try {
 const context=await browser.newContext({locale:'bn-BD',timezoneId:'Asia/Dhaka',reducedMotion:'reduce'});
 const app=await context.newPage(),ref=await context.newPage();
 const capture=async(page,path)=>{await page.mouse.move(0,0);await page.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));document.activeElement?.blur();window.scrollTo(0,0)});if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw new Error('Horizontal overflow: '+path);await page.screenshot({path,animations:'disabled',fullPage:true,timeout:30000});};
 await context.addInitScript(()=>{try{localStorage.setItem('prohor-access-preferences-v1',JSON.stringify({_schemaVersion:4,theme:'morning-mist',highContrast:false,textScale:'default',layoutDensity:'comfortable',reducedMotion:true,language:'bn'}))}catch{}const now=Date.parse('2026-12-16T12:00:00+06:00');const RealDate=Date;window.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[now]))}static now(){return now}}});
 // Isolated synthetic care state matches the supplied prototype; no account writes.
 await context.addInitScript(()=>{
  try {
   localStorage.setItem('prohor-first-24h-v1',JSON.stringify({birthAt:null,donors:[],checkins:false,facilityName:'মাতৃসদন · সংকেতের পরিকল্পনা থেকে (নমুনা)',transport:{name:'পাশের বাড়ির সিএনজি (নমুনা)'}}));
   const ids=['alt_facility','alt_transport','companion','contacts','money','documents','questions','notes'];
   const states=['completed','planned','completed','partly_prepared','planned','not_prepared','partly_prepared','not_prepared'];
   localStorage.setItem('prohor-birth-plan-v1',JSON.stringify({items:Object.fromEntries(ids.map((id,i)=>[id,{status:states[i],text:'',amount:null,updatedAt:null}])),bag:{id_card:true,health_card:true,mother_clothes:true,phone_charger:true}}));
  }catch{}
 });
 let empty=false,captureState="today";
 const sampleObservations = [["hemoglobin","11.4","g/dL","2026-12-14","document_extracted","user_verified"],["blood_pressure","112/72","mmHg","2026-12-14","self_reported","unverified"],["weight","62.0","kg","2026-12-07","self_reported","unverified"],["glucose","92","mg/dL","2026-12-07","self_reported","unverified"],["temperature","36.7","°C","2026-11-30","self_reported","unverified"],["weight","61.4","kg","2026-11-29","self_reported","unverified"]].map(([kind,value,unit,date,source,verification],index)=>({id:"comparison-"+index,subject:"mother",pregnancy_id:"p",kind,value,unit,observed_at:date+"T06:00:00Z",source,verification}));
 await app.route('**/api/jibonrekha',r=>r.fulfill({json:{pregnancies:empty?[]:[{id:'p',label:'আমার গর্ভকাল',estimated_due_date:'2027-04-07',last_menstrual_period_date:null}],babies:[],observations:["records","print","visit","passport"].includes(captureState)?sampleObservations:[],conditions:[],symptomNotes:captureState==="health"?[{id:"comparison-note1",pregnancy_id:"p",note:"কোমরে ব্যথা",occurred_at:"2026-12-15T06:00:00Z"},{id:"comparison-note2",pregnancy_id:"p",note:"মনের অবস্থা: ঘুম কম হচ্ছে, মন একটু অস্থির",occurred_at:"2026-12-12T06:00:00Z"}]:[],corrections:[],visits:[]}}));
 await app.route('**/api/jibonrekha/daily?*',r=>r.fulfill({json:{entries:[]}}));
 await app.route('**/api/google-health/connection',r=>r.fulfill({json:{connection:null}}));
 await app.route('**/api/google-health/wellbeing?*',r=>r.fulfill({json:{days:[],steps:[],heart:[],weight:[]}}));
 app.setDefaultTimeout(20000);ref.setDefaultTimeout(20000);app.setDefaultNavigationTimeout(180000);ref.setDefaultNavigationTimeout(180000);
 await ref.goto('file:///C:/Users/omorf/Downloads/jibonrekha-redesign-prototype.html');
 const widths=(process.env.JIBONREKHA_COMPARE_WIDTHS ?? '390,1440,1920').split(',').map(Number);
 const previous=JSON.parse(await readFile(out+'/metrics.json','utf8').catch(()=> '[]'));
 const names=process.env.JIBONREKHA_COMPARE_NAMES?.split(',');
 const rows=previous.filter(row=>!widths.includes(row.width)||(names&&!names.includes(row.name)));
 for(const width of widths){
  await app.setViewportSize({width,height:1000});await ref.setViewportSize({width,height:1000});
  for(const [name,area] of [['today','today'],['growth','journey'],['health','wellbeing'],['prep','care'],['setup','today']]){
   if(names&&!names.includes(name))continue;
   captureState=name;empty=name==='setup';
   await app.goto(baseUrl+'/qa-jibonrekha-local?mode=shell-connected&area='+area,{waitUntil:'domcontentloaded'});
   await app.locator(empty?'.jr-setup':'.jr-areas').waitFor();
   await app.evaluate(()=>{document.documentElement.dataset.theme='morning-mist';document.documentElement.dataset.textScale='default';document.activeElement?.blur()});
   await ref.evaluate(({name})=>{S.prepView='';S.healthTab='sum';S.onb={step:0,path:null,how:'edd',date:'',month:null};S.scen=name==='setup'?'new':'p24';S.page=({growth:'baby',health:'health',prep:'prep',setup:'today',today:'today'})[name];S.gh='off';S.scen=name==='setup'?'new':'p24';render();document.querySelector('.proto').style.display='none';}, {name});
   await app.evaluate(()=>{window.scrollTo(0,0);return document.fonts.ready});await ref.evaluate(()=>document.fonts.ready);
   if(name==='health')await app.locator('.jr-google-disconnected').waitFor();
   if(name==='today'||name==='growth') { await app.locator('.jr-stage-image').first().waitFor(); await app.locator('.jr-stage-image[data-renderer="3d"]').first().waitFor({timeout:30000}); await ref.locator('.stage.has3d').waitFor({timeout:30000}); }
   const metrics=async(p,selectors)=>p.evaluate(ss=>ss.map(s=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect(),c=getComputedStyle(e);return{s,x:b.x,y:b.y,w:b.width,h:b.height,font:c.fontSize}}),selectors);
   rows.push({name,width,app:await metrics(app,['.jr-shell-main','.jr-v4-header','.jr-areas','.jr-grid','.jr-today-stage','.jr-setup']),reference:await metrics(ref,['main','.hero','.tabs','.jgrid','.stage-card','.onb'])});
   await capture(app,`${out}/${name}-${width}-app.png`);await capture(ref,`${out}/${name}-${width}-reference.png`);
   console.log(name,width);
  }
  empty=false;
  for(const name of ['records','write']) {
   captureState=name;
   if(names&&!names.includes(name))continue;
   await app.goto(baseUrl+'/qa-jibonrekha-local?mode=shell-connected&area='+(name==='records'?'history':'today'),{waitUntil:'domcontentloaded'});
   await app.locator('.jr-areas').waitFor();
   await app.evaluate(()=>{document.documentElement.dataset.theme='morning-mist';window.scrollTo(0,0)});
   if(name==='write')await app.locator('.jr-add-trigger').click();
   await ref.evaluate(name=>{S.scen='p24';S.prepView=null;if(name==='records'){REC.splice(0,REC.length,...REC.filter(r=>r[1]==='m'&&!r[3].startsWith('ভিজিট')))}S.page=name==='records'?'health':'today';S.healthTab=name==='records'?'rec':'sum';render();document.querySelector('.proto').style.display='none';if(name==='write')addSheet();window.scrollTo(0,0)},name);
   await capture(app,out+'/'+name+'-'+width+'-app.png');
   await capture(ref,out+'/'+name+'-'+width+'-reference.png');
   rows.push({name,width});console.log(name,width);
   if(name==='write'){await app.keyboard.press('Escape');await ref.evaluate(()=>closeSheet());}
  }
  if(!names||names.some(name=>name.startsWith('setup-step-'))) {
  empty=true;
  await app.goto(baseUrl+'/qa-jibonrekha-local?mode=shell-connected&area=today',{waitUntil:'domcontentloaded'});
  await app.getByRole('button',{name:/^আমি গর্ভবতী/}).click();
  for(const step of [1,2,3]) {
   if(step===1) { await app.locator('.jr-setup input[value=month]').press('Space');await app.getByRole('button',{name:'৬ মাস',exact:true}).click(); }
   await app.evaluate(()=>{document.documentElement.dataset.theme='morning-mist';document.activeElement?.blur();window.scrollTo(0,0)});
   await ref.evaluate(step=>{S.scen='new';S.page='today';S.onb={step,path:'preg',how:'month',month:6,date:''};render();document.querySelector('.proto').style.display='none';window.scrollTo(0,0)},step);
   const name='setup-step-'+(step+1);
   if(!names||names.includes(name)){
   if(step===3) {await app.locator('.jr-stage-image[data-renderer="3d"]').waitFor({timeout:30000});await ref.locator('.stage.has3d').waitFor({timeout:30000});}
   await capture(app,out+'/'+name+'-'+width+'-app.png');
   await capture(ref,out+'/'+name+'-'+width+'-reference.png');
   rows.push({name,width});console.log(name,width);
   }
   if(step===1)await app.getByRole('button',{name:/এগিয়ে যান/}).click();
   if(step===2)await app.getByRole('button',{name:/এখন না, নিজে লিখব/}).click();
  }
  }
  empty=false;
  for (const [name,key,label] of [['hospital','birth','হাসপাতালে যাওয়ার প্রস্তুতি'],['bag','bagl','ব্যাগ গোছানো'],['visit','visit','ডাক্তার দেখানোর আগে'],['passport','pass','আমার স্বাস্থ্যের এক পাতা'],['print','pack','মাপের তালিকা প্রিন্ট']]) {
   if(names&&!names.includes(name))continue;
   captureState=name;
   await app.goto(baseUrl+'/qa-jibonrekha-local?mode=shell-connected&area=care',{waitUntil:'domcontentloaded'});
   await app.locator('.jr-prep-list').waitFor();
   await app.locator('.jr-prep-list').getByRole('button',{name:new RegExp(label)}).click();
   await app.evaluate(()=>{document.documentElement.dataset.theme='morning-mist';document.activeElement?.blur();window.scrollTo(0,0)});
   // Match empty private question/export choices without changing production consent defaults.
   await ref.evaluate(key=>{S.scen='p24';S.page='prep';S.prepView=key;S.questions=[];S.passport={};S.pack={};render();document.querySelector('.proto').style.display='none';window.scrollTo(0,0)},key);
   await capture(app,out+'/'+name+'-'+width+'-app.png');
   await capture(ref,out+'/'+name+'-'+width+'-reference.png');
   rows.push({name,width});console.log(name,width);
  }
 }
 await writeFile(out+'/metrics.json',JSON.stringify(rows,null,2));
 await writeFile(out+'/comparison.html',`<!doctype html><title>Jibonrekha comparison</title><style>body{font:16px system-ui;margin:20px}section{overflow:auto;display:flex;gap:16px}img{max-width:48%;height:auto;object-fit:contain;object-position:top}h2{margin-top:40px}</style>`+rows.map(r=>`<h2>${r.name} · ${r.width}px</h2><section><img src="${r.name}-${r.width}-reference.png" alt="HTML reference"><img src="${r.name}-${r.width}-app.png" alt="Application"></section>`).join(''));
}finally{await browser.close()}
