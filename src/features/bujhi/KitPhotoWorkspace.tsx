"use client";
import Link from "next/link";
import {useEffect,useRef,useState,useSyncExternalStore} from "react";
import {Camera,ImagePlus,ArrowLeft,RotateCcw} from "lucide-react";
import {useLanguage} from "@/i18n/use-language";
import {validateReportFile} from "./upload-validation";
import {inspectKitPhoto,type KitPhotoQuality} from "./kit-photo-quality";
import {KitCamera} from "./KitCamera";
import styles from "./kit-photo-workspace.module.css";

const subscribeHydration=()=>()=>{};
const clientReady=()=>true;
const serverReady=()=>false;

/** Photo assistance only. No OCR, classifier, answer selection, persistence or network request. */
export function KitPhotoWorkspace({onManual}:{onManual:()=>void}){
 const interactive=useSyncExternalStore(subscribeHydration,clientReady,serverReady);
 const {t,language}=useLanguage();const [consent,setConsent]=useState(false);const [photo,setPhoto]=useState<File|null>(null);const [quality,setQuality]=useState<KitPhotoQuality|null>(null);const [url,setUrl]=useState("");const [busy,setBusy]=useState(false);const [error,setError]=useState(false);const [camera,setCamera]=useState(false);
 const [cameraTrigger,setCameraTrigger]=useState<HTMLButtonElement|null>(null);const galleryButton=useRef<HTMLButtonElement>(null);const gallery=useRef<HTMLInputElement>(null);const native=useRef<HTMLInputElement>(null);const generation=useRef(0);const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(!photo)return;const next=URL.createObjectURL(photo);let active=true;void Promise.resolve().then(()=>{if(active)setUrl(next);});return()=>{active=false;URL.revokeObjectURL(next);};},[photo]);
 useEffect(()=>()=>{generation.current++;},[]);
 useEffect(()=>{if(photo&&quality&&heading.current?.getClientRects().length)heading.current.focus();},[photo,quality]);
 function clear(){generation.current++;setPhoto(null);setQuality(null);setUrl("");setError(false);setBusy(false);}
 async function select(file:File){if(!consent)return;const request=++generation.current;setPhoto(null);setQuality(null);setUrl("");setError(false);setBusy(true);try{if(await validateReportFile(file,"photo"))throw Error("invalid");const result=await inspectKitPhoto(file);if(request!==generation.current)return;setPhoto(file);setQuality(result);}catch{if(request===generation.current)setError(true);}finally{if(request===generation.current){setBusy(false);}}}
 const concern=quality?.concerns[0];const advice=concern?t(({resolution:{en:"Move closer while keeping the whole kit visible.",bn:"পুরো কিট রেখে আরেকটু কাছ থেকে তুলুন।"},dark:{en:"The photo is too dark. Try even lighting.",bn:"ছবি বেশি অন্ধকার। সমান আলোতে আবার তুলুন।"},bright:{en:"The photo is too bright. Avoid direct light.",bn:"ছবি বেশি উজ্জ্বল। সরাসরি আলো এড়িয়ে তুলুন।"},blur:{en:"The photo may be blurred. Hold steady and focus again.",bn:"ছবি ঝাপসা হতে পারে। স্থির রেখে আবার ফোকাস করুন।"},contrast:{en:"Details may be hard to see. Try even lighting.",bn:"খুঁটিনাটি দেখা কঠিন হতে পারে। সমান আলোতে তুলুন।"}})[concern]):quality?.possibleGlare?t({en:"There may be glare. Move away from direct light and retake.",bn:"আলোর ঝলক থাকতে পারে। সরাসরি আলো এড়িয়ে আবার তুলুন।"}):quality?.possibleShadow?t({en:"Lighting may be uneven. Avoid shadows and retake.",bn:"আলো অসমান হতে পারে। ছায়া এড়িয়ে আবার তুলুন।"}):quality?.possibleClipping?t({en:"An edge may be cut off. Include the whole kit and all windows.",bn:"কোনো কিনারা কাটা থাকতে পারে। পুরো কিট ও সব জানালা রাখুন।"}):t({en:"Basic image checks finished. They cannot verify the device or its result.",bn:"ছবির প্রাথমিক পরীক্ষা শেষ। এতে কিট বা তার ফল যাচাই হয় না।"});
 return <section className={`bujhi-ui ${styles.workspace}`} lang={language} aria-label={t({en:"Pregnancy kit photo assistance",bn:"কিটের ছবি দেখতে সহায়তা"})}>
 <Link className="link" href="/app/bujhi"><ArrowLeft aria-hidden="true" size={18}/>{t({en:"Back to Bujhi",bn:"বুঝিতে ফিরুন"})}</Link>
 <header className={styles.stack}><h1 className="q-title" tabIndex={-1}>{t({en:"Add a photo of your kit",bn:"আপনার কিটের ছবি দিন"})}</h1><p>{t({en:"Photo-quality help on your device. Automatic result reading is not available.",bn:"নিজের ডিভাইসে ছবির মান দেখতে সহায়তা। স্বয়ংক্রিয় ফল পড়া এখন চালু নেই।"})}</p></header>
 <label className={styles.consent}><input type="checkbox" disabled={!interactive} checked={consent} onChange={event=>{setConsent(event.target.checked);if(!event.target.checked){clear();setCamera(false);}}}/><span>{t({en:"I agree to check this photo locally for this session. It will not be uploaded or saved.",bn:"এই সেশনে নিজের ডিভাইসে ছবি দেখতে সম্মতি দিচ্ছি। ছবি আপলোড বা সংরক্ষণ হবে না।"})}</span></label>
 <div className={photo?styles.actions:styles.entry}><button type="button" className="btn p" disabled={!consent||busy} onClick={event=>{setCameraTrigger(event.currentTarget);setCamera(true);}}><Camera aria-hidden="true"/>{t(photo?{en:"Retake photo",bn:"আবার ছবি তুলুন"}:{en:"Take a picture",bn:"ছবি তুলুন"})}</button><button ref={galleryButton} type="button" className="btn s" disabled={!consent||busy} onClick={()=>gallery.current?.click()}><ImagePlus aria-hidden="true"/>{t(photo?{en:"Replace photo",bn:"অন্য ছবি নিন"}:{en:"Choose from gallery",bn:"গ্যালারি থেকে নিন"})}</button></div>
 <input id="kit-simple-gallery" ref={gallery} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={event=>{const file=event.target.files?.[0];event.target.value="";if(file)void select(file);}}/>
 <input ref={native} id="kit-simple-camera" type="file" hidden accept="image/jpeg,image/png,image/webp" capture="environment" onChange={event=>{const file=event.target.files?.[0];event.target.value="";if(file)void select(file);}}/>
 {busy&&<p role="status">{t({en:"Checking the photo on your device…",bn:"আপনার ডিভাইসে ছবিটি দেখা হচ্ছে…"})}</p>}
 {error&&<p role="alert">{t({en:"Could not open this photo. Choose another JPG, PNG or WebP up to 10 MB.",bn:"ছবিটি খোলা যায়নি। ১০ MB-এর মধ্যে অন্য JPG, PNG বা WebP দিন।"})}</p>}
 {photo&&quality&&<><div className={styles.notice}><h2 ref={heading} tabIndex={-1}>{t({en:"Unable to determine the test result",bn:"পরীক্ষার ফল নিশ্চিতভাবে বোঝা যায়নি"})}</h2><p>{advice}</p><p>{t({en:"Automatic recognition is disabled. The photo has not been classified as positive, negative or invalid. Follow your own kit's instructions, or describe what you see below.",bn:"স্বয়ংক্রিয় শনাক্তকরণ বন্ধ। ছবিকে পজিটিভ, নেগেটিভ বা অকার্যকর বলা হয়নি। নিজের কিটের নির্দেশিকা দেখুন অথবা নিচে নিজে যা দেখেছেন জানান।"})}</p></div>
 {/* Original File only; no enhancement or manufactured markings. */}
 {/* eslint-disable-next-line @next/next/no-img-element */}
 {url&&<img src={url} alt={t({en:"Your original kit photo, not automatically interpreted",bn:"আপনার কিটের মূল ছবি—স্বয়ংক্রিয়ভাবে ব্যাখ্যা করা হয়নি"})} className={styles.preview}/>}
 <button type="button" className="btn s" onClick={()=>{clear();galleryButton.current?.focus();}}><RotateCcw aria-hidden="true" size={18}/>{t({en:"Remove photo and reset",bn:"ছবি সরিয়ে আবার শুরু করুন"})}</button>
 <details><summary>{t({en:"What image checks can and cannot do",bn:"ছবির পরীক্ষা কী পারে, কী পারে না"})}</summary><p>{t({en:"Blur, size, exposure, glare, uneven lighting and edge checks are approximate advice. White plastic or dark backgrounds can trigger warnings. Camera orientation follows the image's orientation data; arbitrary rotation is not inferred. Device framing, obstructed markings, multiple devices and unrelated images are not reliably recognized. No photo verifies reading time, device identity or pregnancy health.",bn:"ঝাপসা, আকার, আলো, ঝলক, ছায়া ও কিনারার পরীক্ষা আনুমানিক পরামর্শ। সাদা প্লাস্টিক বা গাঢ় পটভূমিতেও সতর্কতা আসতে পারে। ছবির দিকসংক্রান্ত তথ্য মানা হয়; ইচ্ছেমতো ঘোরানো ছবি নিজে শনাক্ত হয় না। পুরো কিট, ঢাকা চিহ্ন, একাধিক কিট বা অন্য ছবি নির্ভরযোগ্যভাবে শনাক্ত হয় না। ছবি দেখে পরীক্ষার সময়, মডেল বা গর্ভাবস্থার স্বাস্থ্য জানা যায় না।"})}</p><nav className={styles.links} aria-label={t({en:"More kit support",bn:"কিট নিয়ে আরও সহায়তা"})}><Link className="link" href="/ask">{t({en:"Ask PROHOR",bn:"প্রহরকে জিজ্ঞাসা"})}</Link><Link className="link" href="/app/jibonrekha">{t({en:"My pregnancy records",bn:"আমার গর্ভাবস্থার তথ্য"})}</Link></nav></details></>}
 <button type="button" className="btn s" onClick={onManual}>{t({en:"Describe what I see — manual questions",bn:"নিজে যা দেখেছি জানাব—প্রশ্নের উত্তর দিন"})}</button>
 <p>{t({en:"Manual answers describe your observations; they are not automatic recognition. Nothing updates your pregnancy status or timeline.",bn:"প্রশ্নের উত্তর আপনার নিজের দেখা তথ্য—স্বয়ংক্রিয় শনাক্তকরণ নয়। গর্ভাবস্থার অবস্থা বা জীবনরেখা নিজে বদলাবে না।"})}</p>
 <nav aria-label={t({en:"Kit help",bn:"কিটের সহায়তা"})} className={styles.links}><Link className="link" href="/safety">{t({en:"Urgent help",bn:"জরুরি সহায়তা"})}</Link><Link className="link" href="/poth">{t({en:"Find care",bn:"সেবাকেন্দ্র খুঁজুন"})}</Link></nav>
 {camera&&<KitCamera trigger={cameraTrigger} onClose={()=>setCamera(false)} onNative={()=>{setCamera(false);native.current?.click();}} onPhoto={file=>{setCamera(false);void select(file);}}/>}
 </section>;
}
