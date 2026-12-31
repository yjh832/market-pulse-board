'use strict';
// Charts and candle descriptions are adapted from the owner's T1 radar.
// Live quotes remain independent of the chosen historical session.
const TideDay=(()=>{
 const day=()=>nowCN().slice(0,8),now=()=>shortDate(day())+' '+clockOf(nowCN());
 const memory=new Map();
 let active='',old=null,cancel=null,requested='',mins=new Map(),lastLoad=0,refreshReview=null;
 async function daily(k,signal){
  if(!stockKey(k)&&!indexList.includes(k))throw Error('symbol');
  const cached=memory.get(k);
  if(cached&&Date.now()-cached.at<90000)return cached;
  const hosts=['https://proxy.finance.qq.com/ifzqgtimg','https://web.ifzq.gtimg.cn'];
  for(const [host,adjusted] of [[hosts[0],false],[hosts[1],false],[hosts[0],true],[hosts[1],true],['east',true]]){
   if(signal.aborted)break;
   const east=host==='east',sec=(k.startsWith('sh')?'1.':'0.')+k.slice(2);
   const url=east?'https://push2his.eastmoney.com/api/qt/stock/kline/get?secid='+sec+'&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=101&fqt=1&end=20500101&lmt=520':
    host+'/appstock/app/'+(adjusted?'fqkline/get':'kline/kline')+'?param='+k+',day,,,520,'+(adjusted?'qfq':'');
   const ctl=new AbortController(),stop=()=>ctl.abort(),timer=setTimeout(stop,6000);
   signal.addEventListener('abort',stop,{once:true});
   try{
    const r=await fetch(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:ctl.signal});
    if(!r.ok)continue;
    const json=await r.json(),obj=east?json.data:json?.data?.[k];
    if(!obj||east&&(obj.code!==k.slice(2)||+obj.market!==+sec[0]))continue;
    const raw=east?obj.klines?.map(x=>x.split(',')):obj.qfqday||obj.day;
    if(!Array.isArray(raw))continue;
    const rows=raw.filter(x=>Array.isArray(x)&&/^\d{4}-\d\d-\d\d$/.test(x[0])&&x.length>=6&&x.slice(1,6).every(v=>v!=null&&v!==''&&Number.isFinite(+v))).map(x=>[x[0],...x.slice(1,6).map(Number)]);
    if(!rows.length||signal.aborted)continue;
    const result={at:Date.now(),rows,source:east?'东方财富 · 前复权':obj.qfqday?'腾讯 · 前复权':'腾讯 · 原价'};
    if(memory.size>=24)memory.delete(memory.keys().next().value);
    memory.set(k,result);return result
   }catch{}finally{clearTimeout(timer);signal.removeEventListener('abort',stop)}
  }
  throw Error('daily unavailable')
 }
const shapeModel=(()=>{
 const high=bars=>Math.max(...bars.map(x=>x.h));
 const low=bars=>Math.min(...bars.map(x=>x.l));
 const mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
 const vol=bars=>mean(bars.map(x=>x.v));
 const size=b=>Math.abs(b.c-b.o);
 const span=b=>b.h-b.l;
 const top=b=>Math.max(b.c,b.o),bottom=b=>Math.min(b.c,b.o);
 const up=b=>b.c>b.o,down=b=>b.c<b.o;
 const body=b=>size(b)/(span(b)||1);
 const frac=n=>Math.round(n*100)+'%';
 const fmt=n=>Number.isFinite(n)?n.toFixed(2):'—';
 function candle(rows){
  const b=rows.at(-1),p=rows.at(-2),a=rows.at(-3);
  const width=span(b),part=body(b),upper=width?(b.h-top(b))/width:0,lower=width?(bottom(b)-b.l)/width:0;
  const trend=n=>{
   const before=rows.slice(0,-n);
   if(before.length<6)return 0;
   const run=before.at(-1).c/before.at(-6).c-1;
   return run>.025?1:run<-.025?-1:0;
  };
  const prior=trend(1),triple=trend(3),pair=trend(2);
  const match=(name,bias,desc,count=1)=>({name,bias,desc,count,part,upper,lower});
  if(!width)return match('一字线',0,'全天同价，缺少价格交锋信息，先核实是否能成交。');
  const long=x=>body(x)>=.55&&size(x)>=x.o*.009;
  const inside=(price,x)=>price>=bottom(x)&&price<=top(x);
  if(a&&long(a)&&long(p)&&long(b)&&inside(p.o,a)&&inside(b.o,p)){
   const three=[a,p,b];
   if(three.every(x=>up(x)&&x.h-x.c<=.25*span(x))&&a.c<p.c&&p.c<b.c)
    return match('红三兵',1,'三根阳线逐日收高，后两日开在前一日实体内，均接近最高价。'+(triple>0?'此前已有涨幅，留意冲高回落。':'买盘连续占优，观察前高能否转成支撑。'),3);
   if(three.every(x=>down(x)&&x.c-x.l<=.25*span(x))&&a.c>p.c&&p.c>b.c)
    return match('三只乌鸦',-1,'三根阴线逐日收低，开盘反抽后卖压仍占优。',3);
  }
  if(a&&long(a)&&size(p)<=size(a)*.38&&long(b)){
   const mid=(a.o+a.c)/2;
   if(triple<0&&down(a)&&top(p)<=a.c&&up(b)&&b.c>mid)return match('早晨之星',1,'下跌后小实体止跌，第三日阳线收复首日阴线的一半。',3);
   if(triple>0&&up(a)&&bottom(p)>=a.c&&down(b)&&b.c<mid)return match('黄昏之星',-1,'上涨后小实体停顿，第三日阴线回吐首日阳线的一半以上。',3);
  }
  if(part<=.1){
   if(upper>=.8&&lower<=.1)return match('墓碑线',prior>0?-1:0,'开收价都接近日低，上冲后回吐。'+(prior>0?'此前上涨，跌破日低会加重见顶风险。':'上方有抛压，仍需后续方向确认。'));
   if(lower>=.8&&upper<=.1)return match('蜻蜓十字',prior<0?1:0,'探低后收回，开收盘接近日高，观察承接能否延续。');
   return match(Math.min(upper,lower)>.35?'长脚十字':'十字星',0,'开收盘接近，等待区间被突破。');
  }
  if(p&&body(p)>.16&&body(b)>.45&&size(b)>size(p)&&inside(p.o,b)&&inside(p.c,b)){
   if(down(p)&&up(b))return match('看涨吞没',1,'阳线覆盖前一日阴线实体，买方收回失地。'+(pair<0?'下跌后出现，留意反转。':'趋势反转仍待确认。'),2);
   if(up(p)&&down(b))return match('看跌吞没',-1,'阴线覆盖前一日阳线实体，反弹抛压增加。',2);
  }
  if(p&&long(p)){
   const mid=(p.o+p.c)/2;
   if(pair<0&&down(p)&&up(b)&&b.o<=p.l&&b.c>mid&&b.c<p.o)return match('刺透形态',1,'低开后收复前一日阴线过半，出现承接。',2);
   if(pair>0&&up(p)&&down(b)&&b.o>=p.h&&b.c<mid&&b.c>p.o)return match('乌云盖顶',-1,'高开后跌入前一日阳线下半部，上涨动能减弱。',2);
   if(inside(b.o,p)&&inside(b.c,p)&&size(b)<size(p)*.5&&up(p)!==up(b))
    return match('孕线',0,'小实体落在前一日大实体内部，原方向暂缓。',2);
  }
  if(upper>=.57&&upper>=2*part&&lower<=.15)
   return match(prior>0?'射击之星':prior<0?'倒锤头':'长上影线',prior>0?-1:0,prior>0?'上涨后冲高受阻，关注低点是否失守。':'上冲遭遇抛压，需要下一根阳线收复上影。');
  if(lower>=.57&&lower>=2*part&&upper<=.15)
   return match(prior<0?'锤头线':prior>0?'上吊线':'长下影线',prior<0?1:prior>0?-1:0,prior>0?'上涨后盘中曾明显回落，留意低点是否被跌破。':'低位有承接，突破日高才更有说服力。');
  if(part>=.88)return match(up(b)?'近光头光脚阳线':'近光头光脚阴线',long(b)?(up(b)?1:-1):0,'上下影较短，日内走势较为单向。');
  if(part>=.6&&size(b)/b.o>=.03)return match(up(b)?'大阳线':'大阴线',up(b)?1:-1,up(b)?'阳线实体较大，买盘占优。':'阴线实体较大，卖盘占优。');
  if(Math.min(upper,lower)>.23&&part<=.32)return match('纺锤线',0,'上下影明显，买卖分歧较大。');
  return match(up(b)?'普通阳线':'普通阴线',0,'没有明确反转组合，优先看趋势和量能。');
 }
 function boxSetup(past,price){
  if(past.length<60)return null;
  const r=past.slice(-60),ceil=high(r),floor=low(r),width=ceil/floor-1;
  if(!(width>0&&width<=.22)||Math.abs(r.at(-1).c/r[0].c-1)>.1)return null;
  const days=r.slice(-20),green=[],red=[];
  for(let i=0;i<20;i++){
   const d=days[i],last=r[i+39].c;
   if(d.c>last)red.push(d.v);
   if(d.c<last)green.push(d.v);
  }
  const ratio=red.length>=4&&green.length>=4&&mean(green)>0?mean(red)/mean(green):0;
  const stable=low(days)>=low(r.slice(0,40))*.99;
  const distance=ceil/price-1;
  const active=stable&&ratio>=1.2&&price>=(ceil+floor)/2&&distance>=0&&distance<=.07;
  return {ceil,floor,width,ratio,distance,active,stable};
 }
 function sequence(rows,shape){
  const b=rows.at(-1),past=rows.slice(0,-1),p=past.at(-1);
  const prior=past.slice(-20),top20=high(prior),low20=low(prior);
  if(!p||prior.length<20)return {name:'历史不足 20 日',bias:0};
  const level=(name,bias,price)=>({name,bias,price});
  if(b.h>top20&&b.c<top20&&shape.upper>.35)return level('冲高回落，未守住前高',-1,top20);
  if(b.l<low20&&b.c>low20&&shape.lower>.35)return level('下探后收回前低',1,low20);
  const box=boxSetup(past,b.c);
  if(b.c>top20)return level(box&&b.c>box.ceil?'突破 60 日箱顶':'突破 20 日高点',1,box&&b.c>box.ceil?box.ceil:top20);
  if(b.c<low20)return level(box&&b.c<box.floor?'跌破 60 日箱底':'跌破 20 日低点',-1,box&&b.c<box.floor?box.floor:low20);
  if(box?.active)return level('横盘蓄势，接近箱顶',0,box.ceil);
  if(b.l>p.h)return level('向上跳空',1,p.h);
  if(b.h<p.l)return level('向下跳空',-1,p.l);
  const ma=b.ma||{};
  if(p.ma?.[10]&&p.ma[5]<=p.ma[10]&&ma[5]>ma[10])return level('5 日线上穿 10 日线',1,ma[10]);
  if(p.ma?.[10]&&p.ma[5]>=p.ma[10]&&ma[5]<ma[10])return level('5 日线下穿 10 日线',-1,ma[10]);
  if(ma[20]&&b.c>ma[5]&&ma[5]>ma[10]&&ma[10]>ma[20])return level('短期均线多头排列',1,ma[5]);
  if(ma[20]&&b.c<ma[5]&&ma[5]<ma[10]&&ma[10]<ma[20])return level('短期均线空头排列',-1,ma[5]);
  return {name:box?'60 日箱体内震荡':'20 日区间内整理',bias:0};
 }
 function analyze(history,index=history.length-1,partial=false){
  const rows=history.slice(Math.max(0,index-120),index+1),b=rows.at(-1);
  if(!b||!(b.l>0&&b.v>0))return null;
  const shape=candle(rows),structure=sequence(rows,shape),prior=rows.slice(0,-1);
  const avg=prior.length>=5?vol(prior.slice(-5)):null;
  const ratio=avg>0?b.v/avg:null;
  const unusual=ratio>=1.5,thin=ratio!=null&&ratio<=.7&&!partial;
  const ma=b.ma||{},prev=prior.at(-1);
  const trend=ma[20]?(b.c>ma[20]&&ma[5]>ma[10]?1:b.c<ma[20]&&ma[5]<ma[10]?-1:0):0;
  const flow=unusual&&prev&&b.c!==prev.c?(b.c>prev.c?1:-1):0;
  const bias=2*shape.bias+structure.bias+trend+flow;
  const conflict=shape.bias!==0&&(shape.bias*structure.bias<0||shape.bias*trend<0||shape.bias*flow<0);
  const flat=!span(b),short=prior.length<20;
  const verdict=short?'样本不足':flat?'等待打开':conflict?'多空分歧':bias>=2?'偏多':bias<=-2?'偏空':'震荡待确认';
  const last=rows.slice(-5);
  const support=low(last),resistance=high(last);
  const trigger=structure.name.includes('接近箱顶')?Math.max(structure.price,b.h):b.h;
  const direction=verdict==='偏多'?1:verdict==='偏空'?-1:0;
  return {b,shape,structure,ratio,unusual,thin,trend,support,resistance,trigger,verdict,direction,partial,short,flat,conflict};
 }

 return {analyze}
})();

 const label=d=>d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6);
 const time=t=>t.slice(0,2)+':'+t.slice(2);
 function parse(payload,sym,wanted){
  const item=payload?.data?.[sym],array=item?.data;
  const records=Array.isArray(array)?array:[array];
  const daily=records.filter(x=>x&&/^\d{8}$/.test(x.date)&&x.date<=day()&&(!wanted||x.date===wanted)).sort((a,b)=>b.date.localeCompare(a.date))[0];
  if(!Array.isArray(daily?.data))return null;
  const qt=item.qt?.[sym];
  const prev=Number(daily.prec||(qt?.[30]?.startsWith(daily.date)?qt[4]:0));
  if(!Number.isFinite(prev)||prev<=0)return null;
  const points=[];
  let lastLots=0,lastTime='';
  const maxTime=daily.date===day()?now().slice(11,16).replace(':',''):'1500';
  for(const row of daily.data){
   if(typeof row!=='string')continue;
   const [t,px,qty,cash]=row.trim().split(/\s+/);
   if(!/^\d\d[0-5]\d$/.test(t)||t>maxTime||t<=lastTime||t<'0930'||t>'1500'||t>'1130'&&t<'1300')continue;
   const price=Number(px),lots=Number(qty),total=Number(cash);
   if(!Number.isFinite(price)||price<=0||!Number.isFinite(lots)||lots<=0||lots<lastLots)continue;
   const index=Number(t.slice(0,2))*60+Number(t.slice(2))-(t<'1300'?570:660);
   const avg=Number.isFinite(total)&&total>0?total/(lots*100):null;
   points.push({t,index,price,avg,vol:lots-lastLots,move:(price/prev-1)*100});
   lastLots=lots;lastTime=t;
  }
  return points.length?{date:daily.date,prev,points}:null;
 }
 // Sina archives contain one header and 242 regular-session samples per day.
 function unpack(record,wanted){
  if(!Array.isArray(record)||record[0]!==wanted||wanted>=day())return null;
  const [,prev,rows]=record;
  if(!Number.isFinite(prev)||prev<=0||!Array.isArray(rows)||rows.length!==242)return null;
  const points=[];
  for(let i=0;i<rows.length;i++){
   const row=rows[i];
   if(!Array.isArray(row)||!row.every(Number.isFinite))return null;
   const [price,mean,volume]=row;
   if(price<0||volume<0||!Number.isFinite(volume)||!Number.isFinite(price))return null;
   if(price===0)continue;
   const m=i<121?570+i:780+i-121;
   const t=String(Math.floor(m/60)).padStart(2,'0')+String(m%60).padStart(2,'0');
   points.push({t,index:i<121?i:i-1,price,avg:mean>0?mean:null,vol:volume/100,move:(price/prev-1)*100});
  }
  if(points.length<2||!points.some(p=>p.vol>0)||points.at(-1).t!=='1500')return null;
  return {date:wanted,prev,points,source:'新浪历史分时'};
 }
 // Only the symbol and the year/month are sent to the isolated document.
 function archive(sym,month,signal){
  if(signal.aborted||!/^(?:sh|sz|bj)\d{6}$/.test(sym)||!/^20\d\d(?:0[1-9]|1[0-2])$/.test(month))return Promise.resolve([]);
  return new Promise(resolve=>{
   const frame=document.createElement('iframe');
   frame.hidden=true;frame.title='历史行情';frame.referrerPolicy='no-referrer';
   frame.setAttribute('sandbox','allow-scripts');
   frame.src='minutes.html?v=tiers28#'+sym+'-'+month;
   const cancel=()=>finish([]),timer=setTimeout(cancel,10000);
   function finish(rows){
    clearTimeout(timer);window.removeEventListener('message',receive);
    signal.removeEventListener('abort',cancel);frame.remove();resolve(rows);
   }
   function receive(e){
    if(e.source!==frame.contentWindow||e.origin!=='null')return;
    const x=e.data;
    if(x?.type==='minute-archive'&&x.sym===sym&&x.month===month&&Array.isArray(x.rows)&&x.rows.length<=31)finish(x.rows);
   }
   window.addEventListener('message',receive);
   signal.addEventListener('abort',cancel,{once:true});
   document.body.append(frame);
  });
 }
 async function readMinute(sym,wanted,signal,cache,force){
  if(wanted&&!force&&cache.has(wanted))return cache.get(wanted);
  const dateAge=wanted?Date.parse(label(day()))-Date.parse(label(wanted)):0;
  if(wanted&&dateAge>10*86400000){
   const v=await older();
   if(v||signal.aborted||dateAge>18*86400000)return v;
  }
  async function older(){
   const rows=await archive(sym,wanted.slice(0,6),signal);
   if(signal.aborted)return null;
   let found=null;
   for(const row of rows){
    if(!Array.isArray(row)||!/^20\d{6}$/.test(row[0])||!row[0].startsWith(wanted.slice(0,6)))continue;
    const data=unpack(row,row[0]);
    if(!data)continue;
    if(data.date===wanted)found=data;
    if(!cache.has(data.date)||data.date===wanted)cache.set(data.date,data);
   }
   return found;
  }
  const path=wanted?'day/query':'minute/query';
  for(const host of ['https://proxy.finance.qq.com/ifzqgtimg','https://web.ifzq.gtimg.cn']){
   if(signal.aborted)return null;
   const ctl=new AbortController(),abort=()=>ctl.abort(),timer=setTimeout(abort,8000);
   signal.addEventListener('abort',abort,{once:true});
   try{
    const response=await fetch(host+'/appstock/app/'+path+'?code='+sym,{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:ctl.signal});
    if(!response.ok)continue;
    const json=await response.json();
    if(signal.aborted)return null;
    const daily=json?.data?.[sym]?.data;
    if(Array.isArray(daily)){
     for(const d of daily){
      if(!/^\d{8}$/.test(d?.date)||d.date>=day())continue;
      const item=parse(json,sym,d.date);
      if(item)cache.set(d.date,item);
     }
    }
    const data=parse(json,sym,wanted);
    if(data)return data;
    if(Array.isArray(daily)&&daily.length&&wanted<day())break;
   }catch{}finally{signal.removeEventListener('abort',abort);clearTimeout(timer)}
  }
  return wanted&&wanted<day()&&dateAge<=10*86400000&&!signal.aborted?older():null;
 }
const ranges=[60,120,250];
const averages=[[5,'#ac6405'],[10,'#296aa0'],[20,'#8651a4'],[60,'#a43429'],[120,'#197566'],[250,'#ae4075']];
let chartRange=120;
try{chartRange=JSON.parse(localStorage.getItem('tide:klineRange'))??120}catch{}
if(!ranges.includes(chartRange))chartRange=120;
let stopChart=()=>{};

function prepareDaily(rows,until){
 const sorted=new Map();
 for(const row of rows){
  if(!Array.isArray(row))continue;
  const [date,o,c,h,l,v]=row;
  if(!/^\d{4}-\d\d-\d\d$/.test(date)||date>until)continue;
  if(![o,c,h,l,v].every(Number.isFinite)||l<=0||l>Math.min(o,c)||h<Math.max(o,c)||v<0)continue;
  sorted.set(date,{date,o,c,h,l,v,ma:{}});
 }
 const bars=[...sorted.values()].sort((a,b)=>a.date.localeCompare(b.date));
 for(const [n] of averages){
  let total=0;
  for(let i=0;i<bars.length;i++){
   total+=bars[i].c;
   if(i>=n)total-=bars[i-n].c;
   if(i>=n-1)bars[i].ma[n]=total/n;
  }
 }
 for(let i=1;i<bars.length;i++){
  const prev=bars[i-1].c;
  if(prev>0)bars[i].move=(bars[i].c/prev-1)*100;
 }
 return bars;
}
const volumeLabel=v=>v>=1e8?(v/1e8).toFixed(2)+' 亿手':v>=1e4?(v/1e4).toFixed(2)+' 万手':Math.round(v).toLocaleString('zh-CN')+' 手';
function pricePosition(bars,n){
 if(bars.length<n)return '--';
 const recent=bars.slice(-n);
 const lo=Math.min(...recent.map(b=>b.l)),hi=Math.max(...recent.map(b=>b.h));
 return hi>lo?Math.round((recent.at(-1).c-lo)/(hi-lo)*100)+'%':'--';
}
const views={toMinute:'minuteView',toDaily:'dailyReview',toReview:'reviewView'};
let visibleView='toMinute',resetDay=null;
function showView(id){
 visibleView=id;
 for(const [button,pane] of Object.entries(views)){
  $(button).setAttribute('aria-pressed',String(button===id));
  $(pane).hidden=button!==id
 }
 if(id==='toMinute')chart();
}
function mountDaily(root,stock,requested){
 const fixed=v=>Number.isFinite(v)?v.toFixed(digits(stock.k)):'—';
 const tone=cls,ink=v=>'<span class="'+cls(v)+'">'+pc(v)+'</span>';
 const request=new AbortController();
 let observer=null,history=[],windowBars=[],focus=-1,chosen='',linked='',drag=null;
 const analysis=$('reviewView');
 refreshReview=null;resetDay=null;

 const visible=new Set([5,10,20]);
 stopChart=()=>{request.abort();observer?.disconnect()};
 root.innerHTML=`<div class="k-heading">
  <div class="k-label"><strong>日 K 线</strong><span></span></div>
  <div class="k-ranges" role="group" aria-label="显示交易日数">${ranges.map(n=>`<button type="button" data-days="${n}" aria-pressed="${chartRange===n}">${n}日</button>`).join('')}</div>
 </div>
 <div class="k-jump" hidden><button type="button" data-prev-day aria-label="前一交易日">‹ 前一天</button>
 <select aria-label="选择日 K 交易日" class="k-date"></select>
 <button type="button" data-next-day aria-label="后一交易日">后一天 ›</button>
 <button type="button" data-last-day>最新</button></div>
 <div class="k-body"></div>`;
 const body=root.querySelector('.k-body');
 root.setAttribute('aria-label','日 K 线与逐日复盘');
 const nav=root.querySelector('.k-jump'),picker=root.querySelector('.k-date');
 const prev=nav.querySelector('[data-prev-day]'),next=nav.querySelector('[data-next-day]'),latest=nav.querySelector('[data-last-day]');
 function linkDay(reveal=false,reset=false){
  report();
  if(!reveal&&!reset&&!requested&&linked===chosen)return;
  linked=chosen;
  const date=chosen.replaceAll('-','');
  const matches=quotes[stock.k]?.time?.startsWith(date);
  const keepDate=old?.date===date||requested||reveal;
  pickMinute(stock.k,reset||chosen===history.at(-1).date&&(matches||!keepDate)?'':date);
  requested=''
 }
 function report(){
  const index=history.findIndex(b=>b.date===chosen);
  if(index<0)return;
  picker.value=chosen;prev.disabled=chosen===windowBars[0].date;
  next.disabled=latest.disabled=index===history.length-1;
  const days=history.slice(0,index+1);
  body.querySelector('.k-positions').textContent=`20 日位置 ${pricePosition(days,20)} · 半年位置 ${pricePosition(days,120)}`;
  const d=chosen.replaceAll('-','');
  const partial=d===day()&&nowCN().slice(8,12)<'1501';
  const a=shapeModel.analyze(days,days.length-1,partial);
  body.querySelector('.k-report').textContent=a?a.shape.name+' · 查看复盘 ›':'查看复盘 ›';
  refreshReview=()=>renderReview(analysis,stock,days,a,d,partial);
  refreshReview();
 }
 for(const el of root.querySelectorAll('[data-days]')){
  el.onclick=()=>{
   chartRange=Number(el.dataset.days);save('klineRange',chartRange);
   for(const peer of root.querySelectorAll('[data-days]'))peer.setAttribute('aria-pressed',String(peer===el));
   if(history.length)plot();
  };
 }
 function message(label,action){
  body.innerHTML=`<div class="k-message" role="status">${label} ${action?`<button type="button">${action}</button>`:''}</div>`;
  analysis.innerHTML=body.innerHTML;
  if(action)for(const panel of [body,analysis])panel.querySelector('button').onclick=fetchDaily;
 }
 async function fetchDaily(){
  message('正在读取日线…');
  try{
   const series=await daily(stock.k,request.signal);
   if(request.signal.aborted)return;
   root.querySelector('.k-label span').textContent=series.source;
   history=prepareDaily(series.rows,shortDate(day()));
   if(!history.length){message('暂无可用日线','重新加载');return}
   if(requested&&history.some(b=>b.date===requested))chosen=requested;
   if(chosen&&history.slice(-chartRange)[0].date>chosen){
    chartRange=250;
    for(const b of root.querySelectorAll('[data-days]'))b.setAttribute('aria-pressed',String(+b.dataset.days===chartRange))
   }
   if(requested&&!history.slice(-chartRange).some(b=>b.date===requested)){
    message('该交易日暂无对应日线。','查看最近交易日');requested='';chosen='';return
   }
  }catch(error){
   if(!request.signal.aborted)message('暂时无法获取日线','重试');
   return;
  }
  body.innerHTML=`<div class="k-readout"></div>
  <div class="k-legend" role="group" aria-label="显示或隐藏均线">${averages.map(([n,color])=>`<button type="button" style="--ma:${color}" data-ma="${n}" aria-pressed="${visible.has(n)}" title="切换 ${n} 日均线">MA${n}<span></span></button>`).join('')}</div>
  <div class="k-hint"><button type="button" class="k-minute">看当日分时 ›</button><button type="button" class="text k-report">查看复盘 ›</button></div>
  <div class="k-canvas" role="slider" aria-label="${esc(stock.name)} 日 K 线，点选或用左右方向键查看对应分时及研判" tabindex="0" aria-valuemin="1"></div>
  <div class="k-info"><span class="k-length"></span><span class="k-positions"></span></div>`;
  body.querySelector('.k-report').onclick=()=>showView('toReview');
  body.querySelector('.k-minute').onclick=()=>showView('toMinute');
  nav.hidden=false;

  for(const el of body.querySelectorAll('[data-ma]')){
   const n=Number(el.dataset.ma);
   el.disabled=history.length<n;
   el.onclick=()=>{
    if(visible.has(n))visible.delete(n);else visible.add(n);
    el.setAttribute('aria-pressed',String(visible.has(n)));plot();
   };
  }
  const panel=body.querySelector('.k-canvas');
  // Dates and analysis must also be available when the K view is not shown.
  windowBars=history.slice(-chartRange);
  chosen=chosen||history.at(-1).date;
  resetDay=()=>{chosen=history.at(-1).date;linkDay(true,true);plot()};
  linkDay();
  plot();
  observer=new ResizeObserver(()=>plot());
  observer.observe(panel);
 }
 function plot(){
  const panel=body.querySelector('.k-canvas');
  const w=panel.clientWidth,h=panel.clientHeight;
  if(w<140||h<125)return;
  windowBars=history.slice(-chartRange);
  const count=windowBars.length;
  const last=windowBars.at(-1).date;
  if(picker.length!==count||picker.options[0]?.value!==last){
   picker.innerHTML=windowBars.slice().reverse().map(b=>`<option value="${b.date}">${b.date}</option>`).join('');
  }
  if(chosen&&!windowBars.some(b=>b.date===chosen)){
   chosen=last;
  }
  if(!chosen)chosen=last;
  const active=averages.filter(([n])=>visible.has(n));
  const vals=windowBars.flatMap(b=>[b.l,b.h,...active.map(([n])=>b.ma[n]).filter(Number.isFinite)]);
  const bottom=Math.min(...vals),top=Math.max(...vals);
  const pad=Math.max(.015,(top-bottom)*.085,top===bottom?Math.abs(top)*.015:0);
  const hi=top+pad,lo=bottom-pad;
  const x0=5,x1=w-(hi>=1000?65:53),topY=10,base=Math.round(h*.70);
  const volumeTop=base+15,volumeBottom=h-22;
  const step=(x1-x0)/count,bw=Math.max(.78,Math.min(14,step*.68));
  const maxVolume=Math.max(1,...windowBars.map(b=>b.v));
  const px=i=>x0+(i+.5)*step;
  const py=v=>topY+(hi-v)/(hi-lo)*(base-topY);
  const axis=Array.from({length:5},(_,i)=>{
   const y=topY+i*(base-topY)/4;
   return `<path class="k-guide" d="M${x0},${y}H${x1}"/><text x="${w-2}" y="${y+4}" text-anchor="end">${fixed(hi-i*(hi-lo)/4)}</text>`;
  });
  const ticks=Math.min(count,w<480?3:5);
  for(let i=0;i<ticks;i++){
   const idx=ticks===1?0:Math.round(i*(count-1)/(ticks-1));
   const x=i===0?x0:i===ticks-1?x1:px(idx);
   const date=windowBars[idx].date;
   axis.push(`<path class="k-guide" d="M${x} ${topY}V${volumeBottom}"/><text x="${x}" y="${h-5}" text-anchor="${i===0?'start':i===ticks-1?'end':'middle'}">${i===0||i===ticks-1?date:date.slice(5)}</text>`);
  }
  const candlesticks=windowBars.map((b,i)=>{
   const x=px(i),open=py(b.o),close=py(b.c);
   const y=Math.min(open,close),height=Math.abs(open-close);
   const volH=b.v?Math.max(1,b.v/maxVolume*(volumeBottom-volumeTop)):0;
   const color=b.c>b.o?'#c5352e':b.c<b.o?'#217f60':'#8a7064';
   return `<g class="k-bar" data-date="${b.date}" fill="${color}">
    <path stroke="${color}" stroke-width="${Math.min(1,bw)}" d="M${x} ${py(b.h)}V${py(b.l)}"/>
    <rect x="${x-bw/2}" y="${height<1?(close+open-1)/2:y}" width="${bw}" height="${Math.max(1,height)}"/>
    <rect x="${x-bw/2}" y="${volumeBottom-volH}" width="${bw}" height="${volH}" opacity=".76"/></g>`;
  });
  const lines=active.map(([n,color])=>{
   const points=windowBars.map((bar,i)=>bar.ma[n]===undefined?'':px(i)+','+py(bar.ma[n])).filter(Boolean);
   return points.length>1?`<polyline class="k-ma" data-period="${n}" points="${points.join(' ')}" stroke="${color}" fill="none" stroke-width="1.15" stroke-linejoin="round"/>`:'';
  });
  panel.innerHTML=`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">
   ${axis.join('')}<path class="k-guide" d="M${x0} ${volumeBottom}H${x1}"/>
   <text x="${w-2}" y="${volumeTop+10}" text-anchor="end">成交量</text>
   <rect class="k-pinned" y="${topY}" height="${volumeBottom-topY}" width="${Math.max(4,step)}" fill="#aa4931" opacity=".15"/>
   ${candlesticks.join('')}${lines.join('')}
   <path class="k-cross"/><g class="k-mark"><rect width="${w-x1-1}" height="17" rx="3"/><text x="${(w-x1-1)/2}" y="12" text-anchor="middle"></text></g>
  </svg>`;
  const cross=panel.querySelector('.k-cross'),mark=panel.querySelector('.k-mark');
  panel.setAttribute('aria-valuemax',count);
  body.querySelector('.k-length').textContent=count<chartRange?`仅有 ${count} 个交易日`:`${count} 个交易日`;
  function inspect(index,pointerY){
   focus=Math.min(count-1,Math.max(0,index));
   const b=windowBars[focus],x=px(focus);
   const cursor=Number.isFinite(pointerY)&&pointerY>=topY&&pointerY<=base;
   const y=cursor?pointerY:py(b.c);
   const price=cursor?hi-(y-topY)/(base-topY)*(hi-lo):b.c;
   cross.setAttribute('d',`M${x0} ${y}H${x1} M${x} ${topY}V${volumeBottom}`);
   mark.setAttribute('transform',`translate(${x1} ${y-8.5})`);
   mark.querySelector('text').textContent=fixed(price);
   const info=body.querySelector('.k-readout');
   info.innerHTML=`<strong>${b.date}</strong> <span>开 <b>${fixed(b.o)}</b></span><span>高 <b>${fixed(b.h)}</b></span><span>低 <b>${fixed(b.l)}</b></span><span>收 <b class="${tone(b.c-b.o)}">${fixed(b.c)}</b></span>${ink(b.move)} <span>量 <b>${volumeLabel(b.v)}</b></span>`;
   for(const el of body.querySelectorAll('[data-ma]'))el.firstElementChild.textContent=' '+fixed(b.ma[el.dataset.ma]);
   panel.setAttribute('aria-valuenow',focus+1);
   panel.setAttribute('aria-valuetext',info.innerText);
  }
  const indexOfDate=()=>windowBars.findIndex(b=>b.date===chosen);
  function choose(index,reveal=false,reset=false){
   const i=Math.min(count-1,Math.max(0,index)),bar=windowBars[i];
   if(!bar)return;
   chosen=bar.date;
   inspect(i);
   panel.querySelector('.k-pinned').setAttribute('x',px(i)-Math.max(4,step)/2);
   panel.dataset.selected=chosen;
   linkDay(reveal,reset);
  }
  function at(e){
   const x=e.clientX-panel.getBoundingClientRect().left;
   return Math.max(0,Math.min(count-1,Math.floor((x-x0)/step)));
  }
  prev.onclick=()=>choose(indexOfDate()-1,'step');
  next.onclick=()=>choose(indexOfDate()+1,'step');
  latest.onclick=()=>choose(count-1,'step',true);
  picker.onchange=()=>choose(windowBars.findIndex(b=>b.date===picker.value),true);
  panel.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0)return;
   drag=e.pointerId;
   inspect(at(e));
  };
  panel.onpointermove=e=>{
   if(drag===e.pointerId)inspect(at(e),e.clientY-panel.getBoundingClientRect().top);
   else if(e.pointerType==='mouse')inspect(at(e),e.clientY-panel.getBoundingClientRect().top);
  };
  panel.onpointercancel=()=>{drag=null;inspect(indexOfDate())};
  panel.onpointerleave=e=>{if(e.pointerType==='mouse'){drag=null;inspect(indexOfDate())}};
  panel.onpointerup=e=>{
   if(drag!==e.pointerId)return;
   drag=null;choose(at(e),true);
  };
  panel.onkeydown=e=>{
   const pos=indexOfDate();
   const target={ArrowLeft:pos-1,ArrowRight:pos+1,Home:0,End:count-1,Enter:pos,' ':pos}[e.key];
   if(typeof target==='number'){e.preventDefault();choose(target,e.key==='Enter'||e.key===' '?true:'step')}
  };
  choose(indexOfDate());
 }
 fetchDaily();
}

 function renderReview(root,stock,bars,a,d,partial){
  const k=stock.k,b=bars.at(-1),p=bars.at(-2),q=quotes[k],row=TideLadder.asOf(k,d);
  const actual=q?.time?.startsWith(d)?q:null;
  const path=TidePaths.forReview(k,d),check=scanner.rows.get(k);
  const model=window.tidePlan,source=model?.items.find(v=>v.k===k);
  const relevant=source&&(model.base===d||model.target===d||model.base===floorDay&&d===auctionDay);
  const main=/^(sh60[0135]|sz00[0123])\d{3}$/.test(k)&&!/(ST|退|^[NC*])/i.test(stock.name.normalize('NFKC').replace(/\s/g,''));
  const ref=actual?.prev||p?.c,gap=ref?100*((actual?.op||b.o)/ref-1):null;
  const giveback=100*(1-b.c/b.h);
  const lines=[];
  const line=(label,body)=>lines.push('<div><b>'+esc(label)+'</b><span>'+esc(body)+'</span></div>');
  if(a){
   line('量价结构',a.structure.name+'。'+(a.ratio?'成交量为前 5 日均量的 '+a.ratio.toFixed(2)+' 倍。':'前 5 日量不足。')+(partial?'当日未收盘，成交量仍在变化。':a.shape.desc));
   if(bars.length>=5)line('价格区间','近 5 日低点 '+fmt(k,a.support)+'，高点 '+fmt(k,a.resistance)+'。从当日最高价回落 '+giveback.toFixed(2)+'%。')
  }
  if(relevant)line('计划依据',[source.source,source.theme,model.base===d?'下一交易日预设高开 '+source.low+'% 至 '+source.high+'%':'预设高开 '+source.low+'% 至 '+source.high+'%',source.trigger?'突破参考 '+fmt(k,source.trigger):'',source.floor?'支撑参考 '+fmt(k,source.floor):''].filter(Boolean).join(' · '));
  if(row)line('主板梯队',(row.h===1?'首板':row.h+' 连板')+' · '+(row.theme?.label||row.industry||'题材待核')+(row.theme?.role?' · '+row.theme.role:'')+(row.first?' · 首封 '+clockOf(d+String(row.first).padStart(6,'0')):'')+(Number.isInteger(row.breaks)?' · 开板 '+row.breaks+' 次':''));
  if(main){
   const snap=check?.tm?.startsWith(d)?check:null;
   const result=snap?.state||path?.rule;
   line('开盘核对',(Number.isFinite(gap)?'开幅 '+pc(gap)+(actual?'':'（日线估算）')+'。':'')+(path?path.title+'，'+pc(path.before)+' → '+pc(path.open)+'。':'缺少已确认的竞价过程。')+(result?'筛选记录为「'+result+'」。':'五档与竞价量待核。'));
   if(path)line('竞价过程',path.samples+' 条快照，匹配量从 '+nfmt(path.start)+' 股变为 '+nfmt(path.end)+' 股，开盘实际成交 '+nfmt(path.filled)+' 股。');
   if(snap)line('量能与盘口',[Number.isFinite(snap.money)?'撮合约 '+nfmt(snap.money/10000)+' 万元':'',snap.med&&Number.isFinite(snap.ratio)?'占五日中位量 '+snap.ratio.toFixed(2)+'%':'',Number.isFinite(snap.bid)?'五档买量 '+(snap.bid*100).toFixed(1)+'%':'五档待核',snap.why].filter(Boolean).join(' · '));
   const up=actual?.up,cap=up>ref?up:null;
   let warning='';
   if(path?.title==='强转弱')warning='竞价强转弱。不要用盘中的一次拉升替代开盘确认。';
   else if(path?.title==='尾段突拉')warning='竞价尾段突拉，先核对实际成交量和五档承接。';
   else if(path?.title==='弱转强'&&/仅量价|待核/.test(result||''))warning='竞价从弱转强，但盘口没有完整通过。把走势与五档分开复核，避免用收盘结果倒推当时符合全部条件。';
   else if(row?.first>=130000)warning='首次封板出现在下午。按你的早盘计划单独复盘，避免临时追涨。';
   else if(cap&&actual.hi>=cap-.001&&actual.px<cap-.001)warning='触板后回落。摸板与封住要分开记录，不能把排队成交当成强度确认。';
   else if(giveback>=2||a?.shape.upper>=.45)warning='上方有明显兑现。复核是否因为怕排不进而在封板前提前追高。';
   else if(row?.h===1)warning='首板进入一进二观察。次日先核对主线、竞价量价和板上承接，不把高开当作晋级。';
   else if(row?.h>=2)warning='已进入连板阶段。比较同题材前排与跟随股，单独记录开板后的承接。';
   else warning='先核对竞价与板块是否同步，再看分时承接。未确认封板时，不因错过上一笔而临时加仓。';
   const sameDay=actual&&actual.time.slice(8)>='093000';
   const tape=old?.date===d?old.points:sameDay&&data[k]?.date===d?data[k].points:null;
   if(tape?.length){
    const last=tape.at(-1),morning=tape.find(pt=>pt.t==='0935'),noon=tape.find(pt=>pt.t==='1130');
    const peak=tape.reduce((a,b)=>a.p>=b.p?a:b);
    const base=old?.date===d?old.q?.prev:actual?.prev;
    const stats=[];
    if(base&&morning)stats.push('09:35 '+pc((morning.p/base-1)*100));
    if(base&&noon)stats.push('午收 '+pc((noon.p/base-1)*100));
    stats.push('分时采样最高点 '+time(peak.t)+'，至 '+time(last.t)+' 回落 '+((1-last.p/peak.p)*100).toFixed(2)+'%');
    if(last.a>0)stats.push('相对均价 '+pc((last.p/last.a-1)*100));
    line('分时承接',stats.join(' · '));
    if(peak.t>='1300'&&last.p/peak.p<=.98&&!row?.first)warning='午后拉升后回落超过 2%。复核是否把板块共振当成个股封板确认，或清仓后又临时买回。'
   }
   line('纪律复核',warning)
  }else line('适用范围','这里仅复核价格、成交量和形态。主板一进二规则不适用于这类标的。');
  root.innerHTML='<div class="review-header"><strong>'+shortDate(d)+' · 逐日复盘</strong><span>'+esc(a?a.shape.name:'量价待核')+(partial?' · 未收盘':'')+'</span></div>'+lines.join('')+'<small>仅使用所选日及此前的日线。原价日线可能有除权跳空，复权口径见图头。历史分时为当日价格。形态与纪律提示未作胜率验证，缺少盘口时不推断资金意图。</small>'
 }
 async function pickMinute(k,d,force=false){
  if(k!==active)return;
  if(d&&old?.date===d&&!force)return;
  cancel?.abort();cancel=null;
  if(!d){old=null;chart();refreshReview?.();return}
  const ctl=cancel=new AbortController();
  old={date:d,busy:true,points:[]};chart();refreshReview?.();
  try{
   const value=await readMinute(k,d,ctl.signal,mins,force);
   if(ctl!==cancel||!value||value.date!==d||k!==active)return;
   old.q={k,time:d+'150000',prev:value.prev};
   old.points=value.points.map(v=>({ix:v.index,p:v.price,a:v.avg,v:v.vol,t:v.t}));
   old.source=value.source||'腾讯';old.last=time(value.points.at(-1).t)
  }catch{}finally{if(ctl===cancel){old.busy=false;chart();refreshReview?.()}}
 }
 function open(k,date){
  if(!stockKey(k)&&!indexList.includes(k))return;
  requested=/^20\d{6}$/.test(date)&&date<=day()?shortDate(date):'';
  if(k===active&&requested)active='';
  if(k===active&&!requested&&old){if(resetDay)resetDay();else pickMinute(k,'')}
 }
 function sync(k){
  if(!stockKey(k)&&!indexList.includes(k))return;
  const root=$('dailyReview');
  if(k===active){
   refreshReview?.();
   if(!old&&Date.now()-lastLoad>120000&&trading(nowCN())&&!document.hidden&&tab==='market'){
    lastLoad=Date.now();stopChart();mountDaily(root,{k,name:name(k)},'')
   }
   return
  }
  stopChart();refreshReview=null;cancel?.abort();cancel=null;old=null;mins=new Map();active=k;lastLoad=Date.now();
  $('stockJump').hidden=false;
  for(const id of Object.keys(views))$(id).onclick=()=>showView(id);
  $('toLive').onclick=()=>{if(resetDay)resetDay();else pickMinute(active,'')};
  showView(visibleView);
  mountDaily(root,{k,name:name(k)},requested);requested=''
 }
 return {sync,open,update:()=>refreshReview?.(),minute:()=>old,retry:()=>{if(!old)return false;pickMinute(active,old.date,true);return true}}
})();
