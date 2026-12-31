'use strict';
// Shared plan store for the two same-origin sites. Old tab transfers still import once.
const TideImports=(()=>{
 const PLAN='tide:t1-plan',INBOX='tide:incoming-v1';
 const get=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}};
 const erase=k=>{try{localStorage.removeItem(k)}catch{}};
 const between=(v,l,h)=>Number.isFinite(v)&&v>=l&&v<=h;
 const date=v=>typeof v==='string'&&/^20\d{6}$/.test(v)&&Number.isFinite(Date.parse(shortDate(v)))&&new Date(shortDate(v)).toISOString().startsWith(shortDate(v));
 const validRules=p=>p&&between(p.money,0,1e6)&&between(p.normal,.1,100)&&between(p.volume,.1,100)&&
  between(p.strong,0,20)&&between(p.strongVol,p.volume,100)&&between(p.buy,0,100)&&between(p.near,0,100)&&between(p.single,20,100);
 function valid(d){
  return d?.v===1&&date(d.base)&&(!d.target||date(d.target)&&d.target>d.base)&&validRules(d.rules)&&
   Array.isArray(d.items)&&d.items.length>0&&d.items.length<=500&&d.items.every(r=>
    r&&typeof r.k==='string'&&stockKey(r.k)&&digits(r.k)===2&&typeof r.n==='string'&&!/[<>\r\n]/.test(r.n)&&r.n.trim()&&r.n.length<30&&
    between(r.price,.01,100000)&&between(r.low,-20,20)&&between(r.high,r.low,20)&&
    between(r.med,.01,1e9)&&between(r.lots,.01,1e9)&&between(r.floor,0,1e5)&&between(r.trigger,0,1e5))&&
   new Set(d.items.map(r=>r.k)).size===d.items.length
 }
 function phaseOf(d){
  if(!valid(d))return 'invalid';
  const day=nowCN().slice(0,8);
  if(d.base>day||d.base<floorDay||d.target&&d.target<day)return 'invalid';
  if(d.base>floorDay)return 'preview';
  return day<=auctionDay&&(!d.target||d.target===auctionDay)?'active':'invalid'
 }
 const messages=[];
 function accept(){
  const here=new URL(location.href),today=nowCN().slice(0,8);
  let d=get(PLAN);
  if(phaseOf(d)==='invalid'){
   if(d)erase(PLAN);
   const pending=get('tide:outbox:plan');
   if(pending?.value&&phaseOf(pending.value)==='invalid'){erase('tide:outbox:plan');erase('tide:compare:plan')}
   d=null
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
  window.planPreview=phaseOf(d)==='preview';
  window.tidePlan=d;
  window.planSource='T1 计划';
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
  const d=window.tidePlan;
  if(d)add(shortDate(d.base)+' 收盘 → '+(d.target?shortDate(d.target):'下一交易日')+' · '+d.items.length+' 只'+(window.planPreview?' · 等待竞价日更新':'')+(get('tide:local-only')===d.at?' · 仅本机':get('tide:outbox:plan')?' · 待主机确认':''),window.hasWriteKey?'恢复默认计划':'取消本机计划',()=>{
   if(!confirm(window.hasWriteKey?'所有配对设备将恢复默认计划，持仓不变。继续？':'取消本机 T1 计划并重新读取已绑定的计划？持仓不变。'))return;
   if(window.hasWriteKey)TideLive.queue('plan',null);
   else erase('tide:rev:plan');
   erase('tide:local-only');erase(PLAN);localStorage.setItem('tide:list',JSON.stringify(specText([],[])));
   location.replace(location.pathname+'?view=plan')
  });
  box.hidden=!box.childElementCount;
 }
 return {accept,status,valid,validRules,phaseOf,current:()=>{const p=get(PLAN);return phaseOf(p)==='invalid'?null:p}}
})();
