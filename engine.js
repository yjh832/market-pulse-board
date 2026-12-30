const CN=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const nowCN=(ms=Date.now())=>CN.format(ms).replace(/\D/g,'');
const clockOf=x=>x.slice(8,10)+':'+x.slice(10,12)+':'+x.slice(12,14);
const dateOf=x=>x.slice(4,6)+'/'+x.slice(6,8);
const secs=x=>+x.slice(8,10)*3600 + +x.slice(10,12)*60 + +x.slice(12,14);
function phase(x){
 const day=new Date(Date.UTC(+x.slice(0,4),+x.slice(4,6)-1,+x.slice(6,8))).getUTCDay(),s=secs(x);
 if(day===6||day===0)return '周末休市';
 if(s<33900)return '开盘前';
 if(s<34200)return '集合竞价';
 if(s<=41400)return '上午交易';
 if(s<46800)return '午间休市';
 if(s<53820)return '下午交易';
 if(s<=54000)return '收盘竞价';
 return '已收盘'
}
const trading=x=>['集合竞价','上午交易','下午交易','收盘竞价'].includes(phase(x));
const recent=(q,x)=>!!q && q.time.slice(0,8)===x.slice(0,8) && secs(x)-secs(q.time)>=-8 && secs(x)-secs(q.time)<=75 && phase(x)===phase(q.time);
const indexList=['sh000001','sz399001','sz399006','sh000688'];
const stockKey=k=>/^(sh(60|68|5\d)|sz(00|30|1\d))\d{4}$/.test(k);
function keyOf(raw){
 const s=raw.trim().toLowerCase();
 if(/^\d{6}$/.test(s))return keyOf((/^[56]/.test(s)?'sh':'sz')+s);
 return stockKey(s)?s:null
}
const nval=n=>typeof n==='string'&&!n.trim()?NaN:Number(n);
const sum=xs=>xs.reduce((a,v)=>a+v,0);
const digits=k=>/^(sh5|sz1)/.test(k)?3:2;
function decodeQuotes(src,requested) {
 const result={};
 for(const x of src.matchAll(/v_((?:sz|sh)\d{6})="([^"]+)"/g)){
  const k=x[1],a=x[2].split('~');
  if(!requested.includes(k)||a[2]!==k.slice(2)||!/^\d{14}$/.test(a[30])||!(+a[3]>0&&+a[4]>0))continue;
  const nums=ids=>ids.map(i=>nval(a[i]));
  const [px,prev,op,v,hi,lo,up,dn]=nums([3,4,5,6,33,34,47,48]);
  if(![px,prev,v].every(Number.isFinite)||v<0)continue;
  const bids=nums([10,12,14,16,18]),asks=nums([20,22,24,26,28]),bv=sum(bids),av=sum(asks);
  const bid=(+a[9]>0 && +a[19]> +a[9] && Math.min(av,bv)>0 && [...bids,...asks].every(x=>x>=0&&Number.isFinite(x)))?bv/(bv+av):null;
  const amount=+(a[35]||'').split('/')[2]|| +a[37]*10000;
  const mean=amount/(v*100);
  const avg=mean>0 && mean>=lo-.002 && mean<=hi+.002 && stockKey(k)?mean:null;
  const pct=(px/prev-1)*100;
  result[k]={k,name:(a[1]||k.slice(2)).slice(0,22),time:a[30],px,prev,op,hi,lo,up,dn,pct,v,amount,bid,avg,
    books:Array.from({length:10},(_,i)=>[+a[9+i*2],+a[10+i*2]])};
 }
 return result;
}
// A minute response has one session. The historical endpoint returns an array.
function series(o,k,q){
 const pack=o?.data?.[k]?.data;
 const raw=(Array.isArray(pack)?pack:[pack]).find(r=>String(r?.date).replace(/\D/g,'')===q.time.slice(0,8));
 if(!Array.isArray(raw?.data))return [];
 const points=[];
 let vol=0,last='';
 for(const row of raw.data){
  if(typeof row!=='string')continue;
  const [t,p,v,m]=row.trim().split(/\s+/);
  if(!/^\d\d[0-5]\d$/.test(t)||t<=last||t>q.time.slice(8,12)||!Number.isFinite(+p)||+p<=0||
     !Number.isFinite(+v)||+v<vol||+v<=0)continue;
  const s=+t.slice(0,2)*60 + +t.slice(2),ix=s>=570&&s<=690?s-570:s>=780&&s<=900?s-660:-1;
  if(ix<0)continue;
  const a=+m/(+v*100);
  points.push({ix,t,p:+p,v:+v-vol,a:stockKey(k)&&a>0&&a>=q.lo-.002&&a<=q.hi+.002?a:null});
  vol=+v;last=t
 }
 return points
}
class Signal {
 constructor(){this.reset()}
 reset(){this.samples=[];this.sent={};this.last='';this.limit=0;this.ratio=null;this.day=''}
 feed(q,x){
  if(!recent(q,x)||!trading(x)||!stockKey(q.k))return [];
  if(q.time.slice(0,8)!==this.day){this.reset();this.day=q.time.slice(0,8)}
  if(this.last>=q.time)return [];
  const tm=secs(q.time),old=this.last;
  this.last=q.time;
  if(!old||phase(old)!==phase(q.time)||tm-secs(old)>40){this.samples=[];this.ratio=null}
  const out=[],push=(type,title,info,cool=86400)=>{
    if(tm-(this.sent[type]??-90000)<cool)return;
    this.sent[type]=tm;out.push({k:q.k,time:q.time,title,info,name:q.name,px:q.px,pct:q.pct,type});
  };
  const cap=q.up>q.prev&&q.dn>0&&q.dn<q.prev?(q.px===q.up?1:q.px===q.dn?-1:0):null;
  if(cap!==null&&cap!==this.limit){
   if(this.limit)push('reopen'+this.limit,this.limit===1?'涨停打开':'跌停打开','最新价离开涨跌停价',180);
   if(cap)push('limit'+cap,cap===1?'触及涨停价':'触及跌停价','触及价格不代表持续封板',180);
   this.limit=cap;
  }
  const sign=q.pct>=0?1:-1;
  for(const level of [5,3])if(Math.abs(q.pct)+1e-7>=level){
   push('level'+sign*level,(sign>0?'涨幅':'跌幅')+'达到 '+level+'%','与昨日收盘价相比');
   if(level===5)this.sent['level'+sign*3]=tm;
   break
  }
  if(!['上午交易','下午交易'].includes(phase(x)))return out;
  let a=this.samples.filter(r=>tm-r.t<=380);
  if(a.length&&a.at(-1).v>q.v)a=[];
  const last5=a.filter(r=>tm-r.t<=300);
  const moves=last5.map(r=>100*(q.px/r.p-1));
  const jump=moves.reduce((m,v)=>Math.abs(m)>Math.abs(v)?m:v,0);
  if(Math.abs(jump)>=1.999999)push(jump>0?'jump':'fall',jump>0?'快速拉升':'快速回落','5 分钟内变动 '+jump.toFixed(2)+'%',900);
  const prior=a.at(-1), high=Math.max(...last5.map(z=>z.p));
  this.samples=[...a,{p:q.px,t:tm,v:q.v,b:q.bid}];this.ratio=null;
  if(!prior||a.length<11||tm-a[0].t<360||!q.avg||tm<34200||tm>=53820||secs(x)-tm>40)return out;
  const near=n=>a.reduce((u,v)=>Math.abs(tm-v.t-n)<Math.abs(tm-u.t-n)?v:u);
  const l=near(60),r=near(360),short=tm-l.t,long=l.t-r.t;
  if(short<46||short>74||long<275||long>325||l.v<=r.v)return out;
  this.ratio=(q.v-l.v)/short/((l.v-r.v)/long);
  if(this.ratio<1.5||q.v<=prior.v||q.bid==null||prior.b==null)return out;
  const etf=digits(q.k)===3,drop=100*(1-q.px/high);
  const explain='量速 '+this.ratio.toFixed(1)+' 倍 · 五档买量 '+Math.round(q.bid*100)+'%';
  if(100*(high/q.prev-1)>=(etf?1:2)-1e-6&&drop>=(etf?.5:1)-1e-6&&q.px<l.p&&Math.max(q.bid,prior.b)<=.4)
   push('pull','冲高回落 · 高抛观察','高点回落 '+drop.toFixed(2)+'% · '+explain,900);
  if(q.px>high&&q.px>q.avg&&Math.min(q.bid,prior.b)>=.6)
   push('break','放量突破 · 模拟加仓','突破 5 分钟高点 · '+explain,900);
  return out
 }
}
