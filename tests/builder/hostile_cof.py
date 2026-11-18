#!/usr/bin/env python3
"""S3 (r30): a hostile copy of a .cof — an HTML/script payload appended to every free-text field (manifest, card, memory, psyche JSON).
Usage: hostile_cof.py in.cof out.cof. Used by tests/builder/removal_test.js; the builder must show the payloads as text, never run them."""
import zipfile,json,sys
P='<img src=x onerror="window.__pwned=1">"><svg onload=window.__pwned=2>'
TEXT={"label","name","nickname","nicknames","summary","text","description","notes","gist","given_name","family_name","gender_label","franchise","based_on","scene","greeting","personality","first_mes","scenario","mes_example","creator_notes","title","system_prompt","post_history_instructions","alternate_greetings","creator","character_version","manual","attribution","author","comment","why","statement","story","phrase","felt","style_notes","trigger_words","accent","timbre","age_perceived","prompt","negative","caption","transcript_text","license_note","note","reason","value_label","place"}
def walk(o,key=None):
  if isinstance(o,dict):
    for k,v in list(o.items()):
      if isinstance(v,str) and (k in TEXT or (key in TEXT and len(k)<=5)): o[k]=v+P
      elif isinstance(v,list) and k in TEXT and all(isinstance(x,str) for x in v): o[k]=[x+P for x in v] or [P]
      else: walk(v,k)
  elif isinstance(o,list):
    for x in o: walk(x,key)
a=zipfile.ZipFile(sys.argv[1]);b=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED)
for i in a.infolist():
  d=a.read(i.filename)
  if i.filename.endswith('.json'):
    try:
      j=json.loads(d)
      if i.filename=='manifest.json':
        A=j.pop('assets',None);walk(j)
        if A is not None: j['assets']=A
      else: walk(j)
      d=json.dumps(j,ensure_ascii=False).encode()
    except Exception as e: pass
  if i.filename=='mimetype': b.writestr(i,d)
  else: b.writestr(i.filename,d)
b.close()
