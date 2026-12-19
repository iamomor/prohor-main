import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";

const base = process.env.PROHOR_TEST_URL ?? "http://127.0.0.1:3202";
const output = "docs/bujhi/qa/screens";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "msedge" });
try {
  const context = await browser.newContext();
  await context.addInitScript(() => localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ version: 2, language: "bn", theme: "morning-mist" })));
  const implementation = await context.newPage();
  const reference = await context.newPage();
  await reference.goto("file:///C:/Users/omorf/Downloads/bujhi-redesign-prototype%20(1).html");
  await reference.addStyleTag({ content: ".proto{display:none}.top{top:0}.side>nav{top:0;height:100dvh}" });
  await reference.evaluate("NAMES.mother='Synthetic QA';render(false)");
  await implementation.addStyleTag({ content: "nextjs-portal{display:none}" });
  const results = [];
  const only = process.env.BUJHI_CAPTURE_STATES?.split(",");
  const states = [
    { name: "hub", hash: "", ref: "S.view='hub';S.stage='preg';render(false)" },
    { name: "hub-pre", hash: "", setup: "pre", ref: "S.view='hub';S.stage='pre';render(false)" },
    { name: "hub-post", hash: "", setup: "post", ref: "S.view='hub';S.stage='post';render(false)" },
    { name: "hub-capabilities", hash: "", setup: "caps", ref: "S.view='hub';S.stage='preg';render(false);document.querySelector('.caps').open=true" },
    { name: "glossary", hash: "#glossary", ref: "S.view='gloss';S.q='';render(false)" },
    { name: "glossary-empty", hash: "#glossary", query: "zzzz", ref: "S.view='gloss';S.q='zzzz';render(false)" },
    { name: "lab", hash: "#lab", ref: "S.view='lab';render(false)" },
    { name: "library-saved", hash: "?library=saved", ref: "S.view='library';S.role='mother';S.lib='vals';render(false)" },
    { name: "library-empty", hash: "?library=saved&empty=1", ref: "S.view='library';S.role='fresh';NAMES.fresh='Synthetic QA';S.lib='vals';render(false)" },
    { name: "library-rejected", hash: "?library=rejected", ref: "S.view='library';S.role='mother';S.lib='no';render(false)" },
    { name: "library-pending", hash: "?library=pending&empty=1", ref: "S.view='library';S.role='fresh';S.lib='draft';render(false)" },
    { name: "report-upload", hash: "#report-review", ref: "S.view='report';S.r.step=1;S.r.sample=null;render(false)" },
  ];
  for (const width of [390, 1440]) {
    await implementation.setViewportSize({ width, height: 1000 });
    await reference.setViewportSize({ width, height: 1000 });
    for (const state of states) {
      if (only && !only.includes(state.name)) continue;
      await implementation.goto(base + "/demo/bujhi/qa-preview" + state.hash);
      await implementation.locator("main#auth-main .bujhi-ui:visible").waitFor();
      await implementation.addStyleTag({ content: "nextjs-portal{display:none}" });
      if (state.setup === "pre") await implementation.locator(".stage button").nth(0).click();
      if (state.setup === "post") await implementation.locator(".stage button").nth(2).click();
      if (state.setup === "caps") await implementation.locator(".caps summary").click();
      if (state.query) await implementation.getByRole("searchbox").fill(state.query);
      await reference.evaluate("S.role='mother';S.stage='preg';" + state.ref);
      await implementation.evaluate(() => window.scrollTo(0,0));
      await reference.evaluate(() => window.scrollTo(0,0));
      await Promise.all([implementation.evaluate(() => document.fonts.ready), reference.evaluate(() => document.fonts.ready)]);
      await Promise.all([implementation.waitForTimeout(1800), reference.waitForTimeout(1800)]);
      for (const [page, label] of [[reference, "reference"], [implementation, "implementation"]]) {
        await page.screenshot({ path: `${output}/${state.name}-${width}-${label}.png`, fullPage: true });
      }
      const dimensions = async page => {
        const shell = await page.locator("header:has(+ main#auth-main), header.top").boundingBox();
        const main = await page.locator("main").boundingBox();
        const heading = await page.locator("main h1:visible").first().boundingBox();
        return { shell, main, heading, overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth) };
      };
      results.push({ state: state.name, width, reference: await dimensions(reference), implementation: await dimensions(implementation) });
    }
  }
  if (!only) await writeFile(output + "/measurements.json", JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results.map(r => ({ state: r.state, width:r.width, reference:r.reference.heading, implementation:r.implementation.heading, overflow:r.implementation.overflow })), null, 2));
} finally {
  await browser.close();
}
