# Builds Huroof.html from the files in this folder. Needs only Python 3:  python3 source/assemble.py
import json,os,re
here=os.path.dirname(os.path.abspath(__file__));root=os.path.dirname(here);r=lambda p:open(os.path.join(here,p),encoding='utf8').read()
titles={'01':'Marks','02':'Dots','03':'Punctuation','04':'Basic shapes','05':'Ligatures','06':'Numerals'};order=['04','05','01','02','03','06']
files={f[:2]:f for f in os.listdir(os.path.join(here,'lists')) if f.endswith('.txt')}
lists=[{'title':titles.get(k,files[k][3:-4]),'text':r('lists/'+files[k])} for k in order+sorted(set(files)-set(order)) if k in files]
node=re.compile(r'\nif\(typeof module!=="undefined"\).*')
m={'WASM':r('vendor/engine.wasm.gz.b64').strip(),'PDFW':r('vendor/pdf.worker.gz.b64').strip(),'PDFJS':r('vendor/pdf.min.js'),'ENGINE':r('engine.js'),'HAND':r('hand.json'),'TARTEESH':r('vendor/tarteesh.json').strip(),'LISTS':json.dumps(lists,ensure_ascii=False).replace('</','<\\/'),'FONT':r('sample-font.b64').strip(),
   **{k:node.sub('',r(f)).replace('"use strict";\n','',1) for k,f in(('NAMES','names.js'),('FINDER','finder.js'),('GLYPH','glyph.js'),('APP','app.js'))}}
t=r('page.html')
for k,v in m.items():
    assert '@@'+k+'@@' in t,k
    t=t.replace('@@'+k+'@@',v)
open(os.path.join(root,'Huroof.html'),'w',encoding='utf8').write(t);print(len(t)>>10,'KB')
