"""Offline strict fixture audit. Optional predictions file uses one item per ID."""
import json,sys,csv
from pathlib import Path
p=Path(__file__).resolve().parent
def read(f):return json.loads((p/f).read_text(encoding='utf8'))
cases=read('cases.json')
keys={d['id']:d['fields'] for d in cases}
assert len(cases)==len(keys)==47
assert set(keys)==set(read('inputs.json'))
assert len(read('sources.json'))==22
for d in cases:
 assert d['approved'] is False and set(d['explain'])=={'bn','en','banglish'}
 assert all(1<=i<=22 for i in d['sources'])
 assert (p/'reports'/(d['id']+'.pdf')).read_bytes().startswith(b'%PDF')
assert keys['BD35']==keys['BD39']
rows=list(csv.DictReader((p/'growth_checkpoints.csv').open()))
assert len(rows)==29 and all(float(r['P10'])<float(r['P50'])<float(r['P90']) for r in rows)
print('Fixture integrity passed:',len(keys),'records,',sum(map(len,keys.values())),'fields')
if len(sys.argv)>1:
 pred=json.loads(Path(sys.argv[1]).read_text(encoding='utf8'))
 hits=total=extras=0
 for k,expected in keys.items():
  actual=pred.get(k,[])
  for n,f in enumerate(expected):
   total+=1
   if n<len(actual) and actual[n]==f:hits+=1
   else:print(k,'row',n+1,'expected',f,'got',actual[n] if n<len(actual) else 'missing')
  extras+=max(0,len(actual)-len(expected))
 print('Strict row matches',hits,'/',total,'extra rows',extras,'unexpected IDs',set(pred)-set(keys))
 sys.exit(int(hits!=total or extras>0 or set(pred)!=set(keys)))
