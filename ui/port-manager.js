import {managerWiring} from './manager-wiring.js';
// Scope-local table; no shadow design and no writes outside the existing undo transaction.
export function createPortManager(host){
 const btn=document.getElementById('connectionManager'), box=document.createElement('section');
 box.id='portManager';box.hidden=true;box.setAttribute('aria-label','端口与连接 Manager');
 box.innerHTML='<header><div><small>DESIGN TOOLS　/　MANAGER</small><strong>端口与连接</strong></div><button data-close title="关闭">×</button></header><div class="pm-meta"></div><nav><button data-view="table">端口与连接</button><button data-view="checks">连接检查</button><button data-view="wrapper">本层 Verilog</button><button data-view="messages">报错信息</button></nav><div class="pm-filters"><input aria-label="查找端口或网络" placeholder="查找实例、引脚、网络…"><select aria-label="对象类型"><option value="">全部对象</option><option value="port">本层端口</option><option value="pin">实例引脚</option><option value="empty">连接异常</option></select></div><div class="pm-body" aria-live="polite"></div><footer></footer>';
 const main=document.querySelector('#editorWorkspace main'), dock=document.createElement('div');
 dock.id='managerDock';dock.innerHTML='<div id="managerGrip" role="separator" tabindex="0" aria-label="调整 Manager 高度" aria-orientation="horizontal" hidden></div><button id="managerBar" type="button" aria-controls="portManager" aria-expanded="false">▸　端口与连接 · Manager</button>';
 main.classList.add('manager-host');main.append(dock);dock.append(box);btn.setAttribute('aria-controls','portManager');
 const bar=dock.querySelector('#managerBar'),grip=dock.querySelector('#managerGrip');
 const togglePage=active=>{box.hidden=!active;grip.hidden=!active;dock.classList.toggle('expanded',active);for(const el of [btn,bar])el.setAttribute('aria-expanded',String(active));bar.textContent=(active?'▾':'▸')+'　端口与连接 · Manager';};
 let height=310,drag=null;
 const size=h=>{height=Math.min(Math.max(185,h),Math.max(185,main.clientHeight*.73));dock.style.setProperty('--manager-height',height+'px');};
 grip.onpointerdown=e=>{if(e.button!==0)return;grip.setPointerCapture(e.pointerId);drag=[e.clientY,height];e.preventDefault();};
 grip.onpointermove=e=>{if(drag)size(drag[1]+drag[0]-e.clientY);};grip.onlostpointercapture=()=>{drag=null;};
 grip.onkeydown=e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'||e.key==='Home'){e.preventDefault();size(e.key==='Home'?310:height+(e.key==='ArrowUp'?25:-25));}};
 new ResizeObserver(()=>dock.style.setProperty('--manager-limit',Math.floor(main.clientHeight*.73)+'px')).observe(main);
 const $=s=>box.querySelector(s),body=$('.pm-body'),foot=$('footer'),filter=$('input'),kind=$('select');
 let mode='table',ticket=0,key='',model=null,page=0;let sort='',descending=false;const errors=[];
 function record(message){const value=String(message?.message??message??'').trim().slice(0,3500),now=Date.now();if(!value)return;if(errors[0]?.text===value&&now-errors[0].time<1500)return;errors.unshift({time:now,text:value});errors.length=Math.min(errors.length,80);if(mode==='messages'&&!box.hidden)draw();}
 const node=(tag,text,cls)=>{const x=document.createElement(tag);x.textContent=text??'';if(cls)x.className=cls;return x;};
 const button=(text,fn)=>{let b=node('button',text);b.type='button';b.onclick=fn;return b;};
 const loc=(r)=>{host.locate(r);};
 const wirebar=node('div','','pm-wiring');wirebar.style.cssText='display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:3px 8px';body.before(wirebar);const wiring=managerWiring(host,wirebar,refresh);
 function keyNow(){let x=host.context();return x?[x.module,x.revision,x.scope].join('|'):'';}
 async function refresh(force=false){
  if(box.hidden)return;const ctx=host.context(),cur=keyNow();if(!ctx){close();return;}if(!force&&cur===key)return;
  wirebar.hidden=mode!=='table';wirebar.style.display=mode==='table'?'flex':'none';wiring.sync(cur+'|'+mode);const t=++ticket;key=cur;model=null;page=0;body.textContent='读取中…';foot.replaceChildren();
  $('.pm-meta').textContent='当前模块　'+ctx.module;$('.pm-filters').hidden=mode!=='table';
  box.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===mode?'true':'false'));
  if(mode==='messages'){model={};draw();return;}
  const enc=encodeURIComponent(ctx.module);
  try {const result=await host.api(mode==='table'?'/api/manager/connections?module='+enc:mode==='checks'?'/api/manager/checks?module='+enc:'/api/verilog?mode=rtl&parts=top&root='+enc);
   if(t!==ticket||keyNow()!==cur||box.hidden)return;model=result;draw();
  }catch(e){record(e);if(t===ticket)body.textContent='读取失败：'+e.message;}
 }
 const state=r=>!r.net?'悬空 · 未连接':r.kind==='port'&&r.direction==='input'&&!r.load_count?'未接到实例 · 无负载':r.constant?'接常量':!r.driver_count?'无驱动':!r.load_count?'无负载':'已连接';
 const needsAttention=r=>!['已连接','接常量'].includes(state(r));
 function draw(){
  if(!model)return;body.replaceChildren();foot.replaceChildren();
  if(mode==='messages'){if(!errors.length)body.textContent='本次打开后暂无报错。';for(const r of errors){const row=node('div','','pm-message');row.append(node('time',new Date(r.time).toLocaleTimeString()),node('span',r.text));body.append(row);}foot.append(node('span',errors.length+' 条'),button('清空',()=>{errors.length=0;draw();}));return;}
  if(mode==='wrapper'){body.append(node('pre',model.verilog??model.text??'无可用源码'));foot.textContent='仅预览当前模块；不修改工程。';return;}
  let rows=mode==='checks'?model.findings:model.rows;
  if(mode==='table'){const q=filter.value.trim().toLowerCase(),k=kind.value;rows=rows.filter(r=>(!k||(k==='empty'?needsAttention(r):r.kind===k))&&(!q||[r.cell,r.display,r.pin,r.net,r.type].some(v=>String(v??'').toLowerCase().includes(q))));}
  if(mode==='table'&&sort) rows=rows.map((r,i)=>[r,i]).sort((a,b)=>((a[0][sort]??'').localeCompare(b[0][sort]??'')*(descending?-1:1))||a[1]-b[1]).map(v=>v[0]);
  if(!rows.length){body.textContent=mode==='checks'?'本层未发现上述连接问题。':'没有匹配的对象。';return;}
  const per=50;page=Math.min(page,Math.ceil(rows.length/per)-1);
  if(mode==='table'){const heading=node('div','','pm-columns pm-columns-head');for(const [h,k] of [['对象',''],['类别','kind'],['方向','direction'],['位宽',''],['网络',''],['连接状态',''],['操作','']]){if(!k){heading.append(node('span',h));continue;}const b=button(h+(sort===k?(descending?' ↓':' ↑'):' ↕'),()=>{descending=sort===k?!descending:false;sort=k;page=0;draw();});b.setAttribute('aria-label','按'+h+'排序');heading.append(b);}body.append(heading);}
  for(const r of rows.slice(page*per,(page+1)*per)){
   const entry=node('div','','pm-row');
   const name=mode==='checks'?r.code:((r.display||r.cell)?(r.display||r.cell)+'.':'')+r.pin;
   const desc=mode==='checks'?r.message:((r.direction||'?')+'　'+(r.range?'['+r.range.join(':')+']':r.width+' bit')+'　→　'+(r.net||'未连接'));
   const hit=button('',()=>loc(r));hit.className='pm-hit';hit.append(node('strong',name),node('span',desc));
   if(mode==='table'){
     const status=state(r), endpoints=(r.drivers||[]).join(', ')+' → '+(r.loads||[]).join(', ');
     entry.classList.add('pm-columns');hit.replaceChildren(node('strong',name));hit.title=name;entry.append(hit);
     entry.append(node('span',r.kind==='port'?'本层端口':'实例引脚','pm-object-kind'));
     entry.append(node('span',({input:'输入',output:'输出',inout:'双向'})[r.direction]||'未知'),node('span',r.range?'['+r.range.join(':')+']':r.width+' 位'));
     const net=node('span',r.net||'—');net.title=r.net||'';entry.append(net);
     const badge=node('span',status,needsAttention(r)?'pm-attention':'');badge.title=status+' / 驱动 '+r.driver_count+' · 负载 '+r.load_count+' / '+endpoints;entry.append(badge);
     const actions=node('span');actions.style.cssText='display:flex;gap:2px;flex-wrap:wrap';wiring.add(actions,r);if(r.kind==='pin')actions.append(button('引出',()=>promote(r)));entry.append(actions);
   }else entry.append(hit);
   body.append(entry);
  }
  foot.append(button('‹',()=>{if(page){page--;draw();}}),node('span','第 '+(page+1)+' / '+Math.ceil(rows.length/per)+' 页 · '+rows.length+' 项'+(mode==='table'?' · '+rows.filter(needsAttention).length+' 项待检查':'')+(model.truncated?'（已截断）':'')),button('›',()=>{if((page+1)*per<rows.length){page++;draw();}}));
 }
 async function promote(r){
  const t=ticket,initial=keyNow(),scope=host.context();if(!scope)return;
  const args=new URLSearchParams({module:scope.module,cell:r.cell,pin:r.pin});
  try{let pre=await host.api('/api/manager-promote?'+args);if(t!==ticket||keyNow()!==initial)return;
   body.replaceChildren();foot.replaceChildren();body.append(node('h3','引出本层端口'),node('p',r.cell+'.'+r.pin+' · '+pre.direction+' · '+(pre.range?'['+pre.range.join(':')+']':pre.width+' bit')));
   if(pre.action==='existing'){body.append(node('p','该引脚已有本层端口：'+pre.name),button('定位端口',()=>{loc({kind:'port',pin:pre.name,net:pre.name});draw();}),button('返回',draw));return;}
   let name=node('input');name.value=pre.name;name.setAttribute('aria-label','新端口名');
   body.append(name,node('p','修改当前模块定义；使用它的所有实例共享接口，但不会给父模块自动接线。'));
   const err=node('p');let save=button('确认引出',async()=>{if(keyNow()!==initial||t!==ticket)return;save.disabled=true;try{if(!name.value.trim())throw Error('请输入端口名');if(!await host.ops([{op:'promote_pin',cell:r.cell,pin:r.pin,name:name.value.trim()}]))throw Error('未应用；请查看编辑器状态栏');await refresh(true);}catch(e){record(e);err.textContent=e.message;}finally{save.disabled=false;}});
   body.append(save,button('取消',draw),err);
  }catch(e){record(e);if(t===ticket){foot.textContent=e.message;}}
 }
 function close(){wiring.reset();togglePage(false);++ticket;key='';}
 function open(){togglePage(true);refresh(true);}
 bar.onclick=btn.onclick=()=>{if(!box.hidden)close();else open();};
 $('[data-close]').onclick=close;box.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{mode=b.dataset.view;refresh(true);});
 filter.oninput=kind.onchange=()=>{page=0;draw();};
 box.onkeydown=e=>{if(e.key==='Escape'){close();btn.focus();e.stopPropagation();}};
 return {scopeChanged:()=>refresh(),close,record};
}