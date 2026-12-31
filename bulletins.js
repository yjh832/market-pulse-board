'use strict';
// Personal news comes through the same paired, encrypted channel as the watch list.
const TideNews=(()=>{
 const names={hold:'持仓提醒',day:'盘中异动',am:'盘后晨读'};
 const categories={good:'重大利好',policy:'政策催化',world:'海外消息',us:'美股大涨概念'};
 const isTime=x=>typeof x==='string'&&/^20\d{12}$/.test(x);
 const cn=x=>Date.parse(x.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/,'$1-$2-$3T$4:$5:$6+08:00'));
 const byTime=(a,b)=>(b.ping||b.time).localeCompare(a.ping||a.time);
 const isShare=r=>r&&/^(?:sh60[0135]|sz00[0123])\d{3}$/.test(r.k)&&typeof r.n==='string'&&r.n.length>0&&r.n.length<=12&&!/ST|退|^[NC*]|[<>]/i.test(r.n);
 const valid=v=>v&&/^[0-9a-f]{18}$/.test(v.id)&&isTime(v.time)&&['day','am'].includes(v.zone)&&
    (Object.hasOwn(categories,v.kind)||v.kind==='move')&&['theme','src','text','flag'].every(k=>typeof v[k]==='string')&&
    [v.moved,v.watch].every(arr=>Array.isArray(arr)&&arr.length<=4&&arr.every(isShare))&&(!v.ping||isTime(v.ping));
 const section=new URLSearchParams(location.search).get('section');
 let page=Object.hasOwn(names,section)?section:'',filter='all',pack=null,previous=false,initial=true;
 let chosen=false;
 let requested=new URLSearchParams(location.search).get('notice')||'';
 const visible=()=>pack?.items.filter(a=>(a.ping||a.time)>read('feedCutoff',''))||[];
 const label=()=>names[page]||names.hold;
 function source(url,name){
  try{
   const u=new URL(url);
   if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['www.cls.cn','finance.sina.com.cn','finance.eastmoney.com','www.gov.cn','gss.mof.gov.cn','www.ndrc.gov.cn','www.whitehouse.gov','qt.gtimg.cn'].includes(u.hostname)){
    return '<a href="'+esc(u.href)+'" target="_blank" rel="noopener noreferrer">'+esc(name)+' ↗</a>'
   }
  }catch{}
  return esc(name)
 }
 function chips(arr,move){
  return arr.map(r=>{
   const trend=move&&Number.isFinite(r.pct)?(r.pct>=0?'rise':'fall'):'peer';
   const txt=r.n+' '+r.k.slice(2);
   const metric=trend==='peer'?'':(r.pct>0?'+':'')+r.pct.toFixed(2)+'%';
   return '<button type="button" class="bulletin-stock '+trend+'" data-name="'+esc(r.n)+'" data-symbol="'+r.k+'" data-tier="'+(move?'已异动':r.direct?'消息提及':'同板块观察')+'" title="查看'+esc(txt)+'行情">'+esc(txt)+(metric?' <strong>'+metric+'</strong>':'')+'</button>'
  }).join('')
 }
 function card(a){
  const m=a.moved,w=a.watch,day=a.zone==='day',time=dateOf(a.time)+(a.dayOnly?' 公告 · '+clockOf(a.time)+' 收录':' '+clockOf(a.time));
  const state=day?(a.phase||a.flag):a.flag;
  const changed=day&&isTime(a.ping)&&a.phase==='异动跟踪';
  const times=[...m,...w].map(r=>r.time).filter(t=>/^\d\d:\d\d:\d\d$/.test(t)).sort();
  const group=(title,arr,move=false)=>arr.length?'<div class="bulletin-group"><span>'+title+'</span><div>'+chips(arr,move)+'</div></div>':'';
  return '<article class="bulletin" data-story="'+a.id+'" tabindex="-1">'+
   '<div class="bulletin-meta"><b>'+esc(a.theme)+'</b><span>'+esc(state)+'</span><time>'+esc(time)+'</time></div>'+
   '<p>'+esc(a.text)+'</p>'+
   group('已异动',m,true)+group('消息提及',w.filter(r=>r.direct))+group(day?'同板块观察':'主板映射',w.filter(r=>!r.direct))+
   '<div class="bulletin-foot">'+source(a.url,a.src)+(a.proof?source(a.proof,a.authority):'')+
   (isTime(a.follow)&&a.follow>a.time?'<span>'+clockOf(a.follow)+' 补充</span>':'')+
   (changed?'<span>'+clockOf(a.ping)+' 跟踪</span>':'')+
   (times.length?'<span>行情 '+esc(times[0])+(times[0]!==times.at(-1)?'–'+esc(times.at(-1)):'')+'</span>':'')+
   '<span>'+esc(a.note||'')+'</span></div></article>'
 }
 function legacy(){
  return events.map(a=>'<div class="event"><time>'+esc(dateOf(a.time))+'<br>'+esc(clockOf(a.time))+'</time><div><b>'+(stockKey(a.k)?'<button class="minor" data-symbol="'+a.k+'" data-name="'+esc(a.name)+'" data-date="'+esc(a.time.slice(0,8))+'">'+esc(a.name)+' '+a.k.slice(2)+'</button>':esc(a.name))+' · '+esc(a.title)+'</b><div class="desc">'+esc(a.info)+'</div></div></div>').join('')||'<p class="hint">暂无持仓提醒。原有持仓、竞价与主机记录都保留在这里。</p>'
 }
 function status(){
  if(!pack)return '等待主机同步消息。请确认已绑定这台设备。';
  const age=Date.now()-cn(pack.asof), stalled=age>210000;
  const feeds=pack.feeds||{};
  const ok=['财联社','东方财富','新浪财经'].filter(s=>isTime(feeds[s])&&Date.now()-cn(feeds[s])<(pack.live?170000:710000));
  return (stalled?'更新延迟 · 上次同步 ':!pack.calOK?'交易日历待核 · ':!ok.length?'快讯源待核 · ':'主机更新 ')+dateOf(pack.asof)+' '+clockOf(pack.asof)+(ok.length?' · '+ok.join(' / '):'')
 }
 function highlight(){
  if(!requested||tab!=='feed'||!/^[0-9a-f]{18}$/.test(requested))return;
  const el=document.querySelector('[data-story="'+requested+'"]');
  if(!el)return;
  requested='';
  requestAnimationFrame(()=>{el.scrollIntoView({block:'center'});el.focus({preventScroll:true})})
 }
 function draw(){
  if(initial){
   initial=false;
   const saved=read('bulletins',null);
   if(saved&&isTime(saved.asof)&&Array.isArray(saved.items))pack={...saved,items:saved.items.filter(valid)}
  }
  const all=visible().sort(byTime),intraday=all.filter(a=>a.zone==='day'),night=all.filter(a=>a.zone==='am');
  const recent=night.filter(a=>!pack.close||a.time>=pack.close);
  if(!page)page=(nowCN().slice(8)<'091500'&&recent.length)?'am':'hold';
  const n={hold:events.length,day:intraday.length,am:recent.length};
  $('count').textContent=events.length+intraday.length+recent.length;
  for(const b of $$('[data-inbox]')){
   b.setAttribute('aria-pressed',String(page===b.dataset.inbox));
   b.querySelector('em').textContent=n[b.dataset.inbox]
  }
  $('newsStatus').textContent=page==='hold'?'原有持仓、竞价与主机记录 · 本机保留最近 120 条':status();
  $('newsOptions').hidden=page!=='am';
  $('newsRules').hidden=page==='hold';
  let list=intraday,title='重要提醒',subtitle='午间持续跟踪。红色为上行，绿色为下行，蓝色仅作观察。';
  if(page==='am'){
   list=previous?night.filter(a=>a.time<pack.close):recent;
   title=previous?'往期晨读':'盘后晨读';
   subtitle=(pack?.close?(previous?dateOf(pack.close)+' 15:00 之前':dateOf(pack.close)+' 15:00 起')+' · ':'')+'北京时间 · 隔夜静默收集，开盘后再验证';
   const counts={all:'全部',...categories};
   $('newsOptions').innerHTML=Object.entries(counts).map(([k,l])=>'<button data-kind="'+k+'" aria-pressed="'+(filter===k)+'">'+l+' <em>'+(k==='all'?list.length:list.filter(r=>r.kind===k).length)+'</em></button>').join('')+
    (previous||night.length>recent.length?'<button data-archive="yes">'+(previous?'回到本期':'往期晨读')+'</button>':'');
   if(filter!=='all')list=list.filter(r=>r.kind===filter)
  }
  const focused=document.activeElement,story=focused?.closest('[data-story]')?.dataset.story,symbol=focused?.dataset.symbol;
  const intro='<div class="feed-intro"><strong>'+title+'</strong><span>'+subtitle+'</span></div>';
  const none='<p class="hint">'+(!pack?'等待主机同步':page==='am'?'这组暂时没有符合条件的消息。':'暂无达到筛选条件的消息。')+'</p>';
  let content='';
  if(page==='am'&&filter==='all'){
   for(const k of ['us','policy','good','world']){
    const rows=list.filter(r=>r.kind===k);
    if(rows.length)content+='<h3 class="bulletin-kind">'+categories[k]+' <em>'+rows.length+'</em></h3>'+rows.map(card).join('')
   }
  }else content=list.map(card).join('');
  $('events').innerHTML=page==='hold'?legacy():intro+(content||none);
  if(story&&symbol&&isShare({k:symbol,n:'股'}))document.querySelector('[data-story="'+story+'"] [data-symbol="'+symbol+'"]')?.focus({preventScroll:true});
  highlight()
 }
 function choose(p,id=''){
  if(!Object.hasOwn(names,p))return;
  chosen=true;page=p;filter='all';previous=false;requested=id;
  draw()
 }
 function receive(data){
  if(!data||!isTime(data.asof)||data.asof<(pack?.asof||'')||!Array.isArray(data.items)||data.items.length>100||data.close&&!isTime(data.close))return;
  const arr=data.items.filter(valid);
  const changed=JSON.stringify(pack?.items)!==JSON.stringify(arr)||data.close!==pack?.close;
  const known=new Set((pack?.items||[]).map(a=>a.id+a.ping));
  const fresh=arr.filter(a=>a.zone==='day'&&a.ping&&!known.has(a.id+a.ping)&&Date.now()-cn(a.ping)>=0&&Date.now()-cn(a.ping)<80000&&a.ping>read('feedCutoff','')).sort(byTime)[0];
  pack={...data,items:arr};save('bulletins',pack);
  if(changed){
   if(!section&&!chosen&&!(tab==='market'&&browse.active())&&nowCN().slice(8)<'091500'&&arr.some(a=>a.zone==='am'&&a.time>=pack.close))page='am';
   draw()
  }else if(page!=='hold')$('newsStatus').textContent=status();
  if(fresh&&!document.hidden){
   const link=$('newsFlash');
   link.dataset.jump=fresh.id;
   link.innerHTML='<b>重要提醒 · '+esc(fresh.theme)+'　›</b><span>'+esc(fresh.text.slice(0,68))+'</span>'+
    [fresh.moved,fresh.watch].map((rows,i)=>rows.map(r=>'<strong class="'+(i?'peer':r.pct>0?'rise':'fall')+'">'+esc(r.n)+' '+r.k.slice(2)+'</strong>').join('')).join('');
   link.hidden=false;clearTimeout(link.hideTimer);link.hideTimer=setTimeout(()=>link.hidden=true,14000)
  }
 }
 document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.inbox)choose(b.dataset.inbox);
  if(b.dataset.kind){chosen=true;filter=b.dataset.kind;draw()}
  if(b.dataset.archive){chosen=true;previous=!previous;filter='all';draw()}
  if(b.dataset.jump){b.hidden=true;showPage('feed');choose('day',b.dataset.jump)}
 });
 setInterval(()=>{if(pack&&page!=='hold'&&tab==='feed')$('newsStatus').textContent=status()},30000);
 return {draw,receive,choose,label,highlight,current:()=>page}
})();
