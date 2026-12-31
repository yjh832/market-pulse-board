'use strict';
// The web site never contains any private keys. Only a device granted write access can send changes.
const TideLive=(()=>{
 const $=id=>document.getElementById(id),txt=new TextEncoder();
 const get=(k,d=null)=>{try{return JSON.parse(localStorage.getItem('tide:'+k))??d}catch{return d}};
 const set=(k,v)=>{try{localStorage.setItem('tide:'+k,JSON.stringify(v))}catch{}};
 const remove=k=>{try{localStorage.removeItem('tide:'+k)}catch{}};
 const bytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),v=>v.charCodeAt(0));
 const importKey=s=>crypto.subtle.importKey('raw',bytes(s),'AES-GCM',false,['encrypt','decrypt']);
 const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
 let client,descriptor,reader,writer,last=0,opened=false,started=false,connected=false,phase='',note='',reopen=false,testId='',lastSend=0;
 const pending=kind=>'outbox:'+kind,rev=kind=>'rev:'+kind;
 const online=()=>client?.connected&&connected&&Date.now()-last<65000;
 const hasPending=()=>!!get(pending('plan'));
 // Retire unsent legacy edits without ever sending them to the host.
 if(get(pending('watch')))set('backup:watch',get(pending('watch')));
 remove(pending('watch'));remove('compare:watch');
 function state(){
  if(!started)return;
  TideHoldings.paint();
  const status=$('syncDetail');
  const conflict=hasPending()&&!!get('compare:plan');
  $('resolveLive').hidden=!conflict;
  if(!hasPending()&&/^(待发送|发送待重试|主机未接收|存在不同版本)/.test(note))note='';
  let line=online()?('实时连接 · '+phase+' · '+clockOf(nowCN(last))):opened?'等待主机回应，行情独立更新':'连接中断，正在重试。行情独立更新';
  if(!writer)line+=' · 只接收';
  else line+=hasPending()?' · 名单待同步':' · 计划双向同步';
  status.textContent=line+(conflict?'。本机和主机的计划不同，请核对同步。':note?'。'+note:'');
  if($('pushStatus'))$('pushStatus').textContent=pushMessage();
 }
 function queue(kind,value){
  if(kind!=='plan')return;
  const d={kind,value,id:random(),baseRev:get(rev(kind),0),created:Date.now()};
  set(pending(kind),d);
  note='';state();
  if(online())flush()
 }
 const bad=()=>document.hidden||$('panel').open;
 function reload(){
  if(!reopen||bad()||hasPending()&&writer)return;
  const dest=new URL(location.pathname,location.origin);
  dest.searchParams.set('view',tab==='auction'?'plan':group==='watch'?'watch':'market');
  dest.searchParams.set('update',Date.now());
  location.replace(dest.href)
 }
 function apply(kind,field){
  const value=field?.value;
  if(!Number.isSafeInteger(field?.rev)||field.rev<=0)return;
  const local=get(pending(kind)),old=get(rev(kind),0);
  if(field.rev<old)return;
  const offlinePlan=TideImports.current();
  if(offlinePlan&&get('local-only')===offlinePlan.at&&!local&&field.stamp<=offlinePlan.at)return;
  if(!local&&value?.base&&offlinePlan?.base>value.base)return;
  if(local&&local.id!==field.request&&local.value&&field.rev<=local.baseRev)return;
  if(local?.id===field.request){
   remove(pending(kind));remove('compare:'+kind);set(rev(kind),field.rev);set('received:'+kind,true);
   if(value)set('plan-confirmed',value.at);
   note='主机已确认计划';TideImports.status();return
  }
  if(field.rev<=old)return;
  if(local&&writer&&local.created>=field.stamp-5000&&local.baseRev===0&&old===0){
   local.baseRev=field.rev;set(pending(kind),local);set(rev(kind),field.rev);return
  }
  if(local&&local.id!==field.request){
   if(!writer||local.created>field.stamp){
    note='存在不同版本，点「核对同步」选择';$('resolveLive').hidden=false;
    set('compare:'+kind,field);return
   }
   set('backup:'+kind,local);remove(pending(kind))
  }
  if(value&&TideImports.phaseOf(value)==='invalid')return;
  if(value)set('t1-plan',value);
  else{remove('t1-plan');set('list',specText([],[]))}
  set(rev(kind),field.rev);set('received:'+kind,true);
  if(value)receivePlan(value);
  else reopen=true
 }
 function resolve(){
  for(const kind of ['plan']){
   const incoming=get('compare:'+kind),local=get(pending(kind));if(!incoming||!local)continue;
   const label='计划',count=v=>(v?.codes||v?.items||[]).length;
   if(confirm(label+'有两个版本。使用主机的 '+count(incoming.value)+' 只替换本机的 '+count(local.value)+' 只？取消将保留本机版本。')){
    set('backup:'+kind,local);remove(pending(kind));apply(kind,incoming)
   }else{
    set(rev(kind),incoming.rev);
    if(writer&&confirm('将本机'+label+'发送到其他设备？'))queue(kind,local.value);
    else remove(pending(kind))
   }
   remove('compare:'+kind)
  }
  $('resolveLive').hidden=true;note='';state();reload()
 }
 function addEvents(items){
  if(!Array.isArray(items))return;
  const cutoff=get('feedCutoff',''),seen=new Set(events.map(e=>e.id));
  let changed=false;
  for(const e of items){
   if(!/^\d{14}$/.test(e?.time)||typeof e.id!=='string'||typeof e.title!=='string'||typeof e.info!=='string'||e.time<=cutoff)continue;
   const id='host-'+e.id;
   if(seen.has(id))continue;
   seen.add(id);events.push({id,time:e.time,name:'主机',title:e.title,info:e.info});changed=true;
   const age=secs(nowCN())-secs(e.time);
   if(e.time.startsWith(today())&&age>=0&&age<=60&&!document.hidden)toast(e.title,e.info)
  }
  if(changed){
   events.sort((a,b)=>String(b.time).localeCompare(String(a.time)));events.splice(120);
   set('events',events);drawEvents()
  }
 }
 async function send(msg,write=false){
  if(!client?.connected||write&&!writer)return;
  const route=descriptor.topic+(write?'/write':'/get'),iv=crypto.getRandomValues(new Uint8Array(12));
  const raw=txt.encode(JSON.stringify({id:random(),...msg,at:Date.now()}));
  const enc=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:txt.encode(route)},write?writer:reader,raw);
  const buf=new Uint8Array(12+enc.byteLength);buf.set(iv);buf.set(new Uint8Array(enc),12);
  if(client?.connected)client.publish(route,buf,{qos:1,retain:false})
 }
 function flush(){
  if(!writer||!online())return;
  for(const kind of ['plan']){
   const d=get(pending(kind));if(!d||get('compare:'+kind))continue;
   if(Date.now()-d.created>72*3600e3||kind==='plan'&&d.value&&TideImports.phaseOf(d.value)==='invalid'){
    note='待发送的名单已过期，请在 T1 核对收盘日后重新发送';continue
   }
   send(d,true).catch(()=>{note='发送待重试';state()})
  }
  lastSend=Date.now()
 }
 // Keep only authenticated ciphertext for offline display. A cache hit is never live.
 const cache='positions-cache-v1',aad=txt.encode('tide/positions-cache/v1');
 const encoded=a=>btoa(Array.from(new Uint8Array(a),v=>String.fromCharCode(v)).join(''));
 let cachedAt=0;
 async function remember(positions,at){
  if(!positions.value||!reader)return;
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},reader,txt.encode(JSON.stringify({positions,at})));
  if(at<=cachedAt)return;
  cachedAt=at;set(cache,{iv:encoded(iv),data:encoded(data)})
 }
 async function restore(){
  const packet=get(cache);if(!packet||!reader)return;
  try{
   const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(packet.iv),additionalData:aad},reader,bytes(packet.data));
   const {positions,at}=JSON.parse(new TextDecoder().decode(raw));
   if(TideHoldings.receive(positions,at,true))cachedAt=at
  }catch{}
 }
 async function receive(route,data){
  if(route!==descriptor.topic+'/state'||data.length<32||data.length>350000)return;
  const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12),additionalData:txt.encode(route)},reader,data.slice(12));
  const m=JSON.parse(new TextDecoder().decode(clear));
  if(!Number.isSafeInteger(m.at)||Math.abs(Date.now()-m.at)>90000)return;
  if(m.type==='tested'&&testId&&m.ack===testId){
   note=m.ok?'测试已提交，请检查手机通知':'推送服务未确认，请重试';set('pushStatus',m.ok?'submitted':'failed');state();return
  }
  if(m.type==='conflict'&&get(pending(m.kind))?.id===m.ack){note='主机未接收此版本，请核对日期和名单';state();return}
  if(m.type==='positions'){
   if(TideHoldings.receive(m.positions,m.at))remember(m.positions,m.at).catch(()=>{});
   return
  }
  if(m.type==='bulletins'){TideNews.receive(m.data);return}
  if(m.type!=='state'||!m.fields)return;
  const first=!connected;last=Date.now();connected=true;
  phase=m.active?'主机'+m.phase:'行情未采样';
  if(m.positions&&TideHoldings.receive(m.positions,m.at))remember(m.positions,m.at).catch(()=>{});
  addEvents(m.events);
  if(m.ladder)TideLadder.receive(m.ladder);
  if(m.opening)TidePaths.receive(m.opening);
  if(m.fields.plan?.value)apply('plan',m.fields.plan);
  if(!bad()){
   if(m.fields.plan&&!m.fields.plan.value)apply('plan',m.fields.plan);
   if(first||Date.now()-lastSend>10000)flush();
   if(reopen&&!hasPending())return reload()
  }
  state()
 }
 function request(){if(client?.connected)send({kind:'hello'}).catch(()=>{});state()}
 async function verify(key){
  if(!key)throw Error('binding');
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),8500);
  let response;
  try{response=await fetch('./link.json?v=2',{signal:ctrl.signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'})}
  finally{clearTimeout(timer)}
  if(!response.ok)throw Error('link');
  const doc=await response.json();
  const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(doc.iv),additionalData:txt.encode('tide/live/v2')},key,bytes(doc.data));
  descriptor=JSON.parse(new TextDecoder().decode(data));
  if(!/^tide\/v2\/[-\w]{43}$/.test(descriptor.topic))throw Error('configuration');
  reader=await importKey(descriptor.reader);
 }
 async function prepare(key,writeKey){
  if(!reader)await verify(key);
  writer=writeKey;
  await restore();
  await new Promise((yes,no)=>{
   const s=document.createElement('script');s.src='./vendor/mqtt.js?v=5141';s.onload=yes;s.onerror=no;document.head.append(s)
  });
  started=true;
  client=mqtt.connect('wss://broker.emqx.io:8084/mqtt',{clientId:'gc-'+random().slice(0,18),connectTimeout:10500,reconnectPeriod:7000,keepalive:25,clean:true});
  client.on('connect',()=>{opened=true;connected=false;state();client.subscribe(descriptor.topic+'/state',{qos:1},err=>{if(!err)request()})});
  client.on('message',(route,data)=>receive(route,data).catch(()=>{}));
  client.on('close',()=>{opened=false;connected=false;state()});
  client.on('error',()=>state());
  $('resolveLive').onclick=resolve;
  $('panel').addEventListener('close',()=>{reload();request()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){reload();request()}});
  window.addEventListener('pageshow',e=>{if(e.persisted)request()});
  window.addEventListener('online',request);
  window.addEventListener('storage',e=>{
   if(e.key==='tide:outbox:plan'&&e.newValue&&online()&&writer)setTimeout(()=>{if(hasPending())flush()},19000);
   if(['tide:outbox:plan','tide:local-only','tide:plan-confirmed','tide:compare:plan'].includes(e.key)){TideImports.status();state()}
  });
  setInterval(()=>{
   if(document.hidden)return;
   if(!online()){request();if(client.connected&&last&&Date.now()-last>90000){last=0;client.reconnect()}}
   else if(hasPending()&&Date.now()-lastSend>12000)flush();
   state()
  },12000);
  state()
 }
 async function start(key,writeKey){
  if(!key){$('syncDetail').textContent='公开行情自动更新 · 用私人链接绑定一次，即可接收主机计划、持仓和提醒';return}
  $('syncDetail').textContent='正在连接实时同步…';
  try{await prepare(key,writeKey)}catch{
   $('syncDetail').textContent='实时连接暂不可用，仍可查看行情和已发布的名单。';
   if(!started)setTimeout(()=>start(key,writeKey),45000)
  }
 }
 const possible=()=>!!(navigator.serviceWorker&&window.PushManager&&window.Notification);
 const pushMessage=()=>{
  if(!possible())return 'iPhone 请在 Safari 将观潮添加到主屏幕，再从主屏幕打开。此浏览器暂不支持后台推送。';
  if(!window.personalSaved)return '请先绑定这台设备。';
  if(!online())return '等待主机连接后再开通推送。';
  if(Notification.permission==='denied')return '请在系统设置中允许观潮通知。';
  if(note&&note.includes('测试'))return note;
  if(get('pushStatus')==='submitted'&&Notification.permission==='granted')return '已提交订阅，能收到测试通知才算送达。';
  return '开通后会发一条测试通知。系统可能延迟或拦截推送。'
 };
 function pushUI(){
  $('pushStatus').textContent=pushMessage();
  $('pushEnable').onclick=async()=>{
   if(!possible()||!online()){$('pushStatus').textContent=pushMessage();return}
   try{
    const ok=await Notification.requestPermission();if(ok!=='granted')throw Error();
    await navigator.serviceWorker.register('./notify-sw.js',{scope:'./'});
    const reg=await navigator.serviceWorker.ready;
    const sub=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes(descriptor.publicKey)});
    testId=random();note='测试发送中，请等待手机通知';state();
    await send({kind:'push',sub:sub.toJSON(),id:testId});
    setTimeout(()=>{if(note.startsWith('测试发送中')){note='测试未确认，请重试';state()}},18000)
   }catch{note='测试未成功，请检查系统通知权限和网络';state()}
  };
  $('pushOff').onclick=async()=>{
   try{
    const reg=await navigator.serviceWorker?.getRegistration('./'),sub=await reg?.pushManager.getSubscription();
    if(sub){await send({kind:'unsubscribe',sub:sub.toJSON()});await sub.unsubscribe()}
    remove('pushStatus');note='已关闭本机后台通知';state();$('pushStatus').textContent=note
   }catch{$('pushStatus').textContent='关闭未完成，请检查系统通知权限。'}
  }
 }
 return {start,queue,request,pushUI,importKey,verify,online,canWrite:()=>!!writer}
})();
