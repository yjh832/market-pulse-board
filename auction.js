const safe=(x)=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cls=x=>x>0?'up':x<0?'down':'';
const pc=x=>Number.isFinite(x)?(x>0?'+':'')+x.toFixed(2)+'%':'—';
const cash=x=>Number.isFinite(x)&&x>0?(x>=1e8?(x/1e8).toFixed(2)+'亿':x>=1e4?(x/1e4).toFixed(1)+'万':x.toFixed(0)):'—';
const fmt=(k,x)=>Number.isFinite(x)&&x>0?x.toFixed(digits(k)):'—';
const nfmt=x=>Number.isFinite(x)?Math.round(x).toLocaleString('zh-CN'):'—';
const uniq=xs=>Array.from(new Set(xs));
const floorDay=priorSession.prior,auctionDay=priorSession.day;
const shortDate=x=>x.slice(0,4)+'-'+x.slice(4,6)+'-'+x.slice(6,8);
function parseSpec(value){
 const h=new URLSearchParams(value.replace(/^#/,''));
 const watch=uniq((h.get('watch')||'').split(',').filter(stockKey)).slice(0,24);
 const plan=new Map();
 if(h.get('v')===auctionDay)for(const piece of (h.get('plan')||'').split(',').slice(0,500)){
  const [k,l,u,m,p]=piece.split('.').map(x=>x.replace('_','.'));
  if(stockKey(k)&&+l>0&&+u>=+l&&+u<=20&&+m>0&&+m<=1e9&&+p>=1&&+p<=1e7)
   plan.set(k,{k,low:+l,high:+u,med:+m,price:+p/100,group:'计划内'});
 }
 return {watch,plan:[...plan.values()]};
}
function specText(watch,plan){return 'v='+auctionDay+'&watch='+watch.join(',')+'&plan='+plan.map(x=>[x.k,x.low,x.high,x.med,Math.round(x.price*100)].map(v=>String(v).replace('.','_')).join('.')).join(',')}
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
 const checked=!x.price||Math.abs(x.price-q.prev)<.001;
 const minVol=x.med>0?Math.ceil(x.med*15/1000):null;
 const minMoney=Math.ceil(5000000/cents);
 const level=q.books.slice(0,5).map(r=>r[1]), ask=q.books.slice(5).map(r=>r[1]);
 const b=sum(level.slice(0,2)),a=sum(ask.slice(0,2));
 const b2=b>0&&a>0?b/(b+a):null;
 const single=sum(level)>0?Math.max(...level)/sum(level):null;
 const full=[q.bid,b2,single].every(v=>Number.isFinite(v)&&v>=0&&v<=1);
 const goodBook=full&&q.bid>=.5&&b2>=.45&&single<=.7;
 const volume=prices&&checked&&minVol!==null&&q.v>=minVol&&money>=5e6;
 const why=[];
 if(!checked)why.push('昨收不一致');
 if(!prices)why.push('开幅超出区间');
 if(money<5000000)why.push('不足500万元');
 if(minVol==null)why.push('五日量待核');
 else if(q.v<minVol)why.push('竞价量偏低');
 if(volume&&!goodBook)why.push(!full?'五档不全':(q.bid<.5?'五档偏弱':b2<.45?'前两档偏弱':'买盘过于集中'));
 const state=!checked?'待核':!prices||money<5000000?'未达':!minVol?'待核':!volume?'未达':goodBook?'盘口达标':'量价达标';
 return {k:x.k,n:q.name,group:x.group,low:x.low,high:x.high,med:x.med,tm:q.time,price:q.op,gap,v:q.v,money,ratio:x.med?q.v/x.med*100:0,min:Math.max(minMoney,minVol||0),bid:q.bid,b2,single,state,volume,goodBook,why:why.join(' · ')};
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
