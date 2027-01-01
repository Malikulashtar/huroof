"""Keeps Huroof drawing like Tarteesh: the same engine, and the settings a new document starts with there.

  follow.py check <tarteesh>            says whether the published Tarteesh draws differently from what Huroof holds
  follow.py take  <tarteesh> <engine>   puts its settings and the newly compiled engine (gzip) in source/vendor
  follow.py raise                       gives Huroof its next version number, and says what is new
"""
import base64,hashlib,json,os,re,sys
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));HELD=os.path.join(ROOT,'source/vendor/tarteesh.json')
def one(pattern,text,what):
    found=set(re.findall(pattern,text,re.S))
    if len(found)!=1:sys.exit(f'Tarteesh has changed in a way this script does not know: {what} ({len(found)} found)')
    return found.pop()
def look(T):
    r=lambda p:open(os.path.join(T,p),encoding='utf8').read()
    build,bridge,doc=r('Web/build.sh'),r('Web/Bridge.swift'),r('Sources/TarteeshCore/Document.swift')
    # The engine: the files that go into it, and how it is compiled.
    files=one(r'for f in ([\w ]+); do',build,'the list of engine files').split();h=hashlib.sha256()
    for name,text in[('build.sh',build),('Bridge.swift',bridge)]+[(f,r(f'Sources/TarteeshCore/{f}.swift')) for f in files]:h.update(f'{name}\0{text}\0'.encode())
    # The settings: how a control rests, then what the preset of a new document says, in the order the engine takes them.
    value=lambda v:float({'true':1,'false':0}.get(v,v));body=one(r'public struct RefineSettings\b.*?\{(.*?)public init\(\)',doc,'RefineSettings')
    s={k:value(v) for k,v in re.findall(r'public var (\w+)(?:: \w+)? = (true|false|-?[\d.]+)',body)}
    preset=one(r'var refine = Preset\.(\w+)\.settings',r('Sources/Tarteesh/Workspace.swift'),'the preset of a new document')
    case=one(r'var settings: RefineSettings \{.*?case \.'+preset+r':(.*?)(?:case \.|\n        \})',doc,'the preset '+preset)
    for k,v in re.findall(r's\.(\w+) = (true|false|-?[\d.]+)',case):
        if k not in s:sys.exit('Unknown setting '+k)
        s[k]=value(v)
    slots={int(i):k for k,i in re.findall(r's\.(\w+) = p\[(\d+)\]',bridge)};count=int(one(r'var k = (\d+)',bridge,'the number of settings'))
    if sorted(slots)!=list(range(count)) or set(slots.values())-set(s):sys.exit('The engine takes its settings in a new way')
    return{'version':json.loads(r('update.json'))['version'],'engine':h.hexdigest(),'preset':preset,'settings':{slots[i]:s[slots[i]] for i in range(count)}}
draws=lambda d:(d['engine'],list(d['settings'].items()))
def main(what,*a):
    if what=='raise':
        p=os.path.join(ROOT,'Packaging/Info.plist');t=open(p,encoding='utf8').read();v=re.search(r'(CFBundleShortVersionString</key>\s*<string>)([\d.]+)',t);b=re.search(r'(CFBundleVersion</key>\s*<string>)(\d+)',t)
        n=[int(x) for x in v[2].split('.')]+[0,0];new=f'{n[0]}.{n[1]}.{n[2]+1}'
        t=t.replace(v[0],v[1]+new).replace(b[0],b[1]+str(int(b[2])+1));open(p,'w',encoding='utf8').write(t)
        open(os.path.join(ROOT,'Packaging/What is new.txt'),'w',encoding='utf8').write(f"Draws the glyphs with the engine and settings of Tarteesh {json.load(open(HELD))['version']}.\n");print(new);return
    now,held=look(a[0]),json.load(open(HELD))
    if what=='check':
        same=draws(now)==draws(held);print(f"Tarteesh {now['version']}; Huroof draws like {held['version']}: {'nothing to take over' if same else 'it draws differently'}",file=sys.stderr)
        for k in{**held['settings'],**now['settings']}:
            if held['settings'].get(k)!=now['settings'].get(k):print(f"  {k}: {held['settings'].get(k)} → {now['settings'].get(k)}",file=sys.stderr)
        print(f"changed={'false' if same else 'true'}\nversion={now['version']}")
    elif what=='take':
        if a[1:]:
            b=open(a[1],'rb').read()
            with open(os.path.join(ROOT,'source/vendor/engine.wasm.gz.b64'),'w') as f:f.write(base64.b64encode(b).decode()+'\n')
        json.dump(now,open(HELD,'w'),indent=1);open(HELD,'a').write('\n')
main(*sys.argv[1:])
