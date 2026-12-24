// Deliberately artificial geometry: no patient, biological sample, or result pattern.
import {chromium} from '@playwright/test';
import {mkdirSync,writeFileSync} from 'node:fs';
const browser=await chromium.launch();
try {
 const page=await browser.newPage();
 const png=await page.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=800;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#c6c6c6';ctx.fillRect(0,0,1200,800);
  ctx.fillStyle='#eeeeee';ctx.fillRect(160,240,880,240);ctx.strokeStyle='#555555';ctx.lineWidth=4;ctx.strokeRect(160,240,880,240);
  ctx.fillStyle='#999999';ctx.fillRect(320,300,280,110);ctx.beginPath();ctx.arc(860,360,50,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#111111';ctx.font='28px sans-serif';ctx.fillText('SYNTHETIC ENGINEERING FIXTURE - NO RESULT',200,600);
  return canvas.toDataURL('image/png').split(',')[1];
 });
 mkdirSync('tests/fixtures/bujhi/kit',{recursive:true});writeFileSync('tests/fixtures/bujhi/kit/synthetic-geometry.png',Buffer.from(png,'base64'));
} finally {await browser.close();}
