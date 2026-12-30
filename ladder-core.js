'use strict';
// Shared by the foreground page and the paired computer. Prices are integer fen.
const TideStreak=(()=>{
 const main=(k,n)=>/^(sh60[0135]|sz00[0123])\d{3}$/.test(k)&&typeof n==='string'&&!!n.trim()&&!/ST|退|^[NC*]/i.test(n.trim());
 const valid=d=>d&&d.version===2&&/^20\d{6}$/.test(d.day)&&/^20\d{6}$/.test(d.prior)&&d.prior<d.day&&
  d.study?.end<=d.prior&&Array.isArray(d.rows)&&d.rows.length<=1000&&new Set(d.rows.map(r=>r.k)).size===d.rows.length&&
  d.rows.every(r=>main(r.k,r.n)&&Number.isInteger(r.p)&&r.p>0&&Number.isInteger(r.h)&&r.h>0);
 const windowAt=(d,x)=>typeof x==='string'&&/^\d{12}[0-5]\d$/.test(x)&&x.slice(0,8)===d.day&&x.slice(8)>='092500'&&x.slice(8)<'093000';
 const limit=p=>Math.floor((110*p+50)/100);
 function accept(d,r,a){
  return r.h>=1&&a&&windowAt(d,a.tm)&&a.k===r.k&&a.prev===r.p&&Number.isInteger(a.o)&&a.o>=Math.floor((90*r.p+50)/100)&&a.o<=limit(r.p)&&
   Number.isFinite(a.v)&&a.v>0&&a.v<1e9&&(a.bid===null||Number.isFinite(a.bid)&&a.bid>=0&&a.bid<=1)
 }
 function capture(d,r,q,x){
  if(!windowAt(d,x)||!q||!Number.isFinite(q.px)||!Number.isFinite(q.prev)||!windowAt(d,q.time)||q.time>x||q.k!==r.k||!main(q.k,q.name)||
    Math.abs(q.prev*100-r.p)>.001||!(q.op>0)||Math.abs(q.px-q.op)>.0001||!(q.v>0)||
    (q.up>0&&Math.round(q.up*100)!==limit(r.p)))return;
  const full=q.books?.length===10&&q.books.every(([p,v],i,arr)=>p>0&&v>0&&
    (i===0||(i<5?p<arr[i-1][0]:i===5?p>arr[0][0]:p>arr[i-1][0])));
  const a={k:r.k,prev:r.p,tm:q.time,o:Math.round(q.op*100),v:q.v,bid:full&&Number.isFinite(q.bid)?q.bid:null};
  if(accept(d,r,a))return a
 }
 const pool=d=>{
  const set=new Set();
  for(const r of d.rows)if(r.h>=2){set.add(r.k);for(const k of r.theme?.peers||[])set.add(k)}
  return d.rows.filter(r=>set.has(r.k))
 };
 function view(r,a){
  const band=!a?0:a.o===limit(r.p)?5:1+[100,102,105].filter(t=>a.o*100>=r.p*t).length;
  return {r,a,band,ratio:a&&r.med?100*a.v/r.med:null,money:a?a.o*a.v:0,gap:a?100*(a.o/r.p-1):null}
 }
 function score(z,peers,proxy=false){
  const {r,a,band,ratio,money}=z,t=r.theme,ref=r.refs?.[band];
  if(!t||!ref||!r.med||!r.f||!t.peers.length)return -1;
  const s=ref.s,goal=r.h<5?2:1,b=r.base,group=ref.bandBase,shape=r.refs[0].s;
  if(!b?.[0]||!group?.[0]||shape[0]<20)return -1;
  if(a){
   if(band<3||band===5||group[0]<20)return -1;
   if(!proxy&&(ratio<1.5||money<5e6||a.bid===null||a.bid<.5))return -1;
   if(peers.length<Math.max(2,Math.ceil(t.peers.length*.6))||peers.filter(p=>p.o>p.prev).length*2<peers.length)return -1
  }
  // Do not infer a rate from sparse cells. Require independent agreement of both larger comparisons.
  const sparse=!!a&&s[0]<20;
  if(sparse&&(!s[0]||!shape[goal]||!group[goal]||[1,goal].some(i=>shape[i]*b[0]<b[i]*shape[0]||group[i]*b[0]<b[i]*group[0])))return -1;
  if(!sparse&&(s[1]*b[0]<b[1]*s[0]||s[goal]*b[0]<b[goal]*s[0]||s[goal]*group[0]<group[goal]*s[0]))return -1;
  const estimate=i=>sparse?Math.min((shape[i]+20*b[i]/b[0])/(shape[0]+20),(group[i]+20*b[i]/b[0])/(group[0]+20)):(s[i]+20*group[i]/group[0])/(s[0]+20);
  const target=estimate(goal),next=estimate(1);
  const support=a?peers.filter(p=>p.o>p.prev).length/peers.length:0;
  return target*.75+next*.25+.003*Math.min(35,t.heat)+.04*support
 }
 function best(list){
  return list.filter(z=>z.score>=0).sort((u,v)=>v.score-u.score||v.r.h-u.r.h||u.r.first-v.r.first||u.r.k.localeCompare(v.r.k))[0]?.r.k||null
 }
 function close(d){
  return best(d.rows.filter(r=>r.h>=2).map(r=>{const z=view(r,null);z.score=score(z,[]);return z}))
 }
 function review(d,raw,proxy=false){
  const map={};
  for(const r of pool(d))if(accept(d,r,raw?.[r.k]))map[r.k]=raw[r.k];
  const list=d.rows.filter(r=>r.h>=2).map(r=>{
   const z=view(r,map[r.k]);
   z.peers=(r.theme?.peers||[]).map(k=>map[k]).filter(Boolean);
   z.score=z.a?score(z,z.peers,proxy):-1;
   return z
  });
  const valid=list.filter(z=>z.a).length,complete=valid===list.length;
  return {list,valid,complete,choice:complete?best(list):null}
 }
 return {valid,main,windowAt,accept,capture,review,close,pool,limit}
})();
if(typeof module!=='undefined'&&module.exports)module.exports=TideStreak;
