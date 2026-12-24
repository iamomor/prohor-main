"""Optional, explicit local download of hash-pinned reference PDFs only."""
import json,hashlib,urllib.request,pathlib,sys
root=pathlib.Path(__file__).resolve().parent
if '--download' not in sys.argv:sys.exit('Read SOURCES.md first. Run python fetch_pdfs.py --download to request the pinned files.')
dest=root/'local_reading'
dest.mkdir(exist_ok=True)
for s in json.loads((root/'sources.json').read_text(encoding='utf8')):
 if not s['pdf_sha256']:continue
 try:
  with urllib.request.urlopen(s['url'],timeout=40) as r:data=r.read(32000000)
  if hashlib.sha256(data).hexdigest()!=s['pdf_sha256']:raise ValueError('Source changed. Review manually.')
  path=dest/(str(s['id'])+'.pdf')
  if not path.exists():path.write_bytes(data)
  elif path.read_bytes()!=data:raise ValueError('Local copy differs. Preserved.')
  print(s['id'],'verified')
 except Exception as e:print(s['id'],'unavailable',e)
