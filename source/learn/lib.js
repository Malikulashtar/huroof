const fs=require('fs'),v8=require('v8'),SRC=require('path').join(__dirname,'..')+'/',F=require(SRC+'finder.js')(),N=require(SRC+'names.js');
const L=SRC+'lists/',want=fs.readdirSync(L).sort().flatMap(f=>N.readList(fs.readFileSync(L+f,'utf8')).map(x=>x.name)),wanted=new Set(want);
const labels=JSON.parse(fs.readFileSync('labels.json')).filter(u=>u.q<.75),marks=JSON.parse(fs.readFileSync('markmodel.json'));
const formOf=(i,j,n)=>i?j<n?'medi':'fina':j<n?'init':'isol',nm=(l,f)=>l.join('_')+'-ar'+(f==='isol'?'':'.'+f);
const page=k=>{const P=v8.deserialize(fs.readFileSync('pc/'+k));for(const c of P.parts)if(c.body){c.pen2=P.pen**2}F.readMarks(P,marks);return P};
/** What is really there: letters, and pairs of neighbours that are on the list as ligatures. */
function truth(k,P){const by=new Map;for(const u of labels)if(u.page===k){if(!by.has(u.id))by.set(u.id,[]);by.get(u.id).push({name:u.name,i:u.s,j:u.e,id:u.id})}
  const out=[];for(const[id,a]of by){a.sort((x,y)=>x.i-y.i);const n=P.parts[id].n;out.push(...a);for(let q=0;q+1<a.length;q++){const x=a[q],y=a[q+1],l=N.lettersOf(x.name)?.letters.concat(N.lettersOf(y.name)?.letters||[]);if(x.j!==y.i||l?.length!==2)continue;if(l[0]==='qafDotless')l[0]='fehDotless';const name=nm(l,formOf(x.i,y.j,n));if(wanted.has(name))out.push({name,i:x.i,j:y.j,id,pair:true})}}return out}
const sizes=c=>c.sizes||(c.sizes=(()=>{const a=Array(c.n).fill(0);for(let i=0;i<c.m.length;i++)if(c.m[i])a[Math.min(c.n-1,c.side[i])]++;const p=[0];for(const v of a)p.push(p[p.length-1]+v);return p})());
const over=(c,a,b)=>{const p=sizes(c),i=Math.max(a.i,b.i),j=Math.min(a.j,b.j);if(j<=i)return 0;const n=p[j]-p[i];return n/(p[a.j]-p[a.i]+p[b.j]-p[b.i]-n)};
/** Scores what the app would show for a set of pages: first `k` picks of every wanted letter glyph. */
function judge(found,truths,pages,show=5,limit=.45){let shown=0,right=0,have=0,got=0,first=0,firstOk=0;const bad={},miss=[];const by={};for(const g of found)if(g.id!=null&&g.s<limit&&N.lettersOf(g.name)&&g.name!=='kashida-ar')(by[g.name]??=[]).push(g);const T={};for(const k in truths)for(const t of truths[k])(T[t.name]??=[]).push({...t,k});
  for(const name of new Set([...Object.keys(by),...Object.keys(T)])){if(!wanted.has(name))continue;const a=(by[name]||[]).sort((x,y)=>x.s-y.s).slice(0,show);let r=0;a.forEach((g,q)=>{const ok=(T[name]||[]).some(t=>t.k===g.k&&t.id===g.id&&over(pages[g.k].parts[g.id],t,g)>.6);shown++;if(q===0){first++;if(ok)firstOk++}if(ok){right++;r++}else{(bad[name]??=[]).push({g,t:truths[g.k].filter(t=>t.id===g.id&&!t.pair&&over(pages[g.k].parts[g.id],t,g)>.3).map(t=>t.name).join('+')})}});if(T[name]){have++;if(r)got++;else miss.push(name+'×'+T[name].length)}}
  return{shown,right,first,firstOk,have,got,bad,miss}}
const all=fs.readdirSync('pc'),pdfs=[...new Set(all.map(k=>k.slice(0,4)))];
module.exports={F,N,fs,want,wanted,labels,marks,formOf,nm,page,truth,over,sizes,judge,pdfs,all};
