"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Expand, Minus, Plus, X } from "lucide-react";
import { AppDialog } from "@/components/ui/AppDialog";
import { useLanguage } from "@/i18n/use-language";
import type { SourceLocation } from "./report-schema";
import { sourceZoom, type SourceFitMode } from "./source-preview-layout";
import type {ExtractedReportField} from "./types";
import {ReportSourceViewer} from "./ReportSourceViewer";
import styles from "./source-preview.module.css";

type Copy={en:string;bn:string};
const emptySize={width:0,height:0};
type Pages={pages?:{id:string;label:string}[];pageId?:string;onPageChange?:(id:string)=>void};
function Viewer({url,name,location,t,onExpand,onReturn,pages,pageId,onPageChange,large=false}:{url:string;name:string;location?:SourceLocation;t:(copy:Copy)=>string;onExpand?:()=>void;onReturn?:()=>void;large?:boolean}&Pages){
 const viewport=useRef<HTMLDivElement>(null),figure=useRef<HTMLDivElement>(null);
 const [measured,setMeasured]=useState({url:"",width:0,height:0});
 const natural=measured.url===url?measured:emptySize;
 const [bounds,setBounds]=useState({width:0,height:0});
 const [view,setView]=useState<{url:string;mode:SourceFitMode;manual:number}>({url:"",mode:"page",manual:100});
 const box=location?.box;
 const mode=view.url===url?view.mode:box?"focus":"page",manual=view.manual;
 const setMode=(mode:SourceFitMode)=>setView({url,mode,manual:view.manual});
 useEffect(()=>{const el=viewport.current;if(!el)return;const measure=()=>setBounds({width:Math.max(1,el.clientWidth-16),height:Math.max(1,el.clientHeight-16)});const observer=new ResizeObserver(measure);observer.observe(el);const frame=requestAnimationFrame(measure);return()=>{observer.disconnect();cancelAnimationFrame(frame);};},[]);
 useEffect(()=>{if(!box)return;const frame=requestAnimationFrame(()=>setView({url,mode:"focus",manual:100}));return()=>cancelAnimationFrame(frame);},[box,url]);
 const zoom=sourceZoom(mode,natural,bounds,manual);
 useEffect(()=>{const el=viewport.current,item=figure.current;if(!el||!item||!box||!natural.width||!natural.height)return;const frame=requestAnimationFrame(()=>{el.scrollLeft=item.offsetLeft+(box.x0+box.x1)/(2*natural.width)*item.clientWidth-el.clientWidth/2;el.scrollTop=item.offsetTop+(box.y0+box.y1)/(2*natural.height)*item.clientHeight-el.clientHeight/2;});return()=>cancelAnimationFrame(frame);},[box,natural,zoom,bounds]);
 const changeZoom=(amount:number)=>{setView({url,mode:"manual",manual:Math.max(5,Math.min(500,zoom+amount))});};
 return <div className={styles.viewer}>
  <p className={styles.filename} title={name}>{name}</p>
  <div className={styles.toolbar} role="group" aria-label={t({en:"Photo size",bn:"ছবির আকার"})}>
   <button type="button" className={styles.iconButton} disabled={zoom<=5} aria-label={t({en:"Smaller",bn:"ছোট করুন"})} onClick={()=>changeZoom(-25)}><Minus aria-hidden="true" size={18}/></button>
   <output className={styles.zoom} aria-label={t({en:"Zoom",bn:"জুম"})} data-source-zoom>{zoom}%</output>
   <button type="button" className={styles.iconButton} disabled={zoom>=500} aria-label={t({en:"Bigger",bn:"বড় করুন"})} onClick={()=>changeZoom(25)}><Plus aria-hidden="true" size={18}/></button>
   <button type="button" className={styles.button} aria-pressed={mode==="page"} onClick={()=>setMode("page")}>{t({en:"Fit page",bn:"পুরো পৃষ্ঠা"})}</button>
   <button type="button" className={styles.button} aria-pressed={mode==="width"} onClick={()=>setMode("width")}>{t({en:"Fit width",bn:"প্রস্থ অনুযায়ী"})}</button>
   {onExpand&&<button type="button" className={styles.button} onClick={onExpand}><Expand aria-hidden="true" size={18}/>{t({en:"Expand preview",bn:"বড় করে দেখুন"})}</button>}
  </div>
  {pages&&pages.length>1&&onPageChange&&<label className={styles.pageControl}>{t({en:"Source page",bn:"মূল পৃষ্ঠা"})}<select className={styles.button} value={pageId} onChange={event=>onPageChange(event.target.value)}>{pages.map(page=><option key={page.id} value={page.id}>{page.label}</option>)}</select></label>}
  {onReturn&&<button type="button" className={styles.button} onClick={onReturn}>{t({en:"Back to the value",bn:"মানের ঘরে ফিরে যান"})}</button>}
  <div ref={viewport} data-source-viewport className={styles.viewport+(large?" "+styles.largeViewport:"")} tabIndex={0} role="region" aria-label={t({en:"Report photo, scroll to see all of it",bn:"রিপোর্টের ছবি, পুরোটা দেখতে স্ক্রল করুন"})}>
   <div ref={figure} data-source-figure className={styles.figure} style={{width:natural.width?natural.width*zoom/100:"100%"}}>
    {/* The original local object URL stays unmodified; zoom is display-only. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {url&&<img src={url} alt={t({en:"Your uploaded report photo",bn:"আপনার আপলোড করা রিপোর্টের ছবি"})} className={styles.image} onLoad={event=>setMeasured({url,width:event.currentTarget.naturalWidth,height:event.currentTarget.naturalHeight})}/>}
    {url&&box&&natural.width>0&&natural.height>0&&<span data-source-highlight aria-hidden="true" className={styles.highlight} style={{left:box.x0/natural.width*100+"%",top:box.y0/natural.height*100+"%",width:(box.x1-box.x0)/natural.width*100+"%",height:(box.y1-box.y0)/natural.height*100+"%"}}/>}
   </div>
  </div>
  {!box&&location?.description&&<p className="text-sm text-pro-muted">{t({en:"An exact highlight is unavailable. Compare this original page with the result.",bn:"নির্দিষ্ট অংশ চিহ্নিত করা যায়নি। এই মূল পৃষ্ঠার সঙ্গে ফল মিলিয়ে নিন।"})}</p>}
  {box&&<p className="text-sm text-pro-muted">{location?.line?t({en:`Line ${location.line} is highlighted on the photo.`,bn:`ছবিতে ${location.line} নম্বর লাইন চিহ্নিত করা আছে।`}):t({en:"The selected wording is highlighted on the photo.",bn:"বাছাই করা লেখাটি ছবিতে চিহ্নিত করা আছে।"})}</p>}
 </div>;
}
export function SourcePreview({source,location,fields,onReturn,expanded=false,reference=false,language,pages,pageId,onPageChange}:{source:File;fields?:readonly ExtractedReportField[];location?:SourceLocation;onReturn?:()=>void;expanded?:boolean;reference?:boolean;language?:"bn"|"en"}&Pages){
 const {t:translate,language:preferredLanguage}=useLanguage();const t=(copy:Copy)=>language?copy[language]:translate(copy);
 const [loaded,setLoaded]=useState<{source:File;url:string}>(),[open,setOpen]=useState(false);const id=useId();
 useEffect(()=>{let active=true;const url=URL.createObjectURL(source);void Promise.resolve().then(()=>{if(active)setLoaded({source,url});});return()=>{active=false;URL.revokeObjectURL(url);};},[source]);
 const url=loaded?.source===source?loaded.url:"";
 const shared={url,name:source.name,location,t,pages,pageId,onPageChange};
 const content=<Viewer {...shared} onReturn={onReturn} onExpand={()=>setOpen(true)}/>;
 const Container=reference?"section":"details";
 return <Container lang={language??preferredLanguage} {...(!reference?{open:expanded||undefined}:{})} className={styles.preview+(reference?" source-preview":"")}>
  {!reference&&<summary className={styles.summary}>{t({en:"Your report photo",bn:"আপনার রিপোর্টের ছবি"})}</summary>}
  {/\.pdf$/i.test(source.name)||source.type==="application/pdf"?<ReportSourceViewer url={url} source={source} fields={fields} initialPage={location?.page}/>:<>{content}<details><summary className={styles.summary}>{t({en:"Text and assistive viewing options",bn:"লেখা ও সহায়কভাবে দেখার বিকল্প"})}</summary><ReportSourceViewer url={url} source={source} fields={fields}/></details></>}
  <AppDialog open={open} onClose={()=>setOpen(false)} labelledBy={id} bare className={styles.dialog}>
   {open&&<><div className={styles.dialogHeader}><h2 id={id} className="text-xl font-semibold">{t({en:"Original report",bn:"মূল রিপোর্ট"})}</h2><button type="button" className={styles.button} onClick={()=>setOpen(false)}><X aria-hidden="true" size={18}/>{t({en:"Close preview",bn:"প্রিভিউ বন্ধ করুন"})}</button></div><Viewer {...shared} large/></>}
  </AppDialog>
 </Container>;
}
