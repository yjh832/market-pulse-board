'use strict';
// Only the Mac publishes holdings. Browser state never writes back to the account.
const TideHoldings=(()=>{
 const el=id=>document.getElementById(id);
 const reasons={
  permission:'请在 Mac 辅助功能中允许「观潮持仓」',closed:'同花顺未运行',minimized:'请展开同花顺窗口',
  layout:'同花顺界面已变化，自动切页已暂停',broker:'请核对已连接的证券账户',busy:'同花顺使用中，退到后台后自动重试',
  login:'请在 Mac 上检查同花顺登录状态',waiting:'正在切换到持仓页',partial:'持仓表未完整加载',
  disconnected:'同花顺连接中断',unsupported:'持仓中有暂不支持的证券',dialog:'请在 Mac 上检查同花顺弹窗',
  verifying:'正在复核持仓变化',offline:'Mac 持仓读取程序未响应'
 };
 let snapshot=null,arrival=0,paired=false,live=false;
 const time=at=>{const x=nowCN(at);return dateOf(x)+' '+clockOf(x)};
 function valid(p,at){
  if(p?.v!==1||!Number.isSafeInteger(at)||at<1600000000000||at>Date.now()+90000||
    !['agent','session','off'].includes(p.mode)||!(p.reason==='ok'||Object.hasOwn(reasons,p.reason))||
    ![p.rev,p.checked,p.lastGood].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=at+5000))return false;
  if(!p.value)return p.value===null&&p.rev===0&&p.lastGood===0&&p.reason!=='ok';
  const {codes,names}=p.value;
  return p.lastGood>0&&p.rev>0&&Array.isArray(codes)&&codes.length<=500&&new Set(codes).size===codes.length&&
   names&&typeof names==='object'&&codes.every(k=>typeof k==='string'&&stockKey(k)&&typeof names[k]==='string'&&names[k].trim()&&names[k].length<=36&&!/[<>\x00-\x1f]/.test(names[k]))
 }
 function receive(p,at,cached=false){
  if(!valid(p,at)||at<arrival||snapshot&&(p.rev<snapshot.rev||p.lastGood<snapshot.lastGood||p.rev===snapshot.rev&&p.checked<snapshot.checked))return false;
  const change=p.value&&(!snapshot?.value||snapshot.rev!==p.rev);
  if(!change&&p.value&&JSON.stringify(snapshot.value)!==JSON.stringify(p.value))return false;
  paired=true;arrival=at;snapshot=p;live=!cached;
  if(change)applyPositions(p.value);
  paint();return true
 }
 function isCurrent(){
  return !!(live&&snapshot?.reason==='ok'&&snapshot.value&&TideLive.online()&&Date.now()-snapshot.lastGood<45000&&Date.now()-snapshot.lastGood>=-10000)
 }
 function summary(){
  const ok=isCurrent(),has=!!snapshot?.value;
  const title=has?(ok?'同花顺持仓':'上次持仓')+' · '+snapshot.value.codes.length+' 只':paired?'持仓待确认':'持仓未绑定';
  const detail=has?'读取于 '+time(snapshot.lastGood):'';
  const reason=!paired?'绑定后自动接收 Mac 上的持仓':!snapshot?'等待 Mac 持仓数据':
   !live||!TideLive.online()?'等待重新连接主机':ok?'':reasons[snapshot.reason]||'持仓读取已延迟';
  return {title,detail,reason,ok}
 }
 function empty(){
  if(snapshot?.value)return isCurrent()?'当前没有持仓':'上次确认时没有持仓';
  return paired?'正在等待有效的同花顺持仓表':'先绑定此浏览器，即可查看持仓'
 }
 function paint(){
  const {title,detail,reason,ok}=summary(),box=el('holdingStatus');
  box.dataset.state=ok?'ok':paired?'wait':'unbound';
  el('holdingLabel').textContent=title;
  el('holdingTime').textContent=[detail,reason,ok&&snapshot?.mode==='session'?'本次会话':''].filter(Boolean).join(' · ');
  if(el('holdingDialog'))el('holdingDialog').textContent=[title,detail,reason].filter(Boolean).join(' · ');
  if(el('noPositions'))el('noPositions').textContent=empty();
  const b=document.querySelector('[data-set=watch]');
  b.textContent=snapshot?.value?(ok?'持仓 ':'上次持仓 ')+snapshot.value.codes.length:'持仓';
  const a=document.querySelector('[data-a=hold]');
  a.textContent=b.textContent;
  a.hidden=!snapshot?.value;
  if(el('positionCaution'))el('positionCaution').hidden=ok||afilter!=='hold';
 }
 function init(hasKey){
  paired=!!hasKey;paint();
  el('holdingStatus').onclick=el('edit').onclick=()=>{
   if(!paired){window.openPairDialog();return}
   const session=snapshot?.mode==='session'?'<p>当前由本次 Mac 会话读取。要在重新登录后继续，请在「系统设置 → 隐私与安全性 → 辅助功能」里允许「观潮持仓」。</p>':'';
   panel('持仓同步','<div class="detailtext"><p id="holdingDialog"></p><p>Mac 从同花顺持仓表读取沪深股票和场内基金。已绑定的设备只接收名称、代码和读取状态。股数、成本、盈亏和账户信息不会同步。</p><p>交易时段约每 3 秒读表。你在操作同花顺时不会自动切页。请保持 Mac 醒着、同花顺已登录，窗口不要最小化。</p><p>读取时间以 Mac 看到表格的时间为准。券商数据可能延迟。中断时保留上次持仓，恢复后自动核对。</p>'+session+'<button type="button" id="requestHoldings" class="primary">重新获取主机持仓</button></div>');
   el('requestHoldings').onclick=()=>{TideLive.request();el('panel').close()};
   paint()
  };
  setInterval(paint,5000);
  document.addEventListener('visibilitychange',paint)
 }
 return {init,paint,receive,isCurrent,empty,summary}
})();
