import json,base64,os,numpy as np
HAND=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../hand.json')
q=lambda a:base64.b64encode(np.asarray(a).tobytes()).decode()
def shapes(m):
    names=sorted({e['n'] for e in m});out=bytearray()
    for e in m:
        v=np.array(e['v'],float);out+=bytes([names.index(e['n']),1 if e.get('f') else 0])+np.clip(np.round(v[:128]*400),0,255).astype(np.uint8).tobytes()+np.clip(np.round(v[128:]*2000),-32768,32767).astype('<i2').tobytes()
    return {'names':names,'data':base64.b64encode(bytes(out)).decode()}
old=json.load(open(HAND));n=json.load(open('net_none.json'));W=[]
for a in n['W']:
    a=np.array(a);k=float(np.abs(a).max()/32767);W.append({'k':k,'v':q(np.round(a/k).astype('<i2'))})
json.dump({'letters':shapes(json.load(open('usual_all.json'))),'marks':old['marks'],'net':{'D':n['D'],'H':n['H'],'names':n['names'],'mu':n['mu'],'sd':n['sd'],'W':W}},open(HAND,'w'))
