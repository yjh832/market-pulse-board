const $=id=>document.getElementById(id), $$=s=>Array.from(document.querySelectorAll(s));
const save=(key,val)=>{try{localStorage.setItem('tide:'+key,JSON.stringify(val))}catch{}};
const read=(key,d)=>{try{return JSON.parse(localStorage.getItem('tide:'+key))??d}catch{return d}};
const spec=parseSpec(read('list',''));
let watch=[],positionNames={};
let preview=!!window.planPreview;
let plan=window.tidePlan?window.activePlan:nowCN().slice(0,8)>auctionDay?[]:(window.activePlan||spec.plan);
if(!preview&&(window.activePlan||spec.watch.length))save('list',specText([],plan));
const nameStore='names:'+auctionDay;
if(!preview&&window.planNames)save(nameStore,window.planNames);
let planNames=window.planNames||read(nameStore,{});
let hasPlan=plan.length>0;
const expired=nowCN().slice(0,8)>auctionDay;
let planTitle='计划内'+(hasPlan?' '+plan.length:'');
const openView=new URLSearchParams(location.search).get('view');
const onMarket=openView==='market'||openView==='watch';
const viewPlan=hasPlan&&!onMarket&&(openView==='plan'||window.planHandoff&&!window.watchEntry||currentWindow(nowCN()));
const syncState=window.planSource||'本机缓存';
$('planbar').hidden=false;
$('planstate').textContent=hasPlan?dateOf(auctionDay)+' · '+syncState+' · '+plan.length+' 只':expired?'等待新计划':'本机未导入个人计划';
$('recover').textContent=hasPlan?'查看计划':'导入链接';
$('retry').hidden=!window.planSyncFailed;
$('retry').onclick=()=>location.reload();
document.querySelector('[data-a=plan]').textContent=planTitle;
document.querySelector('[data-set=watch]').textContent=watch.length?'持仓 '+watch.length:'持仓';
const planButton=document.querySelector('[data-set=plan]');
planButton.textContent=preview?'次日计划 '+plan.length:expired?'计划过期':planTitle;
if(preview)$('planstate').textContent='T1 次日计划 · '+plan.length+' 只';
function planNote(){
 if(!window.tidePlan||window.watchUnsaved)return;
 if(window.planSyncFailed)$('daynote').textContent='已载入 T1 计划，默认计划暂不可用。';
 else if(expired)$('daynote').hidden=true;
 $('handoff').hidden=true
}
planNote();
// Only transfer the current selection. Keep the reusable pairing key out of the address.
function browserLink(){
 const url=new URL(location.pathname,location.origin);
 url.search='?view=plan&rev=morning211';
 let fragment=specText([],plan).replace('&watch=','');
 if(window.tidePlan)fragment+='&local=1';
 const names=plan.map(v=>planNames[v.k]||quotes[v.k]?.name||priorSession.stocks.find(s=>s.k===v.k)?.n||'');
 if(names.length&&names.every(x=>typeof x==='string'&&x&&x.length<30)){
  const buf=new TextEncoder().encode(JSON.stringify(names));
  fragment+='&names='+btoa(Array.from(buf,v=>String.fromCharCode(v)).join('')).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
 }
 url.hash=fragment;
 return url.href
}
let addressHasPlan=false;
function restorePrivateAddress(){
 if(window.tidePlan||!window.planHandoff||!hasPlan)return;
 try{
  history.replaceState(null,'',browserLink());
  addressHasPlan=true;
 }catch{}
}
function showHandoff(message){
 $('handoff').hidden=false;
 $('handoffNote').textContent=message;
 $('hideLink').hidden=!addressHasPlan
}
function clearAddress(){
 try{history.replaceState(null,'',location.pathname+location.search)}catch{return}
 addressHasPlan=false;
 $('handoff').hidden=true
}
function manualCopy(url){
 panel('复制到浏览器','<p>长按下方链接，选择全选并复制，再粘贴到 Safari 或 Chrome 地址栏。</p><textarea id="transferText" readonly rows="3" aria-label="个人计划链接" spellcheck="false"></textarea><small>链接含当日计划，仅在自己的设备上使用。</small>');
 $('transferText').value=url;
 $('transferText').focus();$('transferText').select()
}
async function transfer(){
 const url=browserLink();
 try{
  await navigator.clipboard.writeText(url);
  showHandoff('已复制，请粘贴到 Safari 或 Chrome 地址栏。链接含当日计划，请勿转发。')
 }catch{manualCopy(url)}
}
let allPools=pools(preview?[]:plan);
let tab='market',group=viewPlan?'plan':'watch',afilter=plan.length||window.planEntry?'plan':'extra';
let selected=(viewPlan?plan[0]?.k:watch[0])||indexList[0], quotes={},flows={},data={}, loading=false, toastTimer,activeRequest=false,refreshCount=0;
const events=read('events',[]), notices=new Set(events.map(e=>e.id).filter(Boolean));
let snapKey='open:'+specText([],preview?[]:plan);
const esc=safe;
const today=()=>nowCN().slice(0,8);
const pageWindow=()=>!document.hidden;
const tag=(x,c='')=>'<span class="tag '+c+'">'+esc(x)+'</span>';
const metric=(label,v,c='')=>'<div><small>'+esc(label)+'</small><b class="'+c+'">'+esc(v)+'</b></div>';
const name=k=>quotes[k]?.name||scanner.rows.get(k)?.n||positionNames[k]||planNames[k]||browse.entry(k)?.name||priorSession.stocks.find(r=>r.k===k)?.n||k.slice(2);
const getText=async(url,charset='utf-8',timeout=6500)=>{
 const a=new AbortController(),timer=setTimeout(()=>a.abort(),timeout);
 try{const r=await fetch(url,{cache:'no-store',signal:a.signal,credentials:'omit',referrerPolicy:'no-referrer'});
 if(!r.ok)throw Error('网络异常');return new TextDecoder(charset).decode(await r.arrayBuffer())}finally{clearTimeout(timer)}
};
function toast(title,text=''){
 const el=$('toast');el.innerHTML='<b>'+esc(title)+'</b>'+(text?'<small>'+esc(text)+'</small>':'');el.hidden=false;
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,5600)
}
function record(e){
 if(e.id&&notices.has(e.id))return false;
 if(e.id)notices.add(e.id);
 events.unshift(e);if(events.length>120)events.pop();save('events',events);drawEvents();return true
}
function emit(title,info){
 toast(title,info);
 if(read('notify',false)&&'Notification' in window&&Notification.permission==='granted'){
  try{new Notification(title,{body:info,icon:'./mark.svg'})}catch{}
 }
}
let scanner=makeScanner();
function makeScanner(){
 return new Scanner(preview?[]:plan,getText,nowCN,s=>{
 if(s!==scanner)return;
 save(snapKey,s.data());const pending=[];
 for(const item of ordered([...s.rows.values()]).filter(v=>v.volume)){
  const e={id:auctionDay+item.k+'auction',k:item.k,time:item.tm,name:item.n,title:item.group+' · '+item.state,info:'开幅 '+pc(item.gap)+' · '+nfmt(item.money/1e4)+' 万元 · 占五日中位量 '+item.ratio.toFixed(2)+'% · '+TidePaths.message(item.k)};
  if(record(e))pending.push(item.n)
 }
 if(pending.length)emit('竞价命中 '+pending.length+' 只',pending.slice(0,6).join('、')+' · 查看提醒记录');
 drawAuction();drawRows();
},read(snapKey,{}));
}
function receivePlan(d=TideImports.current()){
 if(!d||TideImports.phaseOf(d)==='invalid'||JSON.stringify(window.tidePlan)===JSON.stringify(d))return;
 preview=window.planPreview=TideImports.phaseOf(d)==='preview';
 window.tidePlan=d;window.planEntry=true;window.planSource='T1 计划';
 plan=window.activePlan=d.items.map(r=>({...r,rules:d.rules,group:'计划内'}));
 planNames=window.planNames=Object.fromEntries(d.items.map(r=>[r.k,r.n]));
 hasPlan=true;planTitle='计划内 '+plan.length;
 allPools=pools(preview?[]:plan);snapKey='open:'+specText([],preview?[]:plan);
 if(!preview){save(nameStore,planNames);save('list',specText([],plan))}
 scanner=makeScanner();
 if(addressHasPlan)clearAddress();
 planNote();
 $('planstate').textContent=(preview?'T1 次日计划':dateOf(auctionDay)+' · T1 计划')+' · '+plan.length+' 只';
 $('recover').textContent='查看计划';$('transfer').hidden=preview;
 document.querySelector('[data-a=plan]').textContent=planTitle;
 planButton.textContent=preview?'次日计划 '+plan.length:planTitle;
 const replaceSelected=group==='plan'&&!plan.some(x=>x.k===selected);
 if(replaceSelected)selected=plan[0].k;
 if(!browse.active()&&openView==='plan'&&tab==='auction'&&afilter==='plan'&&indexList.includes(selected)){
  group='plan';selected=plan[0].k;
  $$('[data-set]').forEach(x=>x.classList.toggle('active',x.dataset.set===group))
 }
 TideImports.status();drawRows();detail();drawAuction();if(replaceSelected)browse.center();
 if(pageWindow()){refresh(true);scanner.scan()}
 toast('已收到 T1 计划 · '+plan.length+' 只',plan.slice(0,4).map(x=>x.n).join('、')+(plan.length>4?' 等':''))
}
// Keep the order and filter the user actually opened. Changing quotes must not
// reorder the list while someone is stepping through it. No private list is persisted.
const browse=(()=>{
 let source=null;
 const hosts={auction:'atable',ladder:'ladderBody',feed:'events'};
 const buttonFor=k=>(source.story&&document.querySelector('[data-story="'+source.story+'"] button[data-symbol="'+k+'"]'))||document.querySelector('#'+(source.scope==='leaders'?'leadRows':hosts[source.tab])+' button[data-symbol="'+k+'"]');
 const label=(root,selector)=>root.querySelector(selector)?.textContent.trim()||'';
 function describe(scope){
  if(scope==='leaders')return $('leadDate').textContent.split(' · ')[0];
  if(scope==='paths'){
   const picked=label($('pathFilters'),'[aria-pressed=true]').replace(/\s*\d+$/,'');
   return [picked==='全部'?'':picked,$('pathFind').value.trim()].filter(Boolean).join(' · ')
  }
  if(scope==='ladder')return $('atable').querySelector('[data-focus="1"][aria-pressed=true]')?'只看金框':'';
  if(scope==='tiers')return label($('ladderBody'),'[data-level][aria-pressed=true]').replace(/\s*\d+$/,'').replace(/^全部$/,'');
  return ''
 }
 function capture(b){
  const shortcut=$('leadRows').contains(b);
  if(!shortcut&&!hosts[tab])return false;
  const host=shortcut?$('leadRows'):$(hosts[tab]);
  if(!host?.contains(b))return false;
  const scope=shortcut?'leaders':tab==='auction'?afilter:tab==='ladder'?'tiers':'feed';
  const title=shortcut?'三板及以上':tab==='auction'?document.querySelector('[data-a="'+afilter+'"]').textContent.trim().replace(/\s+\d+$/,''):tab==='ladder'?'连板梯队':TideNews.label();
  const rows=new Map();
  for(const btn of host.querySelectorAll('button[data-symbol]')){
   const k=btn.dataset.symbol;
   if(!stockKey(k)||rows.has(k)&&btn!==b)continue;
   const card=btn.closest('article,.auctionrow');
   const hint=scope==='paths'&&card?label(card,'.path-badge'):btn.dataset.tier||'';
   rows.set(k,{name:btn.dataset.name||btn.textContent.replace(/\s*↗\s*$/,'').trim(),date:btn.dataset.date,hint,gold:!!btn.closest('.ld-gold')})
  }
  if(!rows.has(b.dataset.symbol))return false;
  source={tab,afilter,scope,title,story:b.closest('[data-story]')?.dataset.story,filter:describe(scope),rows,scroll:scrollY,offset:b.getBoundingClientRect().top,first:b.dataset.symbol};
  group=scope==='plan'?'plan':scope==='hold'?'watch':'source';
  $$('[data-set]').forEach(x=>x.classList.toggle('active',x.dataset.set===group));
  return true
 }
 function clear(){
  source=null;
  if(group==='source')group='watch';
  $$('[data-set]').forEach(x=>x.classList.toggle('active',x.dataset.set===group));
  paint([])
 }
 function keys(){
  if(!source)return [];
  // Changes in the actual account or T1 plan take precedence over this view.
  if(source.scope==='plan')return plan.map(v=>v.k);
  if(source.scope==='hold'){
   const present=new Set(watch);
   return uniq([...source.rows.keys()].filter(k=>present.has(k)).concat(watch))
  }
  return [...source.rows.keys()]
 }
 function paint(items){
  const active=!!source;
  $('sourceBar').hidden=$('backList').hidden=!active;
  $('stockList').classList.toggle('from-source',active);
  if(!active)return;
  const i=items.indexOf(selected);
  $('sourceName').textContent=source.title;
  const date=source.rows.get(selected)?.date;
  const sub=[date?dateOf(date):'',source.filter].filter(Boolean).join(' · ');
  $('sourceFilter').textContent=sub;$('sourceFilter').hidden=!sub;
  $('sourceLabel').title=[source.title,sub].filter(Boolean).join(' · ');
  $('sourceCount').textContent=(i+1)+' / '+items.length;
  $('sourcePrev').disabled=i<=0;$('sourceNext').disabled=i<0||i>=items.length-1;
  $('backList').title='返回'+source.title+'并定位到当前标的'
 }
 function center(){
  if(!source||tab!=='market')return;
  const box=$('rows'),row=box.querySelector('.item.active');
  if(!row)return;
  const outer=box.getBoundingClientRect(),inner=row.getBoundingClientRect();
  if(box.scrollWidth>box.clientWidth)box.scrollLeft+=inner.left-outer.left+(inner.width-box.clientWidth)/2;
  if(box.scrollHeight>box.clientHeight&&inner.height>0){
   const midpoint=box.scrollTop+inner.top-outer.top+(inner.height-box.clientHeight)/2;
   box.scrollTop=Math.round(midpoint/inner.height)*inner.height
  }
 }
 function open(k,date,button){
  if(!stockKey(k)&&!indexList.includes(k))return;
  const incoming=button&&capture(button);
  if(indexList.includes(k))clear();
  const from=source?.rows.get(k);
  const session=date||from?.date;
  TideDay.open(k,session&&session<today()?session:'');
  selected=k;showPage('market');drawRows();indices();TideLadder.leaders();
  if(incoming||!quotes[k])refresh(true);
  if(quotes[k])loadLine(k);
  if(source){
   center();
   const top=$('market').getBoundingClientRect().top;
   if(incoming||top<0||top>innerHeight*.22)$('market').scrollIntoView({block:'start'});
   requestAnimationFrame(()=>{
    if(tab!=='market'||selected!==k)return;
    center();
    const row=$('rows').querySelector('.item.active'),pos=row?.getBoundingClientRect();
    if(pos?.bottom>innerHeight||pos?.top<0)row.scrollIntoView({block:'nearest',inline:'nearest'})
   })
  }else if(innerWidth<=760||$('detail').getBoundingClientRect().top<0)$('detail').scrollIntoView({block:'start'})
 }
 function step(by){
  const items=keys(),i=items.indexOf(selected);
  if(i>=0&&items[i+by])open(items[i+by])
 }
 function back(){
  if(!source)return;
  const ctx=source,k=selected;
  if(ctx.tab==='auction'){
   afilter=ctx.afilter;
   $$('[data-a]').forEach(x=>x.classList.toggle('active',x.dataset.a===afilter))
  }
  showPage(ctx.tab);
  requestAnimationFrame(()=>{
   if(ctx!==source||tab!==ctx.tab)return;
   const exact=buttonFor(k);
   const item=exact||buttonFor(ctx.first);
   if(!item){window.scrollTo(0,ctx.scroll);return}
   const offset=Math.min(Math.max(20,ctx.offset),innerHeight-item.offsetHeight-24);
   window.scrollBy(0,item.getBoundingClientRect().top-offset);
   item.focus({preventScroll:true});
   item.classList.add('source-resumed');
   if(!exact)toast('来源列表已更新','当前标的已不在原筛选结果中')
  })
 }
 $('sourcePrev').onclick=()=>step(-1);
 $('sourceNext').onclick=()=>step(1);
 $('backList').onclick=back;
 window.addEventListener('resize',()=>requestAnimationFrame(center));
 return {open,keys,paint,clear,back,center,entry:k=>source?.rows.get(k),from:p=>source?.scope!=='leaders'&&source?.tab===p,active:()=>!!source}
})();
function list(){
 if(browse.active())return browse.keys();
 if(group==='watch')return watch;
 if(group==='plan')return plan.map(r=>r.k);
 return uniq(ordered([...scanner.rows.values()]).filter(v=>v.group!=='计划内'&&v.volume).map(v=>v.k).concat(allPools.first.map(v=>v.k)));
}
function switchGroup(n){
 browse.clear();group=n;
 const items=list();
 if(items.length&&!items.includes(selected)){selected=items[0];detail()}
 $$('[data-set]').forEach(b=>b.classList.toggle('active',b.dataset.set===group));
 drawRows();$('rows').scrollLeft=0;$('rows').scrollTop=0;refresh(true)
}
function drawRows(){
 const items=list(),box=$('rows'),left=box.scrollLeft,top=box.scrollTop;
 const focused=box.contains(document.activeElement)?document.activeElement.dataset.symbol:null;
 const changed=box.childElementCount!==items.length||box.dataset.layout!==group;
 if(changed){
  box.dataset.layout=group;
  box.style.removeProperty('--item-height')
 }
 browse.paint(items);
 box.innerHTML=items.map(k=>{
  const q=quotes[k],c=cls(q?.pct),r=browse.entry(k),active=k===selected;
  const title=q?.name||positionNames[k]||planNames[k]||r?.name||name(k);
  const info=k.toUpperCase()+(r?.hint?' · '+r.hint:'');
  return '<button class="item '+(active?'active ':'')+(r?.gold?'source-gold':'')+'" aria-current="'+active+'" data-symbol="'+k+'"><span class="name">'+esc(title)+'<small>'+esc(info)+'</small></span><span class="'+c+'">'+fmt(k,q?.px)+'</span><span class="chg '+c+'">'+pc(q?.pct)+'</span></button>'
 }).join('')||(group==='watch'?'<div id="noPositions">'+esc(TideHoldings.empty())+'</div>':emptyPlan());
 if(changed&&box.clientHeight)fitListRows();
 if(browse.active()&&!changed){box.scrollTop=top;box.scrollLeft=left}
 if(focused)box.querySelector('[data-symbol="'+focused+'"]')?.focus({preventScroll:true})
}
// Fit a whole number of rows to the quote column. The chart can change
// height after loading a historical session or switching chart modes.
const listViewport=$('rows');
function fitListRows(){
 const box=listViewport;
 if(!box.clientHeight)return;
 box.style.removeProperty('--item-height');
 if(!matchMedia('(min-width:761px)').matches)return;
 const row=box.querySelector('.item');
 if(!row||box.scrollHeight<=box.clientHeight)return;
 const natural=row.getBoundingClientRect().height;
 if(!natural)return;
 const visible=Math.max(1,Math.floor(box.clientHeight/natural));
 box.style.setProperty('--item-height',box.clientHeight/visible+'px');
 if(browse.active()){
  browse.center();
  const active=box.querySelector('.item.active');
  if(active&&tab==='market'){
   const pos=active.getBoundingClientRect(),head=$('market').getBoundingClientRect().top;
   if(head>-200&&head<120&&(pos.bottom>innerHeight||pos.top<0))active.scrollIntoView({block:'nearest',inline:'nearest'})
  }
 }else{
  const active=box.querySelector('.item.active');
  if(active){
   const item=active.getBoundingClientRect(),area=box.getBoundingClientRect();
   if(item.bottom>area.bottom)box.scrollTop+=item.bottom-area.bottom;
   else if(item.top<area.top)box.scrollTop+=item.top-area.top
  }
 }
}
new ResizeObserver(fitListRows).observe(listViewport);
// Index and high-streak cards use the same minute series as the detailed quote.
function spark(k,kind){
 const q=quotes[k],line=data[k],stock=kind==='lead';
 const points=q&&line?.date===q.time.slice(0,8)?line.points:[];
 if(!points?.length){
  if(!stock)return '';
  const msg=q&&q.time.slice(8,12)<'0930'?'待开盘':line?.failed?'暂无分时':'读取分时…';
  return '<small class="spark-empty">'+msg+'</small>'
 }
 const prices=points.map(p=>p.p),hi=Math.max(...prices),lo=Math.min(...prices);
 const x=i=>(1+i*104/240).toFixed(1),y=v=>hi===lo?'25':(47-(v-lo)*44/(hi-lo)).toFixed(1);
 const id=kind+'-'+k,last=points.at(-1),stamp=dateOf(q.time)+' '+last.t.slice(0,2)+':'+last.t.slice(2);
 let path='',fill='';
 for(let j=0;j<points.length;j++){
  const pt=points[j],start=!j||pt.ix>points[j-1].ix+1;
  const pair=x(pt.ix)+','+y(pt.p);
  path+=(start?'M':'L')+pair;
  fill+=(start?'M'+x(pt.ix)+',50':'')+'L'+pair;
  if(!points[j+1]||points[j+1].ix>pt.ix+1)fill+='L'+x(pt.ix)+',50Z';
 }
 const saved=line.cached||line.failed;
 return '<svg class="spark '+cls(q.pct)+(saved?' cached':'')+'" viewBox="0 0 106 50" role="img" aria-label="'+(saved?'缓存分时':'分时')+'至 '+stamp+'">'+
  '<defs><linearGradient id="'+id+'" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".19"/><stop offset="100%" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs>'+
  '<path d="'+fill+'" fill="url(#'+id+')"/><path d="'+path+'" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.6"/>'+
  (points.length===1?'<circle cx="'+x(last.ix)+'" cy="'+y(last.p)+'" r="2" fill="currentColor"/>':'')+'</svg>'
}
function indices(){
 $('indices').innerHTML=indexList.map((k,j)=>{
  const q=quotes[k],n=q?.name||['上证指数','深证成指','创业板指','科创50'][j];
  return '<button class="index '+(selected===k?'chosen':'')+'" data-symbol="'+k+'"><div><small>'+esc(n)+'</small><strong>'+fmt(k,q?.px)+'</strong><div class="'+cls(q?.pct)+'"><span>'+pc(q?.pct)+'</span></div></div>'+spark(k,'index')+'</button>'
 }).join('')
}
const minutePaths=[
 'https://proxy.finance.qq.com/ifzqgtimg/appstock/app/minute/query?code=',
 'https://web.ifzq.gtimg.cn/appstock/app/day/query?code=',
 'https://web.ifzq.gtimg.cn/appstock/app/minute/query?code=',
 'https://proxy.finance.qq.com/ifzqgtimg/appstock/app/day/query?code='
];
function cachedLine(k,q){
 const date=q.time.slice(0,8),hit=read('line:'+k,null);
 if(hit?.date!==date||hit.prev!==q.prev||!Array.isArray(hit.points)||hit.points.length>242)return;
 const points=hit.points.filter(v=>Number.isInteger(v?.ix)&&v.ix>=0&&v.ix<=240&&
   /^\d{4}$/.test(v.t)&&v.t<=q.time.slice(8,12)&&Number.isFinite(v.p)&&v.p>0&&
   Number.isFinite(v.v)&&v.v>=0&&(v.a===null||Number.isFinite(v.a)));
 if(points.length)return {date,points,at:0,cached:true}
}
function keepLine(k,q,points){
 // Bound the device cache and never store a portfolio or pairing key with price data.
 const recent=read('recentLines',[]);
 const list=uniq([k,...(Array.isArray(recent)?recent:[])]).filter(v=>stockKey(v)||indexList.includes(v));
 try{for(const old of list.slice(32))localStorage.removeItem('tide:line:'+old)}catch{}
 save('recentLines',list.slice(0,32));save('line:'+k,{date:q.time.slice(0,8),prev:q.prev,points})
}
async function loadLine(k,force=false){
 const q=quotes[k];if(!q||data[k]?.busy)return;
 const date=q.time.slice(0,8);
 if(!force&&data[k]?.date===date&&Date.now()-data[k].at<(data[k].failed?10000:trading(nowCN())?14000:60000))return;
 if(data[k]?.date!==date)data[k]=cachedLine(k,q)||{date,points:[]};
 const row=data[k];row.busy=true;
 if(k===selected)chart();
 try{
  let points;
  for(const path of minutePaths){
   if(quotes[k]?.time.slice(0,8)!==date)break;
   try{
    const parsed=series(JSON.parse(await getText(path+k,'utf-8',3800)),k,q);
    if(!parsed.length||row.points.length&&parsed.at(-1).t<row.points.at(-1).t)continue;
    points=parsed;break
   }catch{}
  }
  if(points){
   row.points=points;row.cached=false;row.failed=false;keepLine(k,q,points)
  }else row.failed=true;
 }finally{
  row.busy=false;row.at=Date.now();
  if(quotes[k]?.time.slice(0,8)!==date){loadLine(k,true);return}
  if(indexList.includes(k))indices();else TideLadder.updateLine(k);
  if(k===selected){chart();TideDay.update()}
 }
}
$('retryChart').onclick=()=>{if(TideDay.retry())return;if(quotes[selected])loadLine(selected,true);else refresh(true)};
function chart(){
 const old=TideDay.minute(),q=old?old.q:quotes[selected],pts=old?old.points:data[selected]?.date===q?.time.slice(0,8)?data[selected]?.points:null;
 $('lineTitle').textContent=old?'历史分时':'分时走势';$('toLive').hidden=!old;
 $('flow').hidden=!!old;$('book').hidden=!!old||!stockKey(selected);
 $('stats').hidden=!!old;
 $('liveCaption').hidden=!old;
 const el=$('chart'),mobile=window.innerWidth<740,W=mobile?375:720,H=mobile?225:274,L=mobile?47:54,R=W-10,B=H-67,base=H-23;
 el.setAttribute('viewBox','0 0 '+W+' '+H);$('tooltip').hidden=true;
 const state=old||data[selected],last=pts?.at(-1);
 $('retryChart').disabled=!!state?.busy;
 $('lineTime').textContent=last?dateOf(q.time)+' '+last.t.slice(0,2)+':'+last.t.slice(2)+
  (state.failed||state.cached?' · 最近保存的分时':q.time.slice(0,8)!==today()?' · 上次交易分时':state.busy?' · 更新中':' · 分时数据'):'';
 if(old)$('lineTime').textContent=shortDate(old.date)+' · '+(old.source||'所选交易日')+(last?' · 至 '+old.last:'');
 if(!q||!last){
  el.innerHTML='';el.onpointermove=el.onpointerdown=null;
  $('empty').hidden=false;$('empty').textContent=old?(old.busy?'正在读取历史分时…':'当日分时不可用，可重试或切换日期。'):!q?'等待报价':state?.busy?'正在读取分时…':
   q.time.slice(8,12)<'0930'?'当日分时从 09:30 开始':'未获取到同日分时，请点「刷新分时」';return
 }
 $('empty').hidden=true;
 const max=Math.max(.002*q.prev,...pts.map(v=>Math.max(Math.abs(v.p-q.prev),v.a?Math.abs(v.a-q.prev):0)));
 const maxV=Math.max(1,...pts.map(z=>z.v));
 const x=i=>L+i*(R-L)/240,y=p=>12+(B-12)*(q.prev+max-p)/(max*2);
 const line=f=>pts.filter(v=>v[f]>0).map((z,j,arr)=>(j&&z.ix-arr[j-1].ix<=1?'L':'M')+x(z.ix).toFixed(1)+' '+y(z[f]).toFixed(1)).join(' ');
 let plot='<defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#0a938e" stop-opacity=".18"/><stop offset="1" stop-color="#0a938e" stop-opacity=".015"/></linearGradient></defs>';
 const text=(x,y,s,align='start')=>'<text x="'+x+'" y="'+y+'" font-size="'+(mobile?10:11)+'" text-anchor="'+align+'" fill="#718893">'+esc(s)+'</text>';
 for(let i=-2;i<=2;i++){
  const z=q.prev+i*max/2,cy=y(z);plot+='<path d="M'+L+' '+cy+' H'+R+'" stroke="'+(i?'#e6ecee':'#9aadb6')+'" stroke-dasharray="'+(i?'0':'4 4')+'"/>'+text(L-5,cy+3,z.toFixed(digits(selected)),'end');
 }
 for(const [j,t] of [[0,'09:30'],[60,'10:30'],[120,'11:30 / 13:00'],[180,'14:00'],[240,'15:00']]){
  plot+='<path d="M'+x(j)+' 12 V'+base+'" stroke="#edf1f3"/>';
  if(!mobile||j%120===0)plot+=text(x(j),H-4,t,j===0?'start':j===240?'end':'middle')
 }
 plot+='<path d="'+line('p')+' L'+x(pts.at(-1).ix)+' '+B+' L'+x(pts[0].ix)+' '+B+' Z" fill="url(#shade)"/>';
 for(const z of ['p','a'])if(line(z))plot+='<path d="'+line(z)+'" stroke="'+(z==='p'?'#007f86':'#d09431')+'" fill="none" stroke-linejoin="round" stroke-width="'+(z==='p'?1.9:1.35)+'"/>';
 plot+=pts.map((z,i)=>'<path d="M'+x(z.ix)+' '+base+' v-'+(z.v/maxV*34).toFixed(2)+'" stroke="'+(z.p>=(pts[i-1]?.p||q.prev)?'#e49395':'#65b9a6')+'" stroke-width="'+(mobile?1:2)+'"/>').join('');
 if(pts.length===1)plot+='<circle cx="'+x(pts[0].ix)+'" cy="'+y(pts[0].p)+'" r="3" fill="#007f86"/>';
 el.innerHTML=plot+'<path id="cursor"  stroke="#637a83" stroke-dasharray="3 3"/>';
 el.onpointermove=el.onpointerdown=e=>{
  const a=el.getBoundingClientRect(),i=(W*(e.clientX-a.left)/a.width-L)/(R-L)*240;
  const v=pts.reduce((u,z)=>Math.abs(z.ix-i)<Math.abs(u.ix-i)?z:u);
  const cx=x(v.ix);$('cursor').setAttribute('d','M'+cx+' 10 V'+base);
  const f=$('tooltip');f.hidden=false;f.style.left=Math.max(0,Math.min(a.width-150,cx*a.width/W-48))+'px';f.textContent=v.t+'  '+fmt(q.k,v.p)+' 元  '+cash(v.v)+'手'
 };
 el.onpointerleave=()=>{$('tooltip').hidden=true;if($('cursor'))$('cursor').setAttribute('d','')}
}
function detail(){
 TideDay.sync(selected);
 const k=selected,q=quotes[k], stock=stockKey(k),ratio=flows[k]?.ratio;
 $('label').innerHTML=esc(name(k))+'<small>'+k.toUpperCase()+'</small>';
 $('price').className=cls(q?.pct);$('price').innerHTML=fmt(k,q?.px)+' <span>'+pc(q?.pct)+'</span>';
 $('quoteTime').innerHTML=q?(dateOf(q.time)+' '+clockOf(q.time)+'<br>'+(recent(q,nowCN())?'最新快照':'最近行情')):'等待报价';
 $('stats').innerHTML=[['今开',q?.op],['最高',q?.hi],['最低',q?.lo],['昨收',q?.prev]].map(([label,v])=>metric(label,fmt(k,v),cls(v-q?.prev))).join('')+metric('成交额',cash(q?.amount));
 $('flow').innerHTML=metric('成交量（手）',cash(q?.v))+metric('日内均价',fmt(k,q?.avg))+metric('分钟量速',Number.isFinite(ratio)&&recent(q,nowCN())?ratio.toFixed(2)+' 倍':'—');
 $('book').hidden=!stock;
 if(stock){
  const total=Math.max(1,...(q?.books||[]).map(x=>x[1]).filter(Number.isFinite));
  const b=q?.bid;
  let block='<div class="title"><b>五档盘口</b><small>买量占比 '+(b!=null?(b*100).toFixed(1)+'%':'待核')+'　单位 / 手</small></div>';
  if(b!=null)block+='<div class="split"><div style="width:'+100*b+'%"></div></div>';
  block+='<div class="books">';
  for(let j=0;j<5;j++)for(let i=0;i<2;i++){
   const [p,v]=q?.books?.[j+i*5]||[];
   block+='<div class="depth" style="--wash:'+(i?'#e3f6ef':'#fcecec')+';--level:'+(Number.isFinite(v)?100*v/total:0)+'%"><small>'+(i?'卖':'买')+(j+1)+'</small><b class="'+cls(p-q?.prev)+'">'+fmt(k,p)+'</b><span>'+nfmt(v)+'</span></div>';
  }
  $('book').innerHTML=block+'</div>'
 }
 chart()
}
const holdKey='hold-open:'+auctionDay;
const held=new HoldingScan(getText,nowCN,(s,changes)=>{
 save(holdKey,s.data());
 const fresh=[];
 for(const r of changes){
  if(!watch.includes(r.k)||!TideHoldings.isCurrent())continue;
  if(record({id:auctionDay+r.k+'-hold-'+r.state,k:r.k,name:r.n,time:r.tm,title:'持仓竞价 · '+r.state,info:holdText(r)}))fresh.push(r)
 }
 if(fresh.length){
  const risks=fresh.filter(r=>r.state==='考虑清仓');
  emit(risks.length?'持仓竞价 · 考虑清仓':'持仓竞价更新',(risks.length?risks:fresh).map(r=>r.n+' '+pc(r.gap)+' '+r.state).join('，'))
 }
 if(tab==='auction')drawAuction();
},read(holdKey,{}),window.holdBases||[]);
function heldView(){
 const stamp=nowCN(),done=stamp.slice(0,8)>auctionDay||stamp.slice(0,8)===auctionDay&&secs(stamp)>=34200;
 const arr=watch.map(k=>({k,r:held.rows.get(k)})).sort((a,b)=>Number(b.r?.state==='考虑清仓')-Number(a.r?.state==='考虑清仓'));
 const risks=arr.filter(a=>a.r?.state==='考虑清仓');
 $('aucmsg').textContent=(done?'竞价已结束，以下为历史快照。':currentWindow(stamp)?'正在核对持仓竞价。':'09:25 开始，保持当前页面在前台。')+' 已采集 '+arr.filter(a=>a.r).length+' / '+watch.length+'，触发清仓复核 '+risks.length+' 只。';
 $('ascope').textContent='清仓参考按持仓风险单独判断。新开仓条件未达标不会单独触发清仓。';
 $('atable').innerHTML=arr.map(({k,r})=>{
  const base=held.bases.get(k),stale=r&&currentWindow(stamp)&&secs(stamp)-secs(r.tm)>75;
  const state=stale?'快照过期':r?.state||(done?'缺竞价数据':'等待竞价');
  const risk=state==='考虑清仓';
  const banner='<div class="holdtitle"><button class="minor" data-symbol="'+k+'">'+esc(r?.n||base?.n||name(k))+'</button><small>'+k.slice(2)+'</small><strong class="'+(risk?'risk':'')+'">'+esc(state)+'</strong></div>';
  const row=r?'<div class="holdnums">'+metric('竞价开幅',pc(r.gap),cls(r.gap))+metric('撮合金额',cash(r.money))+metric('占五日中位量',r.ratio==null?'—':r.ratio.toFixed(2)+'%')+metric('五档买量',bp(r.bid))+metric('前两档',bp(r.b2))+metric('最大单档',bp(r.single))+'</div><p>'+esc(stale?'请在行情端核对最新报价':r.reason)+'</p><small>'+clockOf(r.tm)+' · '+fmt(k,r.price)+' 元 · '+nfmt(r.v)+' 手 · 新开仓对照'+(r.entry?'达标':'未确认')+'</small>':'<p>昨收 '+fmt(k,base?.price||(quotes[k]?.time?.startsWith(floorDay)?quotes[k]?.px:quotes[k]?.prev))+' 元 · 五日成交量中位数 '+nfmt(base?.med)+' 手</p>';
  return '<article class="holditem">'+banner+TidePaths.inline(k)+row+'</article>'
 }).join('')||'<p class="hint">'+esc(TideHoldings.empty())+'</p>';
 $('explain').textContent=holdRules
}
function updateHeld(){
 held.prepare(watch).then(()=>{if(afilter==='hold')heldView()});
}

function drawAuction(){
 $('positionCaution').hidden=afilter!=='hold'||TideHoldings.isCurrent();
 TidePaths.tab(afilter==='paths');
 if(afilter==='paths')return;
 if(afilter==='ladder'){TideLadder.auction();return}
 $('auctiondate').textContent=shortDate(auctionDay)+' · 09:25–09:30 前';
 const custom=plan[0]?.rules;
 $('bookRules').hidden=afilter==='hold'||!!custom&&afilter==='plan';
 if(afilter==="hold"){heldView();return}
 if(preview&&afilter==='plan'){
  const d=window.tidePlan;
  $('auctiondate').textContent=d.target?shortDate(d.target):'下一交易日';
  $('aucmsg').textContent='已接收 '+shortDate(d.base)+' 收盘后的 '+plan.length+' 只标的。竞价日更新后自动核对。';
  $('ascope').textContent='点名称查看日 K 和分时。此处只展示计划，暂不使用上次竞价数据。';
  $('atable').innerHTML=plan.map(r=>'<div class="auctionrow"><div><button class="minor" data-symbol="'+r.k+'">'+esc(r.n)+'</button><small>'+r.k.slice(2)+' · '+esc(r.source||'T1')+'</small></div>'+metric('高开区间',r.low+'% – '+r.high+'%')+metric('收盘价',fmt(r.k,r.price))+metric('五日中位量',nfmt(r.med)+' 手')+tag('待竞价')+'</div>').join('');
  $('explain').textContent='撮合成交额至少 '+d.rules.money+' 万元，占昨量至少 '+d.rules.volume+'%，高开达到 '+d.rules.strong+'% 时至少 '+d.rules.strongVol+'%，占五日中位量至少 '+d.rules.normal+'%。五档买量至少 '+d.rules.buy+'%，前两档至少 '+d.rules.near+'%，单档至多 '+d.rules.single+'%。';return
 }
 const results=ordered([...scanner.rows.values()]).sort(TidePaths.priority),all=scanner.p.broad.length+scanner.p.selected.length;
 const add=results.filter(v=>v.group==='扩展主板');
 const arr=afilter==='match'?results.filter(v=>v.volume):afilter==='plan'?plan.map(v=>scanner.rows.get(v.k)||v):afilter==='broad'?add:allPools.first.map(v=>scanner.rows.get(v.k)||v);
 $('auctiondate').textContent=shortDate(auctionDay)+' · 09:25–09:30 前';
 const x=nowCN(),when=x.slice(0,8)>auctionDay||(x.slice(0,8)===auctionDay&&secs(x)>=34200)?'竞价已结束，本机未采集的报价无法补齐。':currentWindow(x)?'正在分批核对竞价快照。':'开盘前请保持本页在前台。';
 $('aucmsg').textContent=when+' 有效报价 '+scanner.checked.size+' / '+all+'，量价命中 '+results.filter(r=>r.volume).length+' 只。';
 const scope=afilter==='broad'?'扩展主板 '+allPools.broad.length+' 只，含昨日未涨停股。仅列高开 3%–6% 且撮合金额达到 500 万元的标的。':afilter==='match'?'先按原盘口条件分组，组内优先弱转强、持续强势。五档不全时只标注量价。':afilter==='plan'?hasPlan?'共 '+plan.length+' 只，按各自的预设高开区间筛选。':'当前浏览器未载入当日名单。':'昨日首板，已剔除计划内重复标的。';
 $('ascope').textContent=scope+(arr.length?' 本组命中 '+arr.filter(r=>r.volume).length+' 只。':'');
 const blank=afilter==='broad'?'本机暂未采集到符合开幅和金额要求的快照。':afilter==='match'?'暂时没有量价达标记录。':'';
 $('atable').innerHTML=arr.map(v=>'<div class="auctionrow"><div><button class="minor" data-symbol="'+v.k+'">'+esc(v.n||name(v.k))+'</button><small>'+esc(v.group)+' · '+v.k.slice(2)+'</small>'+TidePaths.inline(v.k)+'</div>'+metric('高开区间',v.low+'% – '+v.high+'%')+metric('竞价开幅',pc(v.gap),cls(v.gap))+'<div>'+(v.tm?esc(clockOf(v.tm)+' · '+nfmt(v.money/1e4)+'万元 · '+(v.med?v.ratio.toFixed(2)+'%':'量待核'))+'<small>'+esc(v.why||'五档条件通过')+'</small>':esc('五日中位量 '+nfmt(v.med)+' 手'))+'</div><div>'+tag(v.state||'待核',v.volume?'match':v.state==='未达'?'miss':'')+'</div></div>').join('')||(blank?'<p class="hint">'+blank+'</p>':emptyPlan());
 if(custom&&afilter==='plan'){
  const r=custom;
  $('explain').textContent='按 T1 的开幅与支撑、突破价核对，涨停开盘不计入。撮合至少 '+r.money+' 万元，占昨量至少 '+r.volume+'%，高开达到 '+r.strong+'% 时至少 '+r.strongVol+'%，占五日中位量至少 '+r.normal+'%。五档买量至少 '+r.buy+'%，前两档至少 '+r.near+'%，单档至多 '+r.single+'%。盘口不全时待核。风险筛选取自发送时的 T1 名单。';
  return
 }
 $('explain').textContent='计划内 '+(preview?0:plan.length)+' 只按各自开幅区间，计划外 '+allPools.first.length+' 只首板及 '+allPools.broad.length+' 只扩展主板按高开 3%–6%。撮合金额估算至少 500 万元，竞价量达到前五个交易日成交量中位数的 1.5%。扩展主板仅展示开幅和金额过线的标的。';
}
function drawEvents(){TideNews.draw()}
function showPage(p){
 tab=p;$$('nav button').forEach(x=>x.classList.toggle('active',x.dataset.page===tab));
 $$('.page').forEach(x=>x.hidden=x.id!==p);
 if(p==='feed')TideNews.highlight();
 if(p==='ladder'){TideLadder.paint();if(TideLadder.keys().length)refresh(true)}if(p==='auction')drawAuction();if(p==='market'){detail();chart();browse.center()}
}
function stat(ok,failed){
 const x=nowCN(),live=trading(x);
 $('mode').textContent=phase(x);$('clock').textContent=dateOf(x)+' '+clockOf(x);
 $('lamp').className=failed?'off':live&&ok?'live':'';
 if(ok!==undefined){
  $('failure').hidden=!failed;
  $('failure').textContent=failed||'';
  $('sync').textContent=failed?'行情待核':live?'每 15 秒刷新':'最近检查 '+clockOf(x)
 }
}
// Leave the detail and the four index requests independent of large ladder groups.
const leadQueue=new Map();
let loadingLeads=0;
function updateLeadLines(force=false){
 const keys=new Set(TideLadder.leadKeys());
 for(const k of leadQueue.keys())if(!keys.has(k))leadQueue.delete(k);
 for(const k of keys){
  const q=quotes[k];
  if(k===selected||!q||q.time.slice(8,12)<'0930'||data[k]?.busy)continue;
  leadQueue.set(k,force||leadQueue.get(k)||false)
 }
 pumpLines()
}
function pumpLines(){
 while(loadingLeads<4&&leadQueue.size&&!document.hidden){
  const [k,force]=leadQueue.entries().next().value;
  leadQueue.delete(k);loadingLeads++;
  loadLine(k,force).finally(()=>{loadingLeads--;pumpLines()})
 }
}
let refreshAfterLoad=false;
async function refresh(force=false){
 if(loading){if(force)refreshAfterLoad=true;return}
 loading=true;$('refresh').disabled=true;
 try{
  const ks=uniq([selected,...indexList,...watch,...(browse.active()||group==='extra'?list():[]),...TideLadder.keys(),...plan.map(r=>r.k)]);
  const result={};
  for(const chunk of pieces(ks,95)){
   try{Object.assign(result,decodeQuotes(await getText(qurl(chunk),'gbk'),chunk))}catch{}
  }
  const x=nowCN();const rows=[];
  if(currentWindow(x)&&TideHoldings.isCurrent())held.check(watch,result);
  for(const [k,q] of Object.entries(result)){
   if(quotes[k]?.time>q.time)continue;quotes[k]=q;
   if(watch.includes(k)&&TideHoldings.isCurrent()){
    flows[k]??=new Signal();
    for(const e of flows[k].feed(q,x)){
     e.id=e.k+e.time+e.type;e.info=fmt(k,e.px)+' 元 · '+pc(e.pct)+' · '+e.info;
     if(record(e))rows.push(e)
    }
   }
  }
  if(rows.length)emit(rows[0].name+' · '+rows[0].title,rows[0].info+(rows.length>1?' · 共 '+rows.length+' 条':''));
  const missing=ks.filter(k=>!result[k]||trading(x)&&!recent(result[k],x));
  stat(Object.keys(result).length>0,missing.length?missing.length+' 只行情未更新，请核对报价时间。点击右上角刷新重试。':'');
  indices();drawRows();detail();TideLadder.paint();if(tab==='auction')drawAuction();
  for(const k of uniq([selected,...indexList]))loadLine(k,force);
  updateLeadLines(force);
 }finally{
  loading=false;$('refresh').disabled=false;
  if(refreshAfterLoad){refreshAfterLoad=false;refresh()}
 }
}
function panel(title,html){
 $('paneltitle').textContent=title;$('content').innerHTML=html;$('panel').showModal()
}
function applyPositions(value){
 const before=watch;
 watch=value.codes.slice();positionNames=value.names;
 for(const k of before)if(!watch.includes(k))delete flows[k];
 if(group==='watch'&&(before.includes(selected)||indexList.includes(selected))&&!watch.includes(selected))selected=watch[0]||indexList[0];
 updateHeld();drawRows();detail();if(group==='watch')browse.center();
 if(tab==='auction'&&afilter==='hold')drawAuction();
 if(pageWindow())refresh(true)
}
// A second tab may have received a newer local plan.
let otherTabChanged=false;
function readOtherTab(){
 if(otherTabChanged&&!document.hidden&&!$('panel').open){
  otherTabChanged=false;
  if(location.hash)clearAddress();
  location.reload()
 }
}
window.addEventListener('storage',e=>{
 if(e.key!=='tide:t1-plan')return;
 if(e.newValue){receivePlan();return}
 otherTabChanged=true;readOtherTab()
});
document.addEventListener('visibilitychange',readOtherTab);
$('panel').addEventListener('close',readOtherTab);
function emptyPlan(){
 return '<div class="hint">'+(expired?'本期计划已过期。':'请用手机相机扫个人二维码，或粘贴完整个人链接。')+'<br><button class="minor" data-import="yes">导入计划</button></div>'
}
window.openPairDialog=()=>importPlan(true);
function importPlan(bind=false){
 panel('导入个人计划','<p>回到扫码页，点顶部「复制当日计划」，再把完整链接粘贴到这里。也可以使用 Mac 上的个人链接文件。</p><label for="entry">个人链接</label><textarea id="entry" rows="3" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="粘贴包含 # 后内容的完整链接"></textarea><p id="entryerr" role="status"></p><button id="applyplan" class="primary">载入计划</button>');
 if(bind){
  $('paneltitle').textContent='一次绑定，持续同步';
  $('content').querySelector('p').textContent='首次用常用浏览器打开专属二维码，或从扫码页点「绑定另一浏览器」，把私人绑定链接粘贴到这里。绑定后收藏首页即可。';
  $('applyplan').textContent='开启自动同步'
 }
 if(bind){
  $('content').querySelector('p').textContent='粘贴自己设备上的私人绑定链接。需要从本机发送计划时，请用双向同步二维码对应的链接。绑定后无需每天扫码。'
 }
 $('applyplan').onclick=()=>{
  let url;
  try{url=new URL($('entry').value.trim())}catch{}
  const h=new URLSearchParams(url?.hash.slice(1)||'');
  const parsed=parseSpec(url?.hash||'');
  if(bind&&!/^[a-zA-Z0-9_-]{43}$/.test(h.get('pair')||'')){$('entryerr').textContent='需要私人绑定链接。普通的当日名单不能开启持续同步。';return}
  if(!url||url.hostname!=='yjh832.github.io'||url.protocol!=='https:'||url.pathname!=='/market-pulse-board/'||(!/^[a-zA-Z0-9_-]{43}$/.test(h.get('pair')||'')&&!(parsed.plan.length&&parsed.plan.length===h.get('plan').split(',').length))){
   $('entryerr').textContent='链接不完整或日期不匹配，请复制个人链接文件中的整行。';return
  }
  $('entry').value='';
  $('panel').close();
  if(location.hash===url.hash)location.reload();else location.hash=url.hash;
 }
}
$('transfer').hidden=!hasPlan||preview;
$('transfer').onclick=transfer;
$('hideLink').onclick=clearAddress;
restorePrivateAddress();
if(addressHasPlan)showHandoff('链接含当日计划，请勿转发。');
else if(window.planEntry&&!hasPlan&&!watch.length&&!expired&&!window.planSyncFailed)showHandoff('请回到扫码页点「复制当日计划」，再将链接粘贴到浏览器地址栏。');
$('recover').onclick=()=>{
 if(!hasPlan){importPlan();return}
 document.querySelector('[data-a=plan]').click();showPage('auction');$('auction').scrollIntoView({block:'start'})
};
function settings(){
 const capable='Notification' in window && window.isSecureContext;
 panel('提醒设置','<div class="detailtext"><p><b>手机后台通知</b><div id="pushStatus" role="status"></div><button class="primary" id="pushEnable">开启并测试手机推送</button><button class="minor" id="pushOff">关闭后台通知</button><p>iPhone 需 iOS 16.4 或更高版本。在 Safari 分享菜单中添加到主屏幕，从图标打开后绑定并授权。锁屏可能显示标的和价格。主机开机、监测运行、网络和系统通知正常时才可送达。</p><b>网页前台提醒</b><br>交易时段每 15 秒左右检查一次。<br>持仓监测涨跌 3% 和 5%、5 分钟内变动 2%、触板与开板。竞价时全表量价命中会单独提醒。</p><p>连续采样约 6 分钟，比较近 1 分钟成交量速与前 5 分钟。放量至少 1.5 倍时，结合连续两次五档挂单确认冲高回落或放量突破。突破只计模拟观察。</p><p>各设备独立计算。切换到后台、锁屏或关闭页面可能停止更新，记录保存在本机。</p></div><button id="test" class="minor">测试页面提醒</button><button id="enable" class="primary">'+(read('notify',false)?'关闭系统通知':'启用系统通知')+'</button><small id="msg">'+(capable?'需授权当前浏览器发送通知。':'当前浏览器不支持系统通知，页面仍可提醒。')+'</small>');
 if(!window.hasWriteKey){
  const pair=document.createElement('button');pair.className='minor';pair.textContent='绑定双向同步';
  pair.onclick=()=>importPlan(true);$('pushStatus').before(pair)
 }
 TideLive.pushUI();
 $('test').onclick=()=>{$('panel').close();emit('提醒测试','当前设备可以显示网页消息')};
 $('enable').onclick=async()=>{
  if(read('notify',false)){save('notify',false);$('panel').close();return}
  if(!capable){$('msg').textContent='请保持页面在前台接收提醒。';return}
  try{
   const result=await Notification.requestPermission();
   if(result==='granted'){new Notification('观潮 · 通知测试',{body:'当前设备已授权。请保持网页在前台。'});save('notify',true);$('panel').close();return}
  }catch{}
  $('msg').textContent='系统通知不可用。请检查浏览器权限，页面内提醒仍然开启。'
 };
}
document.addEventListener('click',evt=>{
 let b=evt.target.closest('button');
 if(!b&&window.getSelection()?.isCollapsed!==false){
  b=evt.target.closest('.path-card,.ld-stock,.ld-auction,.holditem,.auctionrow,.event')?.querySelector('button[data-symbol]')
 }
 if(!b)return;
 const v=b.dataset;
 if(v.import)importPlan();
 if(v.page&&tab==='market'&&browse.from(v.page)){browse.back();return}
 if(v.page){if(v.page==='auction'&&nowCN().slice(8)>='092000'&&nowCN().slice(8)<'092500'){afilter='paths';$$('[data-a]').forEach(x=>x.classList.toggle('active',x.dataset.a===afilter))}showPage(v.page)}
 if(v.set)switchGroup(v.set);
 if(v.a){afilter=v.a;$$('[data-a]').forEach(x=>x.classList.toggle('active',x.dataset.a===afilter));drawAuction()}
 if(v.symbol)browse.open(v.symbol,v.date,b);
});
TideHoldings.init(window.hasPositionKey);
$('refresh').onclick=()=>{TideLadder.reload();TideLive.request();checkPageVersion();if(window.checkPersonalUpdate)window.checkPersonalUpdate(true);else if(window.planSyncFailed){location.reload();return}refresh(true);scanner.scan()};
$('notify').onclick=settings;
$('help').onclick=()=>panel('行情与规则','<div class="detailtext"><p>实时同步使用 EMQX 公共中继，配对设备在本地加密和解密。中继可见连接时间和消息大小，无法读取名单和提醒。断开后重连补齐，消息可能延迟。保持主机开机。</p><p>行情来自腾讯公开快照和分时数据。价格与成交量按交易所报价时间展示。盘中约每 15 秒检查，行情过期会暂停相关信号。五档委托可撤销。</p><p><b>冲高回落</b>　近 5 分钟高点较昨收涨 2% 后回落至少 1%，价格低于一分钟前，两次买量占比均不超过 40%。ETF 对应 1% 和 0.5%。</p><p><b>模拟加仓</b>　突破 5 分钟高点并高于日内均价，两次买量占比至少 60%。两种观察均需量速至少 1.5 倍，同向冷却 15 分钟。</p><p>竞价池只对应 '+shortDate(auctionDay)+'。收盘后不再把连续竞价量记作开盘量。页面不会执行委托。</p></div>');
$('clear').onclick=()=>{if(confirm('清空此浏览器的提醒记录？')){events.splice(0);save('events',events);save('feedCutoff',nowCN());save('bulletins',null);$('newsFlash').hidden=true;drawEvents()}};
window.addEventListener('resize',chart);
let resumedAt=0;
function resumeMarket(){
 if(!pageWindow()||Date.now()-resumedAt<1500)return;
 resumedAt=Date.now();receivePlan();refresh(true);scanner.scan();TideLadder.reload()
}
document.addEventListener('visibilitychange',resumeMarket);
window.addEventListener('online',resumeMarket);
window.addEventListener('pageshow',e=>{if(e.persisted)resumeMarket()});
window.addEventListener('focus',()=>{
 if(pageWindow()&&Date.now()-resumedAt>10000){resumeMarket();TideLive.request();checkPageVersion()}
});
$('brand').onclick=e=>{e.preventDefault();showPage('market')};
$$('[data-a]').forEach(b=>b.classList.toggle('active',b.dataset.a===afilter));
$$('[data-set]').forEach(b=>b.classList.toggle('active',b.dataset.set===group));
TidePaths.init();TideLadder.start();TideImports.status();updateHeld();stat();indices();drawRows();detail();drawEvents();drawAuction();
if(viewPlan||openView==='plan'||(!onMarket&&window.planEntry&&!hasPlan&&!expired&&!window.hasPositionKey))showPage('auction');
if(openView==='paths'){document.querySelector('[data-a=paths]').click();showPage('auction')}
if(openView==='feed')showPage('feed');
if(openView==='ladder')showPage('ladder');
if(openView==='streak'){document.querySelector('[data-a=ladder]').click();showPage('auction')}
 navigator.serviceWorker?.addEventListener('message',e=>{if(e.data==='show-tide-feed'||e.data?.type==='show-tide-feed'){showPage('feed');TideNews.choose(e.data?.section==='day'?'day':'hold',e.data?.notice);TideLive.request()}});
 refresh();scanner.scan();
setInterval(()=>{if(pageWindow()){$('clock').textContent=dateOf(nowCN())+' '+clockOf(nowCN());$('mode').textContent=phase(nowCN())}},1000);
setInterval(()=>{if(pageWindow()){refreshCount++;if(trading(nowCN())||refreshCount%4===0)refresh();scanner.scan()}},15000);
