# python3 net.py <hold-out pdf or none> <hidden> <epochs> <seed> -> net_<holdout>.json
import sys,json,numpy as np,os
hold,H,E,seed=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]);rng=np.random.default_rng(seed)
M=json.load(open('meta.json'));D=M['D'];X=np.fromfile('X.bin',np.float32).reshape(-1,D);meta=M['meta'];y=np.array([m[4] for m in meta]);pg=np.array([m[0][:4] for m in meta])
FB=json.load(open('fontbank.json'));names=M['names']+[n for n in FB if n not in M['names']];ix={n:i for i,n in enumerate(names)}
keep=(y>=0)&(pg!=hold);Xt,yt=X[keep],y[keep];w=np.ones(len(yt),np.float32)
fx,fy=[],[]
for n,a in FB.items():
    form=n.split('.')[-1] if '.' in n else 'isol'
    for v in a:
        t=np.zeros(D,np.float32);t[:132]=v;t[138]=form in('isol','init');t[139]=form in('isol','fina');fx.append(t);fy.append(ix[n])
fx=np.array(fx,np.float32);fy=np.array(fy);real=np.bincount(yt,minlength=len(names))
# drawn shapes matter most for glyphs the hand has hardly shown
Xt=np.concatenate([Xt,fx]);yt=np.concatenate([yt,fy]);w=np.concatenate([w,np.where(real[fy]>=8,.3,2.)]).astype(np.float32);font=np.concatenate([np.zeros(keep.sum(),bool),np.ones(len(fy),bool)])
mu,sd=Xt[~font].mean(0),Xt[~font].std(0)+.02
if D>132:sd[132:]=np.maximum(sd[132:],.25)
Z=lambda A:(A-mu)/sd
C=len(names);cnt=np.bincount(yt,weights=w,minlength=C);p=w/np.sqrt(cnt[yt]);p[yt==0]*=1.6;p/=p.sum()
def init(a,b):return (rng.standard_normal((a,b))*np.sqrt(2/a)).astype(np.float32)
W=[init(D,H),np.zeros(H,np.float32),init(H,C)*.3,np.zeros(C,np.float32)];m=[np.zeros_like(a) for a in W];v=[np.zeros_like(a) for a in W];n=len(yt);B=256;steps=E*(n//B);k=0
ZX=Z(Xt)
for s in range(steps):
    i=rng.choice(n,B,p=p);x=ZX[i].copy();t=yt[i]
    x[:,:132]+=rng.standard_normal((B,132)).astype(np.float32)*.25
    sh=rng.random(B)<.5;x[sh,128:132]+=(rng.standard_normal((sh.sum(),4))*.35).astype(np.float32)
    dd=(rng.random(B)<.12)|font[i];x[dd,140:]=0;x[(rng.random(B)<.1)|font[i],132:138]=0
    h=x@W[0]+W[1];a=np.maximum(h,0);dm=(rng.random(a.shape)<.75)/.75;a=a*dm.astype(np.float32);z=a@W[2]+W[3];z-=z.max(1,keepdims=True);q=np.exp(z);q/=q.sum(1,keepdims=True)
    g=q;g[np.arange(B),t]-=.97;g+=-.03/C;g/=B;ga=g@W[2].T*dm*(h>0);G=[x.T@ga+1e-4*W[0],ga.sum(0),a.T@g+1e-4*W[2],g.sum(0)]
    k+=1;lr=.0025*min(1,k/200)*.5*(1+np.cos(np.pi*s/steps))+1e-5
    for j in range(4):
        m[j]=.9*m[j]+.1*G[j];v[j]=.999*v[j]+.001*G[j]**2;W[j]=(W[j]-lr*(m[j]/(1-.9**k))/(np.sqrt(v[j]/(1-.999**k))+1e-8)).astype(np.float32)
def f(A):a=np.maximum(Z(A)@W[0]+W[1],0);return a@W[2]+W[3]
te=(y>=0)&(pg==hold)
if te.any():
    r=f(X[te]).argmax(1);t=y[te];print(hold,'runs right',round((r==t).mean()*100,2),'glyph runs right',round((r==t)[t>0].mean()*100,2),'nothing right',round((r==t)[t==0].mean()*100,2),flush=True)
json.dump({'D':D,'H':H,'names':names,'mu':mu.round(5).tolist(),'sd':sd.round(5).tolist(),'W':[a.ravel().round(5).tolist() for a in W],'real':real.tolist()},open(f'net_{hold}.json','w'))
