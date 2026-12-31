'use strict';
// No fetch handler. Live quotes and dated releases must always come from the network.
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
 let m={};try{m=event.data.json()}catch{}
 const time=/^\d{14}$/.test(m.time)?m.time.slice(8,10)+':'+m.time.slice(10,12)+'  ':'';
 event.waitUntil(self.registration.showNotification(String(m.title||'观潮 · 行情更新').slice(0,128),{
  data:{section:m.section==='day'?'day':'hold',notice:m.notice||''},body:time+String(m.info||'打开观潮查看提醒记录').slice(0,300),tag:'gc-'+String(m.id||Date.now()),icon:'./mark.svg'
 }))
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const url=new URL('./?view=feed',self.registration.scope);
  const {section='hold',notice=''}=event.notification.data||{};
  url.searchParams.set('section',section);
  if(/^[a-f0-9]{18}$/.test(notice))url.searchParams.set('notice',notice);
  const pages=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const c of pages)if(c.url.startsWith(self.registration.scope)){await c.focus();c.postMessage({type:'show-tide-feed',section,notice});return}
  return self.clients.openWindow(url.href)
 })())
});
