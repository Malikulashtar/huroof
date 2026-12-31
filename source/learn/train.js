const FL=require('../finder.js'),F=FL(),N=require('../names.js'),fs=require('fs'),S=process.env.WORK+'/';
const T=JSON.parse(fs.readFileSync('text.json')),idx=JSON.parse(fs.readFileSync(S+'raw/index.json'));
const known=new Set(['04_basic_shapes','05_ligature_bases'].flatMap(f=>N.readList(fs.readFileSync(require('path').join(__dirname,'../lists')+'/'+f+'.txt','utf8'))).map(x=>x.name));
// letter → [joined class, final/isolated class, dots]
const M={};const add=(s,a,b,d)=>{for(const ch of s)M[ch]=[a,b||a,d||'']};
add('ب','behDotless','','b1');add('ت','behDotless','','a2');add('ث','behDotless','','a3');add('ن','behDotless','noonghunna','a1');add('ي','behDotless','alefMaksura','b2');add('ىئ','behDotless','alefMaksura','');add('ج','hah','','b1');add('ح','hah');add('خ','hah','','a1');add('س','seen');add('ش','seen','','a3');add('ص','sad');add('ض','sad','','a1');add('ط','tah');add('ظ','tah','','a1');add('ع','ain');add('غ','ain','','a1');add('ف','fehDotless','','a1');add('ق','qafDotless','','a2');add('ك','kaf');add('ل','lam');add('م','meem');add('ه','heh');add('ة','heh','','a2');add('اأإآ','alef');add('د','dal');add('ذ','dal','','a1');add('ر','reh');add('ز','reh','','a1');add('وؤ','waw');add('ء','hamza');
const NJ='اأإآدذرزوؤء';
function groups(line){return line.split(' ').flatMap(w=>{const o=[[]];for(const ch of w){if(ch==='ء'&&o[o.length-1].length)o.push([]);o[o.length-1].push(ch);if(NJ.includes(ch))o.push([])}return o.filter(g=>g.length)}).map(g=>g.map((ch,i)=>{const r=i>0,l=i<g.length-1,form=r&&l?'medi':r?'fina':l?'init':'isol',m=M[ch];return{ch,c:l?m[0]:m[1],form,dots:m[2]}}))}
const nm=(l,form)=>l.join('_')+'-ar'+(form==='isol'?'':'.'+form);
const span=(g,a,b)=>{const r=g[a].form==='medi'||g[a].form==='fina',l=g[b].form==='medi'||g[b].form==='init',f=r&&l?'medi':r?'fina':l?'init':'isol';let L=g.slice(a,b+1).map(x=>x.c);if(b>a&&L[0]==='qafDotless')L[0]='fehDotless';return nm(L,f)};
let bank={};// name → [{v, page}]
for(const g of JSON.parse(fs.readFileSync('fontshapes.json'))){const w=1100,h=620,a=new Uint8Array(w*h);let i=0,v=0;for(const n of g.rle){if(v)a.fill(255,i,i+n);i+=n;v^=1}const q=F.pieces(a,w,h).sort((x,y)=>y.area-x.area)[0];if(!q)continue;g.c=q;(global.fg??=[]).push(g)}
const alefH={},penH={};for(const g of fg)if(g.n==='alef-ar'){alefH[g.f]=360-g.c.y;penH[g.f]=F.strokeOf(g.c)[1]}
for(const g of fg){const r=F.shape(g.c.m,g.c.w,g.c.h,()=>true,360-g.c.y,alefH[g.f],penH[g.f]*1.15);(bank[g.n]??=[]).push({v:r.v,page:'font:'+g.f})}
const fontBank=bank;fs.writeFileSync('fontbank.json',JSON.stringify(Object.fromEntries(Object.entries(bank).map(([n,a])=>[n,a.map(e=>Array.from(e.v))]))));fs.writeFileSync('known.txt',[...known].join('\n'));
const cost=(name,r,page,own)=>{const b=bank[name];if(!b||!b.length)return 1.1;let a=9,c=9;for(const e of b){if(e.own===own&&own)continue;if(own===undefined&&e.page===page)continue;const d=F.unlike(e.v,r.v);if(d<a){c=a;a=d}else if(d<c)c=d}return Math.min(1.1,c<9?(a*2+c)/3:a)};
/** Letters of a group onto the segments of a piece. */
function fit(g,c,page,key){const n=g.length;if(n===3&&g.map(x=>x.c).join()==='lam,lam,heh'){const r=c.runs['0-'+Math.min(c.n,F.LONG)];if(r&&c.n<=F.LONG){const q=cost('lam_lam_heh-ar',r,page,key+':0-'+c.n);return{d:q,out:[{name:'lam_lam_heh-ar',s:0,e:c.n,q,k:3,at:0}]}}}const m=c.n,D=[...Array(n+1)].map(()=>Array(m+1).fill(null));D[0][0]={d:0,from:null};
 for(let a=0;a<n;a++)for(let s=0;s<m;s++){const h=D[a][s];if(!h)continue;for(let k=1;k<=3&&a+k<=n;k++){const name=span(g,a,a+k-1);if(k===3&&name!=='lam_lam_heh-ar')continue;const ok=known.has(name);const cutsLamAlef=(i,j)=>i>=0&&j<n&&g[i].c==='lam'&&g[j].c==='alef';if(cutsLamAlef(a-1,a)||cutsLamAlef(a+k-1,a+k))continue;for(let e=s+1;e<=Math.min(m,s+F.LONG);e++){const r=c.runs[s+'-'+e];if(!r)continue;const q=ok?cost(name,r,page,key+':'+s+'-'+e):1.1;const d=h.d+(k===1?q:(k===3?2.2*q:q*2+.28)+(ok?0:.3));const o=D[a+k][e];if(!o||d<o.d)D[a+k][e]={d,from:h,name,s,e,q,k,at:a}}}}
 let z=D[n][m];if(!z)return null;const out=[];const d=z.d;while(z.from){out.unshift(z);z=z.from}return{d,out}}
function alignLine(G,C,page){// pieces right to left
 const n=G.length,m=C.length,D=[...Array(n+1)].map(()=>Array(m+1).fill(null));D[0][0]={d:0};const put=(i,j,o)=>{if(!D[i][j]||o.d<D[i][j].d)D[i][j]=o};
 for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){const h=D[i][j];if(!h)continue;if(i<n)put(i+1,j,{d:h.d+1.0*G[i].length,from:h});if(j<m)put(i,j+1,{d:h.d+1.0+.25*C[j].n,from:h});
  if(j<m)for(let k=1;k<=3&&i+k<=n;k++){const g=G.slice(i,i+k).flat();if(g.length>C[j].n*2+1)break;const f=fit(g,C[j],page,page+'/'+C[j].id);if(f)put(i+k,j+1,{d:h.d+f.d+(k-1)*.5,from:h,f,c:C[j],g})}}
 let z=D[n][m];const o=[];const d=z.d;while(z.from){if(z.f)o.unshift(z);z=z.from}return{d,o}}

const W=require('worker_threads');
if(!W.isMainThread){const pages={};
 for(const[k,w,h]of W.workerData){pages[k]=require('v8').deserialize(fs.readFileSync('pc/'+k))}
 W.parentPort.on('message',m=>{if(m.bank)bank=m.bank;const result=[];let D=0,L=0;for(const k in pages){const P=pages[k];T[k].forEach((line,r)=>{const G=groups(line),C=P.parts.filter(c=>c.body&&c.row===r).sort((a,b)=>(b.x+b.w)-(a.x+a.w));const q=alignLine(G,C,k);D+=q.d;L+=G.flat().length;for(const z of q.o)for(const u of z.f.out)result.push({page:k,id:z.c.id,s:u.s,e:u.e,name:u.name,q:u.q,k:u.k,v:P.parts[z.c.id].runs[u.s+'-'+u.e].v,ch:z.g.slice(u.at,u.at+u.k).map(x=>x.ch).join(''),dots:z.g.slice(u.at,u.at+u.k).map(x=>x.dots)})})}
  W.parentPort.postMessage({result,D,L})})}
else(async()=>{const list=idx.filter(a=>T[a[0]]),ws=[0,1,2,3].map(i=>new W.Worker(__filename,{workerData:list.filter((_,j)=>j%4===i)}));
 const ask=(w,m)=>new Promise((r,x)=>{w.once('message',r);w.once('error',x);w.postMessage(m)});let result;
 for(let round=0;round<5;round++){const rs=await Promise.all(ws.map(w=>ask(w,{bank})));result=rs.flatMap(r=>r.result);const D=rs.reduce((s,r)=>s+r.D,0),L=rs.reduce((s,r)=>s+r.L,0);
  bank={};const lim=round<2?.75:.4,all={};for(const u of result)if(known.has(u.name)&&u.q<lim)(all[u.name]??=[]).push({v:u.v,page:u.page,own:u.page+'/'+u.id+':'+u.s+'-'+u.e});
  for(const n in all){const a=all[n],st=Math.max(1,a.length/36);bank[n]=[];for(let i=0;i<a.length;i+=st)bank[n].push(a[i|0])}
  for(const n of known)if(!(bank[n]?.length>=3))(bank[n]??=[]).push(...(fontBank[n]||[]));
  console.log('round',round,'cost/letter',(D/L).toFixed(3),'letters',L,'placed',result.reduce((s,u)=>s+u.k,0),'mean q',(result.reduce((s,u)=>s+u.q,0)/result.length).toFixed(3))}
 fs.writeFileSync('labels.json',JSON.stringify(result.map(u=>({...u,v:Array.from(u.v,x=>+x.toFixed(4))}))));
 const cnt={};for(const u of result)(cnt[u.name]??=[]).push(u.q);console.log(Object.entries(cnt).sort((a,b)=>b[1].length-a[1].length).map(([n,a])=>n+' '+a.length+'@'+F.median(a).toFixed(2)).join(', '));process.exit()})();
