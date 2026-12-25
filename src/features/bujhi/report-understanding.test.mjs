import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
const cache = new Map();
function load(path) {
  const url = new URL(path, import.meta.url);
  if (cache.has(url.href)) return cache.get(url.href);
  const exports = {};
  cache.set(url.href, exports);
  const source = ts.transpileModule(fs.readFileSync(url, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(source, { exports, require: (specifier) => load(new URL(specifier + ".ts", url).href) });
  return exports;
}
const { comparePrintedRange, explainCheckedField, understandingSummary } = load("./report-understanding.ts");
const { parseOcrText } = load("./ocr-parser.ts");
const {understandDocument,documentFactField}=load("./document-understanding.ts");
const {assembleFormLines}=load("./ocr-form-lines.ts");
const {originalOcrBox}=load("./ocr-preparation.ts");
const {canConfirmTogether,explanationIssues,explanationRows}=load("./explanation-review.ts");
const {valueTokenConfidence}=load("./ocr-word-confidence.ts");
const {reportObservations,reportSummary,applyReviewedText}=load("./report-contract.ts");
const {alignedLabRows}=load("./lab-table.ts");

test("viewer screenshot filenames and controls cannot become verified findings",()=>{
 const raw="Screenshot 2026-12-23: ) (+)\n155608.png: got [')\nFit page: 72%\nUnknown antibody: reactive\nHemoglobin: 10.70 g/dL";
 const report=parseOcrText(raw,"viewer-screenshot");
 const rows=reportObservations(report);
 assert.ok(!rows.some(f=>/screenshot|155608|fit page/i.test(f.label)));
 assert.ok(rows.some(f=>f.label==="Unknown antibody"));
 assert.ok(rows.some(f=>f.label==="Hemoglobin"&&f.value==="10.70"));
 assert.equal(report.rawText,raw);
 const summary=reportSummary([...rows,{id:"stale",label:"Screenshot 2026-12-23",value:") (+)",unit:"",reviewStatus:"verified"}],"en");
 assert.ok(!summary.checked.some(f=>f.id==="stale"));
 assert.ok(!summary.text.includes("Screenshot"));
});

test("punctuation fragments cannot be confirmed, while qualitative symbols and dates survive",()=>{
 const field={id:"fragment",label:"Unknown assay",value:") (+)",unit:"",reviewStatus:"verified",parsingReliability:"recognized",ocrConfidence:99};
 assert.ok(explanationIssues(field).length);
 assert.equal(canConfirmTogether(field,[field]),false);
 assert.equal(reportSummary([field],"en").checked.length,0);
 for(const value of ["+","++","(+)" ,"(-)","1+","reactive","2026-12-24","অল্প"] )assert.equal(explanationIssues({...field,value}).length,0,value);
});

test("colon-split timestamps remain source metadata rather than measurements",()=>{
 const report=parseOcrText("LABORATORY REPORT\n24/06/2023 08:49 PM\n24/06/2023 09:02 PM\nHaemoglobin: 15 g/dL","timestamp-screenshot");
 assert.ok(!reportObservations(report).some(f=>/^24\//.test(f.label)));
 assert.ok(report.rawText.includes("08:49 PM"));
});

test("uneven reference decimals require individual source review without changing bounds",()=>{
 const field={id:"range",label:"MCHC",value:"37.50",unit:"g/dL",referenceRange:"31.5-345",reviewStatus:"pending",parsingReliability:"recognized",extractionMethod:"ocr",ocrConfidence:99};
 assert.equal(canConfirmTogether(field,[field]),false);
 assert.equal(field.referenceRange,"31.5-345");
 assert.equal(canConfirmTogether({...field,referenceRange:"31.5-34.5"},[field]),true);
 assert.equal(canConfirmTogether({...field,referenceRange:"4,000-10000"},[field]),true);
 assert.equal(canConfirmTogether({...field,extractionMethod:"embedded-text"},[field]),true);
 assert.equal(explanationIssues(field).length,0); // Explicit source confirmation remains possible for a genuinely broad interval.
});
test("far-end units stay separate from reference intervals across padded table rows",()=>{
 const cell=(text,x,y,width=90)=>({text,x,y,width,height:12,order:0});
 const rows=alignedLabRows([cell("TEST DESCRIPTION",0,300,150),cell("RESULT",260,300),cell("REF. RANGE",410,300,100),cell("UNIT",650,300,35),cell("Hemoglobin",0,240,110),cell("10.7",260,240,35),cell("11-16",410,240,50),cell("g/dL",650,240,35),cell("WBC",0,180,50),cell("6800",260,180,40),cell("4000-10000",410,180,100),cell("/cumm",650,180,55)]).table;
 assert.equal(rows.length,2);assert.equal(rows[0].unit,"g/dL");assert.equal(rows[0].reference,"11-16");assert.equal(rows[1].value,"6800");assert.equal(rows[1].valueSource.x,260);
});
test("verified summary consumes corrected observations without save dates or metadata",()=>{
 const field={id:"observation-1",label:"Hemoglobin",value:"10.7",unit:"g/dL",destination:"",reviewStatus:"verified",parsingReliability:"recognized",ocrConfidence:96};
 const report={id:"source-1",source:"document_extracted",observedAt:"",fields:[field,{...field,id:"website",label:"Website",value:"www.example.invalid"}],rawText:"CBC"};
 const fields=reportObservations(report);assert.equal(fields.length,1);assert.equal(fields[0].reportId,"source-1");assert.ok(reportSummary(fields,"en").text.includes("10.7"));
 const edited=applyReviewedText(fields,"Hemoglobin: 11.3 g/dL");assert.equal(edited[0].reviewStatus,"pending");assert.equal(reportSummary(edited,"en").checked.length,0);edited[0].reviewStatus="verified";assert.ok(reportSummary(edited,"en").text.includes("11.3"));assert.ok(!reportSummary(edited,"en").text.includes("10.7"));
});
test("consolidated review does not trust the observed medium-confidence decimal loss or corrupted unit case",()=>{
 const field={id:"x",label:"Hemoglobin",value:"18",unit:"g/dL",destination:"",reviewStatus:"pending",parsingReliability:"recognized",ocrConfidence:86};
 assert.equal(canConfirmTogether(field,[field]),false);
 assert.equal(canConfirmTogether({...field,extractionMethod:"embedded-text"},[field]),true);
 assert.equal(canConfirmTogether({...field,ocrConfidence:96,unit:"Pg"},[field]),false);
 assert.equal(canConfirmTogether({...field,value:"à§§à§¬",extractionMethod:"embedded-text"},[field]),false);
 assert.equal(canConfirmTogether({...field,value:"১১৬",ocrConfidence:93,extractionMethod:"ocr"},[field]),false);
});
test("column spacing does not discard value confidence, while ambiguous source lines stay uncertain",()=>{
 const row={text:"Hemoglobin     15.2     g/dL",words:[{text:"15.2",confidence:96}]};
 assert.equal(valueTokenConfidence([row],"Hemoglobin  15.2  g/dL","15.2"),96);
 assert.equal(valueTokenConfidence([row,row],"Hemoglobin 15.2 g/dL","15.2"),null);
});
test("written findings use every word's evidence rather than a page-average confidence",()=>{
 const row={text:"Findings: Placenta described as anterior",words:[{text:"Findings:",confidence:99},{text:"Placenta",confidence:95},{text:"described",confidence:94},{text:"as",confidence:96},{text:"anterior",confidence:40}]};
 assert.equal(valueTokenConfidence([row],row.text,"Placenta described as anterior"),40);
 assert.equal(valueTokenConfidence([row],row.text,"Placenta described as posterior"),null);
});
test("consolidated educational review excludes uncertain and conflicting results without demanding saving metadata",()=>{
 const field={id:"a",label:"Hemoglobin",value:"15.2",unit:"g/dL",destination:"",reviewStatus:"pending",parsingReliability:"recognized",ocrConfidence:96};
 assert.equal(explanationIssues(field).length,0);assert.equal(canConfirmTogether(field,[field]),true);
 assert.equal(canConfirmTogether({...field,parsingReliability:"uncertain"},[field]),false);
 assert.equal(canConfirmTogether(field,[field,{...field,id:"b",value:"12.3"}]),false);
 assert.equal(explanationRows([field,{...field,id:"copy"},{...field,id:"page2",sourcePageId:"2"}]).length,2);
 assert.equal(explanationRows([field,{...field,id:"unreadable",value:"",unit:""}]).length,1);
 assert.equal(explanationIssues({...field,unit:""}).length,0);
});
test("prepared OCR source geometry reverses crop and scale without inventing a location",()=>{
 const box=originalOcrBox({x0:40,y0:60,x1:240,y1:100},{width:400,height:600,sourceWidth:200,sourceHeight:300,scale:2,left:10,top:20,angle:0});
 assert.equal(box.x0,30);assert.equal(box.y0,50);assert.equal(box.x1,130);assert.equal(box.y1,70);
});
test("template names, emails, empty boxes and identity details are not findings",()=>{
 const report=understandDocument("PREGNANCY VERIFICATION\nFirst Name: FirstName\nEmail: example@example.com\nWeeks pregnant: ____\nDate of birth: mm/dd/yyyy\nPatient name: Synthetic Only\nDocumented status: Pregnancy recorded by clinic");
 assert.equal(report.facts.filter(f=>f.group==="result").length,1);
 assert.equal(report.facts.filter(f=>f.group==="template").length,4);
 assert.equal(report.facts.find(f=>f.label==="Patient name").group,"patient");
});
test("OCR confidence and unsupported fragments remain uncertain after a global review",()=>{
 const text="Synthetic\nGlucose: 5.18 mmol/L\nMea Conne he Mower: Jean Conne hy";
 const report=understandDocument(text,[{text:"Glucose: 5.18 mmol/L",confidence:40}]);
 assert.equal(report.facts.filter(f=>f.group==="result").length,0);
 assert.equal(report.facts.filter(f=>f.group==="uncertain").length,2);
 assert.ok(report.retainedLines.includes("Mea Conne he Mower: Jean Conne hy"));
});
test("duplicate facts do not inflate a summary",()=>{
 const doc=understandDocument("Synthetic\nGlucose: 5.18 mmol/L\nGlucose: 5.18 mmol/L");assert.equal(doc.facts.length,1);
});
test("form geometry joins only the immediately aligned lower value",()=>{
 const line=(text,x,y)=>({text,confidence:95,bbox:{x0:x,y0:y,x1:x+110,y1:y+20},words:[{text,confidence:95}]});
 const rows=assembleFormLines([line("Glucose:",10,10),line("TSH:",400,10),line("5.18 mmol/L",10,40),line("2.47 mIU/L",400,40)]);
 assert.ok(rows.some(r=>r.text==="Glucose: 5.18 mmol/L"));assert.ok(rows.some(r=>r.text==="TSH: 2.47 mIU/L"));assert.equal(rows.length,2);
 const missing=assembleFormLines([line("Glucose:",10,10),line("TSH:",10,40),line("2.47 mIU/L",10,70)]);assert.equal(missing[0].text,"Glucose:");
});

test("readable non-numeric and unknown documents retain every source line",()=>{
 const text="Unfamiliar document\nUnknown assay: Indeterminate\nWritten finding: Review remains pending\nA sentence without a supported field.";
 const report=parseOcrText(text,"synthetic-unknown");
 assert.equal(report.fields.length,0);assert.equal(report.document.readable,true);assert.equal(report.rawText,text);
 assert.equal(report.document.facts[0].value,"Indeterminate");assert.equal(report.document.retainedLines.join("\n"),text);
 assert.ok(report.document.narrative.includes("A sentence without a supported field."));
});
test("generic numerical facts keep decimal strings, units and printed intervals",()=>{
 const document=understandDocument("Synthetic chemistry\nBilirubin: 0.82 mg/dL\nGlucose: 5.27 mmol/L 3.5-5.5 mmol/L");
 assert.equal(document.facts[0].value,"0.82");assert.equal(document.facts[0].unit,"mg/dL");
 const field=documentFactField(document.facts[1]);assert.equal(field.value,"5.27");assert.equal(field.referenceRange,"3.5-5.5 mmol/L");assert.equal(comparePrintedRange(field).position,"inside");assert.equal(field.destination,"");
 assert.equal(comparePrintedRange({...field,referenceRange:"3.5-5.5"}),null);
 const row=understandDocument("CBC\nWBC Count 8,430 /mm3").facts[0];assert.equal(row.label,"WBC Count");assert.equal(row.value,"8,430");assert.equal(row.unit,"/mm3");
});
test("qualitative negation and source recommendations are not rewritten",()=>{
 const document=understandDocument("Written document\nGlucose: Not detected\nRecommendation: Discuss the result at a care visit");
 assert.equal(document.facts[0].kind,"qualitative");assert.equal(document.facts[0].value,"Not detected");
 assert.equal(document.facts[1].sourceText,"Recommendation: Discuss the result at a care visit");
});
test("incomplete and blank forms never gain patient results",()=>{
 const document=understandDocument("ANTENATAL BLANK FORM\nDate: \nWeight:    Blood pressure:\nTSH: pending");
 assert.equal(document.category,"ANC / vital signs");assert.equal(document.incomplete,true);
 assert.equal(document.facts.find(f=>f.label==="Date").value,"");assert.equal(document.facts.some(f=>f.label==="Weight"),false);
 assert.equal(understandDocument("  ").readable,false);
});
test("historical date columns abstain from first-number association",()=>{
 const text="Synthetic CBC\nTest Name  2026-12-20  2026-11-20\nHemoglobin 12.7 g/dL 12.4 g/dL 12-16";
 const report=parseOcrText(text,"history");assert.equal(report.document.multipleDateColumns,true);assert.equal(report.document.incomplete,true);
 assert.equal(report.fields[0].value,"");assert.equal(report.fields[0].referenceRange,"");assert.ok(report.rawText.includes("12.4"));
});
test("explicit source-line geometry remains available for textual facts",()=>{
 const report=parseOcrText("Synthetic\nComment: A source statement","source",90,[{text:"Synthetic",location:{line:1}},{text:"Comment: A source statement",location:{line:2,page:1,box:{x0:10,y0:20,x1:250,y1:40}}}]);
 assert.equal(report.document.facts[0].sourceLocation.box.x0,10);
});
const field = (patch = {}) => ({ id: "synthetic-hb", label: "Hemoglobin", value: "11.2", unit: "g/dL", referenceRange: "11.0–14.0 g/dL", reviewStatus: "verified", destination: "mother", ...patch });

test("explanations require review and never infer intervals or units", () => {
  assert.equal(explainCheckedField(field({ reviewStatus: "pending" }), "en"), null);
  assert.equal(explainCheckedField(field({ reviewStatus: "rejected" }), "bn"), null);
  for (const patch of [{ referenceRange: undefined }, { referenceRange: "11-14" }, { unit: "g/L" }, { unitUnavailable: true }, { referenceRange: "14-11 g/dL" }, { value: "11O.2" }, { referenceRange: "<14 g/dL" }, { referenceRange: "11-14 g/dL pregnancy: 10-13" }]) {
    assert.equal(comparePrintedRange(field(patch)), null, JSON.stringify(patch));
  }
});
test("same-unit comparison preserves exact boundaries and Bangla values", () => {
  assert.equal(comparePrintedRange(field()).position, "inside");
  assert.equal(comparePrintedRange(field({ label: "Platelet count", value: "250", unit: "x10^9/L", referenceRange: "150-400 x10^9/L" })).position, "inside");
  assert.equal(comparePrintedRange(field({ value: "11.0" })).position, "inside");
  assert.equal(comparePrintedRange(field({ value: "14.0" })).position, "inside");
  assert.equal(comparePrintedRange(field({ value: "10.9" })).position, "below");
  assert.equal(comparePrintedRange(field({ value: "14.1" })).position, "above");
  assert.equal(comparePrintedRange(field({ value: "১১.২", referenceRange: "১১–১৪ g/dL" })).position, "inside");
});
test("unsupported tests and scans abstain without invented explanations", () => {
  const unknown = explainCheckedField(field({ label: "Unknown test", referenceRange: undefined }), "en");
  assert.equal(unknown.supported, false);
  assert.match(unknown.meaning, /not available/);
  assert.equal(explainCheckedField(field({ label: "HbA1c" }), "en").supported, true);
  assert.equal(comparePrintedRange(field({ ultrasound: { group: "biometry" } })), null);
  assert.match(explainCheckedField(field({ label: "BPD", ultrasound: { group: "biometry" } }), "en").meaning, /scan/);
});
test("whole-report summary excludes pending and skipped values", () => {
  const result = understandingSummary([field(), field({ id: "b", value: "8.0" }), field({ id: "c", reviewStatus: "pending" }), field({ id: "d", reviewStatus: "rejected" }), field({ id: "e", referenceRange: "" })]);
  assert.equal(result.checked, 3); assert.equal(result.pending, 1); assert.equal(result.excluded, 1);
  assert.equal(result.outsidePrinted, 1); assert.equal(result.noComparison, 1);
});
test("test-specific educational copy is bilingual and has explicit primary sources", () => {
  for (const label of ["Hemoglobin", "Fasting glucose", "Blood glucose", "Platelet count", "WBC", "RBC", "HCT", "MCV"]) {
    for (const language of ["bn", "en"]) {
      const explanation = explainCheckedField(field({ label }), language);
      assert.equal(explanation.supported, true, label);
      assert.ok(explanation.meaning && explanation.context && explanation.question);
      assert.match(explanation.source.url, /^https:\/\/medlineplus.gov\/lab-tests\//);
    }
  }
});
test("OCR recognizes additional CBC labels and count units without inventing values", () => {
  const report = parseOcrText("FICTIONAL LAB\nFasting glucose 92 mg/dL\nPlatelet count 250 x10^9/L\nWBC 8.2 x10^9/L\nRBC 4.1 x10^12/L\nHematocrit 35 %\nMCV 85 fL", "synthetic-cbc");
  assert.equal(report.fields.length, 6);
  assert.equal(report.fields[0].label, "Fasting glucose"); assert.equal(report.fields[0].value, "92");
  assert.equal(report.fields[1].value, "250"); assert.equal(report.fields[1].unit, "x10^9/L");
  assert.equal(report.fields[3].unit, "x10^12/L"); assert.equal(report.fields[4].unit, "%");
  assert.ok(report.fields.every((item) => item.reviewStatus === "pending"));
  for (const label of ["WBC", "Platelet count", "Hematocrit"]) {
    const ambiguous = parseOcrText(label + " 10-15", "synthetic-range").fields[0];
    assert.equal(ambiguous.value, ""); assert.equal(ambiguous.parsingReliability, "uncertain");
  }
});
test("Bangla test names and Bangla digits read as the same allow-listed fields; the proof line stays as printed", () => {
  const report = parseOcrText("নমুনা ল্যাব\nহিমোগ্লোবিন ১১.২ g/dL\nরক্তচাপ ১২০/৮০ mmHg\nরোগীর নাম: কাল্পনিক", "synthetic-bn");
  assert.equal(report.fields.length, 2);
  assert.equal(report.fields[0].label, "Hemoglobin"); assert.equal(report.fields[0].value, "11.2"); assert.equal(report.fields[0].unit, "g/dL");
  assert.equal(report.fields[0].sourceText, "হিমোগ্লোবিন ১১.২ g/dL");
  assert.equal(report.fields[1].value, "120/80"); assert.equal(report.fields[1].unit, "mmHg");
  assert.ok(report.unrecognizedText.includes("রোগীর নাম: কাল্পনিক"), "unknown lines keep their printed text and are never observations");
});
test("explicit printed qualitative expectations stay separate from numeric intervals", () => {
  const { printedComparisonStatus } = load("./report-understanding.ts");
  assert.equal(printedComparisonStatus(field({value:"Nil",unit:"",referenceRange:"Nil"})),"qualitative-match");
  assert.equal(printedComparisonStatus(field({value:"+",unit:"",referenceRange:"Nil"})),"qualitative-different");
  assert.equal(printedComparisonStatus(field({unit:"mg/dL"})),"unit-mismatch");
  assert.equal(printedComparisonStatus(field({referenceRange:"adult 10-12 g/dL"})),"context-required");
  assert.equal(printedComparisonStatus(field({value:"Pending"})),"uncertain");
});
test("column headers govern reordered values, units and intervals", () => {
  const { alignedLabRows } = load("./lab-table.ts");
  const span=(text,x,y)=>({text,x,y,width:Math.min(50,text.length*4),height:10,order:0});
  const rows=alignedLabRows([span("Investigation",10,100),span("Ref. interval",150,100),span("Unit",250,100),span("Finding",350,100),span("Hb",10,80),span("12-16",150,80),span("g/dL",250,80),span("11.60",350,80)]);
  assert.equal(rows.table[0].value,"11.60");
  assert.equal(rows.table[0].reference,"12-16");
  assert.equal(rows.table[0].unit,"g/dL");
});

const {reportStory}=load("./report-story.ts");
test("report story uses corrected, eligible results and preserves traceable reference differences",()=>{
 const result=reportStory([field({id:"corrected",value:"16.20",referenceRange:"11-14 g/dL"}),field({id:"pending",label:"Secret pending finding",value:"777",reviewStatus:"pending"})],"en");
 assert.equal(result.checked.length,1);assert.equal(result.different[0].id,"corrected");assert.equal(result.highlights[0].value,"16.20");assert.equal(result.unresolved.length,1);assert.match(result.comparisonText,/Of 1 checked findings, 1/);assert.ok(!result.overview.includes("777"));
});
test("SI prefixes and unit case are not silently treated as interchangeable",()=>{
 assert.equal(comparePrintedRange(field({unit:"mg/dL",referenceRange:"10-14 Mg/dL"})),null);
 assert.equal(comparePrintedRange(field({unit:"pg",referenceRange:"10-14 Pg"})),null);
});
test("report story groups urine separately and retains narrative source statements without diagnosis",()=>{
 const result=reportStory([field({id:"u",label:"Protein",value:"Negative",unit:"",referenceRange:"Negative",laboratory:{specimen:"urine"}}),field({id:"n",label:"Impression",value:"Review with prior imaging",unit:"",referenceRange:""})],"en");
 assert.equal(result.groups.length,2);assert.equal(result.groups[0].fields[0].id,"u");assert.equal(result.highlights[1].value,"Review with prior imaging");assert.equal(result.nonComparable.length,1);
});
test("supported educational descriptions remain specimen-aware and bilingual",()=>{
 for(const label of ["RBC Count","Absolute Lymphocytes","RDW-SD","HbA1c","Urea","ALP","FT3","BPD"]){for(const language of ["en","bn"]){const e=explainCheckedField(field({label}),language);assert.equal(e.supported,true,label);assert.ok(e.context&&e.meaning&&e.source.url);}}
 assert.match(explainCheckedField(field({label:"RBC",laboratory:{specimen:"urine"}}),"en").meaning,/Microscopy/);
});

const {sourceZoom}=load("./source-preview-layout.ts");
test("source fit-page scales original pixels to both available dimensions without cropping",()=>{
 const natural={width:2000,height:3000};for(const width of [320,360,390,768,1024,1366,1440,1920]){const viewport={width:width-32,height:560};const zoom=sourceZoom("page",natural,viewport);assert.ok(natural.width*zoom/100<=viewport.width);assert.ok(natural.height*zoom/100<=viewport.height);}
 assert.equal(sourceZoom("page",natural,{width:400,height:600}),20);
});
test("fit width, explicit focus and manual zoom are distinct display-only modes",()=>{
 const n={width:1200,height:1800},v={width:400,height:500};assert.equal(sourceZoom("page",n,v),27);assert.equal(sourceZoom("width",n,v),33);assert.equal(sourceZoom("focus",n,v),66);assert.equal(sourceZoom("manual",n,v,800),400);assert.equal(sourceZoom("manual",n,v,0),5);
});
const {accountSaveEligible}=load("./account-save-eligibility.ts");
test("correcting a name neither expands nor mislabels the original Hb-only saving contract",()=>{
 assert.equal(accountSaveEligible(field(),field({label:"Creatinine"})),false);assert.equal(accountSaveEligible(field({label:"Creatinine"}),field()),false);assert.equal(accountSaveEligible(field(),field({label:"Haemoglobin"})),true);assert.equal(accountSaveEligible(field(),field({reviewStatus:"rejected"})),false);
});

const {pdfValueBox}=load("./source-preview-layout.ts");
test("PDF value geometry follows the captured render matrix, including rotated coordinates",()=>{
 const span={x:10,y:100,width:40,height:12};const box=pdfValueBox(span,[2,0,0,-2,0,1600]);assert.deepEqual({...box},{x0:20,y0:1376,x1:100,y1:1400});const rotated=pdfValueBox(span,[0,2,2,0,0,0]);assert.deepEqual({...rotated},{x0:200,y0:20,x1:224,y1:100});assert.equal(pdfValueBox(span,[1,0]),undefined);assert.equal(pdfValueBox({...span,width:0},[1,0,0,1,0,0]),undefined);
});

test("contact values and low-confidence administrative labels cannot become medical results",()=>{
 for(const [label,value]of [["Email","lab@example.test"],["E https","www.lab.test"],["Phone No.","+880123456789"],["Report ID","R-209"],["PhoneNo.","+880123456789"]])assert.equal(understandDocument(`${label}: ${value}`,[{text:`${label}: ${value}`,confidence:12}]).facts[0].group,"metadata");
 const report=parseOcrText("LABORATORY REPORT\nEmail: lab@example.test\nUnknown antibody: reactive\nHemoglobin 10.70 g/dL 11-16","critical");const rows=reportObservations(report);assert.ok(!rows.some(f=>/email|https|phone/i.test(f.label)));const unknown=rows.find(f=>f.label==="Unknown antibody");assert.ok(unknown);assert.equal(unknown.parsingReliability,"uncertain");assert.equal(canConfirmTogether(unknown,rows),false);assert.equal(report.rawText.includes("lab@example.test"),true);
});
test("metadata exclusion preserves unfamiliar clinical values, printed decimals and raw source",()=>{
 const report=parseOcrText("LABORATORY REPORT\nNovel assay: 7.03 mg/L\nHemoglobin 10.70 g/dL 11-16","critical-unknown");const rows=reportObservations(report);assert.ok(rows.some(f=>f.label==="Novel assay"&&f.value==="7.03"));assert.ok(rows.some(f=>f.label==="Hemoglobin"&&f.value==="10.70"));const summary=reportSummary(rows.map(f=>({...f,reviewStatus:"verified"})),"en");assert.equal(summary.checked.length,2);
});

test("patient narrative wording is retained while explanatory test prose remains uncertain",()=>{
 const report=parseOcrText("Clinical report\nRecommendation: Source advises follow-up, see https://example.test/care\nPatient notes: Persistent reported nausea\nProtein: Elevated urinary protein can signal many conditions","patient-narrative");const rows=reportObservations(report);assert.ok(rows.some(f=>f.label==="Patient notes"));assert.ok(rows.some(f=>f.label==="Recommendation"&&f.value.includes("https://example.test/care")));const prose=rows.find(f=>f.label==="Protein");assert.ok(prose);assert.equal(prose.parsingReliability,"uncertain");assert.equal(canConfirmTogether(prose,rows),false);
});
