const fs=require('fs'),F=require(__dirname+'/../finder.js')();const C=JSON.parse(fs.readFileSync('marks.json'));
const K={stroke:[0,11,15],dot:[1,2,8,9,28],dots:[7,40],sukun:[3,6,13,29,33,35],damma:[4,10,37,44],shadda:[5,14],alefabove:[12,17,21,26,31,32,38,39,42],kafmark:[16,25],hamza:[23,24,43],turned:[19,27,30,36,41],other:[34],tah:[45],dammatan:[47,59,60],madda:[52]};
const M=[];for(const n in K)for(const i of K[n]){const a=C[i].filter((_,j)=>j%Math.ceil(C[i].length/40)===0).map(x=>x.v);const pick=[a[0]];while(pick.length<Math.min(5,a.length)){let b=null,bd=-1;for(const v of a){const d=Math.min(...pick.map(z=>F.unlike(v,z)));if(d>bd){bd=d;b=v}}if(bd<.02)break;pick.push(b)}for(const v of pick)M.push({n,v})}
fs.writeFileSync('markmodel.json',JSON.stringify(M));console.log(M.length);
