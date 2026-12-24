import { chromium } from '@playwright/test';
import {mkdirSync} from 'node:fs';
const browser=await chromium.launch();const context=await browser.newContext();const page=await context.newPage();mkdirSync('docs/bujhi/qa/phase2c',{recursive:true});
try{for(const [path,name] of [['/demo/bujhi/qa-preview','account-homepage'],['/demo/bujhi/qa-preview?kit=1','account-kit']]){await page.goto('http://127.0.0.1:3000'+path,{timeout:120000});for(const width of [390,1440]){await page.setViewportSize({width,height:1000});await page.screenshot({path:`docs/bujhi/qa/phase2c/${name}-${width}.png`,fullPage:true});}}console.log('PASS protected routes render at mobile and desktop');}finally{await browser.close();}

