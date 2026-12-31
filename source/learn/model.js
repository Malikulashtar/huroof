
// Chooses the shapes to remember. node model.js out.json [held-out pages]
const F=require(__dirname+'/../finder.js')(),fs=require('fs');const L=JSON.parse(fs.readFileSync('labels.json')),out=process.argv[2],hold=(process.argv[3]||'').split(',');
const known=new Set(fs.readFileSync('known.txt','utf8').split('\n'));const by={};for(const u of L)if(!hold.includes(u.page)&&known.has(u.name)&&(u.q<.3||u.name==='lam_lam_heh-ar'))(by[u.name]??=[]).push(u);
for(const u of L)if(!hold.includes(u.page)&&known.has(u.name)&&u.q>=.3&&u.q<.5&&!(by[u.name]?.length>2))(by[u.name]??=[]).push(u);
const M=[],MAX=16;for(const n in by){const a=by[n].map(u=>u.v);// drop loners, then spread the choice over the variety that is there
 let pool=a;if(a.length>8)pool=a.filter(v=>a.map(z=>F.unlike(v,z)).sort((x,y)=>x-y)[2]<.16);if(!pool.length)pool=a;const sum=pool.map(v=>pool.reduce((s,z)=>s+F.unlike(v,z),0));const pick=[pool[sum.indexOf(Math.min(...sum))]];while(pick.length<Math.min(MAX,pool.length)){let b=null,bd=-1;for(const v of pool){const d=Math.min(...pick.map(z=>F.unlike(v,z)));if(d>bd){bd=d;b=v}}if(bd<.015)break;pick.push(b)}for(const v of pick)M.push({n,v})}
const font=JSON.parse(fs.readFileSync('fontbank.json'));for(const n in font)if(!(by[n]?.length>=4))for(const v of font[n])M.push({n,v,f:1});
fs.writeFileSync(out,JSON.stringify(M));console.log('shapes',M.length,'names',new Set(M.map(m=>m.n)).size,'from the hand',Object.keys(by).length);
