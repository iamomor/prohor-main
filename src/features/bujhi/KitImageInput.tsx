"use client";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useLanguage } from "@/i18n/use-language";
import { validateReportFile } from "./upload-validation";
import { preparePhoto } from "./image-preprocess";
import { inspectKitPhoto, type KitPhotoQuality } from "./kit-photo-quality";
import { kitDeviceProfiles, validateKitRecognitionContext } from "./kit-device-registry";

type KitPhotoSession = {
  consent: boolean; original?: File; image?: File; turns: number; crop: boolean;
  message: string; manufacturer: string; profileId: string; packConfirmed: boolean;
  elapsed: string; framing: string; quality?: KitPhotoQuality; sourceId: string;
};
export const emptyKitPhotoSession = (): KitPhotoSession => ({ consent:false, turns:0, crop:false, message:"", manufacturer:"", profileId:"", packConfirmed:false, elapsed:"", framing:"unknown", sourceId:"" });
/** Parent-owned memory only: survives questionnaire steps, cleared on restart/exit. */
export function useKitPhotoSession() { return useState<KitPhotoSession>(emptyKitPhotoSession); }

/** Ephemeral visual aid. Photographs never select questionnaire answers. */
export function KitImageInput({ session: [session, setSession] }: { session: [KitPhotoSession, Dispatch<SetStateAction<KitPhotoSession>>] }) {
  const { t, language } = useLanguage();
  const { consent, original, image, turns, crop, message, manufacturer, profileId, packConfirmed, elapsed, framing, quality, sourceId } = session;
  function update<K extends keyof KitPhotoSession>(key: K, value: KitPhotoSession[K]) { setSession(previous => ({...previous, [key]:value})); }
  const setConsent = (value:boolean) => update("consent",value);
  const setOriginal = (value:File|undefined) => update("original",value);
  const setImage = (value:File|undefined) => update("image",value);
  const setTurns = (value:number) => update("turns",value);
  const setCrop = (value:boolean) => update("crop",value);
  const setMessage = (value:string) => update("message",value);
  const setManufacturer = (value:string) => update("manufacturer",value);
  const setProfileId = (value:string) => update("profileId",value);
  const setPackConfirmed = (value:boolean) => update("packConfirmed",value);
  const setElapsed = (value:string) => update("elapsed",value);
  const setFraming = (value:string) => update("framing",value);
  const setQuality = (value:KitPhotoQuality|undefined) => update("quality",value);
  const setSourceId = (value:string) => update("sourceId",value);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const profile = kitDeviceProfiles.find(item => item.id === profileId);
  const gates = validateKitRecognitionContext({profileId, exactPackConfirmed:packConfirmed, instructionVersion:profile?.instructionVersion ?? null, consent,
    image:image ? {mimeType:image.type,bytes:image.size,localSourceId:sourceId,transformationVersion:`rotate-${turns}-crop-${crop}`} : undefined,
    elapsedSeconds:elapsed.trim() ? Number(elapsed) : null, timerStartConfirmed:false,
    quality:{readable:quality ? quality.concerns.length === 0 && !quality.possibleGlare : null,completeFraming:framing === "unknown" ? null : framing === "complete"}});
  const generation = useRef(0);
  const control = "min-h-12 rounded-control border border-pro-control-border px-3 focus-visible:outline-3 focus-visible:outline-pro-focus disabled:opacity-50";
  useEffect(() => {
    if (!image) return;
    let active = true;
    const next = URL.createObjectURL(image);
    void Promise.resolve().then(() => { if (active) setUrl(next); });
    return () => { active = false; URL.revokeObjectURL(next); };
  }, [image]);
  useEffect(() => () => { generation.current++; }, []);
  function clear() {
    generation.current++;
    setOriginal(undefined); setImage(undefined); setUrl(""); setTurns(0); setCrop(false); setBusy(false); setMessage("");
    setQuality(undefined); setFraming("unknown"); setElapsed(""); setSourceId("");
  }
  async function select(file: File) {
    if (!consent) return;
    const current = ++generation.current;
    setBusy(true);
    let failure = t({en:"Could not open this photo. Try another JPG, PNG or WebP image.",bn:"ছবিটি খোলা যায়নি। অন্য JPG, PNG বা WebP ছবি দিন।"});
    try {
      const invalid = await validateReportFile(file, "photo");
      if (invalid) { failure = t(invalid); throw new Error("invalid-photo"); }
      const quality = await inspectKitPhoto(file);
      if (current !== generation.current) return;
      setOriginal(file); setImage(file); setTurns(0); setCrop(false);
      setSourceId(crypto.randomUUID());
      setQuality(quality); setFraming("unknown"); setElapsed(""); setPackConfirmed(false);
      setMessage(quality.concerns.length ? t({ en: "Lighting, sharpness or size may make this photo difficult to inspect. Compare with the original device.", bn: "আলো, স্পষ্টতা বা আকারের কারণে ছবিটি দেখা কঠিন হতে পারে। মূল কিটের সঙ্গে মিলিয়ে দেখুন।" }) : t({ en: "Photo ready for your inspection. Choose your own observations below.", bn: "ছবি দেখা যাবে। নিচে আপনি যা দেখেছেন তা নিজে বেছে নিন।" }));
    } catch { if (current === generation.current) setMessage(failure); }
    finally { if (current === generation.current) setBusy(false); }
  }
  async function adjust(nextTurns: number, nextCrop: boolean) {
    if (!original) return;
    const current = ++generation.current;
    setBusy(true);
    try {
      const result = await preparePhoto(original, { turns: nextTurns, crop: nextCrop });
      const adjustedQuality = await inspectKitPhoto(result);
      if (current === generation.current) { setImage(result); setTurns(nextTurns); setCrop(nextCrop); setQuality(adjustedQuality); setFraming("unknown"); }
    } catch { if (current === generation.current) setMessage(t({en:"Could not adjust photo. The original is retained.",bn:"ছবি বদলানো যায়নি। মূল ছবি রাখা আছে।"})); }
    finally { if (current === generation.current) setBusy(false); }
  }
  return <details lang={language} className="min-w-0 rounded-control border border-pro-border p-3">
    <summary className="min-h-12 cursor-pointer font-semibold">{t({en:"Optional photo for your own review",bn:"নিজে মিলিয়ে দেখতে ছবি দিন (ঐচ্ছিক)"})}</summary>
    <div className="grid min-w-0 gap-3">
      <p>{t({en:"Automatic recognition is unavailable for all eight candidate device profiles. Follow your kit instructions and answer the manual questions. A photo cannot establish reading time.",bn:"আটটি সম্ভাব্য মডেলেই স্বয়ংক্রিয় ফল শনাক্তকরণ বন্ধ। কিটের নির্দেশিকা দেখে নিজে প্রশ্নের উত্তর দিন। ছবি দেখে পরীক্ষার সময় জানা যায় না।"})}</p>
      <label className="min-w-0">{t({en:"Manufacturer or brand",bn:"প্রস্তুতকারক বা ব্র্যান্ড"})}<select className="block min-h-12 w-full min-w-0 border border-pro-control-border bg-pro-bg" value={manufacturer} onChange={event => {setManufacturer(event.target.value);setProfileId("");setPackConfirmed(false);}}><option value="">{t({en:"Unknown / not listed",bn:"জানি না / তালিকায় নেই"})}</option>{[...new Set(kitDeviceProfiles.map(item=>item.manufacturerId))].map(id=><option value={id} key={id}>{({"mankind-brand-maker-unconfirmed":"Mankind / Prega News","smc-brand-maker-unconfirmed":"SMC","unverified":"Get Sure — maker unverified","acon-legal-maker-unconfirmed":"ACON — maker unverified","spd":"Clearblue / SPD","easy-healthcare-brand-factory-unconfirmed":"Easy@Home","prima-lab-sa":"PRIMA Lab SA"} as Record<string,string>)[id]}</option>)}</select></label>
      <label className="min-w-0">{t({en:"Exact product model",bn:"কিটের সঠিক মডেল"})}<select className="block min-h-12 w-full min-w-0 border border-pro-control-border bg-pro-bg" value={profileId} onChange={event=>{setProfileId(event.target.value);setPackConfirmed(false);}}><option value="">{t({en:"Unknown / unsupported",bn:"জানি না / সমর্থিত নয়"})}</option>{kitDeviceProfiles.filter(item=>!manufacturer||item.manufacturerId===manufacturer).map(item=><option key={item.id} value={item.id}>{item.model}</option>)}</select></label>
      {profile && <><p>{t({en:"Instruction version",bn:"নির্দেশিকার সংস্করণ"})}{" · "}{profile.instructionVersion ?? t({en:"Unverified",bn:"যাচাই হয়নি"})}</p><label><input type="checkbox" checked={packConfirmed} onChange={event=>setPackConfirmed(event.target.checked)} /> {t({en:"I compared the exact model, market and leaflet with my pack. This does not verify the product for automatic reading.",bn:"মডেল, দেশের সংস্করণ ও নির্দেশিকা আমার প্যাকেটের সঙ্গে মিলিয়েছি। এতে স্বয়ংক্রিয় ফল পড়া চালু হবে না।"})}</label></>}
      {gates.includes("unknown-device") && <p role="status">{t({en:"Device unknown or unsupported. Continue with the manual questions and your own leaflet.",bn:"কিট অজানা বা সমর্থিত নয়। নিজের নির্দেশিকা দেখে নিচের প্রশ্নের উত্তর দিন।"})}</p>}
      <label><input type="checkbox" checked={consent} onChange={event => { setConsent(event.target.checked); if (!event.target.checked) clear(); }} /> {t({en:"I agree to view this photo locally. It will stay in this session and will not be uploaded or saved.",bn:"এই সেশনে নিজের ডিভাইসে ছবি দেখতে সম্মতি দিচ্ছি। ছবি আপলোড বা সংরক্ষণ করা হবে না।"})}</label>
      {([true, false] as const).map(camera => <label key={String(camera)} className="min-w-0">{t(camera ? {en:"Take a photo",bn:"ছবি তুলুন"} : {en:"Choose or replace photo",bn:"ছবি বাছুন বা বদলান"})}<input className="block w-full min-w-0 max-w-full" type="file" accept="image/jpeg,image/png,image/webp" capture={camera ? "environment" : undefined} disabled={!consent || busy} onChange={event => { const file = event.target.files?.[0]; if (file) void select(file); event.target.value = ""; }} /></label>)}
      {/* A session-only blob URL belongs in a native image element. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {image && url && <img src={url} alt={t({en:"Your kit photo for manual inspection",bn:"নিজে দেখার জন্য কিটের ছবি"})} className="max-h-80 max-w-full object-contain" />}
      {image && <><label>{t({en:"Is the whole device and every result/control window visible?",bn:"পুরো কিট ও ফল/কন্ট্রোলের সব জানালা দেখা যাচ্ছে?"})}<select className="block min-h-12 w-full min-w-0 border border-pro-control-border bg-pro-bg" value={framing} onChange={event=>setFraming(event.target.value)}><option value="unknown">{t({en:"Not sure",bn:"নিশ্চিত নই"})}</option><option value="complete">{t({en:"Yes, I checked",bn:"হ্যাঁ, মিলিয়ে দেখেছি"})}</option><option value="incomplete">{t({en:"No, some part is missing",bn:"না, কিছু অংশ বাদ পড়েছে"})}</option></select></label><label>{t({en:"Seconds since testing started, if known",bn:"পরীক্ষা শুরুর পর কত সেকেন্ড হয়েছে, জানা থাকলে লিখুন"})}<input className="block min-h-12 w-full min-w-0 border border-pro-control-border bg-pro-bg" type="number" min="0" value={elapsed} onChange={event=>setElapsed(event.target.value)} /></label><p>{t({en:"The timer start event is not verified here. Keep following your matched leaflet and manual questions.",bn:"সময় গণনার শুরুর ঘটনাটি এখানে যাচাই করা হয়নি। নিজের নির্দেশিকা ও নিচের প্রশ্ন অনুসরণ করুন।"})}</p></>}
      {quality && quality.concerns.length > 0 && <ul>{quality.concerns.map(concern => <li key={concern}>{t({resolution:{en:"Try a larger, closer photo while keeping the whole device visible.",bn:"পুরো কিট দেখা যায় এমন একটু কাছ থেকে বড় ছবি তুলুন।"},dark:{en:"The photo may be too dark. Try even lighting.",bn:"ছবি বেশি অন্ধকার হতে পারে। সমান আলোতে তুলুন।"},bright:{en:"The photo may be too bright. Avoid direct light.",bn:"ছবি বেশি উজ্জ্বল হতে পারে। সরাসরি আলো এড়িয়ে চলুন।"},contrast:{en:"Marks may be hard to see. Compare with the actual device.",bn:"চিহ্ন দেখা কঠিন হতে পারে। মূল কিটের সঙ্গে মিলিয়ে দেখুন।"},blur:{en:"The photo may be blurred. Hold steady and focus again.",bn:"ছবি ঝাপসা হতে পারে। স্থির রেখে আবার ফোকাস করুন।"}}[concern])}</li>)}</ul>}
      {(quality?.possibleGlare || quality?.possibleClipping || framing === "incomplete") && <p role="status">{t({en:"There may be glare or an edge cut off. Show the whole kit and all result/control areas. White surfaces or dark backgrounds can also trigger this advice.",bn:"আলোর ঝলক বা কাটা কিনারা থাকতে পারে। পুরো কিট ও ফল/কন্ট্রোলের সব অংশ দেখান। সাদা অংশ বা গাঢ় পটভূমিতেও এই সতর্কতা আসতে পারে।"})}</p>}
      {image && <div className="flex flex-wrap gap-2"><button type="button" className={control} disabled={busy} onClick={() => void adjust((turns + 1) % 4, crop)}>{t({en:"Rotate",bn:"ঘোরান"})}</button><button type="button" className={control} disabled={busy} aria-pressed={crop} onClick={() => void adjust(turns, !crop)}>{t({en:"Crop edges",bn:"কিনারা কাটুন"})}</button><button type="button" className={control} disabled={busy} onClick={() => void adjust(0, false)}>{t({en:"Restore original",bn:"মূল ছবি ফেরান"})}</button><button type="button" className={control} onClick={clear}>{t({en:"Remove photo",bn:"ছবি সরান"})}</button></div>}
      <p role="status">{busy ? t({en:"Preparing photo…",bn:"ছবি প্রস্তুত হচ্ছে…"}) : message}</p>
    </div>
  </details>;
}
