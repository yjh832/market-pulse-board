'use strict';
// Process images on this device. Only static software and the public symbol directory are fetched.
const HoldingImport=(()=>{
 const id=k=>document.getElementById(k);
 const compact=t=>t.normalize('NFKC').toUpperCase().replace(/[^\u4e00-\u9fffA-Z0-9]/g,'');
 const asset=name=>new URL('/t1-radar/ocr/'+name,location.origin).href;
 let directory,loading;
 function library(){
  if(window.Tesseract)return Promise.resolve();
  if(!loading)loading=new Promise((resolve,reject)=>{
   const tag=document.createElement('script');tag.src=asset('tesseract.min.js');
   tag.onload=resolve;tag.onerror=()=>{loading=null;reject(Error('识别组件下载失败'))};
   document.head.appendChild(tag)
  });
  return loading
 }
 async function symbols(){
  if(directory)return directory;
  const r=await fetch('./symbols.json?v=1',{credentials:'omit',referrerPolicy:'no-referrer'});
  if(!r.ok)throw Error('无法读取证券名称');
  directory=await r.json();return directory
 }
 function lookup(names,old){
  const exact=new Map(),prefix=new Map();
  function add(map,key,k){
   if(key.length<3&&map!==exact)return;
   if(!map.has(key))map.set(key,[]);
   if(!map.get(key).includes(k))map.get(key).push(k)
  }
  for(const [k,n] of Object.entries(names)){
   if(!stockKey(k)||typeof n!=='string')continue;
   const label=compact(n);
   add(exact,label,k);
   if(digits(k)===3){
    const body=label.split('ETF')[0];
    add(prefix,body,k);
    add(prefix,body.slice(0,4),k);
    // Some terminals use a compressed sector prefix for longer fund names.
    if(body.length>5)add(prefix,body.replace(/^科创/,'科').replace(/^创业板/,'创').slice(0,4),k)
   }
  }
  return text=>{
   const raw=text.normalize('NFKC').trim(),key=compact(raw);
   if(!key)return;
   // Never strip separators from balances to make six-digit codes.
   const match=raw.match(/^(?:SH|SZ)?\s*(\d{6})(?:\.(?:SH|SZ))?$/i);
   const code=match&&keyOf(match[1]);
   if(code&&names[code])return {key:match[1],options:[code],value:code,check:true};
   if(!/[\u4e00-\u9fffA-Z]/.test(key))return;
   const full=exact.get(key),options=[...(full||prefix.get(key)||[])];
   if(!options.length)return;
   options.sort((a,b)=>Number(old.includes(b))-Number(old.includes(a))||names[a].length-names[b].length||a.localeCompare(b));
   const known=options.filter(k=>old.includes(k));
   return {key,options,value:options.length===1||known.length===1?options[0]:'',check:!full||options.length>1}
  }
 }
 async function recognize(file,worker,match,live){
  const url=URL.createObjectURL(file);
  const image=new Image(),c=document.createElement('canvas');
  try{
   image.src=url;await image.decode();
   if(!image.width||image.height/image.width>12||image.width*image.height>36000000)throw Error('请分段截图');
   const found=[];
   for(const [w,limit,threshold] of [[940,.26,96],[840,.25,82],[1050,.44,115]]){
    if(!live())return [];
    const width=Math.min(w,Math.round(image.width*2));
    c.width=Math.floor(width*limit);c.height=Math.round(image.height*width/image.width);
    const x=c.getContext('2d',{willReadFrequently:true});
    x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);
    x.drawImage(image,0,0,width,c.height);
    const img=x.getImageData(0,0,c.width,c.height),a=img.data;
    let light=0;
    for(let i=0;i<a.length;i+=124)if(a[i+1]>150)light++;
    const dark=light<a.length/248;
    for(let i=0;i<a.length;i+=4){
     const ink=dark?Math.max(a[i],a[i+1],a[i+2])>threshold:Math.min(a[i],a[i+1],a[i+2])<255-threshold;
     a[i]=a[i+1]=a[i+2]=ink?0:255
    }
    x.putImageData(img,0,0);
    const {data}=await worker.recognize(c);
    for(const line of data.text.split(/\r?\n/)){
     const entry=match(line);
     if(entry&&!found.some(r=>r.key===entry.key))found.push(entry)
    }
    if(limit===.25&&found.length)break
   }
   return found
  }finally{URL.revokeObjectURL(url);image.removeAttribute('src');c.width=c.height=0}
 }
 function review(rows,names,old,apply,failed){
  const root=id('shotReview');
  root.innerHTML='<p class="localHint">请核对代码，尤其是 ETF 简称。双向绑定后只同步名单，截图、金额与数量留在本机，不上传。</p>'+
   '<div id="shotRows"></div><form id="shotManual"><input type="text" id="shotCode" autocomplete="off" inputmode="numeric" placeholder="补录六位代码" maxlength="6" aria-label="补录六位代码"><button class="minor">补录</button></form>'+
   '<div id="shotError" role="alert" class="err"></div>'+
   '<label class="shotToggle"><input type="checkbox" id="shotReplace">移除截图中未选到的旧自选</label><div id="shotDiff" aria-live="polite"></div>'+
   '<div class="shotActions"><button class="minor" id="shotRetry">重新选图</button><button class="primary" id="shotSave">确认更新</button></div>';
  const retry=id('shotRetry'),save=id('shotSave'),replace=id('shotReplace'),issue=id('shotError');
  const selected=()=>uniq(rows.filter(r=>!r.skip&&r.value).map(r=>r.value));
  const output=()=>replace.checked?selected():uniq([...selected(),...old]);
  const display=k=>(names[k]||'')+' '+k.slice(2);
  function drawDiff(){
   const pick=selected(),next=output(),missing=old.filter(k=>!pick.includes(k)),added=pick.filter(k=>!old.includes(k));
   const pending=rows.filter(r=>!r.value&&!r.skip).length;
   const lines=['新增 '+added.length+' 只 · 保留 '+(next.length-added.length)+' 只 · 移除 '+(replace.checked?missing.length:0)+' 只'];
   if(missing.length)lines.push((replace.checked?'将移除':'未选到，仍保留')+'　'+missing.map(display).join('、'));
   if(pending)lines.push('有 '+pending+' 项简称对应多个代码。请选择代码或跳过。');
   if(next.length>24)lines.push('最多 24 只，请缩小名单。');
   id('shotDiff').textContent=lines.join('\n');
   save.disabled=!pick.length||next.length>24||pending>0;
   save.textContent='确认更新自选 · '+next.length+' 只';
  }
  function drawRows(){
   const list=id('shotRows');list.replaceChildren();
   rows.forEach((r,i)=>{
    const line=document.createElement('div');line.className='shotRow';
    const caption=document.createElement('label'),box=document.createElement('input');
    box.type='checkbox';box.checked=!r.skip;box.onchange=()=>{r.skip=!box.checked;drawDiff()};
    caption.append(box,document.createTextNode(r.key));line.append(caption);
    const col=document.createElement('div');
    if(r.options.length>1){
     const choice=document.createElement('select');choice.ariaLabel=r.key+' 选择代码';
     choice.add(new Option('请选择代码',''));
     for(const k of r.options)choice.add(new Option(k.slice(2)+' '+names[k],k));
     choice.value=r.value;
     const desc=document.createElement('div');
     const label=()=>{desc.textContent=names[r.value]||''};
     choice.onchange=()=>{r.value=choice.value;r.skip=false;box.checked=true;label();drawDiff()};
     label();col.append(choice,desc)
    }else col.textContent=display(r.value);
    if(r.check){const hint=document.createElement('span');hint.textContent=r.options.length>1?'简称有重名，请核对':'请核对代码';col.append(hint)}
    line.append(col);list.append(line)
   });
   drawDiff()
  }
  id('shotManual').onsubmit=e=>{
   e.preventDefault();
   const code=id('shotCode'),k=keyOf(code.value);
   if(!k){issue.textContent='请输入沪深股票或场内基金的六位代码。';return}
   const existing=rows.find(r=>r.value===k);
   if(existing)existing.skip=false;else rows.push({key:'手动补录',options:[k],value:k});
   code.value='';issue.textContent='';drawRows()
  };
  replace.disabled=!old.length||!!failed||!rows.length;
  replace.onchange=drawDiff;
  save.onclick=()=>{
   if(save.disabled)return;
   const next=output(),removed=old.filter(k=>!next.includes(k));
   if(removed.length&&!confirm('将从本机自选移除 '+removed.map(display).join('、')+'。确认截图包含全部持仓？'))return;
   if(apply(next,names))id('panel').close();
   else issue.textContent='无法保存，请检查浏览器的存储空间或使用普通浏览模式。'
  };
  retry.onclick=()=>id('holdingFiles').click();
  drawRows()
 }
 async function read(files,old,apply){
  if(!files.length)return;
  panel('导入持仓截图','<div id="shotProgress" role="status">首次使用需下载约 6 MB 识别组件。图片只在本机处理，请保持页面打开。</div><div id="shotReview"></div>');
  const progress=id('shotProgress'),dlg=id('panel');
  let expired=false;
  const live=()=>!expired&&dlg.open&&progress.isConnected;
  let worker,failed=0,names={},rows=[],stage='';
  const stop=()=>{if(worker){worker.terminate();worker=null}};
  const timer=setTimeout(()=>{
   if(!live())return;
   stop();expired=true;
   progress.textContent='识别超时，请检查网络或分批选择截图。也可以手动补录。';
   review([],names,old,apply,1)
  },60000+files.length*20000);
  const cancel=()=>{clearTimeout(timer);stop()};
  dlg.addEventListener('close',cancel,{once:true});
  try{
   [names]=await Promise.all([symbols(),library()]);
   if(!live())return;
   const match=lookup(names,old);
   worker=await Tesseract.createWorker('chi_sim',1,{
    workerPath:asset('worker.min.js'),corePath:asset('tesseract-core-lstm.wasm.js'),langPath:asset('').slice(0,-1),
    workerBlobURL:false,logger:m=>{if(stage&&live()&&m.status==='recognizing text')progress.textContent=stage+' · 正在核对名称和代码'}
   });
   if(!live())return;
   await worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'});
   for(const [i,file] of files.entries()){
    if(!live())return;
    stage='本机识别 '+(i+1)+' / '+files.length;progress.textContent=stage;
    try{
     const entries=await recognize(file,worker,match,live);
     if(!entries.length)failed++;
     for(const r of entries)if(!rows.some(a=>a.key===r.key))rows.push(r)
    }catch{failed++}
   }
   if(!live())return;
   // A more specific row can account for one of two similar fund names.
   const used=new Set(rows.map(r=>r.value).filter(Boolean));
   for(const row of rows.filter(r=>!r.value)){
    const left=row.options.filter(k=>old.includes(k)&&!used.has(k));
    if(left.length===1&&rows.filter(r=>!r.value&&r.options.includes(left[0])).length===1){
     row.value=left[0];used.add(row.value)
    }
   }
   progress.textContent=rows.length?'识别到 '+rows.length+' 项'+(failed?'，有 '+failed+' 张未读出，请检查':'，请与截图核对'):'未识别到证券。请保留左侧名称或代码列，使用清晰的 PNG 或 JPEG 截图。'
  }catch{
   failed++;
   if(live())progress.textContent='识别组件未能加载。请检查网络后重试，也可以手动补录。'
  }finally{
   cancel();dlg.removeEventListener('close',cancel);
   if(live()){review(rows,names,old,apply,failed);dlg.scrollTop=0}
  }
 }
 return {read}
})();
