// ───────── What the app knows: the glyph lists, and shapes learned from handwriting
const KNOWN=JSON.parse($("lists").textContent).map(l=>({title:l.title,items:readList(l.text)})),ALL=KNOWN.flatMap(l=>l.items.map(i=>i.name)),LOOK="hf-look",TAUGHT="tg-taught";
const F=finderLib(),G=glyphLib(),wait=ms=>new Promise(r=>setTimeout(r,ms)),say=t=>$("say").textContent=t,plural=(n,a,b=a+"s")=>`${n} ${n===1?a:b}`;
const remember=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}},recall=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
function unpack(p){const u=b64(p.data),d=new DataView(u.buffer),out=[],size=2+128+8;for(let o=0;o<u.length;o+=size){const v=new Float32Array(132);for(let i=0;i<128;i++)v[i]=u[o+2+i]/400;for(let i=0;i<4;i++)v[128+i]=d.getInt16(o+130+i*2,true)/2000;out.push({n:p.names[u[o]],f:u[o+1],v})}return out}

/** The recogniser's numbers, as they are kept in hand.json. */
function unpackNet(q){return{...q,W:q.W.map(({k,v})=>{const u=b64(v),i=new Int16Array(u.buffer,u.byteOffset,u.length>>1);return Float32Array.from(i,x=>x*k)})}}
/** Goes up when the finder gets better. Batches read by an older one are read again. */
const READS=2;

// ───────── Finding, in threads of its own
function finderHost(post){const F=finderLib(),pages=new Map;let model,marks,want,net;
  const lines=c=>c.cuts?c.cuts.map(k=>[c.x+k.x+.5,c.y+k.y0-.5,c.x+k.x+.5,c.y+k.y1+.5]):[];
  /** A finding as a pick the page can use on its own. */
  const pick=(P,key,g)=>{let seeds,box,cuts=[],base;if(g.ids){const a=g.ids.map(i=>P.parts[i]);seeds=a.map(c=>F.seeds(c)[0][0]);box=[Math.min(...a.map(c=>c.x)),Math.min(...a.map(c=>c.y)),Math.max(...a.map(c=>c.x+c.w)),Math.max(...a.map(c=>c.y+c.h))];base=a[0].base}
    else{const c=P.parts[g.id],b=c.runs[g.i+"-"+g.j].box;seeds=F.seeds(c).slice(g.i,g.j).flat();box=[c.x+b[0],c.y+b[1],c.x+b[2]+1,c.y+b[3]+1];cuts=lines(c);base=c.base}return{p:key,s:Math.max(0,g.s),seeds,box,cuts,base}};
  return m=>{try{
    if(m.init){({model,marks,want,net}=m.init);return}
    if(m.grey){const P=F.page(new Uint8Array(m.grey),m.w,m.h),ink=P.ink;delete P.ink;if(m.quiet){pages.set(m.page,P);post({page:m.page});return}const got=F.find(P,model,marks,want,lettersOf,net).filter(g=>g.s<.45).map(g=>({name:g.name,...pick(P,m.page,g)}));pages.set(m.page,P);
      const thin=c=>({x:c.x,y:c.y,w:c.w,h:c.h,m:c.m,area:c.area,body:!!c.body,base:c.base??c.y+c.h,cuts:lines(c),deep:F.seeds(c).flat()});
      post({page:m.page,ink,got,P:{w:P.w,h:P.h,pen:P.pen,alef:P.alef,parts:[...P.parts,...P.rest].map(thin)}},[ink.buffer]);return}
    if(m.like){const got=[];for(const[key,P]of pages)for(const g of F.alike(P,m.like,m.sign,m.form,m.limit))got.push(pick(P,key,g));post({job:m.job,got})}
  }catch(e){post({page:m.page,job:m.job,error:String(e.message||e)})}}}
/** Starts finders side by side. Falls back to the page's own thread where threads are not allowed. */
function finders(n,init){const list=[];for(let i=0;i<n;i++){const w={busy:null,get:null};const took=m=>{const g=w.get;w.get=null;g?.(m)};
    try{const code=`const LETTER=${JSON.stringify(LETTER)};${lettersOf};${finderLib};${finderHost};const h=finderHost((m,x)=>self.postMessage(m,x));self.onmessage=e=>h(e.data)`;const t=new Worker(URL.createObjectURL(new Blob([code],{type:"text/javascript"})));t.onmessage=e=>took(e.data);t.onerror=e=>{e.preventDefault?.();took({error:e.message||"The finder stopped."})};w.send=(m,x)=>t.postMessage(m,x);w.kill=()=>t.terminate()}
    catch{if(list.length)break;const h=finderHost(took);w.send=m=>setTimeout(()=>h(m),20);w.kill=()=>{}}
    w.ask=(m,x)=>new Promise(r=>{w.get=r;w.send(m,x)});w.send({init});list.push(w)}return list}

// ───────── State
/** S is the open batch: its files, their pages, what was found and what you chose. `files` are the ones picked on the start screen. */
let S=null,n=recall("tg-n",5),files=[],now=ALL[0],filter="all",look=recall(LOOK,"close"),pool=[],crew=[],finding=false;
const fresh=()=>({files:[],title:null,path:null,dirty:false,rev:0,reads:READS,pages:[],by:{},chosen:{},own:{},gone:{},shown:{},fit:recall("tg-fit",null)||{scale:3,line:600},locked:!!recall("tg-fit",null)});
const keyOf=g=>g.p+":"+g.seeds.map(s=>s.map(Math.round).join()).sort().join(";")+(g.erase?.length?"e"+g.erase.length:"")+(g.hand||"");
const page=k=>S.pages.find(p=>p.key===k),unitOf=g=>72/page(g.p).dpi;
const picksOf=name=>{const seen=new Set,out=[];for(const g of[...(S.own[name]||[]),...(S.chosen[name]||[]),...(S.by[name]||[])]){const k=keyOf(g);if(seen.has(k)||S.gone[name]?.includes(k))continue;seen.add(k);out.push(g)}return out};
const howMany=name=>Math.max(S.shown[name]||n,(S.own[name]||[]).length+n*0,(S.chosen[name]||[]).length);
/** The picks on show, in a steady order: choosing one does not move it. */
function visible(name){const all=[...(S.own[name]||[]),...(S.by[name]||[])],seen=new Set,out=[];for(const g of all){const k=keyOf(g);if(seen.has(k)||S.gone[name]?.includes(k))continue;seen.add(k);out.push(g)}const cut=out.slice(0,howMany(name));for(const g of S.chosen[name]||[]){const k=keyOf(g);if(!cut.some(x=>keyOf(x)===k))cut.push(out.find(x=>keyOf(x)===k)||g)}return{list:cut,total:out.length}}
const isChosen=(name,g)=>(S.chosen[name]||[]).some(x=>keyOf(x)===keyOf(g));

// ───────── Pages: kept packed, a few unpacked at a time
const open=new Map;
async function pack(ink){const u=ink.slice();for(let i=0;i<u.length;i++)if(u[i]<24)u[i]=0;return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer())}
async function inkOf(key){let q=open.get(key);if(q){open.delete(key);open.set(key,q);return q}q=gunzip(page(key).ink).then(b=>new Uint8Array(b));open.set(key,q);while(open.size>6)open.delete(open.keys().next().value);return q}
let pdfReady=null;
async function pdfOf(u){pdfReady??=(async()=>{const code=await gunzip(b64($("pdfw").textContent));pdfjsLib.GlobalWorkerOptions.workerSrc=URL.createObjectURL(new Blob([code],{type:"text/javascript"}))})();await pdfReady;return pdfjsLib.getDocument({data:u}).promise}
const blank=(w,h)=>{const c=mk("canvas",{width:w,height:h}),x=c.getContext("2d",{willReadFrequently:true});x.fillStyle="#fff";x.fillRect(0,0,w,h);return[c,x]};
function greyOf(x,w,h){const d=x.getImageData(0,0,w,h).data,g=new Uint8Array(w*h);for(let i=0;i<g.length;i++)g[i]=(d[i*4]*77+d[i*4+1]*150+d[i*4+2]*29)>>8;return g}
/** Every page of the files, read at the resolution of the scan inside. */
async function*readPages(list,fails){for(const f of list){const of=f.id;try{
    const u=new Uint8Array(await f.blob.arrayBuffer()),short=f.name.replace(/\.[^.]+$/,"");
    if(String.fromCharCode(...u.subarray(0,1024)).includes("%PDF-")){const d=await pdfOf(u);for(let i=0;i<d.numPages;i++){try{const p=await d.getPage(i+1),v=p.getViewport({scale:1}),o=await p.getOperatorList();let dpi=0;o.fnArray.forEach((q,j)=>{if(q===pdfjsLib.OPS.paintImageXObject){const[,w,h]=o.argsArray[j],a=w/v.width*72,b=h/v.height*72;if(Math.abs(a-b)<.03*Math.max(a,b)||Math.abs(a-h/v.width*72)<.03*a)dpi=Math.max(dpi,a)}});
        dpi=dpi?Math.max(200,dpi):300;dpi=Math.min(dpi,5200/Math.max(v.width,v.height)*72);const s=p.getViewport({scale:dpi/72}),w=Math.round(s.width),h=Math.round(s.height),[c,x]=blank(w,h);await p.render({canvasContext:x,viewport:s}).promise;const grey=greyOf(x,w,h);c.width=c.height=0;p.cleanup();yield{key:`f${of}p${i}`,of,file:short,label:d.numPages>1?`${short}, page ${i+1}`:short,no:i+1,total:d.numPages,w,h,dpi,grey}}catch(e){fails.push(`${f.name}, page ${i+1}`)}}d.destroy();continue}
    const b=await createImageBitmap(f.blob),s=Math.min(1,5200/Math.max(b.width,b.height)),w=Math.round(b.width*s),h=Math.round(b.height*s),[c,x]=blank(w,h);x.drawImage(b,0,0,w,h);yield{key:`f${of}p0`,of,file:short,label:short,no:1,total:1,w,h,dpi:300*s,grey:greyOf(x,w,h)}
  }catch(e){fails.push(f.name)}}}

// ───────── The run: read, find, refine
const model=()=>{const h=JSON.parse($("hand").textContent);return{model:[...unpack(h.letters),...recall(TAUGHT,[]).map(t=>({n:t.n,t:1,v:Float32Array.from(t.v)}))],marks:unpack(h.marks),net:unpackNet(h.net),want:ALL}};
const crews=()=>Math.max(1,Math.min(4,(navigator.hardwareConcurrency||4)-1)),numbered=(list,from=0)=>list.map((f,i)=>({id:from+i,name:f.name,blob:f.blob}));
/** Reads files page by page and looks for glyphs. With `quiet` the finders only take the pages in. The open batch is not touched. */
async function read(list,crew,quiet){const fails=[],pend=new Set,idle=crew.slice(),by={};let pages=[],done=0;
  for await(const p of readPages(list,fails)){if(!idle.length)await Promise.race(pend);const w=idle.pop(),{grey}=p;delete p.grey;pages.push(p);say(quiet?`Getting the pages ready: ${p.label}…`:`Looking for glyphs: ${p.label}…`);
    const t=w.ask({page:p.key,grey:grey.buffer,w:p.w,h:p.h,quiet},[grey.buffer]).then(async m=>{if(m.error){fails.push(p.label);pages=pages.filter(q=>q!==p)}else if(!quiet){p.P=m.P;p.ink=await pack(m.ink);p.warm=true;for(const g of m.got){const a=by[g.name]??=[];delete g.name;a.push(g)}}idle.push(w);pend.delete(t);if(!quiet)say(`${plural(++done,"page")} read…`)});pend.add(t)}
  await Promise.all(pend);const at=new Map(list.map((f,i)=>[f.id,i]));pages.sort((a,b)=>at.get(a.of)-at.get(b.of)||a.no-b.no);return{pages,by,fails}}
const rank=by=>{for(const k in by){by[k].sort((a,b)=>a.s-b.s);if(by[k].length>120)by[k].length=120}},found=()=>ALL.filter(a=>picksOf(a).length).length,lost=f=>f.length?` Could not read: ${f.join(", ")}.`:"";
/** Makes a batch the open one. */
function adopt(b,c){for(const w of crew)w.kill();crew=c;open.clear();queue.length=0;S=b;pageAt=0}
async function present(t){$("start").hidden=true;$("batch").hidden=$("save").hidden=$("top").hidden=false;files=[];tellFiles();say(t);await hire();show(now);titled()}
/** A new batch from the picked files. `saved` holds the choices of a batch kept by version 1.0, which has to be read again. */
async function run(saved){if(finding||!files.length||!saved&&!await settle())return;finding=true;tellFiles();const c=finders(crews(),model()),list=numbered(files),r=await read(list,c);finding=false;
  if(!r.pages.length){for(const w of c)w.kill();tellFiles();say("None of the files could be read. Use PDF, PNG or JPEG.");return}
  adopt({...fresh(),...(saved||{}),files:list,pages:r.pages,by:r.by},c);rank(S.by);for(const k of["chosen","own"])for(const name in S[k])S[k][name]=S[k][name].filter(g=>page(g.p));
  if(!S.locked)fitAll();now=ALL.find(a=>picksOf(a).length)||ALL[0];await present(`${plural(S.pages.length,"page")} read. ${found()} of the ${ALL.length} glyphs on your list were found.`+lost(r.fails));keepAll()}
/** More pages for the open batch. What you chose so far stays. */
async function addPages(list){if(!S)return;if(finding){say("Wait until the pages are read.");return}
  const nu=numbered(usable(list).filter(f=>!S.files.some(x=>x.name===f.name&&x.blob.size===f.blob.size)),1+Math.max(-1,...S.files.map(f=>f.id)));if(!nu.length){say("Nothing to add. Those files are in this batch already, or are not PDF, PNG or JPEG.");return}
  finding=true;titled();if(!crew.length)crew=finders(crews(),model());const had=found(),r=await read(nu,crew);finding=false;if(!r.pages.length){say("None of the files could be read. Use PDF, PNG or JPEG.");titled();return}
  S.files.push(...nu.filter(f=>r.pages.some(p=>p.of===f.id)));S.pages.push(...r.pages);for(const k in r.by)(S.by[k]??=[]).push(...r.by[k]);rank(S.by);if(!S.locked)fitAll();touch();show(now);say(`${plural(r.pages.length,"page")} added. ${found()-had?plural(found()-had,"more glyph")+" found, and more":"More"} variations to choose from.`+lost(r.fails));keepAll()}
/** Reads the pages of the open batch again and replaces what was found. What you chose stays. */
async function findAgain(why){if(!S||finding)return;finding=true;titled();const b=S,c=finders(crews(),model()),r=await read(b.files,c);finding=false;if(S!==b){for(const w of c)w.kill();return}
  const by=Object.fromEntries(Object.entries(r.by).map(([k,a])=>[k,a.filter(g=>page(g.p))]));for(const w of crew)w.kill();crew=c;for(const p of S.pages)p.warm=true;rank(by);S.by=by;S.reads=READS;if(!S.locked)fitAll();touch();show(now);say(`${why||""}${found()} of the ${ALL.length} glyphs were found. What you had chosen is unchanged.`+lost(r.fails));keepAll()}
/** A batch that was opened shows at once, but the finders have not seen its pages yet. */
async function warm(){const cold=S.files.filter(f=>S.pages.some(p=>p.of===f.id&&!p.warm));if(!cold.length)return;if(!crew.length)crew=finders(crews(),model());await read(cold,crew,true);for(const p of S.pages)p.warm=true}

// Outlines come from the engine Huroof shares with Tarteesh, with the settings of a new document there. What is on show goes first.
const TARTEESH=JSON.parse($("tarteesh").textContent),SETTINGS=Float64Array.from(Object.values(TARTEESH.settings)),SCAN={polarity:1,even:false,denoise:0,threshold:.5,noise:0,region:null};
async function hire(){if(pool.length)return;await wasmReady;const k=Math.max(1,Math.min(3,(navigator.hardwareConcurrency||4)-1));for(let i=0;i<k;i++){const w={job:0,done:null};const start=()=>{w.eng=engine(m=>{if(m.ready||m.edges)return;const d=w.done;w.done=null;if(m.fatal||m.error){w.eng.kill();start()}d?.(m)})};start();pool.push(w)}}
const queue=[];
/** Asks for the outline of a pick. Resolves when it has one, or when it cannot be made. */
function refine(g,first){if(g.o||g.bad)return Promise.resolve(g);if(g.task){if(first&&g.wait){queue.splice(queue.indexOf(g),1);queue.unshift(g)}return g.task}g.wait=true;g.task=new Promise(r=>g.end=r);first?queue.unshift(g):queue.push(g);pump();return g.task}
function pump(){for(const w of pool){if(w.on||!queue.length)continue;const g=queue.shift();g.wait=false;w.on=true;trace(w,g).catch(()=>{g.bad=true}).then(()=>{w.on=false;g.task=null;g.end?.(g);g.end=null;pump()})}}
async function trace(w,g){const P=page(g.p).P,C=G.cutout(P,g);if(!C){g.bad=true;return}const ink=await inkOf(g.p);
  for(const stubs of C.live.length?[true,false]:[false]){const pic=G.picture(P,ink,C,stubs);const out=await new Promise(r=>{const id=++w.job;w.done=m=>r(m.out||null);w.eng.send({id,rgba:pic.px.buffer,w:pic.w,h:pic.h},[pic.px.buffer]);w.eng.send({id,scan:SCAN,args:SETTINGS.slice(),nb:0,nk:0,no:-1})});
    const o=out&&G.outline(out,pic,C,stubs);if(o){g.o=o;g.b=G.bounds(o);g.soft=!stubs&&C.live.length>0;return}}g.bad=true}

// ───────── Same scale and baseline for all
/** The largest scale at which every given glyph fits the box, and the baseline that centres them. */
function fitFor(list){let up=0,down=0,wide=0;for(const g of list){const u=unitOf(g),b=g.b||g.box;up=Math.max(up,(g.base-b[1])*u);down=Math.max(down,(b[3]-g.base)*u);wide=Math.max(wide,(b[2]-b[0])*u)}const scale=Math.min(940/Math.max(up+down,1),940/Math.max(wide,1));return{scale:+scale.toFixed(3),line:Math.round(500+(up-down)*scale/2)}}
/** Fits everything on the list that was found, chosen or not, so glyphs exported later still match the first ones. */
function fitAll(){const list=ALL.flatMap(a=>S.chosen[a]?.length?S.chosen[a]:picksOf(a).slice(0,1).filter(g=>g.s<.2));if(list.length)S.fit=fitFor(list)}
const fits=g=>{const u=unitOf(g)*S.fit.scale,b=g.b||g.box;return(b[2]-b[0])*u<=1000.5&&S.fit.line-(g.base-b[1])*u>=-.5&&S.fit.line+(b[3]-g.base)*u<=1000.5};
const boxed=(g,digits)=>G.pathData(g.o,G.placed(g.b,g.base,unitOf(g),S.fit),digits);
const svgFile=(name,g)=>`<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 1000 1000">\n  <title>${name}</title>\n  <path id="${name}" fill="#000000" fill-rule="evenodd" d="${boxed(g)}"/>\n</svg>\n`;
function picture(g,close,line=true){let vb="0 0 1000 1000";if(close){const f=G.placed(g.b,g.base,unitOf(g),S.fit),a=f(g.b[0],g.b[1]),b=f(g.b[2],g.b[3]),s=Math.max(b[0]-a[0],b[1]-a[1])*1.28;vb=[(a[0]+b[0]-s)/2,(a[1]+b[1]-s)/2,s,s].map(v=>v.toFixed(1)).join(" ")}
  return`<svg viewBox="${vb}" aria-hidden="true">${line?`<path d="M-3000 ${S.fit.line}H4000" stroke="#5fb3a3" stroke-width="1" vector-effect="non-scaling-stroke"/>`:""}<path fill="#111" fill-rule="evenodd" d="${boxed(g,1)}"/></svg>`}

// ───────── The list of glyphs
const press=(el,v)=>{for(const b of el.children)b.setAttribute("aria-pressed",b.value===v)};
const choice=(el,list,get)=>{el.replaceChildren(...list.map(([v,t,h])=>mk("button",{value:v,title:h||"",onclick:()=>{press(el,v);get(v)}},t)))};
const cells=new Map;
function buildList(){$("list").replaceChildren(...KNOWN.map(l=>{const c=mk("div",{className:"cells"});l.count=mk("small");const s=mk("section",{},c);l.el=s;l.tab=mk("button",{onclick:()=>{show(l.items.find(i=>!cells.get(i.name).hidden)?.name||l.items[0].name)}},l.title,l.count);l.tab.setAttribute("role","tab");for(const{name}of l.items){const b=mk("button",{className:"cell",title:name,onclick:()=>show(name)});b.setAttribute("aria-label",name);cells.set(name,b);c.append(b)}return s}),mk("p",{id:"nil",textContent:"No glyphs of this kind here.",hidden:true}));$("tabs").replaceChildren(...KNOWN.map(l=>l.tab))}
function paintCell(name){const b=cells.get(name),c=S?.chosen[name]?.[0],any=S&&(picksOf(name).length>0);b.classList.toggle("done",!!c);b.classList.toggle("none",!any);b.setAttribute("aria-current",name===now);
  if(c?.o)b.innerHTML=picture(c,true,false);else{b.replaceChildren(mk("span",{className:"ar",textContent:textOf(name)}));if(c)refine(c).then(()=>c.o&&paintCell(name))}
  b.hidden=S&&(filter==="todo"&&(!!c||!any)||filter==="done"&&!c||filter==="none"&&any)}
function paintList(){for(const a of ALL)paintCell(a);for(const l of KNOWN){const d=l.items.filter(i=>S.chosen[i.name]?.length).length;l.count.textContent=`${d} of ${l.items.length}`;const here=l.items.some(i=>i.name===now);l.el.hidden=!here;l.tab.setAttribute("aria-selected",here);if(here)$("nil").hidden=!l.items.every(i=>cells.get(i.name).hidden)}
  const d=ALL.filter(a=>S.chosen[a]?.length).length;$("count").textContent=`${d} of ${ALL.length} chosen`;$("export").disabled=!d}

// ───────── One glyph and its variations
function show(name){now=name;const l=KNOWN.find(l=>l.items.some(i=>i.name===name));$("gchar").textContent=textOf(name);$("gname").textContent=name;paintList();cells.get(name).scrollIntoView({block:"nearest"});tiles();
  const{list,total}=visible(name);$("ginfo").textContent=total?`${l.title}. ${total<n?`Only ${total} found, you asked for ${n}.`:`Choose the best of ${list.length}.`}`:`${l.title}. Not found.`;
  // Then the first few of every other glyph, so they are ready when you get there.
  queue.sort((a,b)=>(b.hot||0)-(a.hot||0));ahead()}
let looking=0;async function ahead(){const me=++looking;const i=ALL.indexOf(now);for(const a of[...ALL.slice(i+1),...ALL.slice(0,i)]){for(const g of visible(a).list){if(me!==looking)return;if(!g.o&&!g.bad)await refine(g)}}}
function tiles(){const name=now,{list,total}=visible(name);
  $("tiles").replaceChildren(...list.map((g,i)=>{const pic=mk("button",{className:"pic",title:"Choose this one. Hold Shift to keep several.",onclick:e=>choose(name,g,e.shiftKey||e.metaKey||e.ctrlKey)}),t=mk("div",{className:"tile"+(isChosen(name,g)?" on":"")},pic,mk("div",{className:"foot"},mk("small",{textContent:page(g.p).total>1?"Page "+page(g.p).no:page(g.p).file,title:page(g.p).label}),mk("button",{className:"plain",textContent:"Edit",title:"Move the cuts, add or take away ink",onclick:()=>edit(name,g)}),mk("button",{className:"plain",textContent:"Similar",title:"Find more that look like this one",onclick:()=>similar(name,g)}),mk("button",{className:"plain",textContent:"✕",title:"Not this glyph. Take it away and show the next one.",onclick:()=>away(name,g)})));
    pic.setAttribute("aria-label",`Variation ${i+1} of ${name}`);pic.setAttribute("aria-pressed",isChosen(name,g));
    pic.onmouseenter=pic.onfocus=()=>hero(g);pic.onmouseleave=pic.onblur=()=>hero();
    const paint=()=>{pic.innerHTML=(g.o?picture(g,look==="close"):"")+`<span class="num">${i+1}</span><span class="tick">Chosen</span>`+(g.bad?`<span class="wait">This one could not be drawn. Try Edit.</span>`:g.o?"":`<span class="wait">Refining…</span>`)+(g.s>.2?`<span class="un" title="The app is not sure this is the right glyph">Unsure</span>`:"")};paint();if(!g.o&&!g.bad)refine(g,true).then(()=>{if(now===name){paint();hero()}});return t}));hero();
  if(!list.length)$("tiles").append(mk("div",{className:"none-yet"},mk("h2",{textContent:"This glyph was not found on your pages"}),mk("p",{textContent:lettersOf(name)?"If you can see it, click it on the page and the app cuts it out.":"The app does not search for this kind by itself yet. Click one on a page, and it finds others like it."}),mk("button",{className:"main",textContent:"Add from a page…",onclick:()=>browse()})));
  $("more").hidden=total<=list.length;$("more").textContent=`Show ${Math.min(n,total-list.length)} more`}
/** The large picture: the glyph in its box, as it will be exported. Shows the one under the pointer, else your choice, else the first. */
function hero(g){const c=S.chosen[now]?.[0],q=g||c||visible(now).list[0];if(q?.o)$("hero").innerHTML=picture(q,false)+`<small>${g&&!isChosen(now,g)||!c?"Preview":"Your choice"}</small>`;else $("hero").replaceChildren(mk("span",{className:"ar",textContent:textOf(now)}))}
function choose(name,g,several){const a=S.chosen[name]||[],on=isChosen(name,g);S.chosen[name]=several?on?a.filter(x=>keyOf(x)!==keyOf(g)):[...a,g]:on&&a.length===1?[]:[g];if(!S.locked&&S.chosen[name].some(x=>!fits(x)))fitAll();changed()}
function away(name,g){(S.gone[name]??=[]).push(keyOf(g));S.chosen[name]=(S.chosen[name]||[]).filter(x=>keyOf(x)!==keyOf(g));changed()}
async function similar(name,g){if(finding){say("Wait until the pages are read.");return}const v=vector(name,g);if(!v)return;finding=true;titled();let ready;try{await warm();ready=true}finally{finding=false;if(!ready)titled()}say("Looking for more like this one…");const q=lettersOf(name);const all=(await Promise.all(crew.map(w=>w.ask({like:v,sign:!q||name==="kashida-ar"&&!g.cuts.length,form:q?.form,limit:40,job:1})))).flatMap(m=>m.got||[]).sort((a,b)=>a.s-b.s).filter(x=>x.s<.3);
  const seen=new Set(all.map(keyOf)),k=keyOf(g);S.by[name]=[g,...all.filter(x=>keyOf(x)!==k),...(S.by[name]||[]).filter(x=>!seen.has(keyOf(x))&&keyOf(x)!==k)].slice(0,160);say(all.length>1?`Sorted by likeness to the one from ${page(g.p).label}.`:"Nothing else looks like this one.");changed()}
/** The shape of a pick in the finder's own terms. Marks and signs are measured from their own foot. */
function vector(name,g){const P=page(g.p).P,C=G.cutout(P,g);if(!C)return null;return F.shape(C.on,C.w,C.h,()=>true,lettersOf(name)?g.base-C.Y:C.box[3]-C.Y,P.alef,P.pen)?.v}
function touch(){S.dirty=true;S.dropped=false;S.rev++;titled()}
function changed(){touch();show(now);keep()}
const step=d=>{const v=ALL.filter(a=>!cells.get(a).hidden||a===now),i=v.indexOf(now);show(v[(i+d+v.length)%v.length])};
$("prev").onclick=()=>step(-1);$("next").onclick=()=>step(1);$("more").onclick=()=>{S.shown[now]=visible(now).list.length+n;show(now)};$("add").onclick=()=>browse();
$("fill").onclick=()=>{let k=0;for(const a of ALL)if(!S.chosen[a]?.length){const g=visible(a).list.find(g=>g.s<=.2&&!g.bad);if(g){S.chosen[a]=[g];k++}}if(!S.locked)fitAll();changed();say(k?`Took the first variation for ${plural(k,"glyph")}. Look through them, and change any you like.`:"Nothing left to fill. The rest were not found, or are unsure.")};
addEventListener("keydown",e=>{if(!S||!$("start").hidden||document.querySelector("dialog[open]")||e.target.matches?.("input,select")||e.metaKey||e.ctrlKey||e.altKey)return;if(e.key==="ArrowRight"||e.key==="ArrowLeft"){e.preventDefault();step(e.key==="ArrowRight"?1:-1)}else if(/^[1-9]$/.test(e.key)){const g=visible(now).list[e.key-1];if(g)choose(now,g,e.shiftKey)}});

// ───────── Adding one by hand
let pageAt=0;
async function browse(){$("ps").replaceChildren(...S.pages.map((p,i)=>mk("option",{value:i,textContent:p.label})));$("pt").textContent=now;$("pg").showModal();drawPage()}
function drawPage(){pageAt=(pageAt+S.pages.length)%S.pages.length;$("ps").value=pageAt;const{P}=S.pages[pageAt],k=.6,c=$("pcv");c.width=P.w*k;c.height=P.h*k;const x=c.getContext("2d"),im=x.createImageData(c.width,c.height),d=im.data;d.fill(255);for(const q of P.parts)for(let y=0;y<q.h;y++)for(let i=0;i<q.w;i++)if(q.m[y*q.w+i]){const o=(((y+q.y)*k|0)*c.width+((i+q.x)*k|0))*4;d[o]=d[o+1]=d[o+2]=20}x.putImageData(im,0,0)}
$("pp").onclick=()=>{pageAt--;drawPage()};$("pn").onclick=()=>{pageAt++;drawPage()};$("ps").onchange=e=>{pageAt=+e.target.value;drawPage()};$("px").onclick=()=>$("pg").close();
$("pcv").onclick=e=>{const p=S.pages[pageAt],r=e.target.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*p.P.w,y=(e.clientY-r.top)/r.height*p.P.h;let best=null,bd=14;for(const c of p.P.parts){if(x<c.x-14||y<c.y-14||x>c.x+c.w+14||y>c.y+c.h+14)continue;for(let b=0;b<c.h;b+=2)for(let a=0;a<c.w;a+=2)if(c.m[b*c.w+a]){const d=Math.hypot(a+c.x-x,b+c.y-y);if(d<bd){bd=d;best=c}}}if(!best)return;$("pg").close();
  edit(now,{p:p.key,s:0,seeds:best.deep.map(s=>s.slice()),cuts:best.cuts.map(c=>c.slice()),base:Math.abs(best.y+best.h-best.base)>7*p.P.pen?best.y+best.h:best.base,box:[best.x,best.y,best.x+best.w,best.y+best.h]},true)};

// ───────── Changing a cut
let E=null;const ecv=$("ecv"),HELP={pick:"Black ink is the glyph. Click a grey piece to add it, or a black one to take it away. Drag a red cut or its ends to move it, double-click it to remove it. Drag the green line to set the baseline.",cut:"Drag a line across a stroke to cut it there.",erase:"Paint over ink that does not belong."};
choice($("tseg"),[["pick","Choose ink"],["cut","Cut"],["erase","Erase"]],v=>{E.tool=v;$("eh").textContent=HELP[v]});
function edit(name,g,added){E={name,from:g,added,tool:"pick",past:[],g:{p:g.p,s:0,base:g.base,seeds:g.seeds.map(s=>s.slice()),cuts:g.cuts.map(c=>c.slice()),erase:(g.erase||[]).map(c=>c.slice())}};press($("tseg"),"pick");$("eh").textContent=HELP.pick;$("et").textContent=name;$("eprev").innerHTML="";
  const P=page(g.p).P,b=g.box||G.cutout(P,g).box,m=3.2*P.pen;E.rect=[Math.max(0,Math.floor(b[0]-m)),Math.max(0,Math.floor(b[1]-m))];E.rect.push(Math.min(P.w,Math.ceil(b[2]+m))-E.rect[0],Math.min(P.h,Math.ceil(b[3]+m))-E.rect[1]);$("ed").showModal();redo()}
const past=()=>{E.past.push(JSON.stringify(E.g));if(E.past.length>60)E.past.shift()};
function redo(){const P=page(E.g.p).P;E.R=G.regions(P,E.rect,E.g.cuts,E.g.erase);E.keep=new Set(E.g.seeds.map(s=>G.regionAt(E.R,s[0],s[1])).filter(Boolean));drawEdit();clearTimeout(E.t);E.t=setTimeout(preview,220);$("eu").disabled=!E.past.length}
async function preview(){const me=E,g=JSON.parse(JSON.stringify(E.g));E.last=g;await refine(g,true);if(E!==me||me.last!==g)return;$("eprev").innerHTML=g.o?picture(g,false):"";$("es").disabled=!g.o}
function drawEdit(){const r=ecv.getBoundingClientRect(),q=devicePixelRatio||1;ecv.width=r.width*q;ecv.height=r.height*q;const[X,Y,w,h]=E.rect,k=Math.min(ecv.width/w,ecv.height/h),ox=(ecv.width-w*k)/2,oy=(ecv.height-h*k)/2;E.view={k:k/q,ox:ox/q,oy:oy/q};
  const[c,x]=blank(w,h),im=x.getImageData(0,0,w,h),d=im.data;for(let i=0;i<w*h;i++){const l=E.R.lab[i];if(!l)continue;const v=E.keep.has(l)?[17,17,17]:l<0?[120,120,120]:[205,203,198];d.set(v,i*4)}x.putImageData(im,0,0);
  const v=ecv.getContext("2d");v.fillStyle="#fff";v.fillRect(0,0,ecv.width,ecv.height);v.imageSmoothingEnabled=k<3;v.drawImage(c,ox,oy,w*k,h*k);const S2=(a,b)=>[(a-X)*k+ox,(b-Y)*k+oy];
  v.strokeStyle="#0d8a75";v.lineWidth=1.5*q;const y=S2(0,E.g.base)[1];v.beginPath();v.moveTo(0,y);v.lineTo(ecv.width,y);v.stroke();v.fillStyle="#0d8a75";v.fillRect(0,y-7*q,16*q,14*q);
  for(const c of[...E.g.cuts,...(E.draw?[E.draw]:[])]){const a=S2(c[0],c[1]),b=S2(c[2],c[3]);v.strokeStyle=v.fillStyle="#e0402a";v.lineWidth=2*q;v.beginPath();v.moveTo(...a);v.lineTo(...b);v.stroke();for(const p of[a,b]){v.beginPath();v.arc(...p,4*q,0,7);v.fill()}}}
const at=e=>{const r=ecv.getBoundingClientRect(),v=E.view;return[(e.clientX-r.left-v.ox)/v.k+E.rect[0],(e.clientY-r.top-v.oy)/v.k+E.rect[1]]};
function nearCut(x,y){const t=9/E.view.k;for(const c of E.g.cuts)for(const i of[0,2])if(Math.hypot(c[i]-x,c[i+1]-y)<t)return{c,i};for(const c of E.g.cuts)if(G.toSegment(x,y,c)<t*.7)return{c,i:-1};return null}
ecv.onpointerdown=e=>{const[x,y]=at(e);try{ecv.setPointerCapture(e.pointerId)}catch{}
  if(E.tool==="cut"){E.draw=[x,y,x,y];return}
  if(E.tool==="erase"){past();E.rub=true;E.g.erase.push([x,y,7/E.view.k]);redo();return}
  const h=nearCut(x,y);if(h){E.drag={...h,x,y,moved:false,was:h.c.slice()};return}
  if(Math.abs(y-E.g.base)<7/E.view.k&&!G.regionAt(E.R,x,y,1)){past();E.line=true;return}
  const l=G.regionAt(E.R,x,y,Math.max(2,Math.round(5/E.view.k)));if(!l)return;past();if(E.keep.has(l))E.g.seeds=E.g.seeds.filter(s=>G.regionAt(E.R,s[0],s[1])!==l);else{
    // The seed goes to the middle of the piece, so it stays inside when a cut nearby moves.
    const{w,lab}=E.R,m=new Uint8Array(lab.length);for(let i=0;i<m.length;i++)m[i]=lab[i]===l?1:0;const d=F.depth(m,w,E.R.h);let b=0;for(let i=0;i<d.length;i++)if(d[i]>d[b])b=i;E.g.seeds.push([b%w+E.rect[0]+.5,(b/w|0)+E.rect[1]+.5])}redo()};
ecv.onpointermove=e=>{if(!E)return;const[x,y]=at(e);if(E.draw){E.draw[2]=x;E.draw[3]=y;drawEdit()}else if(E.rub){E.g.erase.push([x,y,7/E.view.k]);redo()}else if(E.line){E.g.base=y;drawEdit()}
  else if(E.drag){const d=E.drag;if(!d.moved){if(Math.hypot(x-d.x,y-d.y)<2/E.view.k)return;past();d.moved=true}const dx=x-d.x,dy=y-d.y;if(d.i<0)for(const i of[0,2]){d.c[i]=d.was[i]+dx;d.c[i+1]=d.was[i+1]+dy}else{d.c[d.i]=d.was[d.i]+dx;d.c[d.i+1]=d.was[d.i+1]+dy}redo()}
  else ecv.style.cursor=E.tool!=="pick"?"crosshair":nearCut(x,y)?"grab":Math.abs(y-E.g.base)<7/E.view.k?"ns-resize":"pointer"};
ecv.onpointerup=()=>{if(!E)return;if(E.draw){const d=E.draw;E.draw=null;if(Math.hypot(d[2]-d[0],d[3]-d[1])>4){past();E.g.cuts.push(d)}redo()}else if(E.line){E.line=false;redo()}E.rub=false;E.drag=null};
ecv.ondblclick=e=>{if(E.tool!=="pick")return;const h=nearCut(...at(e));if(h){past();E.g.cuts=E.g.cuts.filter(c=>c!==h.c);redo()}};
$("eu").onclick=()=>{if(E.past.length){E.g=JSON.parse(E.past.pop());redo()}};$("ex").onclick=()=>$("ed").close();$("ed").addEventListener("close",()=>{if(E)clearTimeout(E.t);E=null});
$("es").onclick=async()=>{const{name,from,added}=E,g=JSON.parse(JSON.stringify(E.g));clearTimeout(E.t);$("es").disabled=true;await refine(g,true);$("es").disabled=false;if(!g.o)return;g.hand="h"+Date.now().toString(36);g.box=g.b;const own=S.own[name]??=[];const i=own.indexOf(from);if(i>=0)own[i]=g;else own.unshift(g);if(!added)(S.gone[name]??=[]).push(keyOf(from));S.chosen[name]=[...(S.chosen[name]||[]).filter(x=>keyOf(x)!==keyOf(from)&&!added),g];$("ed").close();if(!S.locked&&!fits(g))fitAll();changed()};
addEventListener("resize",()=>{if(E)drawEdit()});

// ───────── Export
$("export").onclick=async()=>{const list=ALL.flatMap(a=>(S.chosen[a]||[]).map((g,i)=>({name:a+(i?"_"+(i+1):""),glyph:a,g})));$("sg").disabled=true;$("sum").showModal();$("sh").textContent=`${plural(list.length,"SVG file")}`;$("sp").textContent="Finishing the outlines…";await Promise.all(list.map(x=>refine(x.g,true)));
  if(!S.locked)fitAll();const missing=ALL.filter(a=>!S.chosen[a]?.length);
  const tell=()=>{$("sc").value=S.fit.scale;$("sl").value=S.fit.line;const out=list.filter(x=>x.g.o&&!fits(x.g)),bad=list.filter(x=>!x.g.o);$("sp").textContent=`Each one is 1000 × 1000 px, at the same scale and on the same baseline.${S.locked?" The size is the one from your last export, so new files match the old ones.":""}`;$("sw").replaceChildren();const ul=(t,l)=>l.length&&$("sw").append(mk("p",{textContent:t}),mk("ul",{},...l.map(x=>mk("li",{textContent:x}))));ul("Too large for the box at this size:",out.map(x=>x.name));ul("Could not be drawn, and will be left out:",bad.map(x=>x.name));if(missing.length)ul(`Not chosen (${missing.length}):`,missing)};tell();
  $("sc").onchange=()=>{S.fit.scale=Math.max(.1,+$("sc").value||S.fit.scale);tell()};$("sl").onchange=()=>{S.fit.line=+$("sl").value||0;tell()};$("sf").onclick=()=>{fitAll();tell()};$("sg").disabled=false;
  $("sg").onclick=async()=>{const good=list.filter(x=>x.g.o),t=new TextEncoder(),blob=await zip(good.map(x=>[x.name+".svg",t.encode(svgFile(x.name,x.g))]));let saved;try{saved=await saveFile(blob,(S.title||"Huroof")+"_glyphs.zip")}catch(e){$("sp").textContent="The file could not be saved: "+(e.message||e);return}if(!saved)return;S.locked=true;remember("tg-fit",S.fit);learn(good);$("sum").close();changed();say(`${plural(good.length,"SVG file")} saved in ${saved.name}.`)}};
$("sx").onclick=()=>{$("sum").close();if(S)show(now)};
const mac=window.webkit?.messageHandlers?.save,tellMac=m=>mac?mac.postMessage(m):Promise.resolve(null);
/** Saves a file: with the Mac app's own window, or as a download in a browser. Gives its name and place, or nothing if you cancel. */
async function saveFile(blob,name,path){if(!mac){const a=mk("a",{href:URL.createObjectURL(blob),download:name});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);return{name,path:null}}
  const id=Date.now().toString(36),size=3<<20;for(let i=0;i<blob.size;i+=size){const data=await new Promise((r,x)=>{const f=new FileReader;f.onload=()=>r(f.result.slice(f.result.indexOf(",")+1));f.onerror=()=>x(f.error);f.readAsDataURL(blob.slice(i,i+size))});await mac.postMessage({op:"part",id,data})}
  return mac.postMessage({op:"save",id,name,path:path||""})}
/** Shapes you added or corrected by hand are remembered, so the next pages are read better. */
function learn(list){const t=recall(TAUGHT,[]);for(const{glyph,g}of list){if(!g.hand)continue;const v=vector(glyph,g);if(!v)continue;const mine=t.filter(x=>x.n===glyph);if(mine.some(x=>F.unlike(x.v,v)<.01))continue;if(mine.length>=5)t.splice(t.indexOf(mine[0]),1);t.push({n:glyph,v:Array.from(v,x=>+x.toFixed(4))})}remember(TAUGHT,t)}

// ───────── Keeping the work between visits, on this computer only
const db=(mode,f)=>new Promise((r,x)=>{const o=indexedDB.open("huroof",1);o.onupgradeneeded=()=>o.result.createObjectStore("kv");o.onerror=()=>x(o.error);o.onsuccess=()=>{const t=o.result.transaction("kv",mode),q=f(t.objectStore("kv"));t.oncomplete=()=>{o.result.close();r(q.result)};t.onerror=t.onabort=()=>{o.result.close();x(t.error)}}});
/** Picks as they are kept, with their outlines, so they come back exactly as they were. */
const slim=o=>Object.fromEntries(Object.entries(o).filter(([,a])=>a.length).map(([k,a])=>[k,a.map(({p,s,seeds,cuts,base,erase,box,hand,o,b,soft})=>({p,s,seeds,cuts,base,erase,box,hand,...(o?{o,b,soft}:{})}))]));
const stateOf=()=>({v:1,n,now,title:S.title,path:S.path,dirty:S.dirty,reads:S.reads,dropped:S.dropped,chosen:slim(S.chosen),own:slim(S.own),gone:S.gone,shown:S.shown,fit:S.fit,locked:S.locked});
const gz=async u=>new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
/** A page without its scan: the ink, and where its pieces are. Made once. */
async function packPage(p){if(!p.packed){const{parts,...P}=p.P,all=new Uint8Array(parts.reduce((k,c)=>k+c.m.length,0));let at=0;for(const c of parts){all.set(c.m,at);at+=c.m.length}
    p.packed={key:p.key,of:p.of,file:p.file,label:p.label,no:p.no,total:p.total,w:p.w,h:p.h,dpi:p.dpi,ink:p.ink,masks:await gz(all),P:{...P,parts:parts.map(({m,...c})=>c)}}}return p.packed}
async function unpackPage(q){const all=new Uint8Array(await gunzip(q.masks));let at=0;const parts=q.P.parts.map(c=>{const k=c.w*c.h,m=all.subarray(at,at+k);if(m.length!==k)throw Error("a page is not complete");at+=k;return{...c,m}});const{masks,...p}=q;return{...p,P:{...q.P,parts},packed:q,warm:false}}
let late=0,keeping=Promise.resolve();
const store=f=>keeping=keeping.then(f).catch(()=>{});
/** Keeps your choices a moment after each change, and the whole batch when its pages change. */
function keep(){clearTimeout(late);late=setTimeout(()=>{late=0;const b=S;if(b)store(()=>S===b&&db("readwrite",s=>s.put(stateOf(),"state")))},500)}
function keepAll(){clearTimeout(late);late=0;const b=S;return store(async()=>{const pages=[];for(const p of b.pages)pages.push(await packPage(p));if(S===b)await db("readwrite",s=>{s.put(b.files,"files");s.put(pages,"pages");s.put(slim(b.by),"found");return s.put(stateOf(),"state")})})}
/** Used by the Mac app just before it closes. */
async function keepNow(drop){if(drop&&S){S.dropped=true;late=late||1}if(late){clearTimeout(late);late=0;store(()=>S&&db("readwrite",s=>s.put(stateOf(),"state")))}await keeping}
async function wake(st,list,packed,by){const pages=[];for(const q of packed)pages.push(await unpackPage(q));const{n:many,now:at,v,...rest}=st;n=Math.max(1,Math.min(20,many||n));const b={...fresh(),reads:1,...rest,files:list,pages,by};
  for(const k of["chosen","own","by"])for(const a in b[k])b[k][a]=b[k][a].filter(g=>pages.some(p=>p.key===g.p));adopt(b,[]);now=ALL.includes(at)?at:ALL[0]}
/** Brings back the batch that was open last. */
async function lastBatch(){const[st,list,pages,by]=[await db("readonly",s=>s.get("state")),await db("readonly",s=>s.get("files")),await db("readonly",s=>s.get("pages")),await db("readonly",s=>s.get("found"))];if(!st||!list)throw Error("nothing kept");
  if(pages&&by){await wake(st,list,pages,by);return true}
  const picked=files;files=list;n=st.n||n;delete st.n;await run(st);if(!S)files=picked;return false}
$("resume").onclick=async()=>{if(finding)return;if(S){$("start").hidden=true;$("batch").hidden=$("save").hidden=$("top").hidden=false;files=[];tellFiles();say("");titled();return}try{say("Opening your last batch…");if(await lastBatch()){await present("Here is your last batch, as you left it.");if(S.reads<READS)findAgain("Huroof reads better now, so it looked through your pages again. ")}}catch{say("The last batch could not be opened. Choose the PDFs again.")}};

// ───────── Batches as files: one ZIP with the scans, the pages, what was found, your choices and settings
const EXT=".huroof",unsaved=b=>!!b&&!b.dropped&&(!!b.dirty||!b.title);
async function batchFile(){const{path,dirty,...st}=stateOf(),t=new TextEncoder(),out=[],pages=[],scan=f=>`scans/${f.id}/${f.name.replace(/[\\/:]/g,"-")}`;
  for(const p of S.pages){const{ink,masks,...q}=await packPage(p);pages.push(q);out.push([`pages/${p.key}.ink`,ink,true],[`pages/${p.key}.parts`,masks,true])}
  for(const f of S.files)out.push([scan(f),new Uint8Array(await f.blob.arrayBuffer()),true]);
  return zip([["batch.json",t.encode(JSON.stringify({kind:"huroof",...st,by:slim(S.by),files:S.files.map(f=>({id:f.id,name:f.name,type:f.blob.type,at:scan(f)})),pages}))],...out])}
async function openFile(blob){let all;try{all=await unzip(blob)}catch{throw Error("The file is damaged or not complete.")}const j=all.get("batch.json");let d;try{d=JSON.parse(new TextDecoder().decode(j))}catch{}if(d?.kind!=="huroof")throw Error("It is not a Huroof batch.");if(d.v>1)throw Error("It was saved by a newer Huroof. Update Huroof first.");
  const need=k=>{const u=all.get(k);if(!u)throw Error("The file is damaged or not complete.");return u},{kind,by,files:list,pages,...st}=d;return[st,list.map(f=>({id:f.id,name:f.name,blob:new Blob([need(f.at)],{type:f.type||""})})),pages.map(p=>({...p,ink:need(`pages/${p.key}.ink`),masks:need(`pages/${p.key}.parts`)})),by]}
let busy=false;
/** Saves the open batch where it was saved before, or asks where. True when it is saved. */
async function save(as){if(!S||busy)return false;if(finding){say("Wait until the pages are read, then save.");return false}busy=true;const b=S;try{say("Saving the batch…");const rev=b.rev,blob=await batchFile(),r=await saveFile(blob,(b.title||b.pages[0].file)+EXT,as?null:b.path);if(!r){say("");return false}
    b.title=r.name.replace(/\.huroof$/i,"");b.path=r.path;if(b.rev===rev)b.dirty=false;titled();keep();say(`Saved as ${r.name}, with ${plural(b.files.length,"file")} and all your choices.`);return true}
  catch(e){say("The batch could not be saved: "+(e.message||e));return false}finally{busy=false}}
/** Asks about work that would be replaced. False means stay. */
async function settle(){let st=S;if(!st)try{st=await db("readonly",s=>s.get("state"))}catch{}if(!st||!unsaved(st))return true;
  const name=st.title,k=Object.values(st.chosen).filter(a=>a.length).length;$("qh").textContent=name?`Save changes to “${name}”?`:"Save your batch first?";$("qp").textContent=(k?`It has ${plural(k,"glyph")} chosen. `:"")+`${name?"The changes since you last saved it":"The pages, and what you did with them,"} will be lost if you don’t save.`;
  const a=await new Promise(r=>{$("q").returnValue="";$("q").onclose=()=>r($("q").returnValue);$("q").showModal()});if(a==="drop")return true;if(a!=="save")return false;
  if(!S){const picked=files;try{if(!await lastBatch())$("start").hidden=false}catch{say("The last batch could not be opened, so it was not saved.");return false}files=picked;tellFiles()}return save()}
for(const[i,v]of[["qs","save"],["qd","drop"],["qx",""]])$(i).onclick=()=>$("q").close(v);
async function openBatch(blob,name,path){if(finding||busy){say("Wait until the pages are read.");return}if(!await settle())return;const back=$("say").textContent;say(`Opening ${name}…`);
  try{const d=await openFile(blob);await wake(...d);S.title=name.replace(/\.huroof$/i,"");S.path=path||null;S.dirty=false;await present(`${S.title}: ${plural(S.pages.length,"page")}, ${plural(ALL.filter(a=>S.chosen[a]?.length).length,"glyph")} chosen.`);keepAll();if(S.reads<READS)findAgain("Huroof reads better now, so it looked through your pages again. ")}catch(e){say(`${name} could not be opened. ${e.message||e}`)}}
/** The name of the batch, and whether it has changes that are not saved. */
function titled(){const t=S?S.title||"Untitled batch":"";$("save").textContent=S?.dirty||!S?.title?"Save":"Saved";$("save").disabled=!S||finding||!!S.title&&!S.dirty;$("bname").textContent=t;document.title=t?t+" – Huroof":"Huroof";for(const i of["badd","bfind","bas","bnew","bopen"])$(i).disabled=finding;tellMac({op:"title",name:t,path:S?.path||"",edited:unsaved(S),chosen:S?Object.values(S.chosen).filter(a=>a.length).length:0})?.catch?.(()=>{})}
const blocked=()=>!!document.querySelector("dialog[open]"),newBatch=()=>{if(finding)return;$("start").hidden=false;$("batch").hidden=$("save").hidden=$("top").hidden=true;files=[];tellFiles();$("resume").textContent=S?"Back to your batch":"Continue where you stopped";$("resume").hidden=!S;say("")};
const askOpen=()=>{if(mac)tellMac({op:"open"});else $("bfile").click()};
/** What the menus and ⌘ keys do. */
const DO={save:()=>save(),saveAs:()=>save(true),open:askOpen,new:()=>S&&newBatch(),add:()=>S&&!finding&&($("start").hidden?$("more1"):$("file")).click(),again:()=>findAgain(),export:()=>S&&$("start").hidden&&!$("export").disabled&&$("export").click()};
function menu(what){if(!blocked())DO[what]?.()}
$("save").onclick=()=>menu("save");$("bfile").onchange=e=>{const f=e.target.files[0];e.target.value="";if(f)openBatch(f,f.name)};$("more1").onchange=e=>{const l=[...e.target.files];e.target.value="";addPages(l)};$("openb").onclick=askOpen;
const drop=v=>{$("bmenu").hidden=!v;$("batch").setAttribute("aria-expanded",v)};$("batch").onclick=()=>drop($("bmenu").hidden);for(const[i,v]of[["badd","add"],["bfind","again"],["bas","saveAs"],["bopen","open"],["bnew","new"]])$(i).onclick=()=>{drop(false);menu(v)};
addEventListener("pointerdown",e=>{if(!e.target.closest("#bmenu,#batch"))drop(false)});addEventListener("keydown",e=>{if(e.key==="Escape")drop(false);if(mac||!(e.metaKey||e.ctrlKey)||e.altKey)return;const k=e.key.toLowerCase(),w=k==="s"?e.shiftKey?"saveAs":"save":k==="o"?"open":k==="e"?"export":null;if(w){e.preventDefault();menu(w)}});
if(!mac)addEventListener("beforeunload",e=>{if(unsaved(S))e.preventDefault()});
/** Files from outside the page: dropped, or opened with the app. */
function take(list){const b=[...list].find(f=>/\.huroof$/i.test(f.name));if(blocked())return;if(b){openBatch(b.blob||b,b.name,b.path);return}if($("start").hidden)addPages(list);else if(!finding)addFiles(list)}

// ───────── Start
function tellFiles(){$("n").textContent=n;$("files").replaceChildren(...files.map(f=>mk("div",{},mk("span",{textContent:f.name}),mk("button",{className:"plain push",textContent:"✕",title:"Take off the list",onclick:()=>{files=files.filter(x=>x!==f);tellFiles()}}))));$("go").disabled=!files.length||finding;$("choose").textContent=files.length?"Add more…":"Choose PDFs…"}
const usable=list=>[...list].filter(f=>/\.(pdf|png|jpe?g)$/i.test(f.name)||/pdf|png|jpeg/.test(f.type)).map(f=>({name:f.name,blob:f}));
function addFiles(list){const ok=usable(list),no=list.length-ok.length;for(const f of ok)if(!files.some(x=>x.name===f.name&&x.blob.size===f.blob.size))files.push(f);if(no)say(`${plural(no,"file")} left out. Use PDF, PNG or JPEG.`);tellFiles()}
$("choose").onclick=()=>$("file").click();$("file").onchange=e=>{addFiles(e.target.files);e.target.value=""};
addEventListener("dragover",e=>{e.preventDefault();document.body.classList.add("drag")});addEventListener("dragleave",e=>{if(!e.relatedTarget)document.body.classList.remove("drag")});addEventListener("drop",e=>{e.preventDefault();document.body.classList.remove("drag");take(e.dataTransfer.files)});
const count=d=>{n=Math.max(1,Math.min(20,n+d));remember("tg-n",n);tellFiles()};$("less").onclick=()=>count(-1);$("plus").onclick=()=>count(1);
$("go").onclick=()=>run();
choice($("fseg"),[["all","All"],["todo","To choose"],["done","Chosen"],["none","Not found"]],v=>{filter=v;if(S)paintList()});press($("fseg"),"all");
choice($("vseg"),[["box","In the box","As it is exported: 1000 × 1000, same scale and baseline"],["close","Close up"]],v=>{look=v;remember(LOOK,v);tiles()});press($("vseg"),look);
const wasmReady=gunzip(b64($("wasm").textContent)).then(w=>{wasm=w});
buildList();tellFiles();$("lst").textContent=`Your list of ${ALL.length} glyphs is built in: ${KNOWN.map(l=>l.title.toLowerCase()).join(", ")}.`;wasmReady.then(()=>say("Ready."),()=>say("The engine cannot run in this browser. Open the file in Chrome."));
db("readonly",s=>s.get("state")).then(s=>{if(!s||S||files.length)return;$("resume").hidden=false;if(s.title)$("resume").textContent=`Continue with ${s.title}`}).catch(()=>{});
