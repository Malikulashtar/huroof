"use strict";
/* From a picked glyph to its outline. A pick is {p: page, cuts: [[x0,y0,x1,y1]], seeds: [[x,y]], base, erase: [[x,y,r]]}, all in
   page pixels: the cuts part the ink, and the parts that hold a seed are the glyph. */
function glyphLib(){
const PAD=8;
const toSegment=(x,y,k)=>{const dx=k[2]-k[0],dy=k[3]-k[1],l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((x-k[0])*dx+(y-k[1])*dy)/l)):0;return Math.hypot(x-k[0]-t*dx,y-k[1]-t*dy)};

/** Parts the ink inside a rectangle. `lab` numbers the parts, -1 is ink under a cut, 0 is paper. */
function regions(P,rect,cuts,erase=[]){
  const[X,Y,w,h]=rect,lab=new Int32Array(w*h);
  for(const c of P.parts){const x0=Math.max(X,c.x),x1=Math.min(X+w,c.x+c.w),y0=Math.max(Y,c.y),y1=Math.min(Y+h,c.y+c.h);for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)if(c.m[(y-c.y)*c.w+x-c.x])lab[(y-Y)*w+x-X]=-2}
  for(const[ex,ey,r]of erase)for(let y=Math.max(0,Math.floor(ey-r-Y));y<Math.min(h,ey+r-Y+1);y++)for(let x=Math.max(0,Math.floor(ex-r-X));x<Math.min(w,ex+r-X+1);x++)if(Math.hypot(x+X+.5-ex,y+Y+.5-ey)<=r)lab[y*w+x]=0;
  for(const k of cuts){const x0=Math.max(0,Math.floor(Math.min(k[0],k[2])-X-1)),x1=Math.min(w-1,Math.ceil(Math.max(k[0],k[2])-X+1)),y0=Math.max(0,Math.floor(Math.min(k[1],k[3])-Y-1)),y1=Math.min(h-1,Math.ceil(Math.max(k[1],k[3])-Y+1));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)if(lab[y*w+x]&&toSegment(x+X+.5,y+Y+.5,k)<=(k[0]===k[2]?.6:.8))lab[y*w+x]=-1}
  let n=0;const st=[];for(let i=0;i<w*h;i++){if(lab[i]!==-2)continue;lab[i]=++n;st.push(i);while(st.length){const j=st.pop(),x=j%w,y=(j-x)/w;for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){const p=x+a,q=y+b;if(p<0||q<0||p>=w||q>=h)continue;const m=q*w+p;if(lab[m]===-2){lab[m]=n;st.push(m)}}}}
  return{lab,n,X,Y,w,h}}
/** The number of the part under or next to a point. */
function regionAt(R,x,y,reach=2){let best=0,bd=reach+1;for(let j=-reach;j<=reach;j++)for(let i=-reach;i<=reach;i++){const a=Math.floor(x)-R.X+i,b=Math.floor(y)-R.Y+j;if(a<0||b<0||a>=R.w||b>=R.h)continue;const l=R.lab[b*R.w+a],d=Math.hypot(i,j);if(l>0&&d<bd){bd=d;best=l}}return best}
const partsAt=(P,seeds)=>P.parts.filter(c=>seeds.some(([x,y])=>{const a=Math.floor(x)-c.x,b=Math.floor(y)-c.y;if(a<-2||b<-2||a>=c.w+2||b>=c.h+2)return false;for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++)if(a+i>=0&&b+j>=0&&a+i<c.w&&b+j<c.h&&c.m[(b+j)*c.w+a+i])return true;return false}));
/** The pixels of a pick, as a mask over a rectangle, with the box around them. Null if nothing is left. */
function cutout(P,g){
  const ps=partsAt(P,g.seeds);if(!ps.length)return null;const m=Math.ceil(1.6*P.pen)+PAD;
  const X=Math.max(0,Math.min(...ps.map(c=>c.x))-m),Y=Math.max(0,Math.min(...ps.map(c=>c.y))-m),w=Math.min(P.w,Math.max(...ps.map(c=>c.x+c.w))+m)-X,h=Math.min(P.h,Math.max(...ps.map(c=>c.y+c.h))+m)-Y;
  const R=regions(P,[X,Y,w,h],g.cuts,g.erase),keep=new Set(g.seeds.map(s=>regionAt(R,s[0],s[1])).filter(Boolean)),on=new Uint8Array(w*h);if(!keep.size)return null;
  for(let i=0;i<w*h;i++)if(keep.has(R.lab[i]))on[i]=1;
  // Ink under a cut belongs to the glyph when both sides of the cut do.
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){if(R.lab[y*w+x]!==-1)continue;let k=0,o=0;for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){const a=x+i,b=y+j;if(a<0||b<0||a>=w||b>=h)continue;const l=R.lab[b*w+a];if(l>0)keep.has(l)?k++:o++}if(k&&!o)on[y*w+x]=1}
  let x0=w,y0=h,x1=-1,y1=-1,area=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(on[y*w+x]){area++;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
  // Cuts with the glyph on one side only are the ones that show.
  const live=g.cuts.filter(c=>{let k=0,o=0;const dx=c[2]-c[0],dy=c[3]-c[1],l=Math.hypot(dx,dy)||1,nx=-dy/l,ny=dx/l;for(let t=0;t<=1.0001;t+=.1)for(const s of[-2.2,2.2]){const a=Math.floor(c[0]+dx*t+nx*s)-X,b=Math.floor(c[1]+dy*t+ny*s)-Y;if(a<0||b<0||a>=w||b>=h||!R.lab[b*w+a])continue;on[b*w+a]?k+=s>0?1:-1:o++}c.side=Math.sign(k);return k&&o});
  return{X,Y,w,h,on,lab:R.lab,box:[X+x0,Y+y0,X+x1+1,Y+y1+1],area,live}}

/** The picture the engine gets: the glyph alone on white, with a stub of the neighbour's stroke past each cut, so the join
    keeps its true width up to the cut. */
function picture(P,ink,C,stubs=true){
  const m=PAD+2,r=stubs?1.3*P.pen:0,x0=Math.max(0,Math.floor(C.box[0]-r-m-C.X)),y0=Math.max(0,Math.floor(C.box[1]-r-m-C.Y)),x1=Math.min(C.w,Math.ceil(C.box[2]+r+m-C.X)),y1=Math.min(C.h,Math.ceil(C.box[3]+r+m-C.Y)),w=x1-x0,h=y1-y0;
  const cls=new Uint8Array(C.w*C.h);for(let i=0;i<cls.length;i++)cls[i]=C.on[i]?1:C.lab[i]?2:0;
  if(stubs)for(const k of C.live){const st=[];for(let y=0;y<C.h;y++)for(let x=0;x<C.w;x++)if(cls[y*C.w+x]===2&&toSegment(x+C.X+.5,y+C.Y+.5,k)<1.6)st.push(y*C.w+x);for(const i of st)cls[i]=1;
    while(st.length){const i=st.pop(),x=i%C.w,y=(i-x)/C.w;for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){const p=x+a,q=y+b;if(p<0||q<0||p>=C.w||q>=C.h)continue;const j=q*C.w+p;if(cls[j]===2&&toSegment(p+C.X+.5,q+C.Y+.5,k)<r){cls[j]=1;st.push(j)}}}}
  // The soft edge of the ink goes with the ink it touches.
  let near=cls;for(let pass=0;pass<3;pass++){const o=near.slice();for(let y=1;y<C.h-1;y++)for(let x=1;x<C.w-1;x++){const i=y*C.w+x;if(near[i])continue;const a=near[i-1],b=near[i+1],c=near[i-C.w],d=near[i+C.w];if(a===2||b===2||c===2||d===2)o[i]=2;else if(a||b||c||d)o[i]=1}near=o}
  const px=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y+y0)*C.w+x+x0,v=near[i]===1?255-ink[(y+y0+C.Y)*P.w+x+x0+C.X]:255,o=(y*w+x)*4;px[o]=px[o+1]=px[o+2]=v;px[o+3]=255}
  return{px,w,h,X:C.X+x0,Y:C.Y+y0}}

// ───────── Outlines. A node is [x, y, inX, inY, outX, outY]
const seg=(n,i)=>{const a=n[i],b=n[(i+1)%n.length];return[a[0],a[1],a[4],a[5],b[2],b[3],b[0],b[1]]};
const pt=(s,t)=>{const u=1-t,a=u*u*u,b=3*u*u*t,c=3*u*t*t,d=t*t*t;return[a*s[0]+b*s[2]+c*s[4]+d*s[6],a*s[1]+b*s[3]+c*s[5]+d*s[7]]};
function divide(n,i,t){const s=seg(n,i);if(Math.abs(s[0]-s[2])+Math.abs(s[1]-s[3])+Math.abs(s[4]-s[6])+Math.abs(s[5]-s[7])<1e-6){const q=pt(s,t),o=n.map(a=>a.slice());o.splice(i+1,0,[...q,...q,...q]);return o}const L=(a,b)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],p=[0,2,4,6].map(k=>[s[k],s[k+1]]),a=L(p[0],p[1]),b=L(p[1],p[2]),c=L(p[2],p[3]),d=L(a,b),e=L(b,c),m=L(d,e),j=(i+1)%n.length,o=n.map(q=>q.slice());o[i][4]=a[0];o[i][5]=a[1];o[j][2]=c[0];o[j][3]=c[1];o.splice(i+1,0,[...m,...d,...e]);return o}
/** Cuts outlines straight along one cut and keeps the glyph's side. Null if the cut does not cross one stroke cleanly. */
function trim(paths,k){
  const dx=k[2]-k[0],dy=k[3]-k[1],l=Math.hypot(dx,dy)||1,ux=dx/l,uy=dy/l,off=p=>(p[0]-k[0])*-uy+(p[1]-k[1])*ux,along=p=>(p[0]-k[0])*ux+(p[1]-k[1])*uy;let hits=[];
  paths.forEach((n,pi)=>{for(let i=0;i<n.length;i++){const s=seg(n,i);let t0=0,v0=off(pt(s,0));for(let q=1;q<=24;q++){const t1=q/24,v1=off(pt(s,t1));if((v0<0)!==(v1<0)){let a=t0,b=t1,va=v0;for(let z=0;z<40;z++){const m=(a+b)/2,v=off(pt(s,m));if((v<0)===(va<0)){a=m;va=v}else b=m}const t=(a+b)/2,u=along(pt(s,t));hits.push({pi,i,t,u})}t0=t1;v0=v1}}});
  // The edges of the stroke are the crossings nearest the middle of the cut, on either side. Next to a notch there can be more.
  const lo=hits.filter(h=>h.u<=l/2).sort((a,b)=>b.u-a.u)[0],hi=hits.filter(h=>h.u>l/2).sort((a,b)=>a.u-b.u)[0];if(!lo||!hi||lo.u<-11||hi.u>l+11||lo.pi!==hi.pi)return null;hits=[lo,hi].sort((a,b)=>a.i-b.i||a.t-b.t);const pi=hits[0].pi;let n=paths[pi],[a,b]=hits;
  if(a.i===b.i&&a.t>b.t)[a,b]=[b,a];n=divide(n,b.i,b.t);n=divide(n,a.i,a.i===b.i?a.t/b.t:a.t);const ia=a.i+1,ib=b.i+2,one=n.slice(ia,ib+1),two=[...n.slice(ib),...n.slice(0,ia+1)];
  const pick=[one,two].find(o=>{const p=pt(seg(o,0),.25),v=off(p);return Math.sign(v)===k.side});if(!pick)return null;const o=pick.map(q=>q.slice()),f=o[0],e=o[o.length-1];f[2]=f[0];f[3]=f[1];e[4]=e[0];e[5]=e[1];
  return paths.map((q,i)=>i===pi?o:q)}
/** The engine's answer, moved to the page, cut at the joins, without anything that is not part of the glyph. */
function outline(out,pic,C,stubs=true){
  let paths=[],i=19;for(let k=0;k<out[18];k++){let np=out[i+2];i+=3;while(np--){let n=out[i+1];i+=2;const a=[];while(n--){const q=out.subarray?out.subarray(i,i+9):out.slice(i,i+9);a.push([q[0]+pic.X,q[1]+pic.Y,q[2]+pic.X,q[3]+pic.Y,q[4]+pic.X,q[5]+pic.Y]);i+=9}if(a.length>1)paths.push(a)}}
  if(stubs)for(const k of C.live){paths=trim(paths,k);if(!paths)return null}
  const inside=p=>{for(let j=-3;j<=3;j++)for(let q=-3;q<=3;q++){const a=Math.floor(p[0])-C.X+q,b=Math.floor(p[1])-C.Y+j;if(a>=0&&b>=0&&a<C.w&&b<C.h&&C.on[b*C.w+a])return true}return false};
  paths=paths.filter(n=>{let k=0,t=0;for(let i=0;i<n.length;i++)for(const u of[.02,.5]){t++;if(inside(pt(seg(n,i),u)))k++}return k>t*.6});
  return paths.length?paths:null}
function bounds(paths){let a=1e9,b=1e9,c=-1e9,d=-1e9;for(const n of paths)for(let i=0;i<n.length;i++){const s=seg(n,i);for(let k=0;k<=12;k++){const[x,y]=pt(s,k/12);a=Math.min(a,x);b=Math.min(b,y);c=Math.max(c,x);d=Math.max(d,y)}}return[a,b,c,d]}
/** Path data, with every point moved by `f`. */
function pathData(paths,f,digits=2){const r=v=>+v.toFixed(digits),z=(x,y)=>{const p=f(x,y);return r(p[0])+" "+r(p[1])};const near=(a,b,c,d)=>Math.abs(a-c)+Math.abs(b-d)<1e-6;
  return paths.map(n=>{let s="M"+z(n[0][0],n[0][1]);for(let i=0;i<n.length;i++){const q=seg(n,i),line=near(q[0],q[1],q[2],q[3])&&near(q[4],q[5],q[6],q[7]);if(line){if(i<n.length-1)s+="L"+z(q[6],q[7])}else s+="C"+z(q[2],q[3])+" "+z(q[4],q[5])+" "+z(q[6],q[7])}return s+"Z"}).join("")}
/** Where a page point lands in the 1000 × 1000 box: same scale and baseline for every glyph, centred from side to side. */
const placed=(box,base,unit,fit)=>{const k=fit.scale*unit,cx=(box[0]+box[2])/2;return(x,y)=>[(x-cx)*k+500,(y-base)*k+fit.line]};
return{regions,regionAt,cutout,picture,outline,trim,bounds,pathData,placed,toSegment};
}
if(typeof module!=="undefined")module.exports=glyphLib;
