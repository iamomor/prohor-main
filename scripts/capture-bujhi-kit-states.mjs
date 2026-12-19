import { existsSync } from "node:fs";
import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const base = process.env.PROHOR_TEST_URL ?? "http://127.0.0.1:3202";
const directory = "docs/bujhi/qa/screens";
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({ channel: "msedge" });
try {
  const context = await browser.newContext();
  await context.addInitScript(() => localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({version:2,language:"bn",theme:"morning-mist"})));
  const measurements = [];
  const only = process.env.BUJHI_CAPTURE_KIT_STATES?.split(",");
  await Promise.all([390,1440].map(async width => {
  const page = await context.newPage();
  const reference = await context.newPage();
  await reference.goto("file:///C:/Users/omorf/Downloads/bujhi-redesign-prototype%20(1).html");
  await reference.addStyleTag({content:".proto{display:none}.top{top:0}.side>nav{top:0;height:100dvh}"});
  await reference.evaluate("NAMES.mother='Synthetic QA';render(false)");
  const cases = [
    ...[1,2,3,4,5].map(step => ({name:"kit-question-"+step,step,pick:"",timing:"after",win:"in",urgent:false})),
    ...["two","faint","one","none","unsure","dpos","dneg"].map(pick => ({name:"kit-result-"+pick,step:6,pick,timing:"after",win:"in",urgent:false})),
    {name:"kit-result-digital-unsure",step:6,pick:"unsure",digital:true,timing:"after",win:"in",urgent:false},
    {name:"kit-result-late",step:6,pick:"two",timing:"after",win:"late",urgent:false},
    {name:"kit-result-window-unknown",step:6,pick:"dpos",timing:"after",win:"na",urgent:false},
    {name:"kit-result-early",step:6,pick:"one",timing:"before",win:"in",urgent:false},
    {name:"kit-result-irregular",step:6,pick:"dneg",timing:"irreg",win:"in",urgent:false},
    {name:"kit-result-urgent",step:6,pick:"",timing:"after",win:"in",urgent:true},
    {name:"kit-calendar",step:6,pick:"one",timing:"after",win:"in",urgent:false,calendar:true},
  ];
    await page.setViewportSize({width,height:1000});
    await reference.setViewportSize({width,height:1000});
    for (const item of cases) {
      if (only && !only.includes(item.name)) continue;
      if (process.env.BUJHI_CAPTURE_MISSING === "1" && ["reference","implementation"].every(label => existsSync(directory+"/"+item.name+"-"+width+"-"+label+".png"))) continue;
      await page.goto(base+"/demo/bujhi/qa-preview?kit=1");
      await page.locator(".account-kit").waitFor();
      await page.addStyleTag({content:"nextjs-portal{display:none}"});
      const kind = item.digital || item.pick.startsWith("d") ? "digital" : "strip";
      const fill = async (name, value) => { await page.locator('input[name="'+name+'"][value="'+value+'"]').check(); await page.getByRole("button",{name:"পরের প্রশ্ন",exact:true}).click(); };
      if(item.step > 1) await fill("kit-type",kind);
      if(item.step > 2) await fill("timing",item.timing);
      if(item.step > 3) await fill("read-window",item.win);
      if(item.step > 4) await fill("urgent",item.urgent?"yes":"no");
      if(item.step === 6 && !item.urgent) {
        await page.locator('input[name="kit-pick"]').nth((kind==="digital"?["dpos","dneg","unsure"]:["two","faint","one","none","unsure"]).indexOf(item.pick)).check();
        await page.getByRole("button",{name:"মানে দেখুন"}).click();
      }
      await reference.evaluate("S.view='kit';S.k="+JSON.stringify({step:item.step,type:item.step>1?kind:null,timing:item.step>2?item.timing:null,win:item.step>3?item.win:null,urgent:item.step>4?(item.urgent?"yes":"no"):null,pick:item.pick||null,date:""})+";render(false)");
      if(item.calendar) {
        await page.getByRole("button",{name:/যেদিন পরীক্ষা করেছেন/}).click();
        await reference.locator('[data-cal="kd"]').click();
      }
      await page.evaluate(() => window.scrollTo(0,0));
      await reference.evaluate(() => window.scrollTo(0,0));
      await Promise.all([page.evaluate(()=>document.fonts.ready),reference.evaluate(()=>document.fonts.ready)]);
      await page.waitForTimeout(350);
      for (const [target,label] of [[reference,"reference"],[page,"implementation"]]) await target.screenshot({path:directory+"/"+item.name+"-"+width+"-"+label+".png",fullPage:true});
      measurements.push({state:item.name,width,reference:await reference.locator("main").boundingBox(),implementation:await page.locator("main").boundingBox(),overflow:await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)});
      console.log(width,item.name);
    }
  }));
  const measurementsFile = directory+"/kit-measurements.json";
  if ((only || process.env.BUJHI_CAPTURE_MISSING === "1") && existsSync(measurementsFile)) {
    const previous = JSON.parse(await readFile(measurementsFile,"utf8"));
    measurements.push(...previous.filter(row => !measurements.some(current => current.state === row.state && current.width === row.width)));
  }
  measurements.sort((a,b) => a.width-b.width || a.state.localeCompare(b.state));
  await writeFile(measurementsFile,JSON.stringify(measurements,null,2));
} finally { await browser.close(); }
