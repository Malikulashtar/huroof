# Packs the learned shapes: name table and one byte per number.
import json,base64,struct,os
M=json.load(open('full.json'));K=json.load(open('markmodel.json'))
def pack(L):
    names=sorted({m['n'] for m in L});b=bytearray()
    for m in L:
        i=names.index(m['n']);b+=bytes([i,m.get('f',0)])
        for x in m['v'][:128]: b.append(max(0,min(255,round(x*400))))
        for x in m['v'][128:]: b+=struct.pack('<h',max(-32768,min(32767,round(x*2000))))
    return {'names':names,'data':base64.b64encode(bytes(b)).decode()}
o={'letters':pack(M),'marks':pack(K)};json.dump(o,open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../hand.json'),'w'));print(len(json.dumps(o))>>10,'KB',max(max(m['v'][:128]) for m in M))
