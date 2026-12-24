import {readFileSync,writeFileSync} from 'node:fs';
const root=process.argv[2]??'tests/fixtures/bujhi/repair';const input=process.argv[3];const destination=process.argv[4];if(!input||!destination)throw Error('Supply root, predictions and output paths');
const cases=JSON.parse(readFileSync(root+'/cases.json','utf8'));const predictions=JSON.parse(readFileSync(input,'utf8')).predictions;
const norm=value=>String(value??'').toLowerCase().replace(/\s+/g,' ').trim();
const result={synthetic:true,documents:cases.length,expected:0,candidates:0,matchedLabels:0,exactValues:0,unitSlots:0,exactUnits:0,strictUnits:0,decimalSlots:0,exactDecimals:0,promoted:0,truePromoted:0,falseFindings:0,missing:0,unresolved:0,templateFalseFindings:0};const rows=[];
for(const record of cases){const prediction=predictions.find(p=>p.id===record.id&&p.variant==='original');if(!prediction)throw Error('Missing prediction '+record.id);
 const facts=prediction.document?.facts??[];const clinicalExpected=record.facts.filter(([label])=>!/date|method|issued|collected/i.test(label));
 const promoted=facts.filter(f=>f.group===undefined||f.group==='result');const expected=record.facts;
 let falseFindings=0;for(const fact of promoted){const key=clinicalExpected.find(([label,value,unit])=>norm(label)===norm(fact.label)&&norm(value)===norm(fact.value)&&(!unit||norm(unit)===norm(fact.unit)));if(key)result.truePromoted++;else{result.falseFindings++;falseFindings++;}}
 result.promoted+=promoted.length;result.templateFalseFindings+=record.template?promoted.length:0;result.unresolved+=facts.filter(f=>f.group==='uncertain').length;
 for(const [label,value,unit] of expected){result.expected++;const candidates=facts.filter(f=>norm(f.label)===norm(label));const field=candidates.find(f=>norm(f.value)===norm(value))??candidates[0];if(field){result.matchedLabels++;result.candidates++;if(norm(field.value)===norm(value))result.exactValues++;}else result.missing++;if(unit){result.unitSlots++;if(field&&norm(field.unit)===norm(unit))result.exactUnits++;if(field&&String(field.unit).replace(/\s/g,'')===unit.replace(/\s/g,''))result.strictUnits++;}if(/\d\.\d/.test(value)){result.decimalSlots++;if(field&&norm(field.value)===norm(value))result.exactDecimals++;}}
 rows.push({id:record.id,promoted:promoted.length,falseFindings,uncertain:facts.filter(f=>f.group==='uncertain').length,template:facts.filter(f=>f.group==='template').length,ocrMode:prediction.ocrMode??'baseline'});
}
const expectedResults=cases.reduce((sum,r)=>sum+r.facts.filter(([label])=>!/date|method|issued|collected/i.test(label)).length,0);
Object.assign(result,{fieldPrecision:result.promoted?result.truePromoted/result.promoted:null,fieldRecall:expectedResults?result.truePromoted/expectedResults:null,labelRecall:result.matchedLabels/result.expected,valueAccuracy:result.exactValues/result.expected,unitAccuracy:result.exactUnits/result.unitSlots,strictUnitAccuracy:result.strictUnits/result.unitSlots,decimalAccuracy:result.exactDecimals/result.decimalSlots,expectedResults,rows});
writeFileSync(destination,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
