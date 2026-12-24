import { parseOcrText } from "./ocr-parser";
import { VALUE_WORD_MIN_CONFIDENCE, valueTokenConfidence } from "./ocr-word-confidence";
import { fileSha256 } from "./sha256";
import {groupSourceRows,type SourceSpan} from "./source-geometry";
import { prepareOcrRetry } from "./ocr-retry";
import { prepareDocumentOcr,originalOcrBox,type PreparedOcr } from "./ocr-preparation";
import { understandDocument } from "./document-understanding";
import { assembleFormLines } from "./ocr-form-lines";
import {parseNumeric} from "./validation";
export { fileSha256 } from "./sha256";

/** Runs Tesseract in a browser worker. Engine and language files come from /ocr on our own origin; the image never leaves the device. */
export async function recognizeReportImage(file: File, onProgress: (status: string, progress: number) => void, signal: AbortSignal, original: File = file) {
  const { createWorker, PSM } = await import("tesseract.js");
  const sourceFileId = await fileSha256(original);
  if (signal.aborted) throw new Error("OCR cancelled.");
  // Bangla and English together, so mixed reports read both. Both language files are served from /ocr.
  const worker = await createWorker(["eng", "ben"], 1, { workerPath: "/ocr/worker.min.js", corePath: "/ocr/", langPath: "/ocr", logger: (event) => { if (!signal.aborted) onProgress(event.status, event.progress); } });
  let termination: Promise<unknown> | undefined;
  const terminate = () => termination ??= worker.terminate();
  const cancel = () => { void terminate().catch(() => undefined); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    if (signal.aborted) throw new Error("OCR cancelled.");
    await worker.setParameters({ preserve_interword_spaces: "1" });
    let { data } = await worker.recognize(file, {}, { text: true, blocks: true });
    const attempts = [{mode:"original-auto",text:data.text,confidence:data.confidence}];
    const initial=data;
    let selectedMode="original-auto";
    let selectedPixels=file;
    let selectedGeometry:PreparedOcr|undefined;
    if(data.confidence<35 && data.text.replace(/\s/g,"").length<100){
      for(const radians of [Math.PI/2,-Math.PI/2]){
        if(signal.aborted)throw Error("OCR cancelled");
        const candidate=await worker.recognize(file,{rotateRadians:radians},{text:true,blocks:true});
        attempts.push({mode:`orientation-${radians>0?90:270}`,text:candidate.data.text,confidence:candidate.data.confidence});
        if(candidate.data.confidence>data.confidence+10 && candidate.data.text.replace(/\s/g,"").length>=data.text.replace(/\s/g,"").length){data=candidate.data;selectedMode=`orientation-${radians>0?90:270}`;}
      }
    }
    // Dense screenshot forms frequently need larger glyphs and separate column reads.
    const multipleLabels=(text:string)=>text.split(/\r?\n/).filter(line=>(line.match(/:/g)?.length??0)>1).length;
    const denseLayout=multipleLabels(data.text)>0 || /test(?:\s*(?:name|description))?[\s\S]{0,120}(?:result|value)|patient information|pregnancy\s*verification/i.test(data.text);
    if(data.confidence<82 || denseLayout || /(?:first\s*name|last\s*name)/i.test(data.text)) {
      try {
        const prepared=await prepareDocumentOcr(file);
        if(signal.aborted)throw Error("OCR cancelled");
        const mostlyEnglish=(data.text.match(/[\u0980-\u09ff]/g)?.length??0)<data.text.length*.1;
        if(mostlyEnglish)await worker.reinitialize("eng");
        await worker.setParameters({preserve_interword_spaces:"1",tessedit_pageseg_mode:PSM.AUTO});
        const enhanced=await worker.recognize(prepared.file,{}, {text:true,blocks:true});
        attempts.push({mode:"prepared-auto",text:enhanced.data.text,confidence:enhanced.data.confidence});
        const quality=(candidate:typeof data)=>{
          const words=candidate.blocks?.flatMap(b=>b.paragraphs.flatMap(p=>p.lines.flatMap(l=>l.words)))??[];
          const useful=words.filter(w=>w.confidence>=70&&/[\p{L}\p{N}]/u.test(w.text));
          return candidate.confidence + Math.min(15,useful.reduce((sum,w)=>sum+w.text.length,0)/35) - words.filter(w=>w.confidence<35).length*.25;
        };
        if(quality(enhanced.data)>quality(data)+2){data=enhanced.data;selectedMode="prepared-auto";selectedGeometry=prepared;selectedPixels=prepared.file;}
        if(prepared.columns.length===2 && prepared.height>600 && (multipleLabels(initial.text)>0 || /(?:first\s*name|last\s*name|patient information|pregnancy\s*verification)/i.test(initial.text))) {
          await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT,preserve_interword_spaces:"1"});
          const results=[];
          for(const rectangle of prepared.columns){if(signal.aborted)throw Error("OCR cancelled");results.push((await worker.recognize(prepared.file,{rectangle},{text:true,blocks:true})).data);}
          const prefix=(initial.blocks??[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines)).filter(l=>l.bbox.y1<prepared.top+prepared.columns[0].top/prepared.scale&&l.confidence>=60).map(l=>l.text.trim()).join("\n");
          const text=prefix+"\n"+results.map(r=>r.text).join("\n");
          const region={...enhanced.data,text,confidence:results.reduce((sum,r)=>sum+r.confidence,0)/results.length,blocks:results.flatMap(r=>r.blocks??[])};
          attempts.push({mode:"prepared-columns",text,confidence:region.confidence});
          if(quality(region)>quality(data)+2 || region.confidence>=75 && multipleLabels(region.text)<multipleLabels(data.text)){data=region;selectedMode="prepared-columns";selectedGeometry=prepared;selectedPixels=prepared.file;}
        }
      }catch{if(signal.aborted)throw Error("OCR cancelled");}
    }
    if ((data.text.match(/[\p{L}]/gu)?.length ?? 0) < 30 || data.confidence < 55) {
      try {
      const retry=await prepareOcrRetry(file);
      if (signal.aborted) throw new Error("OCR cancelled.");
      await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});
      const candidate=await worker.recognize(retry.file,{}, {text:true,blocks:true});
      attempts.push({mode:"grayscale-sparse",text:candidate.data.text,confidence:candidate.data.confidence});
      // Confidence is text evidence only. Never rank by recognized/savable medical fields.
      if (candidate.data.confidence > data.confidence + 5 && candidate.data.text.replace(/\s/g,"").length >= data.text.replace(/\s/g,"").length) {data=candidate.data;selectedMode="grayscale-sparse";selectedGeometry=undefined;selectedPixels=retry.file;}
      } catch { if(signal.aborted)throw new Error("OCR cancelled."); }
    }
    if (signal.aborted) throw new Error("OCR cancelled.");
    const confidence = Number.isFinite(data.confidence) ? data.confidence : undefined;
    onProgress("matching results", 1);
    const layout = data.blocks?.flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines)).map((line, index) => {
      const gapThreshold = Math.max(10, (line.bbox.y1 - line.bbox.y0) * 0.75);
      const spacedText = line.words.map((word, position) => {
        const previous = line.words[position - 1];
        return (previous ? word.bbox.x0 - previous.bbox.x1 > gapThreshold ? "  " : " " : "") + word.text;
      }).join("");
      return { text: /\s{2,}/.test(line.text.trim()) ? line.text.trim() : spacedText || line.text.trim(), location: { line: index + 1, page: 1, box: line.bbox } };
    });
    // OCR boxes describe the processed pixels. They are not source coordinates after an adjustment.
    const lines = data.blocks?.flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines)) ?? [];
    const spans: SourceSpan[] = [];
    for (const line of lines) {
      let segment: SourceSpan | undefined;
      const height = line.bbox.y1 - line.bbox.y0;
      for (const word of line.words) {
        if (segment && word.bbox.x0 - (segment.x + segment.width) <= Math.max(5, height * 0.65)) {
          segment.text += ` ${word.text}`;
          segment.width = word.bbox.x1 - segment.x;
        } else {
          segment = { text: word.text, x: word.bbox.x0, y: -(word.bbox.y0 + word.bbox.y1) / 2, width: word.bbox.x1 - word.bbox.x0, height, order: spans.length };
          spans.push(segment);
        }
      }
    }
    const layoutText=data.text;
    const report = parseOcrText(layoutText, `ocr-${sourceFileId}`, confidence, original === file && selectedMode === "original-auto" ? layout : undefined, spans);
    const assembled=assembleFormLines(lines);
    const evidence=assembled.map(line=>({...line,location:original===file&&(selectedMode==="original-auto"||selectedGeometry)?{box:selectedGeometry?originalOcrBox(line.location.box,selectedGeometry):line.location.box,page:1}:undefined}));
    const form=selectedMode==="prepared-columns" || lines.filter(line=>/^[^:]+:\s*$/.test(line.text.trim())).length>=2 || /patient information|pregnancy\s*verification|first\s*name|last\s*name/i.test(data.text);
    const heading=initial.text.split(/\r?\n/).find(line=>/verification|report|laboratory|clinical|ultrasound|antenatal/i.test(line)&&!line.includes(":"))??"";
    const reviewText=form? [...new Set([heading,...assembled.map(line=>line.text)].filter(Boolean))].join("\n"):layoutText;
    report.document=understandDocument(reviewText,evidence);
    for(const fact of report.document.facts){
      const structured=report.fields.filter(field=>field.label.toLowerCase()===fact.label.toLowerCase()&&field.value===fact.value&&field.unit===fact.unit);
      if(structured.length===1 && structured[0].referenceRange){fact.referenceRange=structured[0].referenceRange;fact.referenceUnit=structured[0].laboratory?.referenceIntervalUnit;}
    }
    onProgress("checking values",0);
    let checks=0;
    for (const field of report.fields) {
      let valueConfidence = valueTokenConfidence(lines, field.sourceText ?? "", field.value);
      const normalizeValue=(text:string)=>text.trim().replace(/[০-৯]/gu,d=>String(d.charCodeAt(0)-0x09e6)).replace(/\s+/g," ");
      const row=field.id.startsWith("table-")?groupSourceRows(spans)[Number(field.id.slice(6))-1]:undefined;
      const cells=field.valueSource?[field.valueSource]:row?.filter(span=>normalizeValue(span.text)===normalizeValue(field.value))??[];
      if(cells.length===1){
        const cell=cells[0];const words=lines.flatMap(line=>line.words).filter(word=>{
          const x=(word.bbox.x0+word.bbox.x1)/2,y=-(word.bbox.y0+word.bbox.y1)/2;
          return x>=cell.x&&x<=cell.x+cell.width&&Math.abs(y-cell.y)<=cell.height&&normalizeValue(word.text)===normalizeValue(field.value);
        });
        if(words.length===1)valueConfidence=words[0].confidence;
      }
      let conflictingRead=false;
      if(cells.length===1&&checks<16&&parseNumeric(field.value).kind==="number"&&!selectedMode.startsWith("orientation")){
        checks++;
        const cell=cells[0];
        const bitmap=await createImageBitmap(selectedPixels);
        const padding=Math.max(3,cell.height*.3);
        const left=Math.max(0,cell.x-padding),top=Math.max(0,-cell.y-cell.height/2-padding);
        const width=Math.min(bitmap.width-left,cell.width+2*padding),height=Math.min(bitmap.height-top,cell.height+2*padding);
        const canvas=document.createElement("canvas");canvas.width=Math.ceil(width*4);canvas.height=Math.ceil(height*4);
        const context=canvas.getContext("2d")!;context.fillStyle="white";context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,left,top,width,height,0,0,canvas.width,canvas.height);bitmap.close();
        if(signal.aborted)throw Error("OCR cancelled");
        await worker.setParameters({tessedit_pageseg_mode:PSM.SINGLE_LINE});
        const candidate=(await worker.recognize(canvas,{}, {text:true,blocks:true})).data;
        const value=candidate.text.trim();
        if(parseNumeric(value).kind==="number"&&candidate.confidence>=85){
          conflictingRead=normalizeValue(value)!==normalizeValue(field.value);
          if(conflictingRead){field.valueCandidates=[field.value,value];attempts.push({mode:"numeric-cell-check",text:`${field.label}: ${value}`,confidence:candidate.confidence});}
          if(candidate.confidence>=(valueConfidence??0)){field.value=value;valueConfidence=candidate.confidence;}
        }
        canvas.width=0;canvas.height=0;
      }
      field.ocrConfidence = valueConfidence ?? undefined;
      const unit=field.unit.replace(/\s+/g,"");
      if(parseNumeric(field.value).kind==="number"&&unit&&!/^(?:%|(?:[x×])?10\^?(?:12|9|6|3)\/[µμu]?L|(?:cells|million|mil)?\/(?:cumm|cmm|mm3|hpf|[µμu]?L)|(?:mIU|IU|U|mU|[µμu]IU|mg|ng|pg|[µμu]g|g|gm|mmol|[µμu]mol)\/(?:L|dL|mL)|mmHg|bpm|kg|g|cm|mm|fL|pg)$/i.test(unit))field.parsingReliability="uncertain";
      field.extractionMethod="ocr";
      field.reportId=report.id;
      const normalize=(text:string)=>text.trim().replace(/\s+/g," ");
      const matches=lines.filter(line=>normalize(line.text)===normalize(field.sourceText??""));
      if(matches.length===1&&original===file&&(selectedMode==="original-auto"||selectedGeometry))field.sourceLocation={line:field.sourceLocation?.line,page:1,box:selectedGeometry?originalOcrBox(matches[0].bbox,selectedGeometry):matches[0].bbox};
      else if(cells.length===1&&original===file&&(selectedMode==="original-auto"||selectedGeometry)){
        const cell=cells[0],box={x0:cell.x,y0:-cell.y-cell.height/2,x1:cell.x+cell.width,y1:-cell.y+cell.height/2};
        field.sourceLocation={line:field.sourceLocation?.line,page:1,box:selectedGeometry?originalOcrBox(box,selectedGeometry):box};
      }
      if (conflictingRead || valueConfidence === null || valueConfidence < VALUE_WORD_MIN_CONFIDENCE) {
        field.parsingReliability = "uncertain";
      }
    }
    return { ...report, reviewText, sourceFileId, ocrAttempts:attempts, ocrMode:selectedMode, ocrEvidence:evidence };
  } finally {
    signal.removeEventListener("abort", cancel);
    await terminate().catch(() => undefined);
  }
}

