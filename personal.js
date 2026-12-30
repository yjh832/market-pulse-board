'use strict';
(async()=>{
 const note=document.getElementById('daynote');
 const message=t=>{note.hidden=!t;note.textContent=t};
 const today=nowCN().slice(0,8);
 const version={startDate:today,daily:'',watch:'',watchDate:''};
 const hash=new URLSearchParams(location.hash.slice(1));
 const pair=hash.get('pair');
 const device=pair&&hash.get('device');
 const incoming=!!pair||hash.has('plan')||hash.has('watch');
 const localVersion=/^[0-9]{8}$/.test(hash.get('wv'))?hash.get('wv'):'';
 window.watchVersion=localVersion;
 window.watchEntry=['watch','market'].includes(new URLSearchParams(location.search).get('view'));
 const getWatch=async key=>{
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),4200);
  try{
   const r=await fetch('./watch.json?v='+Math.floor(Date.now()/60000),{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:ctrl.signal});
   if(!r.ok)throw Error('unavailable');
   const doc=await r.json();
   if(!/^[0-9]{8}$/.test(doc.asof)||doc.v!==1)throw Error('invalid');
   const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(doc.iv),additionalData:new TextEncoder().encode('tide/watch/'+doc.asof)},key,bytes(doc.data));
   const unpack=JSON.parse(new TextDecoder().decode(data));
   const codes=Array.isArray(unpack)?unpack:unpack.codes;
   if(doc.asof===floorDay&&Array.isArray(unpack.basis))window.holdBases=unpack.basis.filter(r=>codes.includes(r[0])&&r[1]>0&&r[2]>0).map(([k,med,price,n])=>({k,med,price,n}));
   if(!Array.isArray(codes)||!codes.length||codes.length>24||codes.some(k=>!stockKey(k))||new Set(codes).size!==codes.length)throw Error('invalid codes');
   window.syncedWatch={asof:doc.asof,codes,id:doc.iv};version.watch=doc.iv;version.watchDate=doc.asof
  }catch{window.watchUnavailable=true}finally{clearTimeout(timer)}
 };
 const openPlan=new URLSearchParams(location.search).get('view')==='plan';
 const dated=hash.get('v')===auctionDay&&hash.has('plan');
 const snapshot=dated?parseSpec(location.hash):null;
 const valid=snapshot?.plan.length>0&&snapshot.plan.length===hash.get('plan').split(',').length;
 const fallback=valid&&today<=auctionDay;
 const trim=()=>{try{history.replaceState(null,'',location.pathname+location.search)}catch{}};
 const timeout=(p,ms)=>new Promise((resolve,reject)=>{
  const t=setTimeout(()=>reject(Error('timeout')),ms);
  p.then(x=>{clearTimeout(t);resolve(x)},e=>{clearTimeout(t);reject(e)})
 });
 const request=r=>timeout(new Promise((yes,no)=>{
  r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error);r.onblocked=()=>no(Error('busy'))
 }),1600);
 const bytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
 const readDaily=async()=>{
  for(let pass=0;pass<2;pass++){
   const controller=new AbortController();
   const timer=setTimeout(()=>controller.abort(),pass===0?3000:4500);
   try{
    const r=await fetch('./daily.json?v='+Math.floor(Date.now()/60000)+'-'+pass,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
    if(!r.ok)continue;
    const doc=await r.json();
    if(doc.day===auctionDay&&doc.v===1)return doc
   }catch{}finally{clearTimeout(timer)}
  }
  throw Error('unavailable')
 };
 const start=()=>{
  if(window.tideStarted)return;
  window.tideStarted=true;
  window.hasWriteKey=!!writeKey;
  TideImports.accept();
  const s=document.createElement('script');s.src='./board.js?v=mobile2';
  s.onload=()=>{
   installUpdates(version);
   if(window.personalSaved||key&&window.syncedWatch)TideLive.start(key,writeKey);
   else TideLive.start(null)
  };
  s.onerror=()=>message('看板未能加载，请刷新重试。');
  document.head.appendChild(s);
 };
 let db,key,writeKey;
 window.planEntry=openPlan||incoming;
 window.planHandoff=!!incoming&&!hash.has('local')&&!device;
 window.planSource='';
 let names=[];
 if(fallback&&hash.has('names'))try{
  const parsed=JSON.parse(new TextDecoder().decode(bytes(hash.get('names'))));
  if(Array.isArray(parsed)&&parsed.length===snapshot.plan.length&&parsed.every(n=>typeof n==='string'&&n.length<30))names=parsed;
 }catch{}
 if(hash.get('local')==='1'&&!pair){
  const incomingWatch=parseSpec(location.hash).watch;
  const withPlan=valid&&fallback;
  const withWatch=hash.has('manual')&&incomingWatch.length&&incomingWatch.length===hash.get('watch').split(',').length&&localVersion&&localVersion<=today;
  if(withPlan||withWatch){
   const label=withWatch&&withPlan?'自选和竞价计划':withWatch?'自选':'竞价计划';
   if(confirm('用本人分享的名单更新本机'+label+'？请仅接受来自自己设备的链接。')){
    try{
     if(withWatch)TideImports.setWatch(incomingWatch,{});
     if(withPlan&&!hash.has('rules')){window.activePlan=snapshot.plan;window.planSource='已导入'}
     if(withPlan&&hash.has('rules')){
      const items=snapshot.plan.map(({rules,group,...v},i)=>({...v,n:names[i]||v.k.slice(2)}));
      const data={v:1,base:floorDay,target:auctionDay,at:Date.now(),items,rules:snapshot.plan[0].rules};
      if(TideImports.valid(data))localStorage.setItem('tide:t1-plan',JSON.stringify(data));
     }
    }catch{message('浏览器未能保存名单，请检查存储权限。')}
   }
  }
 }
 window.hasSnapshot=!!fallback;
 if(!hash.has('local')&&hash.has('watch'))window.initialWatch=parseSpec(location.hash).watch;
 if(fallback&&!hash.has('local')){
  window.activePlan=snapshot.plan;window.planSource=pair?'扫码名单':'已导入';
 }
 if(window.activePlan&&names.length)window.planNames=Object.fromEntries(snapshot.plan.map((r,i)=>[r.k,names[i]]));
 if(incoming||hash.has('watch'))trim();
 if(pair||openPlan)message('正在核对 '+dateOf(auctionDay)+' 的个人计划…');
 // A second scan can reuse the already open browser tab.
 window.addEventListener('hashchange',()=>{
  if(/(?:^#|&)(?:v|pair|plan|watch)=/.test(location.hash))location.reload();
 });
 try{
  try{
   const opening=indexedDB.open('tide-personal-db',1);
   opening.onupgradeneeded=()=>opening.result.createObjectStore('links');
   db=await request(opening);
   if(!pair)key=await request(db.transaction('links').objectStore('links').get('viewer'));
   writeKey=await request(db.transaction('links').objectStore('links').get('writer'))
  }catch{}
  if(pair){
   if(!/^[a-zA-Z0-9_-]{43}$/.test(pair))throw Error('invalid link');
   key=await crypto.subtle.importKey('raw',bytes(pair),'AES-GCM',false,['decrypt']);
  }
  if(!key){
   message(hash.has('plan')&&!fallback?'扫码名单与本次交易日不符，请使用当日入口。':'');
   return
  }
  window.planEntry=true;
  await getWatch(key);
  if(window.syncedWatch&&device&&/^[\w-]{43}$/.test(device)){
   writeKey=await TideLive.importKey(device);
   if(db)try{await request(db.transaction('links','readwrite').objectStore('links').put(writeKey,'writer'))}catch{window.watchUnsaved=true}
  }
  if(pair&&db&&window.syncedWatch){
   try{await request(db.transaction('links','readwrite').objectStore('links').put(key,'viewer'))}catch{window.watchUnsaved=true}
  }
  window.personalSaved=!!db&&(!pair||!!window.syncedWatch&&!window.watchUnsaved);
  if(today>auctionDay){
   try{const old=await readDaily();version.daily=old.iv}catch{}
   return
  }
  let doc;
  try{doc=await readDaily()}catch(e){
   if(pair&&db){
    try{
     const existing=await request(db.transaction('links').objectStore('links').get('viewer'));
     if(!existing)await request(db.transaction('links','readwrite').objectStore('links').put(key,'viewer'))
    }catch{}
   }
   throw e;
  }
  const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(doc.iv),additionalData:new TextEncoder().encode('tide/'+doc.day)},key,bytes(doc.data));
  const decoded=new TextDecoder().decode(clear).trimEnd();
  const fresh=parseSpec(decoded);
  if(!fresh.plan.length||fresh.plan.length!==new URLSearchParams(decoded).get('plan').split(',').length)throw Error('invalid plan');
  window.activePlan=fresh.plan;version.daily=doc.iv;
  window.planSource='已同步';
  let saved=!pair;
  if(pair&&db)try{
   await request(db.transaction('links','readwrite').objectStore('links').put(key,'viewer'));saved=true
  }catch{}
  window.personalSaved=saved&&!!db;
  message(saved?'':'本次已加载。当前浏览器无法保存配对，下次请重新扫码。')
 }catch{
  window.planSyncFailed=true;
  message(fallback?'同步暂不可用，已显示二维码内的当日名单。':'个人计划同步失败，请重试或导入完整的个人链接。')
 }finally{
  db?.close();
  if(today>auctionDay)message(window.syncedWatch||window.initialWatch?.length?'':shortDate(auctionDay)+' 的竞价计划已结束，等待新计划。');
  if(window.watchUnavailable&&!fallback)message('自选同步暂不可用，显示当前设备或链接中的自选。');
  if(window.watchUnsaved)message('本次已载入自选。此浏览器未保存配对，下次请重新扫码。');
  if(pair&&window.personalSaved&&window.syncedWatch&&/^[a-zA-Z0-9_-]{43}$/.test(pair)){
   const button=document.getElementById('pairOther');
   button.hidden=false;
   if(device)button.textContent='复制双向绑定链接';
   button.onclick=()=>{
    if(!confirm(device?'此私人链接允许其他设备修改计划和自选。只粘贴到本人常用浏览器或主屏幕观潮，切勿转发。':'复制的私人链接可让另一浏览器持续查看今后的计划和自选。只粘贴到自己的浏览器，请勿转发。'))return;
    const dest=new URL(location.pathname,location.origin);dest.search=device?'?view=market&rev=mobile2':'?view=plan&rev=mobile2';dest.hash='pair='+pair+(device?'&device='+device:'');
    const done=()=>message('已复制私人绑定链接。粘贴到常用浏览器的地址栏，显示「自动同步已开启」后收藏首页。');
    const manual=()=>{const box=document.getElementById('pairText');box.hidden=false;box.value=dest.href;box.focus();box.select();message('长按下方链接，复制到自己的常用浏览器。');setTimeout(()=>{box.value='';box.hidden=true},60000)};
    if(navigator.clipboard?.writeText)navigator.clipboard.writeText(dest.href).then(done,manual);else manual()
   }
  }
  start();
 }
})();
// An enrolled browser keeps a non-exportable reader key in its own IndexedDB.
async function checkPageVersion(){
 if(document.hidden||document.querySelector('dialog[open]')||location.search.includes('from=t1'))return;
 try{
  const r=await fetch('./index.html?build='+Math.floor(Date.now()/60000),{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
  if(!r.ok)return;
  const latest=(await r.text()).match(/<meta name="tide-release" content="([\w-]+)"/)?.[1];
  const current=document.querySelector('[name=tide-release]')?.content;
  if(!latest||!current||latest===current||document.hidden||document.querySelector('dialog[open]'))return;
  const dest=new URL(location.href);
  if(dest.searchParams.get('build')===latest)return;
  dest.searchParams.set('build',latest);location.replace(dest.href)
 }catch{}
}
function installUpdates(version){
 document.addEventListener('visibilitychange',checkPageVersion);
 window.addEventListener('pageshow',e=>{if(e.persisted)checkPageVersion()});
 setInterval(checkPageVersion,90000);
 const el=document.getElementById('personalSync');
 if(!window.personalSaved){
  el.textContent=window.watchUnsaved?'配对未保存':'绑定此浏览器';
  el.onclick=()=>window.openPairDialog?.();
  return
 }
 let busy=false,last=0;
 const prompt=()=>{el.textContent='自动同步已开启';el.title='每分钟核对计划和自选，点击立即检查'};
 prompt();
 async function check(manual=false){
  if(busy||document.hidden||document.querySelector('dialog[open]')||(!manual&&Date.now()-last<2500))return;
  busy=true;last=Date.now();
  const ctrl=new AbortController(),t=setTimeout(()=>ctrl.abort(),7200);
  const tick=Math.floor(Date.now()/15000);
  const read=async path=>{
   const response=await fetch('./'+path+'.json?check='+tick,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:ctrl.signal});
   if(!response.ok)throw Error('unavailable');
   return response.json()
  };
  try{
   const [d,w]=await Promise.all([read('daily'),read('watch')]);
   if(!/^\d{8}$/.test(d.day)||!/^\d{8}$/.test(w.asof)||!d.iv||!w.iv)throw Error('invalid release');
   const changed=d.day>auctionDay||d.day===auctionDay&&d.iv!==version.daily||w.asof>version.watchDate||w.asof===version.watchDate&&w.iv!==version.watch;
   const rolled=version.startDate<=auctionDay&&nowCN().slice(0,8)>auctionDay;
   if((changed||rolled)&&!document.querySelector('dialog[open]')&&!document.hidden){
    const dest=new URL(location.pathname,location.origin);
    dest.searchParams.set('view',tab==='auction'?'plan':tab==='feed'?'feed':group==='watch'?'watch':'market');
    dest.searchParams.set('update',String(tick));
    if(location.search!==dest.search){location.replace(dest.href);return}
   }
   if(!changed){if(manual){el.textContent='已是最新';setTimeout(prompt,2500)}else prompt()}
   else el.textContent='等待更新，稍后重试'
  }catch{el.textContent='同步待重试'}
  finally{clearTimeout(t);busy=false}
 }
 window.checkPersonalUpdate=check;
 el.onclick=()=>{check(true);TideLive.request();checkPageVersion()};
 window.addEventListener('pageshow',e=>{if(e.persisted)check(true)});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)check(true)});
 window.addEventListener('online',()=>check(true));
 setInterval(()=>check(),60000);
 if(!version.daily||!version.watch||version.startDate>auctionDay)setTimeout(()=>check(),1200)
}
