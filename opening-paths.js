'use strict';
// Compact summaries from the paired host. Keep shape, scanner status and risk checks separate.
const TidePaths=(()=>{
 const titles=['未成形','弱转强','持续强势','尾段突拉','强转弱','待核'];
 const hints=['继续观察','重点研究','重点观察','谨慎观察','降低优先级','等待核验'];
 const weight=[4,0,1,2,3,5];
 const cache='paths:v1',id=s=>document.getElementById(s);
 const symbol=k=>/^(?:sh60[0135]|sz00[0123])\d{3}$/.test(k);
 const stampOf=v=>Date.parse(v.replace(/^(....)(..)(..)(..)(..)(..)$/,'$1-$2-$3T$4:$5:$6+08:00'));
 const time=t=>[Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(x=>String(x).padStart(2,'0')).join(':');
 let pack=null,index=new Map(),filter=-1,search='',lastPhase='';
 function validate(row){
  if(!Array.isArray(row)||row.length<10||row.length>11)return false;
  const [k,n,code,x,y,note,z,final,src,status,rule]=row;
  if(!symbol(k)||typeof n!=='string'||n.length>28||!Number.isInteger(code)||code<0||code>5||
    typeof note!=='string'||note.length>100||typeof status!=='string'||status.length>70||
    typeof final!=='boolean'||!['E','Q','S'].includes(src)||rule!==undefined&&(typeof rule!=='string'||rule.length>40))return false;
  if(code===5)return !final&&z===null;
  return [x,y].every(v=>Number.isFinite(v)&&Math.abs(v)<=11)&&Array.isArray(z)&&z.length===6&&
   z.slice(0,5).every(a=>Number.isSafeInteger(a)&&a>0)&&z[0]>=33600&&z[1]<33900&&z[1]-z[0]>=45&&z[3]>=z[2]&&
   (final?Number.isSafeInteger(z[5])&&z[5]>0:z[5]===null)
 }
 function receive(p,init=false){
  if(p?.v!==1||!/^20\d{6}$/.test(p.day)||!/^20\d{12}$/.test(p.at)||!p.at.startsWith(p.day)||
     !Number.isFinite(stampOf(p.at))||p.day>nowCN().slice(0,8)||stampOf(p.at)>Date.now()+3000||
     (pack&&p.at<=pack.at)||!Array.isArray(p.rows)||p.rows.length>450||!p.rows.length||
     !p.rows.every(validate)||new Set(p.rows.map(r=>r[0])).size!==p.rows.length)return;
  if(p.day!==pack?.day){filter=-1;search='';if(id('pathFind'))id('pathFind').value=''}
  pack=p;index=new Map(p.rows.map(r=>[r[0],r]));
  if(!init){save(cache,p);update();TideDay.update()}
 }
 function asOf(row){
  if(!row||row[2]===5||row[7])return row;
  const x=nowCN(),at=secs(x);
  if(!x.startsWith(pack.day)||at>=33900||at-row[6][1]>15||at<row[6][1]-2){
   return [row[0],row[1],5,null,null,at>=33900?'缺开盘确认':'快照过期',null,false,row[8],'待核']
  }
  return row
 }
 function entry(k,d=auctionDay){
  if(d!==pack?.day||d!==nowCN().slice(0,8))return null;
  return asOf(index.get(k))
 }
 function label(r){
  return r?'<span class="path-badge shape-'+r[2]+'">'+(r[7]||r[2]===5?'':'暂判 · ')+titles[r[2]]+'</span>':''
 }
 function inline(k,d=auctionDay){
  if(!symbol(k))return '';
  const r=entry(k,d);
  if(!r)return '<small class="path-none">走势待核</small>';
  return '<div class="path-small">'+label(r)+'<small>'+safe(r[6]?pc(r[3])+' → '+pc(r[4]):r[5])+'</small></div>'
 }
 function message(k,d=auctionDay){
  const r=entry(k,d);
  return !r||!r[7]?'走势待核':titles[r[2]]+' · '+hints[r[2]]
 }
 function priority(a,b){
  const group=x=>x.volume?(x.goodBook?0:1):2;
  const rank=x=>weight[entry(x.k)?.[2]??5];
  return group(a)-group(b)||rank(a)-rank(b)
 }
 function tab(open){
  id('pathTools').hidden=!open;
  if(open)paint()
 }
 function paint(){
  const t=nowCN(),day=t.slice(0,8),old=pack&&pack.day!==day;
  const list=pack?pack.rows.map(asOf):[];
  id('auctiondate').textContent=pack?shortDate(pack.day)+' · '+(old?'历史回放':t.slice(8)<'092500'?'试撮合暂判':'开盘核对'):'09:20–09:25';
  id('aucmsg').textContent=pack?((old?'历史数据，未用于今天的筛选。':t.slice(8)<'092500'?'暂判随快照变化，09:25 用开盘成交复核。':'已取得开盘确认 '+list.filter(r=>r[7]).length+' 只。')+
    ' 主机更新 '+clockOf(pack.at)+' · 本页 '+list.length+' 只'+(pack.count>list.length?'，优先同步计划与候选':'')+'。'):
    '等待已绑定主机的竞价数据。09:20 后开始判断，09:25 后按开盘成交复核。';
  id('bookRules').hidden=true;
  const q=search.trim().toLowerCase().replace(/\s/g,'');
  const group=list.filter(r=>!q||(r[1]+r[0]).replace(/\s/g,'').toLowerCase().includes(q));
  const keep=document.activeElement?.dataset?.shape;
  id('pathFilters').innerHTML=[-1,1,2,3,4,0,5].map(c=>'<button type="button" data-shape="'+c+'" aria-pressed="'+(filter===c)+'">'+(c===-1?'全部':titles[c])+' <b>'+group.filter(r=>c===-1||r[2]===c).length+'</b></button>').join('');
  if(keep!==undefined)id('pathFilters').querySelector('[data-shape="'+keep+'"]')?.focus({preventScroll:true});
  const arr=group.filter(r=>filter<0||filter===r[2]).sort((a,b)=>weight[a[2]]-weight[b[2]]||a[0].localeCompare(b[0]));
  id('ascope').textContent='优先显示弱转强和持续强势。走势不能替代量能、盘口、题材或持仓纪律。';
  id('atable').innerHTML=arr.map(r=>{
   const [k,n,c,x,y,why,z,final,src,check,rule]=r;
   const result=entry(k,auctionDay)&&scanner.rows.get(k);
   const test=result?.tm?.startsWith(pack.day)&&final?(result.volume?(result.goodBook?'量价和盘口通过':'仅量价通过'):'原筛选未通过'):rule||'原筛选单独核对';
   const stamp=z?time(z[0])+' → '+(final?'开盘':time(z[1])):'无有效序列';
   const vol=z?'匹配 '+nfmt(z[2])+' → '+nfmt(z[3])+' 股'+(final?' · 开盘成交 '+nfmt(z[5])+' 股':''):'匹配量待核';
   const symbolButton='<button class="minor" title="查看行情、日 K 和逐日复盘" data-date="'+pack.day+'" data-symbol="'+k+'">'+safe(n)+'</button>';
   return '<article class="path-card"><div>'+symbolButton+'<small>'+k.slice(2)+' · '+safe(test)+'</small></div><div>'+label(r)+' <span>'+hints[c]+'</span><small>'+safe(why)+'</small></div><div><b>'+(z?pc(x)+' → '+pc(y):'—')+'</b><small>'+stamp+'</small></div><div><span>'+vol+'</span><small>'+({Q:'腾讯',S:'新浪',E:'东方财富'})[src]+' · '+safe(check)+(z?' · '+z[4]+' 条快照':'')+'</small></div></article>'
  }).join('')||'<p class="hint">'+(pack?'当前筛选暂无对应标的。':'尚未收到有效快照。可先展开下方规则。')+'</p>';
  id('explain').textContent='以昨收为基准。只看 09:20 之后不可撤单时段的有效快照。09:25 以实际开盘价复核，缺少撮合结果、价量冲突、匹配量倒退或中间间隔超过 20 秒均待核。形态是观察标签，未验证盈利概率。'
 }
 function update(){
  if(typeof drawAuction==='function'&&id('auction')&&!id('auction').hidden)drawAuction()
 }
 function init(){
  receive(read(cache,null),true);
  id('pathFilters').addEventListener('click',e=>{
   const b=e.target.closest('button[data-shape]');if(!b)return;
   filter=Number(b.dataset.shape);paint()
  });
  id('pathFind').addEventListener('input',e=>{search=e.target.value;paint()});
  setInterval(()=>{
   if(document.hidden||id('auction').hidden||!pack)return;
   const t=nowCN(),stage=t.slice(0,8)+(t.slice(8)>='092500'?'done':t.slice(8)>='092000'?'live':'wait');
   if(stage!==lastPhase||stage.endsWith('live'))update();
   lastPhase=stage
  },4000)
 }
 function forReview(k,d){
  const r=d===pack?.day?asOf(index.get(k)):null;
  if(!r||!r[7])return null;
  return {title:titles[r[2]],before:r[3],open:r[4],rule:r[10]||'',samples:r[6][4],start:r[6][2],end:r[6][3],filled:r[6][5]}
 }
 return {init,receive,inline,priority,tab,message,forReview}
})();
