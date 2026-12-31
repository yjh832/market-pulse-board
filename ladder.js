'use strict';
const TideLadder=(()=>{
 const core=TideStreak,id=x=>document.getElementById(x),str=safe;
 const time=t=>String(t).padStart(6,'0').replace(/(..)(..)(..)/,'$1:$2:$3');
 const label=h=>h===1?'首板':h+' 板';
 const pct=(n,b)=>b?(n/b*100).toFixed(1)+'%':'—';
 let data=null,sync=null,snaps={},height=0,focus=false,busy=false,error='',request=null,lastLoad=0;
 const key='ladder:quotes:v2',stored='ladder:market:v2';
 const auctionOpen=()=>!id('auction').hidden&&document.querySelector('[data-a="ladder"]').classList.contains('active');
 const stale=()=>nowCN().slice(0,8)>data.day;
 const days=d=>shortDate(d.prior)+' 收盘 · 沪深主板';
 function acceptData(d){
  if(!core.valid(d)||d.day<data?.day||d.day===data?.day&&d.prior<data.prior)return false;
  if(!data||d.day!==data.day||d.prior!==data.prior){snaps={};sync=null;height=0;focus=false}
  const previous=data?.prior;
  data=d;save(stored,d);
  if(previous!==d.prior&&d.rows.some(r=>r.h>=3&&!quotes[r.k])){
   // The first fetch of the ladder often finishes just after the indices.
   setTimeout(()=>{if(!document.hidden&&data===d&&d.rows.some(r=>r.h>=3&&!quotes[r.k]))refresh(true)},100)
  }
  const cache=read(key,null);
  if(cache?.day===d.day)merge(cache,false);
  const state=read('ladder:locked:v2',null);if(state?.day===d.day)sync=state;
  return true
 }
 function merge(pack,redraw=true){
  if(!data||pack?.day!==data.day||!pack.rows)return;
  let changed=false;
  for(const r of data.rows){
   const a=pack.rows[r.k];
   if(core.accept(data,r,a)&&a.tm<=nowCN()&&(!snaps[r.k]||snaps[r.k].tm<a.tm)){
    snaps[r.k]=a;changed=true
   }
  }
  if(changed){save(key,{day:data.day,rows:snaps});if(redraw)paint()}
 }
 function receive(packet){
  if(!packet)return;
  if(packet.market&&(!data||packet.market.day>data.day||packet.market.day===data.day&&packet.market.prior>data.prior)&&acceptData(packet.market))paint();
  if(packet.day===data?.day&&Object.prototype.hasOwnProperty.call(packet,'locked')){
   sync={day:packet.day,locked:packet.locked,latest:packet.latest,final:packet.final};
   save('ladder:locked:v2',sync)
  }
  merge(packet,false);paint();TideDay.update()
 }
 function requestData(force=false){
  if(request||!force&&Date.now()-lastLoad<60000)return request;
  lastLoad=Date.now();
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),8000);
  request=fetch('./ladder-data.json?v=tiers29-'+floorDay,{cache:'no-store',credentials:'omit',signal:ctrl.signal})
   .then(r=>{if(!r.ok)throw Error();return r.json()})
   .then(d=>{
    if(data&&(d.day<data.day||d.day===data.day&&sync))return;
    if(!acceptData(d))throw Error();
    error=''
   }).catch(()=>{error='梯队数据暂不可用。'}).finally(()=>{
    clearTimeout(timer);request=null;paint();TideDay.update();collect()
   });
  return request
 }
 async function collect(){
  if(!data||busy||!core.windowAt(data,nowCN())||document.hidden)return;
  const d=data,pool=core.pool(d);busy=true;
  try{
   for(const block of pieces(pool,70)){
    const keys=block.map(r=>r.k);
    const quotes=decodeQuotes(await getText(qurl(keys),'gbk'),keys);
    const rows={},stamp=nowCN();
    for(const r of block){
     const a=core.capture(d,r,quotes[r.k],stamp);
     if(a)rows[r.k]=a
    }
    merge({day:d.day,rows})
   }
  }catch{}finally{busy=false}
 }
 const reload=()=>{requestData(true);collect()};
 function keys(){
  if(!data)return [];
  const full=!stale()&&!id('ladder').hidden&&nowCN()>=data.day+'093000';
  return data.rows.filter(r=>full||r.h>=3).map(r=>r.k)
 }
 const leadKeys=()=>data?data.rows.filter(r=>r.h>=3).map(r=>r.k):[];
 function sizeLeaders(){
  const box=id('leadRows'),n=box.childElementCount,w=box.clientWidth;
  if(!n||!w)return;
  // Balance the final rows, e.g. 5 becomes 3+2, 9 becomes 3+3+3.
  const limit=w>=900?4:w>=640?3:w>=430||n>3&&w>=266?2:1;
  const columns=Math.ceil(n/Math.ceil(n/limit));
  box.style.setProperty('--columns',String(columns))
 }
 function updateLine(k){
  const slot=id('leadRows').querySelector('[data-symbol="'+k+'"] .lead-chart');
  if(!slot||!data)return;
  slot.innerHTML=quotes[k]?.time.slice(0,8)>=data.prior?spark(k,'lead'):'<small class="spark-empty">分时待更新</small>'
 }
 function leaders(){
  const box=id('leadRows'),date=id('leadDate');
  if(!data){box.textContent=error||'正在读取梯队…';return}
  const pick=decision().choice;
  const rows=data.rows.filter(r=>r.h>=3).sort((a,b)=>b.h-a.h||Number(b.k===pick)-Number(a.k===pick));
  date.textContent=dateOf(data.prior)+' 收盘 · '+rows.length+' 只';
  const html=rows.map(r=>{
   const q=quotes[r.k],current=q&&q.time.slice(0,8)>=data.prior;
   const badge=r.k===pick?' ld-gold':'';
   const tag=r.theme?.label||r.industry||r.k.slice(2);
   const price=current?fmt(r.k,q.px):fmt(r.k,r.p/100);
   const stamp=current?dateOf(q.time)+' '+clockOf(q.time):dateOf(data.prior)+' 收盘';
   return '<button type="button" class="lead-stock'+badge+'" data-name="'+str(r.n)+'" data-tier="'+r.h+' 板" data-symbol="'+r.k+'" aria-current="'+(selected===r.k)+'" title="'+str(r.n)+' · '+stamp+'">'+
    '<span class="lead-body"><span class="lead-info"><span class="lead-name"><span class="lead-height">'+r.h+'板</span><b>'+str(r.n)+'</b></span><small class="lead-sector">'+str(tag)+'</small></span>'+
    '<span class="lead-value"><b>'+price+'</b><small class="'+(current?cls(q.pct):'')+'">'+(current?pc(q.pct):'收盘价')+'</small></span>'+
    '<span class="lead-chart"></span></span></button>'
  }).join('')||'<small class="lead-empty">该日没有三板及以上主板标的</small>';
  if(box._last===html)return;
  const focused=box.contains(document.activeElement)?document.activeElement.dataset.symbol:'';
  box.innerHTML=html;box._last=html;
  sizeLeaders();
  for(const r of rows)updateLine(r.k);
  if(focused)box.querySelector('[data-symbol="'+focused+'"]')?.focus({preventScroll:true})
 }
 function symbol(r){
  return '<button class="ld-symbol" data-tier="'+label(r.h)+'" data-symbol="'+r.k+'" title="查看分时、日 K 和逐日复盘">'+str(r.n)+' <span>↗</span></button><small>'+r.k.slice(2)+' · '+str(r.theme?.label||r.industry||'行业待核')+'</small>'
 }
 function progress(r){
  const q=quotes[r.k];
  if(stale()||!q||q.time<data.day+'093000'||q.time.slice(0,8)!==data.day||Math.round(q.prev*100)!==r.p||!(q.up>q.prev))return '';
  const state=q.px===q.up?(q.time.slice(8)>='150000'?'收盘晋级':'暂在涨停价'):q.hi===q.up?'触板回落':'未在涨停价';
  return '<small class="'+cls(q.pct)+'">'+clockOf(q.time)+' · '+pc(q.pct)+' · '+state+'</small>'
 }
 function decision(){
  const x=nowCN(),pre=x<data.day+'092500',done=x>=data.day+'093000',old=stale();
  const review=core.review(data,snaps),first=sync?.locked===undefined?core.close(data):sync.locked;
  const choice=old?null:pre?first:sync?.final?sync.final.pick?.k||null:review.choice;
  const base=data.rows.find(r=>r.k===first),winner=data.rows.find(r=>r.k===choice);
  const cnt=review.list.length;
  let note='';
  if(old)note='历史梯队已过期，等待主机同步。';
  else if(pre)note=winner?'收盘首选 · 等下一交易日 09:25 复核':'收盘暂无符合条件的主线标的';
  else if(!review.complete&&!sync?.final?.pick)note=done?'竞价快照不齐，取消金框':'正在核对全组竞价';
  else if(!winner)note='未通过竞价复核，今日暂无金框';
  else note=(base?.k===choice?'竞价保留':base?'竞价换选':'竞价新选')+(done?' · 已定稿':' · 09:30 定稿');
  if(!pre&&!old&&base)note='昨选 '+base.n+' · '+note;
  return {review,winner,choice,pre,done,note,cnt}
 }
 const mark=(r,d)=>r.k===d.choice?' ld-gold':'';
 function reason(r,d){
  if(r.k!==d.choice)return '';
  const t=r.theme;
  if(!t)return '';
  const z=d.review.list.find(z=>z.r.k===r.k);
  const sparse=z?.a&&r.refs?.[z.band]?.s?.[0]<20;
  const desc=d.pre?'同题材 '+(t.peers.length+1)+' 只涨停':(sparse?'分组交叉复核':'量价及板块联动通过');
  return '<div class="ld-pick">'+str(d.pre?'收盘观察':'竞价观察')+' · '+str(t.label)+'主线 · '+str(t.role)+' · '+desc+(r.f?.one?' · 前收一字，成交受限':'')+'</div>'
 }
 function stock(r,d){
  return '<article class="ld-stock'+mark(r,d)+'"><div>'+symbol(r)+progress(r)+'</div><div class="ld-info">'+(r.p/100).toFixed(2)+' 元 · 换手 '+r.turn.toFixed(2)+'%<small>首封 '+time(r.first).slice(0,5)+' · 开板 '+r.breaks+' 次'+(r.f?.one?' · 一字板':'')+'</small></div>'+reason(r,d)+'</article>'
 }
 function recap(){
  const a=sync?.latest;if(!a?.final)return '';
  const fmt=p=>!p?'空缺':str(p.n)+' '+(p.up===true?'晋级':p.up===false?'断板':'待核');
  return '<p class="ld-note">'+dateOf(a.day)+' 复核 · 收盘选 '+fmt(a.pick)+' · 竞价选 '+(a.final.valid<a.final.total?'缺数据':fmt(a.final.pick))+'</p>'
 }
 function render(el,html){
  if(el._ladderHTML===html&&el.querySelector('.ld-tabs'))return;
  el.innerHTML=html;el._ladderHTML=html
 }
 function ladder(){
  const container=id('ladderBody');
  if(!data){container.textContent=error||'正在读取主板涨停池…';return}
  const d=decision(),groups=new Map();
  for(const r of data.rows){if(!groups.has(r.h))groups.set(r.h,[]);groups.get(r.h).push(r)}
  const levels=Array.from(groups.keys()).sort((a,b)=>b-a);
  const buttons=[0,...levels].map(n=>'<button data-level="'+n+'" aria-pressed="'+(n===height)+'">'+(n?label(n):'全部')+' <b>'+(n?groups.get(n).length:data.rows.length)+'</b></button>').join('');
  const sections=levels.filter(n=>!height||n===height).map(n=>{
   const group=groups.get(n).slice().sort((a,b)=>Number(b.k===d.choice)-Number(a.k===d.choice));
   return '<section class="ld-tier"><h3>'+label(n)+' <span>'+group.length+' 只</span></h3><div>'+group.map(r=>stock(r,d)).join('')+'</div></section>'
  }).join('');
  const jump=d.winner?'<button data-gold>★ '+str(d.winner.n)+'</button>':'';
  render(container,'<div class="ld-top"><div><small>'+days(data)+'</small><h2>最高 '+(levels[0]||0)+' 板 <span>连板 '+d.cnt+' 只 · 首板 '+(groups.get(1)?.length||0)+' 只</span></h2></div><button data-open-streak>二板及以上竞价 →</button></div>'+
   '<div class="ld-tabs">'+buttons+jump+'</div><p class="ld-note">'+str(d.note)+'</p>'+recap()+sections+'<p class="ld-note">主线按最近 3 个交易日的主板涨停原因归类。金框仅供观察，不代表可成交或盈利。数据来自东财、同花顺、新浪和腾讯。</p>')
 }
 function auctionRow(z,d){
  const {r,a}=z;
  const facts=a?'<div class="ld-facts"><b class="'+cls(z.gap)+'">'+pc(z.gap)+'</b> · '+cash(z.money)+'元<small>量占比 '+(z.ratio===null?'待核':z.ratio.toFixed(2)+'%')+' · 买量 '+(a.bid===null?'待核':pct(a.bid,1))+'</small><small>'+clockOf(a.tm)+(z.band===5?' · 涨停开':'')+'</small></div>':
   '<div class="ld-facts">昨收 '+(r.p/100).toFixed(2)+' 元<small>'+r.h+' 进 '+(r.h+1)+' · '+(d.done?'缺快照':'待竞价')+'</small></div>';
  return '<article class="ld-auction'+mark(r,d)+'"><div>'+symbol(r)+TidePaths.inline(r.k,data.day)+(a?'<small>'+r.h+' 进 '+(r.h+1)+'</small>':'')+'</div>'+facts+reason(r,d)+'</article>'
 }
 function auction(){
  id('bookRules').hidden=true;
  id('explain').textContent='主板二板及以上，取近三日有持续性、当日不少于 3 只涨停的活跃概念。竞价比较高开 2% 至涨停前、撮合额至少 500 万、占五日中位量至少 1.5%、完整五档买量占比至少 50% 的标的。同题材至少六成同伴有报价且至少半数高开，结合历史晋级和到五板表现，最多保留一只。细分样本不足 20 条时，需同板高的相似形态组和同开幅组各至少 20 条，晋级及目标比例均不低于基准。历史无完整竞价量及五档，实际复核另存。';
  const box=id('atable');
  if(!data){id('aucmsg').textContent=error||'读取主板梯队中…';id('ascope').textContent='';box.replaceChildren();box._ladderHTML=null;return}
  const d=decision();
  id('auctiondate').textContent=(data.day>nowCN().slice(0,8)||data.prior>floorDay&&!d.review.valid?'下一交易日':shortDate(data.day))+' · 主板';
  id('aucmsg').textContent=d.note+(d.pre?'':' · 有效 '+d.review.valid+'/'+d.cnt);
  id('ascope').textContent=days(data)+' · 二板及以上';
  const sorted=d.review.list.sort((a,b)=>Number(b.r.k===d.choice)-Number(a.r.k===d.choice));
  const control='<div class="ld-tabs"><button data-focus="0" aria-pressed="'+(!focus)+'">全部 '+d.cnt+'</button><button data-focus="1" aria-pressed="'+focus+'">只看金框</button><button data-page="ladder">看收盘梯队</button></div>';
  render(box,control+(sorted.filter(z=>!focus||z.r.k===d.choice).map(z=>auctionRow(z,d)).join('')||'<p class="hint">'+(focus?'暂无金框标的。':'该日暂无主板连板股。')+'</p>'))
 }

 function paint(){
  leaders();
  if(!id('ladder').hidden)ladder();
  if(auctionOpen())auction()
 }
 function start(){
  const cached=read(stored,null);
  if(cached&&core.valid(cached))acceptData(cached);
  new ResizeObserver(sizeLeaders).observe(id('leadRows'));
  leaders();requestData();
  document.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b)return;
   if(b.hasAttribute('data-gold')){height=0;ladder();id('ladderBody').querySelector('.ld-gold')?.scrollIntoView({block:'center'})}
   if(b.dataset.level!==undefined){height=Number(b.dataset.level);ladder()}
   if(b.dataset.focus!==undefined){focus=b.dataset.focus==='1';auction()}
   if(b.hasAttribute('data-open-streak')){
    document.querySelector('[data-a="ladder"]').click();showPage('auction');
    id('auction').scrollIntoView({block:'start'})
   }
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){collect();paint()}});
  setInterval(()=>{
   if(document.hidden)return;
   const x=nowCN();
   if(!data||stale()){paint();requestData();return}
   if(core.windowAt(data,x)){collect();paint()}
   if(data.prior<x.slice(0,8)&&x.slice(8)>='151000'&&x.slice(10,12)%5===0&&x.slice(12)<10)TideLive.request()
   if(x.slice(8,12)==='0930')paint()
  },10000)
 }
 function asOf(k,d){return data?.prior===d?data.rows.find(r=>r.k===k):null}
 return {start,keys,receive,paint,auction,reload,asOf,leaders,leadKeys,updateLine}
})();
