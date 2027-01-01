// Draws the same glyphs with two versions of Huroof.html and compares them: node draw.js old.html new.html pages.pdf sheet.png
// Prints same=true if every outline is the same. Fails if glyphs are lost, or come out so differently that a person should look first.
const{chromium}=require('playwright'),path=require('path'),[,,OLD,NEW,PDF,SHEET]=process.argv;
(async()=>{const b=await chromium.launch(process.env.CHROME?{executablePath:process.env.CHROME}:{}),
  draw=async file=>{const p=await b.newPage();p.on('pageerror',e=>{throw e});p.setDefaultTimeout(120000);await p.goto('file://'+path.resolve(file));await p.waitForFunction(()=>$('say').textContent==='Ready.');await p.setInputFiles('#file',PDF);await p.click('#go');await p.waitForFunction(()=>S&&$('start').hidden);
    await p.click('#fill');await p.waitForFunction(()=>ALL.every(a=>(S.chosen[a]||[]).every(g=>g.o||g.bad)));
    return p},
    // Outlines are compared at the old size and baseline, and have to fit the box at their own.
    drawn=(p,fit)=>p.evaluate(fit=>{const g=ALL.flatMap(a=>(S.chosen[a]||[]).map(g=>[a+' '+keyOf(g),g])),ok=g.map(([,g])=>!!g.o&&fits(g)),own=S.fit;if(fit)S.fit=fit;return{settings:JSON.stringify([...SETTINGS]),fit:own,got:Object.fromEntries(g.map(([k,g],i)=>[k,g.o?{d:boxed(g),fits:ok[i]}:null]))}},fit);
  const[P,Q]=await Promise.all([draw(OLD),draw(NEW)]),a=await drawn(P),z=await drawn(Q,a.fit),p=await b.newPage({viewport:{width:1500,height:900}}),names=Object.keys(a.got).filter(k=>a.got[k]),bad=[];
  for(const k of names)if(!z.got[k])bad.push(k+' can no longer be drawn');else if(!z.got[k].fits)bad.push(k+' does not fit the box');
  const both=names.filter(k=>z.got[k]),like=await p.evaluate(L=>L.map(([a,b])=>{const ink=d=>{const c=document.createElement('canvas');c.width=c.height=1000;const x=c.getContext('2d',{willReadFrequently:true});x.fill(new Path2D(d),'evenodd');const q=x.getImageData(0,0,1000,1000).data;return Uint8Array.from({length:1e6},(_,i)=>q[4*i+3]>127)};
    const A=ink(a),B=ink(b);let u=0,n=0;for(let i=0;i<1e6;i++){u+=A[i]|B[i];n+=A[i]&B[i]}return u?n/u:0}),both.map(k=>[a.got[k].d,z.got[k].d]));
  const same=!bad.length&&JSON.stringify(a.fit)===JSON.stringify(z.fit)&&both.every(k=>a.got[k].d===z.got[k].d),mean=like.reduce((x,y)=>x+y,0)/Math.max(1,like.length);both.forEach((k,i)=>{if(like[i]<.65)bad.push(`${k} is only ${(like[i]*100).toFixed(0)}% like before`)});if(!both.length||mean<.85)bad.push(`All together only ${(mean*100).toFixed(1)}% like before`);
  if(SHEET){await p.setContent('<body style="margin:8px;font:11px sans-serif"><p>Grey: before. Red line: now.</p><div style="display:grid;grid-template-columns:repeat(10,1fr);gap:6px">'+both.map((k,i)=>`<div style="border:1px solid #ccc">${k.split(' ')[0]} ${(like[i]*100).toFixed(1)}%<svg viewBox="0 0 1000 1000"><path fill="#bbb" fill-rule="evenodd" d="${a.got[k].d}"/><path fill="none" stroke="#d00" stroke-width="5" d="${z.got[k].d}"/></svg></div>`).join('')+'</div>');await p.screenshot({path:SHEET,fullPage:true})}
  await b.close();console.error(`${both.length} glyphs drawn by both, ${(mean*100).toFixed(2)}% alike, the least ${(Math.min(...like)*100).toFixed(1)}%. Settings ${a.settings===z.settings?'the same':a.settings+' → '+z.settings}`);
  if(bad.length){console.error(bad.join('\n'));process.exit(1)}console.log('same='+same)})().catch(e=>{console.error(e);process.exit(1)})
