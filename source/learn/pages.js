// Reads all pages once and keeps pieces, cuts and shapes, so ideas about reading can be tried quickly.
const W=require('worker_threads'),fs=require('fs'),v8=require('v8'),S=process.env.WORK+'/',SRC=require('path').join(__dirname,'..')+'/';
const idx=JSON.parse(fs.readFileSync(S+'raw/index.json'));
if(W.isMainThread){fs.mkdirSync('pc',{recursive:true});const q=idx.slice();let t=Date.now(),on=0;const go=()=>{const x=q.pop();if(!x){if(!on)console.log('all',Date.now()-t);return}on++;new W.Worker(__filename,{workerData:x}).on('exit',()=>{on--;go()}).on('error',e=>console.log(x[0],e.message))};for(let i=0;i<Math.max(2,require('os').cpus().length);i++)go()}
else{const F=require(SRC+'finder.js')(),[k,w,h]=W.workerData,P=F.page(fs.readFileSync(S+'raw/'+k),w,h);delete P.ink;for(const c of P.parts)if(c.body){F.runs(c,P);F.seeds(c)}fs.writeFileSync('pc/'+k,v8.serialize(P))}
