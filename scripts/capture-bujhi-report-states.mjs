import { chromium, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const base = process.env.PROHOR_TEST_URL ?? "http://127.0.0.1:3202";
const out = "docs/bujhi/qa/screens";
await mkdir(out, {recursive:true});
const browser = await chromium.launch({channel:"msedge"});
try {
  const context = await browser.newContext();
  await context.addInitScript(() => localStorage.setItem("prohor-access-preferences-v1",JSON.stringify({version:2,language:"en",theme:"morning-mist"})));
  const page = await context.newPage();
  const reference = await context.newPage();
  await reference.goto("file:///C:/Users/omorf/Downloads/bujhi-redesign-prototype%20(1).html");
  await reference.addStyleTag({content:".proto{display:none}.top{top:0}.side>nav{top:0;height:100dvh}"});
  await reference.evaluate("NAMES.mother='Synthetic QA';render(false)");
  const language = async value => page.evaluate(language => {
    localStorage.setItem("prohor-access-preferences-v1",JSON.stringify({version:2,language,theme:"morning-mist"}));
    window.dispatchEvent(new Event("prohor-preferences-change"));
  },value);
  for(const width of [390,1440]) {
    await page.setViewportSize({width,height:1000});
    await reference.setViewportSize({width,height:1000});
    await page.goto(base+"/demo/bujhi/qa-preview?viewport="+width+"#report-review");
    await page.locator("[data-reference] h1").waitFor();
    await page.addStyleTag({content:"nextjs-portal{display:none}"});
    const capture = async (name, state) => {
      await language("bn");
      await reference.evaluate("S.view='report';Object.assign(S.r,"+JSON.stringify(state)+");render(false)");
      await page.evaluate(()=>window.scrollTo(0,0));
      await reference.evaluate(()=>window.scrollTo(0,0));
      await Promise.all([page.evaluate(()=>document.fonts.ready),reference.evaluate(()=>document.fonts.ready)]);
      await page.waitForTimeout(350);
      for(const [target,label] of [[reference,"reference"],[page,"implementation"]]) await target.screenshot({path:out+"/"+name+"-"+width+"-"+label+".png",fullPage:true});
      await language("en");
      console.log(width,name);
    };
    const addPhoto = async () => {
      const image=page.getByTestId("bujhi-image-entry");
      await image.locator("#bujhi-photo-gallery").setInputFiles("public/bujhi/synthetic-supported.png");
      await image.getByRole("checkbox").check();
      return image;
    };
    await page.locator("#bujhi-photo-gallery").setInputFiles("public/bujhi/synthetic-supported.png");
    await capture("report-photo-selected",{step:1,sample:"clear",perm:false,permEver:false});
    await page.getByTestId("bujhi-image-entry").getByRole("checkbox").check();
    await capture("report-consent",{step:1,sample:"clear",perm:true});
    await page.getByRole("button",{name:"Read my report",exact:true}).click();
    if(await page.locator(".reading").isVisible()) await capture("report-reading",{step:2,prog:0,failed:false});
    const value=page.getByLabel("Hemoglobin value from report",{exact:true});
    await value.waitFor({timeout:180000});
    await capture("report-check",{step:3,sample:"clear",hb:"11.4",date:"",err:"",save:null});
    await value.fill("");
    await page.getByRole("button",{name:"Continue to save",exact:true}).click();
    await capture("report-validation",{step:3,sample:"clear",hb:"",date:"",err:"required"});
    await value.fill("11.4");
    await page.getByLabel("Observation date",{exact:true}).fill("2025-01-14");
    await page.getByRole("button",{name:"Continue to save",exact:true}).click();
    await capture("report-save",{step:4,sample:"clear",hb:"11.4",date:"2025-01-14",ok:false,err:"",save:null});
    await page.getByRole("button",{name:"Save reviewed hemoglobin",exact:true}).click();
    await capture("report-save-confirmation-error",{step:4,ok:false,err:"ok",save:null});
    await page.getByLabel(/I checked the value, unit and date/).check();
    await page.route("**/api/reports/reviews",route=>route.fulfill({json:{reviewId:"a4000000-0000-4000-8000-000000000020"}}));
    let commits=0;
    await page.route("**/api/reports/commit",route=>{
      commits++;
      return commits===1 ? route.fulfill({status:503,json:{saved:false}}) : route.fulfill({json:{saved:true,observationId:"synthetic-observation"}});
    });
    await page.getByRole("button",{name:"Save reviewed hemoglobin",exact:true}).click();
    await expect(page.getByRole("button",{name:"Retry account save",exact:true})).toBeVisible();
    await capture("report-save-error",{step:4,ok:true,err:"",save:"error"});
    await page.getByRole("button",{name:"Retry account save",exact:true}).click();
    await page.getByRole("link",{name:"See it in Jibonrekha"}).waitFor();
    await capture("report-saved",{step:5,ok:true,save:"ok",err:""});
    await page.getByRole("button",{name:"Check another report",exact:true}).click();
    const image = await addPhoto();
    await image.getByRole("button",{name:"Read my report",exact:true}).click();
    await value.waitFor({timeout:180000});
    await page.getByRole("button",{name:"Do not save this value",exact:true}).click();
    await page.getByRole("button",{name:"Do not save this value (record that I rejected it)",exact:true}).click();
    await expect(page.getByRole("status").filter({hasText:"Recorded as not saved"})).toBeVisible();
    await capture("report-rejected",{step:5,save:"rejected",err:"",date:"",hb:"11.4"});
  }
} finally { await browser.close(); }
