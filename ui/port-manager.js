import {managerWorkbench} from './manager-workbench.js';
import {managerWiring} from './manager-wiring.js';
import {mountSlidingTabs} from './micro-interactions.js';
// Scope-local table; no shadow design and no writes outside the existing undo transaction.
export function createPortManager(host){
 const btn=document.getElementById('connectionManager'), box=document.createElement('section');
 box.id='portManager';box.hidden=true;box.setAttribute('aria-label','端口与连接 Manager');
 box.innerHTML='<header><div><small>DESIGN TOOLS　/　MANAGER</small><strong>端口与连接</strong></div><button data-close title="关闭">×</button></header>'
  +'<div class="pm-toolbar">'
  +'<span class="pm-meta"></span>'
  +'<nav><button data-view="table">端口与连接</button><button data-view="nets">按网络</button><button data-view="checks">连接检查</button><button data-view="wrapper">本层 Verilog</button><button data-view="messages">报错信息</button></nav>'
  +'<div class="pm-filters"><input aria-label="查找端口或网络" placeholder="查找实例、引脚、网络…"><select aria-label="对象类型"><option value="">全部对象</option><option value="port">本层端口</option><option value="pin">实例引脚</option><option value="empty">连接异常</option></select></div>'
  +'</div>'
  +'<div class="pm-body" aria-live="polite"></div><footer></footer>';
 const main=document.querySelector('#editorWorkspace main'), dock=document.createElement('div');
 dock.id='managerDock';dock.innerHTML='<div id="managerGrip" role="separator" tabindex="0" aria-label="调整 Manager 高度" aria-orientation="horizontal" hidden></div><button id="managerBar" type="button" aria-controls="portManager" aria-expanded="false">▸　端口与连接 · Manager</button>';
 main.classList.add('manager-host');main.append(dock);dock.append(box);btn.setAttribute('aria-controls','portManager');
 const bar=dock.querySelector('#managerBar'),grip=dock.querySelector('#managerGrip');
 let lastAttention=null;
 const updateBarLabel=active=>{
  const suffix=lastAttention>0?' · '+lastAttention+' 项待检查':'';
  bar.textContent=(active?'▾':'▸')+'　端口与连接 · Manager'+suffix;
 };
 const togglePage=active=>{
  box.hidden=!active;grip.hidden=!active;dock.classList.toggle('expanded',active);
  for(const el of [btn,bar])el.setAttribute('aria-expanded',String(active));
  updateBarLabel(active);
 };
 let height=320,drag=null,manualHeight=false;
 const size=h=>{manualHeight=true;height=Math.min(Math.max(195,h),Math.max(195,main.clientHeight*.73));dock.style.setProperty('--manager-height',height+'px');};
 grip.onpointerdown=e=>{if(e.button!==0)return;grip.setPointerCapture(e.pointerId);drag=[e.clientY,dock.getBoundingClientRect().height];e.preventDefault();};
 grip.onpointermove=e=>{if(drag)size(drag[1]+drag[0]-e.clientY);};grip.onlostpointercapture=()=>{drag=null;};
 grip.ondblclick=()=>size(320);
 grip.onkeydown=e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'||e.key==='Home'){e.preventDefault();size(e.key==='Home'?320:height+(e.key==='ArrowUp'?25:-25));}};
 new ResizeObserver(()=>{
  const limit=Math.max(195,Math.floor(main.clientHeight*.73));dock.style.setProperty('--manager-limit',limit+'px');
  // Leave a real upward drag range on compact displays instead of opening at the hard limit.
  if(!manualHeight){height=Math.max(195,Math.min(320,limit-32));dock.style.setProperty('--manager-height',height+'px');}
 }).observe(main);
 const $=s=>box.querySelector(s),body=$('.pm-body'),foot=$('footer'),filter=$('.pm-filters input'),kind=$('.pm-filters select');
 let mode='table',ticket=0,key='',model=null,page=0;let sort='',descending=false;const errors=[];
 function record(message){const value=String(message?.message??message??'').trim().slice(0,3500),now=Date.now();if(!value)return;if(errors[0]?.text===value&&now-errors[0].time<1500)return;errors.unshift({time:now,text:value});errors.length=Math.min(errors.length,80);if(mode==='messages'&&!box.hidden)draw();}
 const node=(tag,text,cls)=>{const x=document.createElement(tag);x.textContent=text??'';if(cls)x.className=cls;return x;};
 const button=(text,fn)=>{let b=node('button',text);b.type='button';b.onclick=fn;return b;};
 const loc=(r)=>{host.locate(r);};
 const actionStrip=node('div','','pm-action-strip');body.before(actionStrip);
 const wb=managerWorkbench(host,box,body,refresh,record,actionStrip);
 const wrapperBar=node('div','','pm-batch-tools pm-wrapper-tools');
 const wrapTag=node('span','Wrapper','pm-bar-tag');
 const btnWrapCreate=button('创建 Wrapper',()=>host.wrapperTools.create());btnWrapCreate.title='从已有模块组合新建独立 Wrapper 模块';
 const btnWrapPorts=button('引出 Wrapper 端口',()=>host.wrapperTools.ports(wb.selectedPins()));btnWrapPorts.title='高级引出：支持已连接/悬空引脚与命名网络、指定位段并预览方向';
 wrapperBar.append(wrapTag,btnWrapCreate,btnWrapPorts);actionStrip.prepend(wrapperBar);
 const wirebar=node('div','','pm-wiring');actionStrip.append(wirebar);const wiring=managerWiring(host,wirebar,refresh);
 const navGlider=mountSlidingTabs(box.querySelector('nav'));
 function keyNow(){let x=host.context();return x?[x.module,x.revision,x.scope].join('|'):'';}
 async function refresh(force=false){
  if(box.hidden)return;const ctx=host.context(),cur=keyNow();if(!ctx){close();return;}if(!force&&cur===key)return;
  wb.sync(ctx,mode);actionStrip.hidden=mode!=='table';wirebar.hidden=mode!=='table';wiring.sync(cur+'|'+mode);const t=++ticket;key=cur;model=null;page=0;body.replaceChildren(node('div','读取中…','pm-empty'));foot.replaceChildren();
  $('.pm-meta').textContent=ctx.module;$('.pm-meta').title='当前模块：'+ctx.module;
  $('.pm-filters').hidden=!['table','nets'].includes(mode);kind.hidden=mode!=='table';
  box.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===mode?'true':'false'));
  navGlider.sync();
  if(mode==='messages'){model={};draw();return;}
  const enc=encodeURIComponent(ctx.module);
  try {const endpoint='/api/manager/workbench?module='+enc;
   const [wbData,result]=await Promise.all([
    ['table','nets','checks'].includes(mode)?host.api(endpoint):null,
    mode==='nets'?{}:host.api(mode==='table'?'/api/manager/connections?module='+enc:mode==='checks'?'/api/manager/checks?module='+enc:'/api/verilog?mode=rtl&parts=top&root='+enc)]);
   if(t!==ticket||keyNow()!==cur||box.hidden)return;wb.load(wbData);model=result;draw();
  }catch(e){record(e);if(t===ticket)body.replaceChildren(node('div','读取失败：'+e.message,'pm-empty'));}
 }
 const state=r=>!r.net?'悬空 · 未连接':r.kind==='port'&&r.direction==='input'&&!r.load_count?'未接到实例 · 无负载':r.constant?'接常量':!r.driver_count?'无驱动':!r.load_count?'无负载':'已连接';
 const needsAttention=r=>!['已连接','接常量'].includes(state(r));
 const sevLabel={error:'错误',warning:'警告',info:'提示'};
 function draw(){
  if(!model)return;body.replaceChildren();foot.replaceChildren();
  if(mode==='messages'){
   if(!errors.length)body.append(node('div','本次打开后暂无报错。','pm-empty'));
   for(const r of errors){const row=node('div','','pm-message');row.append(node('time',new Date(r.time).toLocaleTimeString()),node('span',r.text));body.append(row);}
   foot.append(node('span',errors.length+' 条记录'),button('清空',()=>{errors.length=0;draw();}));return;
  }
  if(mode==='nets'){wb.networks(body,foot,filter.value);return;}
  if(mode==='wrapper'){body.append(node('pre',model.verilog??model.text??'无可用源码'));foot.append(node('span','仅预览当前模块；不修改工程。'));return;}
  let rows=mode==='checks'?model.findings:model.rows;
  if(mode==='table'){
   lastAttention=rows.filter(needsAttention).length;
   updateBarLabel(!box.hidden);
   const q=filter.value.trim().toLowerCase(),k=kind.value;
   rows=rows.filter(r=>(!k||(k==='empty'?needsAttention(r):r.kind===k))&&(!q||[r.cell,r.display,r.pin,r.net,r.type].some(v=>String(v??'').toLowerCase().includes(q))));
  }
  if(mode==='table'&&sort) rows=rows.map((r,i)=>[r,i]).sort((a,b)=>((a[0][sort]??'').localeCompare(b[0][sort]??'')*(descending?-1:1))||a[1]-b[1]).map(v=>v[0]);
  if(!rows.length){body.append(node('div',mode==='checks'?'本层未发现连接问题。':'没有匹配的对象。','pm-empty'));return;}
  const per=50, totalPages=Math.ceil(rows.length/per);page=Math.min(page,totalPages-1);
  if(mode==='table'){const heading=node('div','','pm-columns pm-columns-head');heading.append(wb.checkPage(rows.slice(page*per,(page+1)*per),draw));for(const [h,k] of [['对象',''],['类别','kind'],['方向','direction'],['位宽',''],['网络',''],['连接状态',''],['操作','']]){if(!k){heading.append(node('span',h));continue;}const b=button(h+(sort===k?(descending?' ↓':' ↑'):' ↕'),()=>{descending=sort===k?!descending:false;sort=k;page=0;draw();});b.setAttribute('aria-label','按'+h+'排序');heading.append(b);}body.append(heading);}
  for(const r of rows.slice(page*per,(page+1)*per)){
   const entry=node('div','','pm-row');
   if(mode==='table'){
    const name=((r.display||r.cell)?(r.display||r.cell)+'.':'')+r.pin;
    const hit=button('',()=>loc(r));hit.className='pm-hit';hit.append(node('strong',name));hit.title='定位 '+name;
    const status=state(r), endpoints=(r.drivers||[]).join(', ')+' → '+(r.loads||[]).join(', ');
    entry.classList.add('pm-columns');entry.append(wb.checkbox(r),hit);
    entry.append(node('span',r.kind==='port'?'本层端口':'实例引脚','pm-object-kind'));
    const dir=node('span',({input:'输入',output:'输出',inout:'双向'})[r.direction]||'未知','pm-dir');dir.dataset.dir=r.direction||'';entry.append(dir);
    entry.append(node('span',r.range?'['+r.range.join(':')+']':r.width+' 位','pm-mono'));
    entry.append(wb.netEditor(r));
    const badge=node('span',status,needsAttention(r)?'pm-attention':'pm-status-ok');badge.title=status+' / 驱动 '+r.driver_count+' · 负载 '+r.load_count+' / '+endpoints;entry.append(badge);
    const actions=node('span','','pm-actions');wiring.add(actions,r);if(r.kind==='pin')actions.append(button('引出',()=>promote(r)));entry.append(actions);
   }else{
    entry.classList.add('pm-check-row');
    const target=r.cell&&r.pin?r.cell+'.'+r.pin:(r.port||r.net||'');
    const hit=button('',()=>loc(r));hit.className='pm-hit pm-check-hit';hit.title=target?'点击定位 '+target:'点击定位';
    const sev=node('span',sevLabel[r.severity]||'提示','pm-sev');sev.dataset.sev=r.severity||'info';
    hit.append(sev,node('strong',r.code,'pm-check-code'));
    if(target)hit.append(node('span',target,'pm-check-target'));
    hit.append(node('span',r.message,'pm-check-msg'));
    entry.append(hit);wb.fixes(r,entry);
   }
   body.append(entry);
  }
  const summary='第 '+(page+1)+' / '+totalPages+' 页 · '+rows.length+' 项'+(mode==='table'?' · '+rows.filter(needsAttention).length+' 项待检查':'')+(model.truncated?'（已截断）':'');
  const prev=button('‹',()=>{if(page){page--;draw();}}), next=button('›',()=>{if((page+1)*per<rows.length){page++;draw();}});
  prev.disabled=page<=0;next.disabled=(page+1)*per>=rows.length;
  const pager=node('div','','pm-pager');pager.append(prev,next);
  foot.append(node('span',summary),pager);
 }
 async function promote(r){
  const t=ticket,initial=keyNow(),scope=host.context();if(!scope)return;
  const args=new URLSearchParams({module:scope.module,cell:r.cell,pin:r.pin});
  try{let pre=await host.api('/api/manager-promote?'+args);if(t!==ticket||keyNow()!==initial)return;
   body.replaceChildren();foot.replaceChildren();
   const card=node('div','','pm-promote');
   card.append(node('h3','引出本层端口'),node('p',r.cell+'.'+r.pin+' · '+pre.direction+' · '+(pre.range?'['+pre.range.join(':')+']':pre.width+' bit')));
   if(pre.action==='existing'){
    const act=node('div','','pm-promote-actions');act.append(button('定位端口',()=>{loc({kind:'port',pin:pre.name,net:pre.name});draw();}),button('返回',draw));
    card.append(node('p','该引脚已有本层端口：'+pre.name),act);body.append(card);return;
   }
   let name=node('input');name.value=pre.name;name.setAttribute('aria-label','新端口名');
   const err=node('p','','err');
   let save=button('确认引出',async()=>{if(keyNow()!==initial||t!==ticket)return;save.disabled=true;try{if(!name.value.trim())throw Error('请输入端口名');if(!await host.ops([{op:'promote_pin',cell:r.cell,pin:r.pin,name:name.value.trim()}]))throw Error('未应用；请查看编辑器状态栏');await refresh(true);}catch(e){record(e);err.textContent=e.message;}finally{save.disabled=false;}});
   save.className='primary';
   const act=node('div','','pm-promote-actions');act.append(save,button('取消',draw));
   card.append(name,node('p','修改当前模块定义；使用它的所有实例共享接口，但不会给父模块自动接线。'),act,err);
   body.append(card);name.focus();name.select();
  }catch(e){record(e);if(t===ticket){foot.textContent=e.message;}}
 }
 function close(){wb.close();wiring.reset();togglePage(false);++ticket;key='';}
 function open(){togglePage(true);refresh(true);}
 function openView(v){mode=v||'table';togglePage(true);refresh(true);}
 bar.onclick=btn.onclick=()=>{if(!box.hidden)close();else open();};
 $('[data-close]').onclick=close;box.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{mode=b.dataset.view;refresh(true);});
 filter.oninput=kind.onchange=()=>{page=0;draw();};
 box.onkeydown=e=>{if(e.key==='Escape'){close();btn.focus();e.stopPropagation();}};
 return {scopeChanged:()=>refresh(),openView,close,record};
}
