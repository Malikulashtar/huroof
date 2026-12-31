"use strict";
/* Finds letters, marks and dots on a scanned page. Plain functions without the page or the network, so the same code
   runs in the app's worker and in Node for testing. Distances are in pixels of the page as it was read, or in pen widths. */
function finderLib(){

// ───────── Ink
/** Grey page (0 black … 255 white) to ink 0 … 255, with shadows and tinted paper evened out. */
function inkOf(grey,w,h){
  const B=32,bw=Math.ceil(w/B),bh=Math.ceil(h/B),paper=new Float32Array(bw*bh);
  for(let by=0;by<bh;by++)for(let bx=0;bx<bw;bx++){const H=new Uint16Array(256);let n=0;
    for(let y=by*B;y<Math.min(h,by*B+B);y+=2)for(let x=bx*B;x<Math.min(w,bx*B+B);x+=2){H[grey[y*w+x]]++;n++}
    let a=0,v=255;for(;v>0;v--){a+=H[v];if(a>=n*.3)break}paper[by*bw+bx]=v}
  // The brightest of the neighbours, so a block full of ink does not count as paper; then smoothed.
  const top=new Float32Array(bw*bh),soft=new Float32Array(bw*bh);
  const around=(src,dst,r,f)=>{for(let y=0;y<bh;y++)for(let x=0;x<bw;x++){let v=null,n=0;for(let j=Math.max(0,y-r);j<=Math.min(bh-1,y+r);j++)for(let i=Math.max(0,x-r);i<=Math.min(bw-1,x+r);i++){const q=src[j*bw+i];v=v===null?q:f(v,q);n++}dst[y*bw+x]=f===Math.max?v:v/n}};
  around(paper,top,1,Math.max);around(top,soft,2,(a,b)=>a+b);
  const dark=new Uint8Array(w*h),H=new Float64Array(256);
  for(let y=0;y<h;y++){const fy=Math.max(0,Math.min(bh-1,(y+.5)/B-.5)),y0=fy|0,y1=Math.min(bh-1,y0+1),ty=fy-y0;
    for(let x=0;x<w;x++){const fx=Math.max(0,Math.min(bw-1,(x+.5)/B-.5)),x0=fx|0,x1=Math.min(bw-1,x0+1),tx=fx-x0;
      const p=(soft[y0*bw+x0]*(1-tx)+soft[y0*bw+x1]*tx)*(1-ty)+(soft[y1*bw+x0]*(1-tx)+soft[y1*bw+x1]*tx)*ty;
      const v=Math.max(0,Math.min(255,255*(1-grey[y*w+x]/Math.max(p,1))))|0;dark[y*w+x]=v;H[v]++}}
  // Otsu's split between paper and ink, then the usual darkness of solid ink.
  let sum=0,n=w*h,wb=0,sb=0,best=-1,cut=90;for(let i=0;i<256;i++)sum+=i*H[i];
  for(let i=0;i<256;i++){wb+=H[i];if(!wb)continue;const wf=n-wb;if(!wf)break;sb+=i*H[i];const d=sb/wb-(sum-sb)/wf,v=wb*wf*d*d;if(v>best){best=v;cut=i}}
  cut=Math.max(60,cut);let a=0,ink=0;for(let i=cut;i<256;i++)a+=H[i];let c=0;for(let i=cut;i<256;i++){c+=H[i];if(c>=a/2){ink=i;break}}
  const k=255/Math.max(ink,1),out=new Uint8Array(w*h);for(let i=0;i<w*h;i++)out[i]=Math.min(255,dark[i]*k);
  return out;
}

// ───────── Connected pieces of ink
/** Pieces of ink, each with its own small mask. */
function pieces(ink,w,h,level=128,least=12){
  const lab=new Int32Array(w*h),par=[0];const root=a=>{while(par[a]!==a)a=par[a]=par[par[a]];return a};
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(ink[i]<level)continue;let l=0;
    const see=j=>{const q=lab[j];if(!q)return;if(!l)l=root(q);else{const r=root(q);if(r!==l){if(r<l){par[l]=r;l=r}else par[r]=l}}};
    if(x&&lab[i-1])see(i-1);if(y){if(x)see(i-w-1);see(i-w);if(x<w-1)see(i-w+1)}
    if(!l){l=par.length;par.push(l)}lab[i]=l}
  const box=new Map;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(!lab[i])continue;const r=lab[i]=root(lab[i]);let b=box.get(r);if(!b)box.set(r,b={x0:x,y0:y,x1:x,y1:y,area:0});b.area++;if(x<b.x0)b.x0=x;if(x>b.x1)b.x1=x;b.y1=y}
  const out=[];for(const[r,b]of box){if(b.area<least)continue;const bw=b.x1-b.x0+1,bh=b.y1-b.y0+1,m=new Uint8Array(bw*bh);
    for(let y=0;y<bh;y++)for(let x=0;x<bw;x++)if(lab[(y+b.y0)*w+x+b.x0]===r)m[y*bw+x]=1;out.push({x:b.x0,y:b.y0,w:bw,h:bh,area:b.area,m})}
  return out;
}
/** Distance to the nearest paper, in pixels. */
function depth(m,w,h){const W=w+2,H=h+2,d=new Float32Array(W*H);for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(m[y*w+x])d[(y+1)*W+x+1]=1e6;
  for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const i=y*W+x;if(d[i])d[i]=Math.min(d[i],d[i-1]+1,d[i-W]+1,d[i-W-1]+1.4,d[i-W+1]+1.4)}
  for(let y=H-2;y>0;y--)for(let x=W-2;x>0;x--){const i=y*W+x;if(d[i])d[i]=Math.min(d[i],d[i+1]+1,d[i+W]+1,d[i+W+1]+1.4,d[i+W-1]+1.4)}
  const o=new Float32Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)o[y*w+x]=d[(y+1)*W+x+1];return o}
const median=a=>{if(!a.length)return 0;const s=Array.from(a).sort((x,y)=>x-y);return s[s.length>>1]};
/** Width of the stroke along the middle of a piece: the middle value and the greatest. */
function strokeOf(c){const d=depth(c.m,c.w,c.h),r=[];let top=0;for(let y=0;y<c.h;y++)for(let x=0;x<c.w;x++){const v=d[y*c.w+x];if(v>top)top=v;if(v<1)continue;let ridge=true;for(const[i,j]of[[1,0],[0,1],[1,1],[1,-1],[-1,0],[0,-1],[-1,-1],[-1,1]]){const X=x+i,Y=y+j;if(X>=0&&Y>=0&&X<c.w&&Y<c.h&&d[Y*c.w+X]>v){ridge=false;break}}if(ridge)r.push(v*2-1)}
  return[median(r),top*2-1]}

// ───────── Page: lines, baselines, letters and marks
function page(grey,w,h){
  const ink=inkOf(grey,w,h),all=pieces(ink,w,h).filter(c=>!((c.x<=1||c.y<=1||c.x+c.w>=w-1||c.y+c.h>=h-1)&&(c.w>w*.25||c.h>h*.12))&&!(c.w>w*.6));
  for(const c of all)[c.thin,c.thick]=strokeOf(c);
  // The pen: stroke width of the pieces that carry most of the ink.
  const big=all.filter(c=>c.area>200).sort((a,b)=>a.thick-b.thick);let half=big.reduce((s,c)=>s+c.area,0)/2,pen=10;for(const c of big){half-=c.area;if(half<=0){pen=c.thick;break}}
  let list=all.filter(c=>c.area>=.12*pen*pen&&Math.max(c.w,c.h)>=.5*pen);
  const bodies=list.filter(c=>c.h>4.3*pen&&c.area>1.5*pen*pen&&c.thick>.3*pen||c.thick>.42*pen&&(Math.max(c.w,c.h)>3.7*pen&&c.area>2.2*pen*pen||Math.max(c.w,c.h)>2.9*pen&&c.thick>.6*pen&&c.area>2.5*pen*pen));
  // Baselines: rows where the most ink lies, after taking out the slant of the page.
  let slant=0,sharp=-1;for(let s=-.05;s<=.0501;s+=.005){const P=profile(bodies,h,s,w);let v=0;for(let y=1;y<P.length;y++)v+=(P[y]-P[y-1])**2;if(v>sharp){sharp=v;slant=s}}
  const P=smooth(profile(bodies,h,slant,w),pen*.35),W=smooth(P,pen*3.2),off=OFF(w);
  const peaks=[];for(let y=1;y<W.length-1;y++)if(W[y]>=W[y-1]&&W[y]>W[y+1])peaks.push(y);
  const strong=Math.max(...peaks.map(y=>W[y]),1),lines=[];
  for(const y of peaks.sort((a,b)=>W[b]-W[a])){if(W[y]<strong*.045)continue;let b=y;for(let q=Math.max(0,y-(4*pen|0));q<Math.min(P.length,y+4*pen);q++)if(P[q]>P[b])b=q;if(lines.every(l=>Math.abs(l.at-b)>9*pen))lines.push({at:b})}
  lines.sort((a,b)=>a.at-b.at);
  const base=(l,x)=>l.at-off+(x-w/2)*slant;
  for(const c of bodies){const cx=c.x+c.w/2;let best=null,bd=1e9;for(const l of lines){const y=base(l,cx),d=y<c.y?c.y-y:y>c.y+c.h?y-c.y-c.h:0;const e=d*4+Math.abs(c.y+c.h/2-y+2*pen);if(e<bd){bd=e;best=l}}c.line=best}
  // Each line may wave a little: follow it word by word.
  for(const l of lines){const own=bodies.filter(c=>c.line===l).sort((a,b)=>a.x-b.x);l.n=own.length;l.knots=[];
    for(let x=0;x<=w;x+=8*pen){const Q=new Float64Array(41);for(const c of own){const far=Math.abs(c.x+c.w/2-x);if(far>22*pen)continue;const k=Math.exp(-((far/(11*pen))**2));const y0=base(l,c.x+c.w/2);for(let i=0;i<41;i++){const y=Math.round(y0+(i-20)/20*1.6*pen)-c.y;if(y<0||y>=c.h)continue;let n=0;for(let q=0;q<c.w;q++)n+=c.m[y*c.w+q];Q[i]+=n*k}}
      const S=smooth(Q,2);let b=20,v=0;for(let i=0;i<41;i++)if(S[i]*(1-Math.abs(i-20)*.008)>v){v=S[i]*(1-Math.abs(i-20)*.008);b=i}l.knots.push(v?(b-20)/20*1.6*pen:null)}
    const known=l.knots.filter(v=>v!==null),mid=median(known);l.knots=l.knots.map(v=>v===null?mid:v);l.knots=l.knots.map((v,i)=>{const a=l.knots;return((a[i-1]??v)+2*v+(a[i+1]??v))/4})}
  const baseline=(l,x)=>{const t=Math.max(0,Math.min(l.knots.length-1.001,x/(8*pen))),i=t|0;return base(l,x)+l.knots[i]*(1-t+i)+l.knots[i+1]*(t-i)};
  // Letters and marks. A mark is small, and sits over or under a letter instead of on the line.
  const small=list.filter(c=>!bodies.includes(c));
  for(const c of small){const cx=c.x+c.w/2,cy=c.y+c.h/2;let best=null,bd=1e9,over=false;for(const b of bodies){if(!b.line)continue;const ov=Math.min(c.x+c.w,b.x+b.w)-Math.max(c.x,b.x),gx=Math.max(0,-ov),gy=Math.max(0,b.y-c.y-c.h,c.y-b.y-b.h),d=Math.hypot(gx*1.6,gy);if(d<bd){bd=d;best=b;over=ov>=.35*Math.min(c.w,b.w)}}
    if(!best){c.junk=true;continue}c.line=best.line;c.near=best;const y=baseline(best.line,cx),up=(y-c.y-c.h)/pen,rise=(y-c.y)/pen;c.far=bd/pen;
    const sits=Math.abs(up)<.9&&rise>1.7&&c.thick>.62*pen&&c.area>1.9*pen*pen;c.body=sits&&(!over||c.area>2.6*pen*pen)||(!over&&rise>1.4&&up<1&&c.thick>.7*pen&&c.area>2.6*pen*pen);
    if(!c.body&&bd>7*pen)c.junk=true;if(c.body)c.near=null}
  list=list.filter(c=>!c.junk&&c.line);const taken=new Set(list),rest=all.filter(c=>!taken.has(c));
  // The height of a tall letter, as a measure of the size of the hand.
  const tall=list.filter(c=>c.body!==false).map(c=>baseline(c.line,c.x+c.w/2)-c.y).filter(v=>v>4*pen).sort((a,b)=>a-b),alef=tall[Math.floor(tall.length*.7)]||8*pen;
  list.forEach((c,i)=>{c.id=i;c.body=c.body??true;c.base=baseline(c.line,c.x+c.w/2);c.row=lines.indexOf(c.line)});
  for(const c of list)if(c.near)c.near=c.near.id;
  for(const c of list)delete c.line;
  return{w,h,pen,slant,alef,lines:lines.map(l=>({at:l.at-off,knots:l.knots,n:l.n})),step:8*pen,parts:list,rest,ink};
}
const OFF=w=>Math.ceil(w*.06);
function profile(list,h,s,w){const off=OFF(w),P=new Float64Array(h+2*off);for(const c of list){const dy=Math.round(off-(c.x+c.w/2-w/2)*s);for(let y=0;y<c.h;y++){let n=0;const r=y*c.w;for(let x=0;x<c.w;x++)n+=c.m[r+x];P[c.y+y+dy]+=n}}return P}
function smooth(a,s){const r=Math.max(1,Math.round(s*2.5)),k=[];let t=0;for(let i=-r;i<=r;i++){const v=Math.exp(-i*i/(2*s*s));k.push(v);t+=v}return Float64Array.from(a,(_,i)=>{let v=0;for(let j=-r;j<=r;j++)v+=(a[i+j]||0)*k[j+r];return v/t})}
const baseAt=(p,row,x)=>{const l=p.lines[row],t=Math.max(0,Math.min(l.knots.length-1.001,x/p.step)),i=t|0;return l.at+(x-p.w/2)*p.slant+l.knots[i]*(1-t+i)+l.knots[i+1]*(t-i)};

// ───────── Where a joined word may be cut
/** Cuts of one piece, from right to left. Each is a short upright line through a thin join that parts the piece in two;
    `side` numbers every pixel by how many cuts lie to its right. */
function cuts(c,pen,base){
  const{w,h,m}=c,B=base-c.y,found=[];
  for(let x=Math.ceil(.45*pen);x<w-.45*pen;x++)for(let y=0;y<h;y++){if(!m[y*w+x])continue;let e=y;while(e<h&&m[e*w+x])e++;const t=e-y,mid=(y+e-1)/2;
    if(t<=1.5*pen&&mid>B-4.3*pen&&mid<B+1.8*pen){const s=part(c,x,y,e);if(s)found.push({x,y0:y,y1:e,t,mid,...s,cost:t/pen+.22*Math.abs(mid-B+.3*pen)/pen})}y=e}
  // Neighbouring columns of one join make a run; keep its best place, or several in a long join.
  const runs=[];for(const f of found){const r=runs.find(r=>{const l=r[r.length-1];return l.x===f.x-1&&f.y0<l.y1&&l.y0<f.y1});r?r.push(f):runs.push([f])}
  const keep=[];for(const r of runs){const left=r.slice();while(left.length){const low=Math.min(...left.map(f=>f.cost)),flat=left.filter(f=>f.cost<=low+.09),f=flat[flat.length>>1];keep.push(f);const far=left.filter(g=>Math.abs(g.x-f.x)>=2.4*pen);if(far.length===left.length)break;left.length=0;left.push(...far)}}
  keep.sort((a,b)=>a.cost-b.cost);const out=[];for(const f of keep)if(out.every(g=>Math.abs(g.x-f.x)>=.8*pen||g.y1<=f.y0||f.y1<=g.y0))out.push(f);
  out.sort((a,b)=>a.right-b.right);
  const side=new Uint8Array(w*h);for(const f of out)for(let i=0;i<w*h;i++)if(m[i]&&f.left[i])side[i]++;
  return{cuts:out.map(f=>({x:f.x,y0:f.y0,y1:f.y1,cost:f.cost})),side};
}
/** Parts a piece at one column. Null if both sides still hang together or one side is only a crumb. */
function part(c,x,y0,y1){const{w,h,m}=c,seen=new Uint8Array(w*h),st=[];let n=0;
  for(let y=Math.max(0,y0-1);y<=Math.min(h-1,y1);y++)if(m[y*w+x-1]){seen[y*w+x-1]=1;st.push(y*w+x-1)}
  while(st.length){const i=st.pop();n++;const X=i%w,Y=(i-X)/w;for(let q=-1;q<=1;q++)for(let p=-1;p<=1;p++){const a=X+p,b=Y+q;if(a<0||b<0||a>=w||b>=h)continue;const j=b*w+a;if(!m[j]||seen[j]||a===x&&b>=y0&&b<y1)continue;seen[j]=1;st.push(j)}}
  for(let y=Math.max(0,y0-1);y<=Math.min(h-1,y1);y++)if(x+1<w&&m[y*w+x+1]&&seen[y*w+x+1])return null;
  const right=c.area-n-(y1-y0),least=.55*(c.pen2||0);if(n<least||right<least)return null;
  // What follows a join reaches further left than what came before it. If not, this is the head of a letter, not a join.
  let l0=w,r0=w;for(let X=0;X<w&&(l0===w||r0===w);X++)for(let Y=0;Y<h;Y++){const i=Y*w+X;if(!m[i]||X===x&&Y>=y0&&Y<y1)continue;if(seen[i])l0=Math.min(l0,X);else r0=Math.min(r0,X)}
  if(r0<l0)return null;return{left:seen,right}}

// ───────── Shape of a letter, as numbers that can be compared
const GRID=4,TURN=8,SIDE=32,LONG=7;
/** Describes the pixels `on` of a piece: which way its edges run in each part of its box, then its width, top, bottom
    and ink, measured by the height of a tall letter. */
function shape(m,w,h,on,base,alef,pen){
  let x0=w,y0=h,x1=-1,y1=-1,n=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(m[i]&&on(i)){n++;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}}
  if(!n)return null;const bw=x1-x0+1,bh=y1-y0+1,r=Math.min(bw,bh)/Math.max(bw,bh),q=Math.sqrt(Math.sin(Math.PI/2*r)),W=(bw>=bh?1:q)*(SIDE-4),H=(bh>=bw?1:q)*(SIDE-4),ox=(SIDE-W)/2,oy=(SIDE-H)/2,g=new Float32Array(SIDE*SIDE);
  const sx=bw/W,sy=bh/H;for(let y=0;y<SIDE;y++)for(let x=0;x<SIDE;x++){let a=0;for(let j=0;j<3;j++)for(let i=0;i<3;i++){const X=Math.floor((x+(i+.5)/3-ox)*sx),Y=Math.floor((y+(j+.5)/3-oy)*sy);if(X>=0&&Y>=0&&X<bw&&Y<bh){const k=(Y+y0)*w+X+x0;if(m[k]&&on(k))a++}}g[y*SIDE+x]=a/9}
  const b=new Float32Array(SIDE*SIDE),at=(x,y)=>x<0||y<0||x>=SIDE||y>=SIDE?0:g[y*SIDE+x];for(let y=0;y<SIDE;y++)for(let x=0;x<SIDE;x++)b[y*SIDE+x]=(4*at(x,y)+2*(at(x-1,y)+at(x+1,y)+at(x,y-1)+at(x,y+1))+at(x-1,y-1)+at(x+1,y-1)+at(x-1,y+1)+at(x+1,y+1))/16;
  const v=new Float32Array(GRID*GRID*TURN+4),B=(x,y)=>x<0||y<0||x>=SIDE||y>=SIDE?0:b[y*SIDE+x];
  for(let y=0;y<SIDE;y++)for(let x=0;x<SIDE;x++){const dx=B(x+1,y)-B(x-1,y),dy=B(x,y+1)-B(x,y-1),s=Math.hypot(dx,dy);if(s<.02)continue;const t=(Math.atan2(dy,dx)/(2*Math.PI)+1)*TURN%TURN,t0=t|0,ft=t-t0,gx=(x+.5)/SIDE*GRID-.5,gy=(y+.5)/SIDE*GRID-.5,cx=Math.floor(gx),cy=Math.floor(gy);
    for(let j=0;j<2;j++)for(let i=0;i<2;i++){const X=cx+i,Y=cy+j;if(X<0||Y<0||X>=GRID||Y>=GRID)continue;const k=s*(i?gx-cx:1-gx+cx)*(j?gy-cy:1-gy+cy),o=(Y*GRID+X)*TURN;v[o+t0]+=k*(1-ft);v[o+(t0+1)%TURN]+=k*ft}}
  let l=0;const N=GRID*GRID*TURN;for(let i=0;i<N;i++){v[i]=Math.sqrt(v[i]);l+=v[i]*v[i]}l=Math.sqrt(l)||1;for(let i=0;i<N;i++)v[i]/=l;
  v[N]=bw/alef;v[N+1]=(base-y0)/alef;v[N+2]=(y1+1-base)/alef;v[N+3]=n/(pen*alef);return{v,box:[x0,y0,x1,y1],area:n};
}
/** How unlike two shapes are: 0 the same, about 1 different letters. */
function unlike(a,b){const N=GRID*GRID*TURN;let d=0;for(let i=0;i<N;i++)d+=a[i]*b[i];const g=(k,s)=>{const q=(a[N+k]-b[N+k])/s;return Math.min(q*q,9)};return 2-2*d+.045*g(0,.18)+.06*g(1,.13)+.06*g(2,.13)+.03*g(3,.4)}
/** All runs of neighbouring segments of a piece, with their shapes. */
function runs(c,P){if(c.runs)return c;c.pen2=P.pen**2;const q=cuts(c,P.pen,c.base);c.cuts=q.cuts;c.side=q.side;c.n=q.cuts.length+1;c.runs={};
  for(let i=0;i<c.n;i++)for(let j=i+1;j<=Math.min(c.n,i+LONG);j++){const r=shape(c.m,c.w,c.h,k=>c.side[k]>=i&&c.side[k]<j,c.base-c.y,P.alef,P.pen);if(r)c.runs[i+"-"+j]=r}return c}

/** All that is known about one run, for the recogniser: its shape, where it is cut, its form, and the dots around it. */
function traits(P,c,i,j){const r=c.runs[i+"-"+j],t=[...r.v],H=P.alef,q=(k)=>k?[(c.base-c.y-(k.y0+k.y1)/2)/H,(k.y1-k.y0)/P.pen/2,k.cost/2]:[0,0,0];t.push(...q(i&&c.cuts[i-1]),...q(j<c.n&&c.cuts[j-1]));
  t.push(i?0:1,j<c.n?0:1);const x0=c.x+r.box[0],x1=c.x+r.box[2]+1,near={a:0,b:0,c:0},wide={a:0,b:0,c:0};c.mine??=(P.dots||[]).filter(d=>d.row===c.row);for(const d of c.mine){const w=d.where;if(d.x>x0&&d.x<x1)near[w]+=d.n;if(d.x>x0-P.pen&&d.x<x1+P.pen)wide[w]+=d.n}
  for(const g of[near,wide])t.push(...["a","b","c"].map(w=>Math.min(4,g[w])/2),g.a===1?1:0,g.a===2?1:0,g.a===3?1:0,g.b===1?1:0,g.b===2?1:0);return t}

/** Points inside a piece that stand for its ink, listed by segment: one for every bit of ink the cuts leave, in page
    coordinates. They keep clear of the cuts, so none can end up on the wrong side of one. */
function seeds(c){if(c.seeds)return c.seeds;const{w,h,m}=c,L=c.body&&c.cuts||[],out=Array.from({length:c.body?c.n:1},()=>[]),left=m.slice(),d=depth(m,w,h),st=[];
  for(const q of L)for(let y=q.y0;y<q.y1;y++)left[y*w+q.x]=0;
  for(let s=0;s<w*h;s++){if(!left[s])continue;left[s]=0;st.push(s);let best=s,top=-1,n=0;while(st.length){const i=st.pop(),x=i%w,y=(i-x)/w;n++;let v=d[i];for(const q of L)v=Math.min(v,Math.hypot(x-q.x,Math.max(0,q.y0-y,y-q.y1+1))-.5);if(v>top){top=v;best=i}
      for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){const X=x+a,Y=y+b;if(X>=0&&Y>=0&&X<w&&Y<h&&left[Y*w+X]){left[Y*w+X]=0;st.push(Y*w+X)}}}
    const k=c.body?c.side[best]:0;(out[k]||out[out.length-1]).push([c.x+best%w+.5,c.y+(best/w|0)+.5])}
  return c.seeds=out}

// ───────── Marks and dots
const DOTS={1:{a:"dotabove-ar",b:"dotbelow-ar",c:"dotcenter-ar"},2:{a:"twodotshorizontalabove-ar",b:"twodotshorizontalbelow-ar",av:"twodotsverticalabove-ar",bv:"twodotsverticalbelow-ar"},3:{a:"threedotsupabove-ar",b:"threedotsupbelow-ar",ad:"threedotsdownabove-ar",bd:"threedotsdownbelow-ar"},4:{a:"fourdotsabove-ar",b:"fourdotsbelow-ar"}};
const NAMES={sukun:"sukun-ar",damma:"damma-ar",dammatan:"dammatan-ar",shadda:"shadda-ar",alefabove:"alefabove-ar",hamza:"hamzaabove-ar",madda:"maddaabove-ar",tah:"tahabove-ar"};
const ABOVE=new Set(Object.keys(NAMES).concat("kafmark","turned"));
/** Names the marks of a page. Dots that stand together count as one group. Fills P.marks with {name, ids, q} and P.dots. */
function readMarks(P,model){P.marks=[];P.dots=[];const pen=P.pen,dots=[];
  for(const c of P.parts){if(c.body)continue;const r=shape(c.m,c.w,c.h,()=>true,c.h,P.alef,pen);let a=9,kind="";for(const e of model){const d=unlike(e.v,r.v);if(d<a){a=d;kind=e.n}}
    const cx=c.x+c.w/2,cy=c.y+c.h/2,b=P.parts[c.near];let where="a";c.kind=a<.3?kind:"";
    // Above or below: judged by the ink of the letter in the same columns, else by the line.
    if(b){let hi=0,lo=0;for(let x=Math.max(b.x,Math.floor(c.x-pen*.3));x<Math.min(b.x+b.w,c.x+c.w+pen*.3);x++)for(let y=0;y<b.h;y++)if(b.m[y*b.w+x-b.x])b.y+y>cy?lo++:hi++;where=hi&&lo&&cy>b.y&&cy<b.y+b.h?"c":lo>=hi&&lo?"a":hi?"b":c.base-cy>1.2*pen?"a":"b"}
    // These are only ever written over a letter. Between two lines, they belong to the lower one.
    if(ABOVE.has(c.kind)&&where==="b"){let best=null,bd=7*pen;for(const q of P.parts){if(!q.body||q.y+q.h*.5<cy)continue;const gx=Math.max(0,q.x-cx,cx-q.x-q.w),d=Math.hypot(gx*1.6,Math.max(0,q.y-c.y-c.h));if(d<bd&&q.base-cy>1.2*pen){bd=d;best=q}}if(!best)continue;c.near=best.id;c.row=best.row;c.base=best.base;where="a"}
    c.where=where;if(!c.kind)continue;
    if(kind==="dot"||kind==="dots"){dots.push(c);continue}
    if(kind==="stroke"){const up=where==="c"?c.base-cy>1.2*pen:where==="a";P.marks.push({name:up?"fatha-ar":"kasra-ar",ids:[c.id],q:a});continue}
    if(NAMES[kind])P.marks.push({name:NAMES[kind],ids:[c.id],q:a})}
  const used=new Set;for(const c of dots){if(used.has(c))continue;const g=[c];used.add(c);for(let i=0;i<g.length;i++)for(const d of dots){if(used.has(d))continue;const gx=Math.max(0,d.x-g[i].x-g[i].w,g[i].x-d.x-d.w),gy=Math.max(0,d.y-g[i].y-g[i].h,g[i].y-d.y-d.h);if(Math.hypot(gx,gy)<.75*pen&&d.row===c.row&&(d.where==="b")===(c.where==="b")){g.push(d);used.add(d)}}
    const n=g.reduce((s,d)=>s+(d.kind==="dots"?2:1),0),x0=Math.min(...g.map(d=>d.x)),x1=Math.max(...g.map(d=>d.x+d.w)),y0=Math.min(...g.map(d=>d.y)),y1=Math.max(...g.map(d=>d.y+d.h)),w=g.some(d=>d.where==="b")?"b":g.some(d=>d.where==="c")?"c":"a";
    const T=DOTS[n];let name="";if(T){if(n===1)name=T[w];else{const v=w==="b"?"b":"a";if(n===2)name=T[(y1-y0)>1.25*(x1-x0)?v+"v":v];else if(n===3){const m=(y0+y1)/2,top=g.filter(d=>d.y+d.h/2<m).reduce((s,d)=>s+(d.kind==="dots"?2:1),0);name=T[top<=1?v:v+"d"]}else if(Math.max(x1-x0,y1-y0)<2.1*Math.min(x1-x0,y1-y0))name=T[v]}}
    const o={n,where:w,x:(x0+x1)/2,row:c.row,name,ids:g.map(d=>d.id)};P.dots.push(o);if(name)P.marks.push({name,ids:o.ids,q:(w==="c"&&n>1?.1:0)+(n===4||n===2&&/vertical/.test(name)?.22:0)})}
  return P}
// ───────── Reading: which glyph each run of segments is
/** The recogniser: how likely a run is each glyph, against it being none at all. */
function recogniser(net,parse,taught=[]){const{D,H,names,mu,sd,W:[A,a,B,b]}=net,C=names.length,form=names.map(n=>parse(n)?.form),letters=names.map(n=>parse(n)?.letters),own=taught.map(e=>({k:names.indexOf(e.n),v:e.v,form:parse(e.n)?.form})).filter(e=>e.k>0),x=new Float32Array(D),h=new Float32Array(H);
  /** Log of the odds of every glyph of that form. */
  function odds(t,f){for(let i=0;i<D;i++)x[i]=(t[i]-mu[i])/sd[i];h.set(a);for(let i=0;i<D;i++){const v=x[i];if(v)for(let j=0;j<H;j++)h[j]+=v*A[i*H+j]}const z=new Float64Array(b);for(let j=0;j<H;j++){const v=h[j];if(v>0)for(let k=0;k<C;k++)z[k]+=v*B[j*C+k]}const out=[];for(let k=1;k<C;k++)if(form[k]===f)out.push([k,z[k]-z[0]]);
    // What you corrected yourself counts more than what was learned before.
    for(const e of own)if(e.form===f){const d=unlike(e.v,t);if(d<.2){const o=out.find(o=>o[0]===e.k);if(o)o[1]=Math.max(o[1],9-45*d)}}
    return out.sort((p,q)=>q[1]-p[1])}
  /** Weighs all ways to divide a joined piece into glyphs. Gives every glyph with `p`, how sure it is: a glyph is only
      likely if the rest of the word also makes sense around it. */
  return function read(c,P){runs(c,P);const n=c.n,E=[];for(let i=0;i<n;i++)for(let j=i+1;j<=Math.min(n,i+LONG);j++){if(!c.runs[i+"-"+j])continue;const f=i?j<n?"medi":"fina":j<n?"init":"isol",o=odds(traits(P,c,i,j),f);c.best??={};c.best[i+"-"+j]=o[0]?.[1]??-9;for(const[k,v]of o.slice(0,6))if(v>o[0][1]-7)E.push({k,i,j,v:Math.min(v,12)});E.push({k:0,i,j,v:-7-1.5*(j-i)})}
    const add=(p,q)=>p<q?q+Math.log1p(Math.exp(p-q)):p+Math.log1p(Math.exp(q-p)),F0=Array(n+1).fill(-1e9),Z0=Array(n+1).fill(-1e9);F0[0]=0;Z0[n]=0;const S=E.slice().sort((p,q)=>p.i-q.i);for(const e of S)F0[e.j]=add(F0[e.j],F0[e.i]+e.v);for(const e of S.slice().sort((p,q)=>q.j-p.j))Z0[e.i]=add(Z0[e.i],Z0[e.j]+e.v);
    const got=new Map,put=(name,i,j,p)=>{const k=name+"/"+i+"/"+j,g=got.get(k);if(g)g.p+=p;else got.set(k,{name,i,j,p})};
    for(const e of E){if(!e.k)continue;const p=Math.exp(F0[e.i]+e.v+Z0[e.j]-F0[n]);if(p>.02)put(names[e.k],e.i,e.j,p)}
    // Two neighbours that are on the list as one glyph.
    for(const e of E){if(!e.k||letters[e.k].length!==1)continue;for(const g of E){if(g.i!==e.j||!g.k||letters[g.k].length!==1)continue;const p=Math.exp(F0[e.i]+e.v+g.v+Z0[g.j]-F0[n]);if(p<.02)continue;const l=letters[e.k][0];put((l==="qafDotless"?"fehDotless":l)+"_"+letters[g.k][0]+"-ar"+(e.i&&g.j<n?".medi":e.i?".fina":g.j<n?".init":""),e.i,g.j,p)}}
    return[...got.values()]}}

/** Everything on a page that is one of the wanted glyphs: {name, s: score (0 is best), id, i, j} for letters, {name, s, ids}
    for marks and signs. The score is mostly how sure the reading is, then how much the shape is like the usual one. */
function find(P,model,marks,wanted,parse,net){
  const want=new Set(wanted),signs=model.filter(e=>!parse(e.n)),usual=new Map,got=[];for(const e of model)if(!e.t){let a=usual.get(e.n);if(!a)usual.set(e.n,a=[]);a.push(e.v)}
  const read=P.read||(P.read=recogniser(net,parse,model.filter(e=>e.t)));if(!P.marks)readMarks(P,marks);
  const odd=(name,v)=>{const a=(usual.get(name)||[]).map(u=>unlike(u,v)).sort((x,y)=>x-y).slice(0,3);return a.length?Math.min(1,a.reduce((x,y)=>x+y)/a.length):.4};
  for(const c of P.parts){if(!c.body)continue;for(const e of read(c,P))if(want.has(e.name)&&e.p>.5)got.push({name:e.name,s:(1-e.p)*.8+.25*odd(e.name,c.runs[e.i+"-"+e.j].v),id:c.id,i:e.i,j:e.j});
    if(want.has("kashida-ar"))for(let i=1;i+1<c.n;i++){const r=c.runs[i+"-"+(i+1)];if(!r||c.best[i+"-"+(i+1)]>-1)continue;const bw=r.box[2]-r.box[0]+1,bh=r.box[3]-r.box[1]+1;if(bw>2.2*P.pen&&bh<1.7*P.pen)got.push({name:"kashida-ar",s:.12*bh/bw*2,id:c.id,i,j:i+1})}}
  for(const m of P.marks)if(want.has(m.name))got.push({name:m.name,s:Math.max(0,m.q),ids:m.ids});
  if(signs.length)for(const c of P.parts){c.whole??=shape(c.m,c.w,c.h,()=>true,c.h,P.alef,P.pen);for(const e of signs)if(want.has(e.n)){const d=unlike(e.v,c.whole.v);if(d<.16)got.push({name:e.n,s:d,ids:[c.id]})}}
  return got}
/** Everything on a page that looks like one given shape. */
function alike(P,v,sign,form,limit){const got=[];for(const c of P.parts){
    if(sign){c.whole??=shape(c.m,c.w,c.h,()=>true,c.h,P.alef,P.pen);got.push({s:unlike(v,c.whole.v),ids:[c.id]});continue}
    if(!c.body)continue;runs(c,P);for(const k in c.runs){const[i,j]=k.split("-").map(Number),f=i?j<c.n?"medi":"fina":j<c.n?"init":"isol";if(form&&f!==form)continue;got.push({s:unlike(v,c.runs[k].v),id:c.id,i,j})}}
  return got.sort((a,b)=>a.s-b.s).slice(0,limit)}

return{seeds,find,traits,recogniser,alike,readMarks,shape,unlike,runs,LONG,inkOf,pieces,depth,strokeOf,page,baseAt,cuts,part,median,smooth};
}
if(typeof module!=="undefined")module.exports=finderLib;
