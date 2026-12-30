const safe=(x)=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cls=x=>x>0?'up':x<0?'down':'';
const pc=x=>Number.isFinite(x)?(x>0?'+':'')+x.toFixed(2)+'%':'—';
const cash=x=>Number.isFinite(x)&&x>0?(x>=1e8?(x/1e8).toFixed(2)+'亿':x>=1e4?(x/1e4).toFixed(1)+'万':x.toFixed(0)):'—';
const fmt=(k,x)=>Number.isFinite(x)&&x>0?x.toFixed(digits(k)):'—';
const nfmt=x=>Number.isFinite(x)?Math.round(x).toLocaleString('zh-CN'):'—';
const uniq=xs=>Array.from(new Set(xs));
const floorDay=priorSession.prior,auctionDay=priorSession.day;
const shortDate=x=>x.slice(0,4)+'-'+x.slice(4,6)+'-'+x.slice(6,8);
const ruleNames=['money','normal','volume','strong','strongVol','buy','near','single'];
const paramString=rules=>ruleNames.map(k=>rules[k]).join(',');
function parseSpec(value){
 const h=new URLSearchParams(value.replace(/^#/,''));
 const watch=uniq((h.get('watch')||'').split(',').filter(stockKey)).slice(0,24);
 const plan=new Map();
 const params=h.get('rules')?.split(',').map(Number);
 const rules=params&&Object.fromEntries(ruleNames.map((k,i)=>[k,params[i]]));
 if(rules&&(params.length!==ruleNames.length||!TideImports.validRules(rules)))return {watch,plan:[]};
 if(h.get('v')===auctionDay)for(const piece of (h.get('plan')||'').split(',').slice(0,500)){
  const [k,l,u,m,p,lots,floor,trigger]=piece.split('.').map(x=>x.replace('_','.'));
  if(!stockKey(k)||!l||!u||!(+l>=-20&&+u>=+l&&+u<=20&&+m>0&&+m<=1e9&&+p>=1&&+p<=1e7))continue;
  if(rules&&!(+lots>0&&+lots<=1e9&&+floor>=0&&+floor<=1e5&&+trigger>=0&&+trigger<=1e5))continue;
  const extra=rules?{lots:+lots,floor:+floor,trigger:+trigger,rules}:{};
  plan.set(k,{k,low:+l,high:+u,med:+m,price:+p/100,group:'计划内',...extra});
 }
 return {watch,plan:[...plan.values()]};
}
function specText(watch,plan){
 const rules=plan[0]?.rules;
 const list=plan.map(x=>[x.k,x.low,x.high,x.med,Math.round(x.price*100),...(rules?[x.lots,x.floor,x.trigger]:[])]
  .map(v=>String(v).replace('.','_')).join('.')).join(',');
 return 'v='+auctionDay+'&watch='+watch.join(',')+'&plan='+list+(rules?'&rules='+paramString(rules):'')
}
function pools(plan){
 const owned=new Set(plan.map(v=>v.k));
 const first=priorSession.stocks.filter(v=>!owned.has(v.k)).map(v=>({...v,group:'计划外首板'}));
 const fixed=new Set([...owned,...first.map(v=>v.k)]);
 const broad=marketCodes.map(k=>k.length===6?keyOf(k):k).filter(k=>k&& !fixed.has(k));
 return {first, broad:uniq(broad),selected:plan.concat(first)};
}
const currentWindow=x=>x.slice(0,8)===auctionDay&&secs(x)>=33900&&secs(x)<34200;
function validOpen(quote,stamp){
 if(!quote||!currentWindow(stamp)||!currentWindow(quote.time)||secs(quote.time)>secs(stamp)+8)return false;
 return quote.v>0&&quote.prev>0&&quote.op>0&&Math.abs(quote.op-quote.px)<.001&&!/ST|退|^[NC*]/i.test(quote.name)
}
function auctionResult(x,q){
 const cents=Math.round(q.op*100),prev=Math.round(q.prev*100),gap=100*(cents/prev-1);
 const money=cents*q.v;
 const prices=cents*100>=prev*(100+x.low)-.000001&&cents*100<=prev*(100+x.high)+.000001;
 const t=x.rules;
 const r=t||{money:500,normal:1.5,buy:50,near:45,single:70};
 const checked=!x.price||Math.abs(x.price-q.prev)<.001;
 const minVol=x.med>0?Math.ceil(x.med*r.normal/100-1e-8):null;
 const minMoney=Math.ceil(r.money*10000/cents-1e-8);
 const required=t?(+gap.toFixed(6)>=r.strong?r.strongVol:r.volume):0;
 const minYesterday=t?Math.ceil(x.lots*required/100-1e-8):0;
 const level=q.books.slice(0,5).map(r=>r[1]), ask=q.books.slice(5).map(r=>r[1]);
 const b=sum(level.slice(0,2)),a=sum(ask.slice(0,2));
 const b2=b>0&&a>0?b/(b+a):null;
 const single=sum(level)>0?Math.max(...level)/sum(level):null;
 const full=[q.bid,b2,single].every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&(!t||
  q.books.length===10&&q.books.every(([px,size],i,book)=>px>0&&size>0&&
    (i===0||(i<5?px<book[i-1][0]:i===5?px>book[0][0]:px>book[i-1][0])))&&q.books[9][0]<=q.up+.005);
 const goodBook=full&&q.bid>=r.buy/100&&b2>=r.near/100&&single<=r.single/100;
 const why=[];
 if(!checked)why.push('昨收不一致');
 if(!prices)why.push('开幅超出区间');
 if(money<r.money*10000)why.push('不足'+r.money+'万元');
 if(minVol==null)why.push('五日量待核');
 else if(q.v<minVol)why.push('五日量占比偏低');
 if(t&&q.v<minYesterday)why.push('占昨量不足 '+required+'%');
 const invalid=t&&(!(q.up>q.prev)||q.op>=q.up-.001||q.op<x.floor||
   q.amount>0&&Math.abs(q.amount-money)>Math.max(20000,money*.02));
 if(invalid)why.push(q.op<x.floor?'低于支撑价':q.op>=q.up-.001?'涨停开盘':'报价待核');
 const liquid=prices&&checked&&!invalid&&minVol!==null&&q.v>=minVol&&money>=r.money*10000&&q.v>=minYesterday;
 if(liquid&&!goodBook)why.push(!full?'五档不全':(q.bid<r.buy/100?'五档偏弱':b2<r.near/100?'前两档偏弱':'买盘过于集中'));
 if(liquid&&t&&q.op<=x.trigger)why.push('未越过突破价');
 const volume=liquid&&(!t||goodBook&&q.op>x.trigger);
 const state=!checked||!minVol?'待核':!liquid?'未达':t&&!full?'待核':t&&!volume?'仅观察':goodBook?'盘口达标':'量价达标';
 return {k:x.k,n:q.name,group:x.group,low:x.low,high:x.high,med:x.med,tm:q.time,price:q.op,gap,v:q.v,money,ratio:x.med?q.v/x.med*100:0,min:Math.max(minMoney,minVol||0,minYesterday),bid:q.bid,b2,single,state,volume,goodBook,why:why.join(' · ')};
}
function medianVolume(data,k){
 const bars=data?.data?.[k]?.day||data?.data?.[k]?.qfqday||[];
 const five=bars.filter(v=>String(v[0]).replace(/-/g,'')<=floorDay).slice(-5);
 if(five.length!==5||five[4][0].replace(/-/g,'')!==floorDay||new Set(five.map(v=>v[0])).size!==5)return 0;
 const v=five.map(x=>Number(x[5])).sort((a,b)=>a-b);
 return v.every(x=>Number.isFinite(x)&&x>0)?Math.round(v[2]):0;
}
const qurl=keys=>'https://qt.gtimg.cn/q='+keys.join(',');
const kurl=k=>'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param='+k+',day,,,'+'10,qfq';
function ordered(arr){return [...arr].sort((a,b)=>Number(b.volume)-Number(a.volume)||Number(b.goodBook&&b.volume)-Number(a.goodBook&&a.volume)||b.ratio-a.ratio||b.money-a.money)}
async function parallel(items,limit,fn){
 let next=0;await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(next<items.length){let j=next++;try{await fn(items[j],j)}catch{}}}))
}
function pieces(xs,n){const groups=[];for(let i=0;i<xs.length;i+=n)groups.push(xs.slice(i,i+n));return groups}
class Scanner{
 constructor(plan,load,stamp,callback,initial={}){
  this.plan=plan;this.p=pools(plan);this.load=load;this.stamp=stamp;this.callback=callback;
  this.rows=new Map(Object.entries(initial.rows||{}));this.checked=new Set(initial.checked||[]);this.busy=false;this.round=0;this.stats={};
 }
 data(){return {rows:Object.fromEntries(this.rows),checked:[...this.checked]}}
 async scan(){
  if(this.busy||!currentWindow(this.stamp()))return;
  this.busy=true;
  try{
   const fixed=new Map(this.p.selected.map(x=>[x.k,x]));
   const tasks=[...pieces([...fixed.keys()],60),...pieces(this.p.broad.filter(k=>!this.checked.has(k)||this.rows.get(k)?.state==='待核'),100)];
   const candidates=new Map();
   await parallel(tasks,4,async group=>{
    if(!currentWindow(this.stamp()))return;
    const quotes=decodeQuotes(await this.load(qurl(group),'gbk'),group);
    const t=this.stamp();
    for(const [k,q] of Object.entries(quotes)){
     if(!validOpen(q,t))continue;
     const previous=this.rows.get(k);
     if(previous&&previous.state!=='待核')continue;
     this.checked.add(k);
     if(fixed.has(k))this.rows.set(k,auctionResult(fixed.get(k),q));
     else if(q.pct>=2.999999&&q.pct<=6.000001&&Math.round(q.op*100)*q.v>=5000000){
      this.rows.set(k,auctionResult({k,group:'扩展主板',low:3,high:6,med:0},q));candidates.set(k,q);
     }
    }
   });
   await parallel([...candidates],4,async([k,q])=>{
    if(!currentWindow(this.stamp()))return;
    const med=medianVolume(JSON.parse(await this.load(kurl(k),'utf-8')),k);
    if(med)this.rows.set(k,auctionResult({k,group:'扩展主板',low:3,high:6,med},q))
   });
   this.round++;this.callback(this)
  }finally{this.busy=false}
 }
}


// Independent checks for instruments already held, including three-decimal ETFs.
const holdRules='仅使用 09:25 至 09:30 前的有效快照。低开、成交额至少 500 万元、竞价量占五日中位量至少 1.5%，五档买量占比不高于 40%、前两档低于 45%、单档买量不超过 70%，两次独立快照相隔 8–65 秒均符合才提示考虑清仓。一般盘口参考为五档至少 50%、前两档至少 45%、单档不超过 70%。高开 3%–6% 只作新开仓对照。股票与 ETF 暂用同一套试行条件，未验证胜率。开盘后只回看，不执行委托。';
const bp=v=>Number.isFinite(v)?(v*100).toFixed(1)+'%':'—';
function reviewHolding(q,base,prev){
 const factor=Math.pow(10,digits(q.k));
 const price=Math.round(q.op*factor),last=Math.round(q.prev*factor);
 const gap=100*(price/last-1),money=Math.round(price*q.v*10000/factor)/100;
 const med=base?.med||0,ratio=med>0?q.v/med*100:null;
 const bids=q.books.slice(0,5).map(t=>t[1]),asks=q.books.slice(5).map(t=>t[1]);
 const b=sum(bids.slice(0,2)),a=sum(asks.slice(0,2));
 const full=q.books.length===10&&q.books.every(r=>r[0]>0&&r[1]>0&&r.every(Number.isFinite))&&Number.isFinite(q.bid)&&b>0&&a>0;
 const b2=full?b/(a+b):null,single=full?Math.max(...bids)/sum(bids):null;
 const validBase=med>0&&base?.price>0&&Math.round(base.price*factor)===last;
 const active=money>=5000000&&ratio!==null&&ratio>=1.5;
 const normal=full&&q.bid>=.50&&b2>=.45&&single<=.70;
 const weak=full&&q.bid<=.40&&b2<.45&&single<=.70;
 const red=validBase&&price<last&&active&&weak;
 const delay=prev?secs(q.time)-secs(prev.tm):0;
 const repeat=red&&prev?.red&&delay>=8&&delay<=65&&prev.price===q.op&&prev.v===q.v;
 let state='开盘复核',reason='';
 if(!validBase||!full){
  state='数据待核';
  reason=!med?'五日量缺失':!validBase?'昨收不符，核查除权或行情':'五档不全或单边报价'
 }else if(repeat){
  state='考虑清仓';reason='低开放量，两次盘口偏弱。核对可卖数量及退出预案'
 }else if(red)reason='首次低开放量且盘口偏弱，等待第二次快照';
 else if(single>.70)reason='买盘集中，单档占比超过 70%';
 else if(price<last)reason=active?'放量低开，弱盘口未连续确认':'低开，量能未同时达标';
 else if(!normal)reason='开幅非负，盘口未达参考值';
 else{state='暂不清仓';reason=active?'平开或高开，量能和盘口达标':'未低开，盘口达标，量能偏低'}
 return {k:q.k,n:q.name,tm:q.time,price:q.op,prev:q.prev,gap,money,v:q.v,med,ratio,bid:full?q.bid:null,b2,single,active,normal,red,state,reason,entry:gap>=2.999999&&gap<=6.000001&&active&&normal&&validBase};
}
function holdText(r){
 return pc(r.gap)+' · '+cash(r.money)+' · 五日量占比 '+(r.ratio==null?'—':r.ratio.toFixed(2)+'%')+' · 五档 '+bp(r.bid)+' · 前两档 '+bp(r.b2)+' · 最大单档 '+bp(r.single)+' · '+r.reason
}
class HoldingScan{
 constructor(load,stamp,onchange,initial={},base=[]){
  this.load=load;this.stamp=stamp;this.onchange=onchange;this.busy=false;
  this.rows=new Map(Object.entries(initial.rows||{}).filter(([,r])=>currentWindow(r.tm)));
  this.bases=new Map(base.map(r=>[r.k,r]));
  this.pending=new Map();this.lastTry=new Map()
 }
 data(){return {rows:Object.fromEntries(this.rows)}}
 async prepare(ks){
  if(this.stamp().slice(0,8)>auctionDay)return;
  await parallel(ks,3,async k=>{
   if(this.bases.get(k)?.med)return;
   if(this.pending.has(k))return this.pending.get(k);
   if(Date.now()-(this.lastTry.get(k)||0)<25000)return;
   this.lastTry.set(k,Date.now());
   const action=(async()=>{
    const data=JSON.parse(await this.load(kurl(k),'utf-8'));
    const med=medianVolume(data,k),pack=data?.data?.[k];
    const row=(pack?.day||pack?.qfqday||[]).find(x=>String(x[0]).replace(/-/g,'')===floorDay);
    if(med&&row&&+row[2]>0)this.bases.set(k,{k,med,price:+row[2]})
   })();
   this.pending.set(k,action);try{await action}finally{this.pending.delete(k)}
  })
 }
 async check(ks,provided){
  if(this.busy||!ks.length||!currentWindow(this.stamp()))return;
  this.busy=true;
  try{
   const quotes=provided||decodeQuotes(await this.load(qurl(ks),'gbk'),ks);
   await this.prepare(ks);
   const t=this.stamp(),changes=[];
   for(const k of ks){
    const q=quotes[k],old=this.rows.get(k);
    if(!validOpen(q,t)||secs(t)-secs(q.time)>75||old&&old.tm>=q.time)continue;
    const r=reviewHolding(q,this.bases.get(k),old);
    this.rows.set(k,r);
    if(!old||old.state!==r.state)changes.push(r)
   }
   this.onchange(this,changes);
  }catch{}finally{this.busy=false}
 }
}
