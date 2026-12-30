'use strict';
// Shared by the foreground page and the paired computer. Prices are integer fen.
const TideStreak=(()=>{
 const main=(k,n)=>/^(sh60[0135]|sz00[0123])\d{3}$/.test(k)&&typeof n==='string'&&!!n.trim()&&!/ST|退|^[NC*]/i.test(n.trim());
 const valid=d=>d&&/^20\d{6}$/.test(d.day)&&/^20\d{6}$/.test(d.prior)&&d.prior<d.day&&
  d.study?.end<=d.prior&&Array.isArray(d.rows)&&d.rows.length<=1000&&new Set(d.rows.map(r=>r.k)).size===d.rows.length&&
  d.rows.every(r=>main(r.k,r.n)&&Number.isInteger(r.p)&&r.p>0&&Number.isInteger(r.h)&&r.h>0);
 const windowAt=(d,x)=>typeof x==='string'&&/^\d{12}[0-5]\d$/.test(x)&&x.slice(0,8)===d.day&&x.slice(8)>='092500'&&x.slice(8)<'093000';
 const limit=p=>Math.floor((110*p+50)/100);
 function accept(d,r,a){
  return r.h>=2&&a&&windowAt(d,a.tm)&&a.k===r.k&&a.prev===r.p&&Number.isInteger(a.o)&&a.o>=Math.floor((90*r.p+50)/100)&&a.o<=limit(r.p)&&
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
 const bands=['收盘形态','低开','平开至不足 2%','高开 2% 至不足 5%','高开 5% 至涨停前','涨停开盘'];
 function evaluate(r,a){
  const z={r,a,ref:r.refs?.[0],band:0,rank:0,score:0,why:[]};
  if(!a)return z;
  const top=a.o===limit(r.p),gap=100*(a.o/r.p-1);
  const band=top?5:1+[100,102,105].filter(t=>a.o*100>=r.p*t).length;
  const ratio=r.med>0?100*a.v/r.med:null,money=a.o*a.v;
  const ref=r.refs?.[band],s=ref?.s,goal=r.h<5?2:1,b=r.base;
  const why=z.why;
  if(top)why.push('涨停开，排队成交难');
  if(band<3)why.push('开幅不足 2%');
  if(!r.med)why.push('五日量待核');
  else if(ratio<1.5)why.push('竞价量偏低');
  if(money<5e6)why.push('撮合额不足 500 万');
  if(a.bid===null)why.push('五档不全');
  else if(a.bid<.5)why.push('买量占比不足一半');
  if(!s||!b)why.push('历史数据待核');
  else if(s[0]<20)why.push('相似样本不足 20 条');
  else{
   z.score=s[goal]/s[0];
   if(s[1]*b[0]<b[1]*s[0])why.push('晋级比例低于同板高');
   if(goal===2&&s[2]*b[0]<b[2]*s[0])why.push('到五板比例低于同板高');
   const peer=ref.bandBase;
   if(peer?.[0]&&s[goal]*peer[0]<peer[goal]*s[0])why.push('目标比例低于同开幅组')
  }
  if(!why.length)z.rank=1;
  return Object.assign(z,{ratio,money,ref,gap,band})
 }
 function ordered(d,map){
  return d.rows.filter(r=>r.h>=2).map(r=>evaluate(r,accept(d,r,map[r.k])?map[r.k]:null))
   .sort((a,b)=>b.rank-a.rank||(a.rank&&b.rank?(a.r.h>=5)-(b.r.h>=5)||b.score-a.score||b.ratio-a.ratio:0)||b.r.h-a.r.h||a.r.first-b.r.first||a.r.k.localeCompare(b.r.k))
 }
 return {valid,main,windowAt,accept,capture,evaluate,ordered,bands}
})();
if(typeof module!=='undefined'&&module.exports)module.exports=TideStreak;
