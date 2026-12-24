import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { validateKitAnnotations, kitAnnotationSummary } from "../../../tests/fixtures/bujhi/kit-annotations.mjs";
const exports = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL("./kit-device-registry.ts", import.meta.url), "utf8"), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText, {exports});
const { kitDeviceProfiles, disabledKitRecognitionProvider, validateKitRecognitionContext } = exports;
const qualityExports={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL("./kit-photo-quality.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:qualityExports,require:()=>({})});
const input = {image:{mimeType:"image/png",bytes:1024,localSourceId:"synthetic-id",transformationVersion:"original"},profileId:"PN",exactPackConfirmed:true,instructionVersion:"invented",consent:true,elapsedSeconds:60,timerStartConfirmed:true,quality:{readable:true,completeFraming:true}};
test("eight immutable profiles have no recognition or approval activation", async () => {
  assert.equal(kitDeviceProfiles.length, 8);
  assert.ok(Object.isFrozen(kitDeviceProfiles));
  for (const profile of kitDeviceProfiles) {
    assert.ok(Object.isFrozen(profile));
    assert.equal(profile.recognitionAvailability,"disabled");
    assert.equal(profile.photographicValidation,"pending");
    const result=await disabledKitRecognitionProvider.recognize({...input,profileId:profile.id,instructionVersion:profile.instructionVersion});
    assert.equal(result.status,"abstained");
    assert.equal(result.modelVersion,null);
    assert.equal(Object.hasOwn(result,"classification"),false);
  }
});
test("context checks retain unknown identity time consent and framing", () => {
  const reasons=validateKitRecognitionContext({...input,profileId:"unknown",consent:false,elapsedSeconds:null,quality:{readable:null,completeFraming:false}});
  for(const reason of ["unknown-device","consent-required","reading-context-unknown","quality-or-framing-unconfirmed"]) assert.ok(reasons.includes(reason));
});

test("synthetic pixel checks advise without classifying and sampling remains bounded",async()=>{
 const data=new Uint8ClampedArray(32*32*4).fill(128);
 assert.equal(qualityExports.assessKitPixels(data,32,32).possibleGlare,false);
 for(let y=0;y<32;y++)for(let x=0;x<32;x++){
   const value=x<3||y<3||x>=29||y>=29?0:255;
   for(let channel=0;channel<3;channel++)data[(y*32+x)*4+channel]=value;
 }
 const advice=qualityExports.assessKitPixels(data,32,32);
 assert.equal(advice.possibleGlare,true);assert.equal(advice.possibleClipping,true);
 assert.equal(Object.hasOwn(advice,"classification"),false);
 const bounded={};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL("./kit-photo-quality.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{
  exports:bounded,require:()=>({inspectPhoto:async file=>({...file,concerns:[]})}),
  createImageBitmap:async(file,options)=>{assert.ok(options.resizeWidth<=128);assert.ok(options.resizeHeight<=256);assert.ok(options.resizeWidth<=file.width);assert.ok(options.resizeHeight<=file.height);return {width:options.resizeWidth,height:options.resizeHeight,close(){}};},
  document:{createElement:()=>({width:0,height:0,getContext(){return {drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(this.width*this.height*4)})};}})},
 });
 for(const size of [{width:1,height:32000000},{width:32000000,height:1},{width:1200,height:800}]) assert.equal(Object.hasOwn(await bounded.inspectKitPhoto(size),"classification"),false);
});

test("image validation and matched reference timing cannot activate recognition",async()=>{
  for(const image of [undefined,{...input.image,mimeType:"image/svg+xml"},{...input.image,bytes:Infinity},{...input.image,bytes:10485761},{...input.image,localSourceId:""}]) assert.ok(validateKitRecognitionContext({...input,image}).includes("image-input-invalid"));
  for(const seconds of [null,NaN,Infinity,-1]) assert.ok(validateKitRecognitionContext({...input,elapsedSeconds:seconds}).includes("reading-context-unknown"));
  const rd=kitDeviceProfiles.find(profile=>profile.id==="RD");
  for(const seconds of [599,600,601]) {
    const context={...input,profileId:"RD",instructionVersion:rd.instructionVersion,elapsedSeconds:seconds};
    assert.equal(validateKitRecognitionContext(context).includes("outside-verified-reference-window"),seconds>600);
    assert.equal((await disabledKitRecognitionProvider.recognize(context)).status,"abstained");
  }
  assert.ok(validateKitRecognitionContext(null).includes("invalid-input"));
});
const plan=fs.readFileSync(new URL("../../../docs/bujhi/research/PROHOR_Bujhi_Kit_Research/PROHOR_Bujhi_Kit_Research/scenario_plan.csv",import.meta.url),"utf8").trim().split(/\r?\n/).slice(1).map(line=>line.split(","));
assert.equal(plan.length,89);
assert.equal(new Set(plan.map(row=>row[0])).size,89);
for(const [id,profile,condition] of plan) test(`${id} ${profile}: disabled-provider policy for ${condition}; photographic outcome unvalidated`,async()=>{
  assert.ok(kitDeviceProfiles.some(item=>item.id===profile));
  const result=await disabledKitRecognitionProvider.recognize({...input,profileId:profile});
  assert.equal(result.status,"abstained");
  assert.ok(result.reasons.includes("recognition-disabled"));
});
test("annotation framework rejects related photos split across datasets",()=>{
  const base={photoId:"photo-example0001",modelId:"PN",instructionVersion:"pending",physicalTestId:"test-a",sessionId:"session-a",contributorGroup:"person-a",sourceGroup:"source-a",sha256:"a".repeat(64),split:"development",consentStatus:"authorized",validationStatus:"pending",quality:{},readingContext:{},reviewers:[],synthetic:true,kind:"synthetic"};
  assert.equal(kitAnnotationSummary([base]).eligible,0);
  const issues=validateKitAnnotations([base,{...base,photoId:"photo-example0002",split:"evaluation"}]);
  assert.ok(issues.some(issue=>issue.includes("cross-split")));
  assert.ok(validateKitAnnotations([{...base,validationStatus:"validated"}]).some(issue=>issue.includes("non-photographic")));
});

test("annotation consent, duplicate votes, disagreement and variants are enforced",()=>{
 const record={photoId:"photo-synthetic001",modelId:"PN",instructionVersion:"pending",physicalTestId:"unit-test",sessionId:"unit-session",contributorGroup:"unit-group",sourceGroup:"unit-source",sha256:"b".repeat(64),split:"development",consentStatus:"denied",validationStatus:"pending",quality:{blur:"unknown"},readingContext:{elapsedSeconds:null},reviewers:[],synthetic:true,kind:"synthetic"};
 assert.ok(validateKitAnnotations([record]).some(issue=>issue.endsWith("consent-required")));
 assert.equal(validateKitAnnotations([{...record,split:"quarantine"}]).length,0);
 assert.ok(validateKitAnnotations([{...record,reviewers:[{readerId:"same"},{readerId:"same"}]}]).some(issue=>issue.endsWith("duplicate-reviewer")));
 const disputed={...record,validationStatus:"validated",reviewers:[{readerId:"a",pattern:"unknown"},{readerId:"b",pattern:"unreadable"}]};
 assert.ok(validateKitAnnotations([disputed]).some(issue=>issue.endsWith("unresolved-disagreement")));
 assert.ok(validateKitAnnotations([disputed]).some(issue=>issue.endsWith("exact-device-required")));
 assert.ok(validateKitAnnotations([{...record,kind:"derived-photo"}]).some(issue=>issue.endsWith("missing-parent")));
 const variant={...record,photoId:"photo-synthetic002",parentPhotoId:record.photoId,kind:"derived-photo",split:"evaluation",physicalTestId:"different"};
 assert.ok(validateKitAnnotations([record,variant]).some(issue=>issue.endsWith("related-variant-mismatch")));
 assert.equal(kitAnnotationSummary([]).eligible,0);
});

test("uneven-light advice detects a synthetic split without identifying a device or result",()=>{
 const width=64,height=64,data=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let c=0;c<3;c++)data[(y*width+x)*4+c]=x<width/2?45:200;
 const result=qualityExports.assessKitPixels(data,width,height);
 assert.equal(result.possibleShadow,true);
 assert.equal(Object.hasOwn(result,"classification"),false);
 data.fill(150);assert.equal(qualityExports.assessKitPixels(data,width,height).possibleShadow,false);
});
