'use strict';
(async()=>{
 const note=document.getElementById('daynote');
 const message=t=>{note.hidden=!t;note.textContent=t};
 const today=nowCN().slice(0,8);
 const hash=new URLSearchParams(location.hash.slice(1));
 const pair=hash.get('pair');
 const incoming=!!pair||hash.has('plan');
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
  const s=document.createElement('script');s.src='./board.js?v=browser5';
  s.onerror=()=>message('看板未能加载，请刷新重试。');
  document.head.appendChild(s);
 };
 let db,key;
 window.planEntry=openPlan||incoming;
 window.planHandoff=!!(incoming&&today<=auctionDay);
 window.hasSnapshot=!!fallback;
 window.planSource='';
 if(hash.has('watch'))window.initialWatch=parseSpec(location.hash).watch;
 if(fallback){
  window.activePlan=snapshot.plan;window.planSource=pair?'扫码名单':'已导入';
  if(hash.has('names'))try{
   const names=JSON.parse(new TextDecoder().decode(bytes(hash.get('names'))));
   if(Array.isArray(names)&&names.length===snapshot.plan.length&&names.every(n=>typeof n==='string'&&n.length<30)){
    window.planNames=Object.fromEntries(snapshot.plan.map((r,i)=>[r.k,names[i]]))
   }
  }catch{}
 }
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
   if(!pair&&!fallback)key=await request(db.transaction('links').objectStore('links').get('viewer'))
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
  if(today>auctionDay)return;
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
  window.activePlan=fresh.plan;
  window.planSource='已同步';
  let saved=!pair;
  if(pair&&db)try{
   await request(db.transaction('links','readwrite').objectStore('links').put(key,'viewer'));saved=true
  }catch{}
  message(saved?'':'本次已加载。当前浏览器无法保存配对，下次请重新扫码。')
 }catch{
  window.planSyncFailed=true;
  message(fallback?'同步暂不可用，已显示二维码内的当日名单。':'个人计划同步失败，请重试或导入完整的个人链接。')
 }finally{
  db?.close();
  if(today>auctionDay)message(shortDate(auctionDay)+' 的计划已过期，请等待新计划。');
  start();
 }
})();