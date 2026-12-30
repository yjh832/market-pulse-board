'use strict';
const TideLadder=(()=>{
 const core=TideStreak,id=x=>document.getElementById(x),str=safe;
 const time=t=>String(t).padStart(6,'0').replace(/(..)(..)(..)/,'$1:$2:$3');
 const label=h=>h===1?'首板':h+' 板';
 const pct=(n,b)=>b?(n/b*100).toFixed(1)+'%':'—';
 const count=(s,i)=>!s?.[0]||s[i]==null?'—':pct(s[i],s[0])+'（'+s[i]+'/'+s[0]+'）';
 let data=null,snaps={},height=0,focus=false,busy=false,error='',request=null,lastLoad=0;
 const key='ladder:quotes:v1',stored='ladder:market:v1';
 const auctionOpen=()=>!id('auction').hidden&&document.querySelector('[data-a="ladder"]').classList.contains('active');
 const stale=()=>nowCN().slice(0,8)>data.day;
 const days=d=>shortDate(d.prior)+' 收盘 · 沪深主板';
 function acceptData(d){
  if(!core.valid(d)||d.day<data?.day||d.day===data?.day&&d.prior<data.prior)return false;
  if(!data||d.day!==data.day||d.prior!==data.prior){snaps={};height=0;focus=false}
  data=d;save(stored,d);
  const cache=read(key,null);
  if(cache?.day===d.day)merge(cache,false);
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
  if(packet.market&&(!data||packet.market.day>data.day)&&acceptData(packet.market))paint();
  merge(packet)
 }
 function requestData(force=false){
  if(request||!force&&Date.now()-lastLoad<60000)return request;
  lastLoad=Date.now();
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),8000);
  request=fetch('./ladder-data.json?v='+floorDay,{cache:'no-store',credentials:'omit',signal:ctrl.signal})
   .then(r=>{if(!r.ok)throw Error();return r.json()})
   .then(d=>{
    if(data&&d.day<data.day)return;
    if(!acceptData(d))throw Error();
    error=''
   }).catch(()=>{error='梯队数据暂不可用。'}).finally(()=>{
    clearTimeout(timer);request=null;paint();collect()
   });
  return request
 }
 async function collect(){
  if(!data||busy||!core.windowAt(data,nowCN())||document.hidden)return;
  const d=data,pool=d.rows.filter(r=>r.h>=2);busy=true;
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
  return data&&!stale()&&!id('ladder').hidden&&nowCN()>=data.day+'093000'?data.rows.map(r=>r.k):[]
 }
 function kline(bars,name){
  if(!bars?.length)return '';
  const hi=Math.max(...bars.map(a=>a[2])),lo=Math.min(...bars.map(a=>a[3])),vol=Math.max(...bars.map(a=>a[4]));
  const y=p=>5+69*(hi-p)/Math.max(1,hi-lo);
  const body=bars.map(([o,c,h,l,v],i)=>{
   const x=10+18*i,color=c>=o?'#d34a43':'#07816b';
   return `<g stroke="${color}" fill="${color}"><path d="M${x} ${y(h)}V${y(l)}"/><rect x="${x-5}" y="${Math.min(y(c),y(o))}" width="10" height="${Math.max(1,Math.abs(y(c)-y(o)))}"/><path opacity=".65" stroke-width="10" d="M${x} 105v-${20*v/vol}"/></g>`
  }).join('');
  return `<figure><figcaption>${str(name)} · 12 日量价</figcaption><svg viewBox="0 0 218 107" role="img" aria-label="${str(name)} 日 K 线与成交量"><path stroke="#dbe6e9" d="M0 80H218 M0 39H218" stroke-dasharray="3 3"/>${body}</svg></figure>`
 }
 function compare(z){
  const {r,ref,band}=z,f=r.f;
  if(!f||!ref)return '<p>日线或涨停价未核实，暂不参与筛选。</p>';
  const s=ref.s,yes=ref.examples.find(x=>x.out>r.h),goal=r.h<5;
  const examples=ref.examples.map(a=>{
   const result=a.out===r.h?'次日断板':goal?'至少五板':'次日晋级';
   return `<li><b>${result}</b>　${str(a.n)} ${str(a.c)} · ${shortDate(a.d)} · ${time(a.first)} 首封 · 量 ${a.vol.toFixed(2)} 倍 · 实体 ${a.body.toFixed(2)}%</li>`
  }).join('');
  return `<div class="ld-compare">
   <p>${f.startOne?'首板一字':'首板换手'} · 启动前 5 日 ${pc(f.lead)} · 首板${f.br?'突破':'未过'}此前 15 日高点 · 首板量 ${f.firstV.toFixed(2)} 倍</p>
   <p>${label(r.h)}实体 ${f.body.toFixed(2)}% · 下影 ${f.wick.toFixed(2)}% · 当日量 ${f.vol.toFixed(2)} 倍 · 近 5 日中位量 ${nfmt(r.med)} 手</p>
   <div class="ld-charts">${kline(r.b,r.n)}${yes?kline(yes.b,yes.n+' · '+shortDate(yes.d)):''}</div>
   <p>同为 ${r.h} 板 · ${f.one?'一字':'非一字'} · ${core.bands[band]} · 相似 ${s[0]} 条${s[0]<20?'，样本少，仅供核对':''}</p>
   <p>全部同板高样本中，次日晋级 ${count(r.base,1)}${goal?'，走到五板 '+count(r.base,2):'，已达五板只看续板'}。</p>
   ${band&&ref.bandBase?'<p>同板高、同开幅组的'+(goal?'到五板':'晋级')+'比例 '+count(ref.bandBase,goal?2:1)+'。</p>':''}
   <ul>${examples}</ul>${s[0]&&!yes?'<p>本组没有达到目标板高的案例。</p>':''}${s[0]&&!ref.examples.some(a=>a.out===r.h)?'<p>本组没有次日断板案例。</p>':''}
  </div>`
 }
 function symbol(r){
  return `<button class="ld-symbol" data-symbol="${r.k}" title="打开分时">${str(r.n)} <span>↗</span></button><small>${r.k.slice(2)} · ${str(r.industry||'行业待核')}</small>`
 }
 function history(z,prefix){
  const {r,ref}=z;
  if(!ref)return '<small>历史数据待核</small>';
  return `<div class="ld-stat"><span>次日晋级 <b>${count(ref.s,1)}</b></span>${r.h<5?'<span>连至五板 <b>'+count(ref.s,2)+'</b></span>':'<span>已达五板</span>'}</div>
   <details data-case="${prefix+r.k}"><summary>${core.bands[z.band]} · 相似 ${ref.s[0]} 条${ref.s[0]<20?'（样本不足）':''} · 查看 K 线与案例</summary>${compare(z)}</details>`
 }
 function progress(r){
  const q=quotes[r.k];
  if(stale()||!q||q.time<data.day+'093000'||q.time.slice(0,8)!==data.day||Math.round(q.prev*100)!==r.p||!(q.up>q.prev))return '';
  const at=q.px===q.up;
  const state=at?(q.time.slice(8)>='150000'?'收盘晋级':'暂在涨停价'):q.hi===q.up?'触板回落':'未在涨停价';
  return `<small class="${cls(q.pct)}">${clockOf(q.time)} · ${pc(q.pct)} · ${state}</small>`
 }
 function stock(r){
  const f=r.f;
  return `<article class="ld-stock"><div>${symbol(r)}${progress(r)}</div>
   <div class="ld-info"><div>${(r.p/100).toFixed(2)} 元 · 换手 ${r.turn.toFixed(2)}%${f?' · '+f.vol.toFixed(2)+' 倍量':''}</div>
   <small>首封 ${time(r.first).slice(0,5)} · 末封 ${time(r.last).slice(0,5)} · 开板 ${r.breaks} 次</small>
   ${f?.one?'<span class="ld-warn">一字板 · 成交受限</span>':r.first>=130000?'<span class="ld-warn">午后首封</span>':r.breaks>=3?'<span class="ld-warn">多次开板</span>':''}</div>
   ${r.h>1?'<div class="ld-history">'+history(core.evaluate(r,null),'s')+'</div>':''}</article>`
 }
 function render(el,html){
  if(el._ladderHTML===html)return;
  const open=new Set([...el.querySelectorAll('details[open]')].map(v=>v.dataset.case));
  const focusKey=el.contains(document.activeElement)?document.activeElement.closest('details')?.dataset.case:null;
  el.innerHTML=html;el._ladderHTML=html;
  for(const item of el.querySelectorAll('details')){
   item.open=open.has(item.dataset.case);
   if(item.dataset.case===focusKey)item.querySelector('summary').focus({preventScroll:true})
  }
 }
 function study(){
  const h=data.study;
  return `<details class="ld-rules" data-case="method"><summary>样本来源与筛选口径</summary>
   <p>东财收盘涨停池 · 腾讯竞价快照 · 同花顺历史涨停池与新浪日线。仅含沪深主板，剔除 ST、退市整理及新股特殊交易阶段。板高按收盘连续涨停计。</p>
   <p>${shortDate(h.start)} 至 ${shortDate(h.last)} 共 ${nfmt(h.n)} 条二板及以上记录，结果核至 ${shortDate(h.end)}。按股票和日期计，同一轮行情可贡献不同板高的记录。剔除价格冲突、缺失及观察期未满样本。</p>
   <p>同板高、同为一字或非一字，按首板和当日相对量、启动前 5 日涨幅、突破前 15 日高点、实体、下影、首板是否一字、首封和末封时间的差异取最多 40 条，综合差异超过 6 的记录不采用。量倍数均与此前 5 日成交量中位数比较，实体和下影按前收计算。</p>
   <p>综合差异按绝对差求和。两项量倍数先取自然对数再乘 1.2，实体、下影各除以 4，前期涨幅除以 10（均按百分点），两次封板时间按交易分钟分别除以 80 和 100。突破状态不同加 0.8，首板一字状态不同加 1.4。</p>
   <p>次日晋级按次日收盘仍涨停计算。五板指从当前板高连续涨停至至少五板。竞价后按低开、0%–不足 2%、2%–不足 5%、5% 至涨停前、涨停开分组。历史开盘价可核对，历史竞价量和五档未纳入相似度。</p>
   <p>这是历史频数，未验证实际成交或收益。相似度与门槛为观察规则，一字板可能买不到，开板后也可能迅速回落。</p></details>`
 }
 function ladder(){
  const container=id('ladderBody');
  if(!data){container.textContent=error||'正在读取主板涨停池…';return}
  const groups=new Map();
  for(const r of data.rows){if(!groups.has(r.h))groups.set(r.h,[]);groups.get(r.h).push(r)}
  const levels=Array.from(groups.keys()).sort((a,b)=>b-a),multi=data.rows.filter(r=>r.h>1).length;
  const buttons=[0,...levels].map(n=>`<button data-level="${n}" aria-pressed="${n===height}">${n?label(n):'全部'} <b>${n?groups.get(n).length:data.rows.length}</b></button>`).join('');
  const sections=levels.filter(n=>!height||n===height).map(n=>`<section class="ld-tier ${n===1?'ld-first':''}"><h3>${label(n)} <span>${groups.get(n).length} 只</span></h3><div>${groups.get(n).map(stock).join('')}</div></section>`).join('');
  render(container,`<div class="ld-top"><div><small>${days(data)}</small><h2>最高 ${levels[0]||0} 板 <span>连板 ${multi} 只 · 首板 ${groups.get(1)?.length||0} 只</span></h2></div>
    <button data-open-streak>二板及以上竞价 →</button></div>
    ${stale()?'<p class="callout">历史梯队 · 尚无当日数据，暂停竞价筛选。</p>':error?'<p class="callout">正在使用缓存，请核对日期。</p>':''}
    <div class="ld-tabs">${buttons}</div>
    <p class="ld-note">按前收板高分组，同板按首封时间排列。盘中跟踪原名单，点股票看分时。下列比例只比较收盘形态。</p>
    ${sections}${study()}`)
 }
 function auctionRow(z,done){
  const {r,a}=z;
  const state=!a?(done?'缺快照':'待竞价'):stale()?'历史记录':z.rank?'重点观察':z.band===5?'涨停开盘':'暂不入选';
  const facts=a?`<div class="ld-facts"><b class="${cls(z.gap)}">${pc(z.gap)}</b> · ${cash(z.money)}元 · ${nfmt(a.v)} 手
   <small>占五日中位量 ${z.ratio===null?'待核':z.ratio.toFixed(2)+'%'} · 五档买量 ${a.bid===null?'待核':pct(a.bid,1)}</small>
   <small>${clockOf(a.tm)} 快照 · ${(a.o/100).toFixed(2)} 元</small></div>`:
   `<div class="ld-facts">昨收 ${(r.p/100).toFixed(2)} 元<small>${r.f?.one?'昨日一字 · ':''}首封 ${time(r.first)} · 开板 ${r.breaks} 次</small><small>五日中位量 ${r.med?nfmt(r.med)+' 手':'待核'}</small></div>`;
  return `<article class="ld-auction ${z.rank&&!stale()?'ld-hit':''}"><div>${symbol(r)}<div class="ld-badge">${r.h} 进 ${r.h+1} · ${state}</div></div>${facts}
   <div class="ld-history">${history(z,'a')}</div>
   ${a?'<div class="ld-reason">'+(z.why.length?z.why.join(' · '):'量价和五档达标，历史比例通过两组对比')+'</div>':''}</article>`
 }
 function auction(){
  id('bookRules').hidden=true;
  id('explain').textContent='09:25 至 09:30 前撮合。高开至少 2% 且未涨停，撮合估算额至少 500 万元，竞价量占最近五日中位量至少 1.5%，完整五档买量占比至少 50%。同开幅组相似样本至少 20 条，晋级和到五板比例均不低于同板高整体，目标比例也不低于同板高同开幅组。先列达标者，按到五板比例排序，已达五板的另按晋级比例排序。委托可撤。';
  const box=id('atable');
  if(!data){id('aucmsg').textContent=error||'读取主板梯队中…';id('ascope').textContent='';box.replaceChildren();box._ladderHTML=null;return}
  const x=nowCN(),done=x>=data.day+'093000';
  const rows=core.ordered(data,snaps),hits=rows.filter(z=>z.rank),valid=rows.filter(z=>z.a).length;
  const msg=stale()?'历史竞价 · 已过期':done?'竞价结束 · 不用盘中量补填':core.windowAt(data,x)?'核对竞价快照中':'等待 09:25 撮合 · 目前只显示历史形态';
  id('auctiondate').textContent=shortDate(data.day)+' · 主板';
  id('aucmsg').textContent=msg+'。有效 '+valid+'/'+rows.length+' 只'+(stale()||!valid?'':' · 重点观察 '+hits.length+' 只');
  id('ascope').textContent=days(data)+' · 二板及以上。主机联网时可补同步，本机采集请保持页面在前台。';
  const display=focus?hits:rows;
  const control=`<div class="ld-tabs"><button data-focus="0" aria-pressed="${!focus}">全部 ${rows.length}</button>${valid&&!stale()?'<button data-focus="1" aria-pressed="'+focus+'">重点观察 '+hits.length+'</button>':''}<button data-page="ladder">看收盘梯队</button></div>`;
  if(box._ladderHTML&&!box.querySelector('.ld-tabs'))box._ladderHTML=null;
  render(box,control+(display.map(z=>auctionRow(z,done)).join('')||'<p class="hint">'+(focus?'没有同时满足条件的标的。':'该日暂无主板连板股。')+'</p>')+study())
 }
 function paint(){
  if(!id('ladder').hidden)ladder();
  if(auctionOpen())auction()
 }
 function start(){
  const cached=read(stored,null);
  if(cached&&core.valid(cached))acceptData(cached);
  requestData();
  document.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b)return;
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
   if(x.slice(8,12)==='0930')paint()
  },10000)
 }
 return {start,keys,receive,paint,auction,reload}
})();
