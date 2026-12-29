'use strict';
(async()=>{
 const hash=new URLSearchParams(location.hash.slice(1));
 const pair=hash.get('pair'), notice=document.getElementById('daynote');
 const active=nowCN().slice(0,8);
 let db;
 function forgetHash(){try{history.replaceState(null,'',location.pathname+location.search)}catch{}}
 function request(r){return new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);r.onblocked=()=>no(Error('storage busy'))})}
 function bytes(s){return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))}
 const message=t=>{notice.hidden=!t;notice.textContent=t};
 try{
  if(pair)forgetHash();
  let key;
  try{
   const opening=indexedDB.open('tide-personal-db',1);
   opening.onupgradeneeded=()=>opening.result.createObjectStore('links');
   db=await request(opening);
   if(!pair)key=await request(db.transaction('links').objectStore('links').get('viewer'));
  }catch{}
  if(pair){
   if(!/^[a-zA-Z0-9_-]{43}$/.test(pair))throw Error('invalid link');
   key=await crypto.subtle.importKey('raw',bytes(pair),'AES-GCM',false,['decrypt']);
  }
  if(key&&!hash.has('plan')){
   const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),6500);
   const r=await fetch('./daily.json?v='+Math.floor(Date.now()/60000),{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:ctrl.signal}).finally(()=>clearTimeout(timeout));
   if(!r.ok)throw Error('unavailable');
   const doc=await r.json();
   if(doc.day!==auctionDay||doc.v!==1)throw Error('update pending');
   const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(doc.iv),additionalData:new TextEncoder().encode('tide/'+doc.day)},key,bytes(doc.data));
   const decoded=new TextDecoder().decode(clear).trimEnd();
   const fresh=parseSpec(decoded);
   if(!fresh.plan.length||fresh.plan.length!==new URLSearchParams(decoded).get('plan').split(',').length)throw Error('invalid plan');
   let saved=!pair;
   if(pair&&db)try{
    await request(db.transaction('links','readwrite').objectStore('links').put(key,'viewer'));saved=true
   }catch{}
   window.activePlan=fresh.plan;
   if(pair&&hash.has('watch'))window.initialWatch=parseSpec('#watch='+hash.get('watch')).watch;
   if(!saved)message('本次已加载计划。此浏览器无法保存配对，下次请重新扫码。')
  }
 }catch{
  message('本次未能同步个人计划。请核对交易日期，刷新或用专属二维码重新打开。');
 }finally{
  db?.close();
  if(active>auctionDay)message('最近的竞价计划为 '+shortDate(auctionDay)+'，已过期。请等待新计划。');
  const s=document.createElement('script');s.src='./board.js?v=2';
  s.onerror=()=>message('看板未能加载，请刷新重试。');
  document.head.appendChild(s);
 }
})();