'use strict';
// Incoming lists live only in the sending tab until the board has checked them.
const TideImports=(()=>{
 const PLAN='tide:t1-plan',INBOX='tide:incoming-v1';
 const get=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}};
 const erase=k=>{try{localStorage.removeItem(k)}catch{}};
 const between=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h;
 const date=v=>typeof v==='string'&&/^20\d{6}$/.test(v)&&Number.isFinite(Date.parse(shortDate(v)));
 const validRules=p=>p&&between(p.money,0,1e6)&&between(p.normal,.1,100)&&between(p.volume,.1,100)&&
  between(p.strong,0,20)&&between(p.strongVol,p.volume,100)&&between(p.buy,0,100)&&between(p.near,0,100)&&between(p.single,20,100);
 function valid(d){
  return d?.v===1&&date(d.base)&&(!d.target||date(d.target)&&d.target>d.base)&&validRules(d.rules)&&
   Array.isArray(d.items)&&d.items.length>0&&d.items.length<=500&&d.items.every(r=>
    r&&typeof r.k==='string'&&stockKey(r.k)&&digits(r.k)===2&&typeof r.n==='string'&&r.n.trim()&&r.n.length<30&&
    between(r.price,.01,100000)&&between(r.low,-20,20)&&between(r.high,r.low,20)&&
    between(r.med,.01,1e9)&&between(r.lots,.01,1e9)&&between(r.floor,0,1e5)&&between(r.trigger,0,1e5))&&
   new Set(d.items.map(r=>r.k)).size===d.items.length
 }
 const messages=[];
 function accept(){
  const here=new URL(location.href),today=nowCN().slice(0,8);
  let d=get(PLAN);
  if(!valid(d)||d.base<floorDay||d.base===floorDay&&(today>auctionDay||d.target&&d.target!==auctionDay)){
   erase(PLAN);d=null
  }
  if(here.searchParams.get('from')==='t1'){
   here.searchParams.delete('from');
   history.replaceState(null,'',here);
   try{
    const raw=sessionStorage.getItem(INBOX);sessionStorage.removeItem(INBOX);
    const next=JSON.parse(raw);
    if(!valid(next)||!between(Date.now()-next.at,-5000,300000)||next.base>today){
     messages.push('T1 名单无效或传输已超时，未更改计划。请回到次日计划重发。')
    }else if(next.base<floorDay||next.base===floorDay&&(today>auctionDay||next.target&&next.target!==auctionDay)){
     messages.push('T1 与观潮的交易日期不符，原计划未变。请核对收盘日后再发送。')
    }else{
     localStorage.setItem(PLAN,JSON.stringify(next));d=next;
     if(window.hasWriteKey)TideLive.queue('plan',next);
     else messages.push('本机已接收。要同步到手机，请在发送端打开一次私人双向绑定入口。')
    }
   }catch{messages.push('接收失败，原计划未变。请允许浏览器保存网站数据。')}
  }
  if(!d)return;
  if(d.base>floorDay){
   messages.push('已暂存 '+shortDate(d.base)+' 收盘的 '+d.items.length+' 只标的。观潮交易日更新后自动启用，暂未并入当前竞价。');return
  }
  window.tidePlan=d;
  window.planSource='T1 本机计划';
  window.activePlan=d.items.map(r=>({...r,rules:d.rules,group:'计划内'}));
  window.planNames=Object.fromEntries(d.items.map(r=>[r.k,r.n]));
  window.planEntry=true;
 }
 function status(){
  const box=document.getElementById('localStatus');
  box.replaceChildren();
  const add=(label,reset,fn)=>{
   const line=document.createElement('div');line.textContent=label;
   if(reset){
    const b=document.createElement('button');b.type='button';b.className='minor';b.textContent=reset;b.onclick=fn;line.append(b)
   }
   box.append(line)
  };
  messages.forEach(m=>add(m));
  if(window.tidePlan)add('T1 计划 '+window.tidePlan.items.length+' 只 · 交易日更换后失效。',window.hasWriteKey?'恢复默认计划':'取消本机计划',()=>{
   if(!confirm(window.hasWriteKey?'所有配对设备将恢复默认计划，持仓不变。继续？':'取消本机 T1 计划并重新读取已绑定的计划？持仓不变。'))return;
   if(window.hasWriteKey)TideLive.queue('plan',null);
   erase(PLAN);localStorage.setItem('tide:list',JSON.stringify(specText([],[])));
   location.replace(location.pathname+'?view=plan')
  });
  box.hidden=!box.childElementCount;
 }
 return {accept,status,valid,validRules}
})();
