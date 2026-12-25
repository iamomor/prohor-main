"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Expand, Minus, Plus, X } from "lucide-react";
import { AppDialog } from "@/components/ui/AppDialog";
import { useLanguage } from "@/i18n/use-language";
import type { SourceLocation } from "./report-schema";
import type { SourceFitMode } from "./source-preview-layout";
import type {ExtractedReportField} from "./types";
import {ReportSourceViewer, ReportValuesText, fieldNeedsAttention} from "./ReportSourceViewer";
import styles from "./source-preview.module.css";

type Copy={en:string;bn:string};
const emptySize={width:0,height:0};
// Zoom is a percentage of fit-width (100% fills the viewer width), in
// 25-percentage-point steps, capped at 400% of fit — the same scale as the
// enlarged ReportSourceViewer. Fit page can sit below the 25% step floor.
const minZoom=25,maxZoom=400,zoomStep=25;
type Pages={pages?:{id:string;label:string}[];pageId?:string;onPageChange?:(id:string)=>void};
function Viewer({url,name,location,t,language,fields,onExpand,onReturn,pages,pageId,onPageChange,large=false}:{url:string;name:string;location?:SourceLocation;t:(copy:Copy)=>string;language?:"bn"|"en";fields?:readonly ExtractedReportField[];onExpand?:(opener:HTMLButtonElement)=>void;onReturn?:()=>void;large?:boolean}&Pages){
 const viewport=useRef<HTMLDivElement>(null),figure=useRef<HTMLDivElement>(null),textSection=useRef<HTMLDivElement>(null);
 const [measured,setMeasured]=useState({url:"",width:0,height:0});
 const natural=measured.url===url?measured:emptySize;
 const [bounds,setBounds]=useState({width:0,height:0});
 const [view,setView]=useState<{url:string;mode:SourceFitMode;manual:number}>({url:"",mode:"page",manual:100});
 const [textOpen,setTextOpen]=useState(false);
 const box=location?.box;
 const mode=view.url===url?view.mode:box?"focus":"page",manual=view.manual;
 const setMode=(mode:SourceFitMode)=>setView({url,mode,manual:view.manual});
 useEffect(()=>{const el=viewport.current;if(!el)return;const measure=()=>setBounds({width:Math.max(1,el.clientWidth-16),height:Math.max(1,el.clientHeight-16)});const observer=new ResizeObserver(measure);observer.observe(el);const frame=requestAnimationFrame(measure);return()=>{observer.disconnect();cancelAnimationFrame(frame);};},[]);
 useEffect(()=>{if(!box)return;const frame=requestAnimationFrame(()=>setView({url,mode:"focus",manual:100}));return()=>cancelAnimationFrame(frame);},[box,url]);
 // Display width in px for each mode; zoom % is relative to fit-width.
 const ready=natural.width>0&&bounds.width>0;
 const fitWidthPx=bounds.width;
 const fitPagePx=ready?Math.min(bounds.width,natural.width*bounds.height/natural.height):0;
 const displayWidth=!ready?undefined:mode==="page"?fitPagePx:mode==="width"?fitWidthPx:mode==="focus"?fitWidthPx*2:fitWidthPx*manual/100;
 const zoom=ready&&displayWidth?Math.round(displayWidth/fitWidthPx*100):100;
 useEffect(()=>{const el=viewport.current,item=figure.current;if(!el||!item||!box||!natural.width||!natural.height)return;const frame=requestAnimationFrame(()=>{el.scrollLeft=item.offsetLeft+(box.x0+box.x1)/(2*natural.width)*item.clientWidth-el.clientWidth/2;el.scrollTop=item.offsetTop+(box.y0+box.y1)/(2*natural.height)*item.clientHeight-el.clientHeight/2;});return()=>cancelAnimationFrame(frame);},[box,natural,zoom,bounds]);
 const changeZoom=(amount:number)=>{setView({url,mode:"manual",manual:Math.max(minZoom,Math.min(maxZoom,zoom+amount))});};
 const reset=()=>{setView({url,mode:box?"focus":"page",manual:100});if(!box)requestAnimationFrame(()=>{viewport.current?.scrollTo(0,0);});};
 const pan=(left:number,top:number)=>viewport.current?.scrollBy(left*120,top*120);
 const pageIndex=pages?pageId?pages.findIndex(page=>page.id===pageId):0:-1;
 const totalPages=pages?.length||1,currentPage=pageIndex>=0?pageIndex+1:1;
 const showText=large||textOpen;
 const zoomLabel=zoom+"%"+(mode==="width"?" · "+t({en:"Fit width",bn:"প্রস্থ অনুযায়ী"}):mode==="page"?" · "+t({en:"Fit page",bn:"পুরো পৃষ্ঠা"}):"");
 return <div className={styles.viewer}>
  <p className={styles.filename} title={name}>{name}</p>
  <div className={styles.toolbar} role="group" aria-label={t({en:"Photo size",bn:"ছবির আকার"})}>
   <button type="button" className={styles.iconButton} disabled={zoom<=minZoom} aria-label={t({en:"Smaller",bn:"ছোট করুন"})} onClick={()=>changeZoom(-zoomStep)}><Minus aria-hidden="true" size={18}/></button>
   <output className={styles.zoom} aria-label={t({en:"Zoom",bn:"জুম"})} data-source-zoom>{zoomLabel}</output>
   <button type="button" className={styles.iconButton} disabled={zoom>=maxZoom} aria-label={t({en:"Bigger",bn:"বড় করুন"})} onClick={()=>changeZoom(zoomStep)}><Plus aria-hidden="true" size={18}/></button>
   <button type="button" className={styles.button} aria-pressed={mode==="page"} onClick={()=>setMode("page")}>{t({en:"Fit page",bn:"পুরো পৃষ্ঠা"})}</button>
   <button type="button" className={styles.button} aria-pressed={mode==="width"} onClick={()=>setMode("width")}>{t({en:"Fit width",bn:"প্রস্থ অনুযায়ী"})}</button>
   <button type="button" className={styles.button} onClick={reset}>{t({en:"Reset",bn:"আগের অবস্থায়"})}</button>
   {(fields!==undefined||large)&&<button type="button" className={styles.button} aria-expanded={showText} onClick={()=>large?textSection.current?.focus():setTextOpen(open=>!open)}>{t({en:"Read as text",bn:"লেখা হিসেবে পড়ুন"})}</button>}
   {onExpand&&<button type="button" className={styles.button} aria-haspopup="dialog" onClick={event=>onExpand(event.currentTarget)}><Expand aria-hidden="true" size={18}/>{t({en:"Enlarge report",bn:"রিপোর্ট বড় করে দেখুন"})}</button>}
  </div>
  <div className={styles.toolbar}>
   <div className={styles.toolbar} role="group" aria-label={t({en:"Pan report",bn:"রিপোর্ট সরান"})}>
    {[{en:"Pan left",bn:"বামে সরান",arrow:"←",left:-1,top:0},{en:"Pan right",bn:"ডানে সরান",arrow:"→",left:1,top:0},{en:"Pan up",bn:"উপরে সরান",arrow:"↑",left:0,top:-1},{en:"Pan down",bn:"নিচে সরান",arrow:"↓",left:0,top:1}].map(direction=><button key={direction.en} type="button" className={styles.iconButton} aria-label={t(direction)} onClick={()=>pan(direction.left,direction.top)}>{direction.arrow}</button>)}
   </div>
   <div className={styles.toolbar} role="group" aria-label={t({en:"Report pages",bn:"রিপোর্টের পাতা"})}>
    <button type="button" className={styles.button} disabled={!pages||!onPageChange||currentPage<=1} onClick={()=>pages&&onPageChange?.(pages[currentPage-2].id)}>{t({en:"Previous page",bn:"আগের পাতা"})}</button>
    <output aria-label={t({en:"Page",bn:"পাতা"})}>{currentPage} / {totalPages}</output>
    <button type="button" className={styles.button} disabled={!pages||!onPageChange||currentPage>=totalPages} onClick={()=>pages&&onPageChange?.(pages[currentPage].id)}>{t({en:"Next page",bn:"পরের পাতা"})}</button>
   </div>
  </div>
  {pages&&pages.length>1&&onPageChange&&<label className={styles.pageControl}>{t({en:"Source page",bn:"মূল পৃষ্ঠা"})}<select className={styles.button} value={pageId} onChange={event=>onPageChange(event.target.value)}>{pages.map(page=><option key={page.id} value={page.id}>{page.label}</option>)}</select></label>}
  {onReturn&&<button type="button" className={styles.button} onClick={onReturn}>{t({en:"Back to the value",bn:"মানের ঘরে ফিরে যান"})}</button>}
  <div ref={viewport} data-source-viewport className={styles.viewport+(large?" "+styles.largeViewport:"")} tabIndex={0} role="region" aria-label={t({en:"Report photo, scroll to see all of it",bn:"রিপোর্টের ছবি, পুরোটা দেখতে স্ক্রল করুন"})}>
   <div ref={figure} data-source-figure className={styles.figure} style={{width:displayWidth?displayWidth+"px":"100%"}}>
    {/* The original local object URL stays unmodified; zoom is display-only. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {url&&<img src={url} alt={t({en:"Your uploaded report photo",bn:"আপনার আপলোড করা রিপোর্টের ছবি"})} className={styles.image} onLoad={event=>setMeasured({url,width:event.currentTarget.naturalWidth,height:event.currentTarget.naturalHeight})}/>}
    {url&&box&&natural.width>0&&natural.height>0&&<span data-source-highlight aria-hidden="true" className={styles.highlight} style={{left:box.x0/natural.width*100+"%",top:box.y0/natural.height*100+"%",width:(box.x1-box.x0)/natural.width*100+"%",height:(box.y1-box.y0)/natural.height*100+"%"}}/>}
   </div>
  </div>
  {!box&&location?.description&&<p className="text-sm text-pro-muted">{t({en:"An exact highlight is unavailable. Compare this original page with the result.",bn:"নির্দিষ্ট অংশ চিহ্নিত করা যায়নি। এই মূল পৃষ্ঠার সঙ্গে ফল মিলিয়ে নিন।"})}</p>}
  {box&&<p className="text-sm text-pro-muted">{location?.line?t({en:`Line ${location.line} is highlighted on the photo.`,bn:`ছবিতে ${location.line} নম্বর লাইন চিহ্নিত করা আছে।`}):t({en:"The selected wording is highlighted on the photo.",bn:"বাছাই করা লেখাটি ছবিতে চিহ্নিত করা আছে।"})}</p>}
  {/* Source and its text stack; in the enlarged viewer the text is always
      present below the source, never hidden behind the toggle. */}
  {(fields!==undefined||large)&&showText&&<div ref={textSection} tabIndex={-1} className="min-w-0 rounded-field focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"><ReportValuesText fields={fields??[]} language={language}/></div>}
 </div>;
}
export function SourcePreview({source,location,fields,onReturn,expanded=false,reference=false,language,pages,pageId,onPageChange}:{source:File;fields?:readonly ExtractedReportField[];location?:SourceLocation;onReturn?:()=>void;expanded?:boolean;reference?:boolean;language?:"bn"|"en"}&Pages){
 const {t:translate,language:preferredLanguage}=useLanguage();const t=(copy:Copy)=>language?copy[language]:translate(copy);
 const [loaded,setLoaded]=useState<{source:File;url:string}>(),[opener,setOpener]=useState<HTMLButtonElement|null>(null);const id=useId();
 useEffect(()=>{let active=true;const url=URL.createObjectURL(source);void Promise.resolve().then(()=>{if(active)setLoaded({source,url});});return()=>{active=false;URL.revokeObjectURL(url);};},[source]);
 const url=loaded?.source===source?loaded.url:"";
 const shared={url,name:source.name,location,t,language,fields,pages,pageId,onPageChange};
 const content=<Viewer {...shared} onReturn={onReturn} onExpand={setOpener}/>;
 const Container=reference?"section":"details";
 const attention=fields?.filter(fieldNeedsAttention).length??0;const num=(n:number)=>new Intl.NumberFormat(language??preferredLanguage).format(n);
 return <Container lang={language??preferredLanguage} {...(!reference?{open:expanded||undefined}:{})} className={styles.preview+(reference?" source-preview":"")}>
  {!reference&&<summary className={styles.summary}>{t({en:"Your report photo",bn:"আপনার রিপোর্টের ছবি"})}</summary>}
  {/\.pdf$/i.test(source.name)||source.type==="application/pdf"?<ReportSourceViewer url={url} source={source} fields={fields} initialPage={location?.page}/>:<>{content}<details><summary className={styles.summary}>{t({en:"Text and assistive viewing options",bn:"লেখা ও সহায়কভাবে দেখার বিকল্প"})}</summary><div className="grid min-w-0 gap-3"><p className="text-sm text-pro-muted">{fields?.length?t({en:`${num(fields.length)} extracted ${fields.length===1?"value":"values"} to read as text${attention?`; ${num(attention)} missing or uncertain — check ${attention===1?"it":"them"} against the original`:""}. Nothing is saved from the text view.`,bn:`লেখা হিসেবে পড়ার মতো ${num(fields.length)}টি আহরিত মান আছে${attention?`; ${num(attention)}টি পাওয়া যায়নি বা অনিশ্চিত — মূল রিপোর্টের সঙ্গে মিলিয়ে নিন`:""}। লেখার দৃশ্য থেকে কিছু সংরক্ষণ করা হয় না।`}):t({en:"No extracted values are available to read yet. The text view still opens the original with assistive viewing controls.",bn:"এখনো পড়ার মতো কোনো আহরিত মান নেই। লেখার দৃশ্যে সহায়ক নিয়ন্ত্রণসহ মূল রিপোর্ট খুলবে।"})}</p><ReportSourceViewer url={url} source={source} fields={fields} opener="read-text"/></div></details></>}
  <AppDialog open={opener!==null} onClose={()=>setOpener(null)} returnFocusTo={opener} labelledBy={id} bare className={styles.dialog}>
   {opener&&<><div className={styles.dialogHeader}><h2 id={id} className="text-xl font-semibold">{t({en:"Original report",bn:"মূল রিপোর্ট"})}</h2><button type="button" className={styles.button} onClick={()=>setOpener(null)}><X aria-hidden="true" size={18}/>{t({en:"Close preview",bn:"প্রিভিউ বন্ধ করুন"})}</button></div><Viewer {...shared} large/></>}
  </AppDialog>
 </Container>;
}
