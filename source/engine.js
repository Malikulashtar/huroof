"use strict";
const $=i=>document.getElementById(i),mk=(t,p={},...c)=>{const e=Object.assign(document.createElement(t),p);e.append(...c);return e};
const b64=s=>{const b=atob(s.trim()),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u};
const gunzip=u=>new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();

// ───────── Engine: the same Swift code as the Mac app, compiled for the browser, in its own thread
function engineHost(post){
  let e,mem;
  const wasi=new Proxy({},{get:(_,k)=>(...a)=>{const d=new DataView(mem.buffer);
    if(k==="random_get"){crypto.getRandomValues(new Uint8Array(mem.buffer,a[0],a[1]));return 0}
    if(k==="fd_write"){let n=0;for(let i=0;i<a[2];i++)n+=d.getUint32(a[1]+8*i+4,true);d.setUint32(a[3],n,true);return 0}
    if(k==="proc_exit")throw Error("engine stopped");
    if(k.endsWith("sizes_get")){d.setUint32(a[0],0,true);d.setUint32(a[1],0,true);return 0}
    return k.startsWith("fd_")?8:0}});
  const floats=n=>new Float32Array(mem.buffer,e.tt_floats(),n).slice();
  const load=(d,w,h)=>{const n=w*h*4,p=e.tt_alloc(n);new Uint8Array(mem.buffer,p,n).set(new Uint8Array(d));e.tt_load(p,w,h);e.tt_free(p)};
  return async m=>{let inside=false,size=null;try{
    if(m.file){let b;try{b=await createImageBitmap(m.file)}catch{return post({id:m.id,error:"Damaged, or not a picture."})}
      const w=b.width,h=b.height;if(w*h>14e7)return post({id:m.id,error:"The picture is too large for the browser. Use the Mac app for this one."});
      const c=self.OffscreenCanvas?new OffscreenCanvas(w,h):Object.assign(document.createElement("canvas"),{width:w,height:h}),x=c.getContext("2d",{willReadFrequently:true});x.fillStyle="#fff";x.fillRect(0,0,w,h);x.drawImage(b,0,0);b.close();
      const d=x.getImageData(0,0,w,h).data.buffer;inside=true;size=[w,h];load(d,w,h)}
    inside=true;
    if(m.wasm){const r=await WebAssembly.instantiate(m.wasm,{wasi_snapshot_preview1:wasi});e=r.instance.exports;mem=e.memory;e._initialize();return post({ready:1})}
    if(m.rgba)return load(m.rgba,m.w,m.h);
    if(m.scan){const s=m.scan,r=s.region||[0,0,0,0];if(e.tt_analyse(s.polarity,s.even?1:0,s.denoise,s.threshold,s.noise,...r))return post({id:m.id,none:1});
      if(!m.file){const ed=floats(e.tt_edges()),sp=floats(e.tt_specks());post({id:m.id,edges:ed,specks:sp})}}
    if(m.args){const p=e.tt_alloc(m.args.length*8);new Float64Array(mem.buffer,p,m.args.length).set(m.args);const n=e.tt_refine(p,m.nb,m.nk,m.no??-1);e.tt_free(p);
      post({id:m.id,size,out:new Float64Array(mem.buffer,e.tt_result(),n).slice()})}
  }catch(x){post({id:m.id,error:/memory|allocat/i.test(x.message)?"There was not enough memory for this picture.":"The engine stopped on this picture.",fatal:inside})}};
}
const NOENGINE="The engine cannot run in this window. Download the file and open it in Chrome.";
let wasm=null,threads=true;
/** Starts an engine in its own thread, or inside the page where a preview or browser forbids threads. */
function engine(get){
  const E={send:null,kill(){dead=true;w?.terminate()}};let w=null,settled=false,dead=false;const early=[];
  E.send=(m,x)=>early.push([m,x]);
  const go=f=>{E.send=f;for(const a of early.splice(0))f(...a)};
  const local=()=>{if(settled||dead)return;settled=true;threads=false;let q=Promise.resolve();const host=engineHost(m=>{if(!dead)get(m)});
    const put=m=>{q=q.then(()=>new Promise(r=>setTimeout(r,25))).then(()=>dead||host(m))};put({wasm});go(put)};
  if(!threads){local();return E}
  try{
    w=new Worker(URL.createObjectURL(new Blob(["const h=("+engineHost+")(m=>self.postMessage(m));self.onmessage=e=>h(e.data)"],{type:"text/javascript"})));
    const t=setTimeout(()=>{w.terminate();local()},6000);
    w.onerror=e=>{e.preventDefault?.();clearTimeout(t);if(dead)return;if(!settled){w.terminate();local()}else get({error:"The engine stopped on this picture.",fatal:true,crash:true})};
    w.onmessage=({data:m})=>{if(dead)return;if(m.ready){clearTimeout(t);if(settled)return;settled=true;go((m,x)=>w.postMessage(m,x))}get(m)};
    w.postMessage({wasm});
  }catch{local()}
  return E;
}

// ───────── ZIP
const CRC=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?n>>>1^0xedb88320:n>>>1;return n>>>0});
async function zip(files){const parts=[],dir=[];let at=0;const now=new Date,time=now.getHours()<<11|now.getMinutes()<<5|now.getSeconds()>>1,date=now.getFullYear()-1980<<9|now.getMonth()+1<<5|now.getDate();
  for(const[name,data,packed]of files){let c=~0;for(let i=0;i<data.length;i++)c=CRC[(c^data[i])&255]^c>>>8;c=~c>>>0;let body=data,how=0;if(!packed)try{body=new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());how=8}catch{}
    const n=new TextEncoder().encode(name),head=(sig,extra)=>{const h=new DataView(new ArrayBuffer(extra?46:30));let o=0;const u4=v=>{h.setUint32(o,v,true);o+=4},u2=v=>{h.setUint16(o,v,true);o+=2};u4(sig);if(extra)u2(20);u2(20);u2(2048);u2(how);u2(time);u2(date);u4(c);u4(body.length);u4(data.length);u2(n.length);u2(0);if(extra){u2(0);u2(0);u2(0);u4(0);u4(at)}return h.buffer};
    dir.push(head(0x02014b50,true),n);parts.push(head(0x04034b50),n,body);at+=30+n.length+body.length}
  const size=dir.reduce((s,x)=>s+x.byteLength,0),end=new DataView(new ArrayBuffer(22));end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);end.setUint32(12,size,true);end.setUint32(16,at,true);return new Blob([...parts,...dir,end.buffer],{type:"application/zip"})}
/** Reads a ZIP made by zip(), and checks that every file in it is whole. */
async function unzip(blob){const u=new Uint8Array(await blob.arrayBuffer()),d=new DataView(u.buffer),u2=o=>d.getUint16(o,true),u4=o=>d.getUint32(o,true),out=new Map;let e=u.length-22;while(e>=0&&u4(e)!==0x06054b50)e--;if(e<0)throw Error("no end");
  let at=u4(e+16);for(let k=u2(e+10);k--;){if(u4(at)!==0x02014b50)throw Error("no entry");const how=u2(at+10),size=u4(at+20),n=u2(at+28),head=u4(at+42),from=head+30+u2(head+26)+u2(head+28);let b=u.slice(from,from+size);if(how===8)b=new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
    let c=~0;for(let i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^c>>>8;if(~c>>>0!==u4(at+16)||b.length!==u4(at+24))throw Error("damaged");out.set(new TextDecoder().decode(u.subarray(at+46,at+46+n)),b);at+=46+n+u2(at+30)+u2(at+32)}return out}
