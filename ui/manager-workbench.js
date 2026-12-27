import {tickCounter} from './micro-interactions.js';
// Local view controls; only host.ops mutates the revisioned project. No parallel netlist.
const el=(tag,text='',cls='')=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;};
const btn=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b;};
const ref=r=>({kind:r.kind,cell:r.cell||'',pin:r.pin});
const id=r=>JSON.stringify([r.kind,r.cell||'',r.pin]);
const label=r=>r.cell?r.cell+'.'+r.pin:r.pin;
const path=(ctx)=>ctx?[ctx.module,ctx.scope,ctx.revision].join('|'):'';
export function managerWorkbench(host, box, body, refresh, record, toolsHost){
 const tools=el('div','','pm-batch-tools'), lists=el('div');(toolsHost||box).insertBefore(tools,toolsHost?null:body);box.append(lists);
 const selected=new Map(),head=el('span'),prefix=el('input'),datalists=new Map();
 prefix.placeholder='端口前缀（可选）';prefix.setAttribute('aria-label','批量端口名前缀');
 let info=null,stamp='',mode='',busy=false,dialog=null,netPage=0;
 function warn(msg){record(msg);tools.querySelector('[role=status]').textContent=msg;}
 const out=el('span','','pm-batch-status');out.setAttribute('role','status');
 const promote=btn('批量引出为端口',bulkPromote),match=btn('按同名自动互联',auto);
 promote.title='快捷引出：将下方勾选的未连接引脚按统一前缀直接引出为模块端口';
 match.title='扫描当前层同名同宽且驱动明确的候选端点，预览确认后再连接';
 tools.append(head,prefix,promote,match,out);
 let lastSelCount=0;
 function update(){box.toggleAttribute('data-pm-pending',busy);head.textContent='已选 '+selected.size;if(selected.size!==lastSelCount){lastSelCount=selected.size;tickCounter(head);}promote.disabled=!selected.size||busy;match.disabled=!info||busy;}
 function sync(ctx,m){
  const s=path(ctx);
  if(s!==stamp||mode!==m){close();selected.clear();info=null;delete box.dataset.pmRevision;netPage=0;out.textContent='';datalists.clear();lists.replaceChildren();}
  stamp=s;mode=m;tools.hidden=m!=='table';update();
 }
 function load(data){info=data;if(data)box.dataset.pmRevision=String(data.revision);update();}
 function close(){if(dialog?.open)dialog.close();dialog=null;}
 function show(title,closeLabel='取消'){close();const d=el('dialog','','pm-batch-dialog'),h=el('h2',title),x=btn('×',()=>d.close()),area=el('div','','pm-dialog-body'),err=el('output','','err'),actions=el('div','','buttons pm-dialog-actions');x.className='icon-only shell-x';x.setAttribute('aria-label','关闭');x.title='关闭';h.append(x);d.append(h,area,err,actions);const cancel=btn(closeLabel,()=>d.close());actions.append(cancel);err.setAttribute('role','alert');box.append(d);d.addEventListener('close',()=>{d.remove();if(dialog===d)dialog=null;},{once:true});d.addEventListener('keydown',e=>e.stopPropagation());dialog=d;d.showModal();return {d,area,actions,err,cancel};}
 async function commit(ops,s,err){
  if(!ops.length||busy)return false;
  if(s!==path(host.context())){(err?x=>err.textContent=x:warn)('工程已切换或已变更，请重新选择。');return false;}
  busy=true;body.inert=true;update();
  try{
   if(await host.ops(ops)){close();await refresh(true);return true;}
   throw Error('未应用更改，请查看报错信息。');
  }catch(e){const msg=e.message||String(e);if(err&&err.isConnected)err.textContent=msg;else warn(msg);return false;}
  finally{busy=false;body.inert=false;update();}
 }
 function checkbox(r){const c=el('input');c.type='checkbox';c.checked=selected.has(id(r));c.setAttribute('aria-label','选择 '+label(r));c.onchange=()=>{if(c.checked)selected.set(id(r),ref(r));else selected.delete(id(r));update();};return c;}
 function checkPage(rows,redraw){const c=el('input');c.type='checkbox';c.checked=!!rows.length&&rows.every(r=>selected.has(id(r)));c.indeterminate=!c.checked&&rows.some(r=>selected.has(id(r)));c.setAttribute('aria-label','选择本页端点');c.onchange=()=>{for(const r of rows){if(c.checked) selected.set(id(r),ref(r));else selected.delete(id(r));}update();redraw();};return c;}
 function choices(w){
  if(datalists.has(w))return datalists.get(w);
  const list=el('datalist');list.id='pm-net-options-'+w;for(const n of info?.nets||[]){if(n.width===w&&n.assignable!==false){const o=el('option');o.value=n.name;list.append(o);}}
  lists.append(list);datalists.set(w,list.id);return list.id;
 }
 function netEditor(r){
  const wrap=el('span','','pm-net-editor');const input=el('input');input.autocomplete='off';input.spellcheck=false;const initial=r.kind==='port'&&Object.hasOwn(info?.portNets||{},r.pin)?info.portNets[r.pin]:(r.net||'');input.value=initial;input.placeholder='选择或输入网络';input.setAttribute('aria-label','网络 '+label(r));input.title='选择已有网络或输入新名，回车连接；清空回车断开';input.setAttribute('list',choices(r.width));const s=stamp;
  if(!r.width||!['input','output'].includes(r.direction)){input.disabled=true;input.title='位宽或方向未确定，双向端点须显式处理。';}
  input.onkeydown=async e=>{if(e.isComposing)return;if(e.key==='Escape'){e.stopPropagation();input.value=initial;input.blur();}if(e.key==='Enter'){e.preventDefault();e.stopPropagation();const net=input.value.trim();if(net!==initial)await commit([{op:'manager_set_net',...ref(r),net}],s);}};
  wrap.append(input);
  if(initial&&!input.disabled){
   const clr=btn('×',()=>commit([{op:'manager_set_net',...ref(r),net:''}],s));
   clr.className='pm-net-clear';clr.title='断开 '+label(r);clr.setAttribute('aria-label','断开 '+label(r));
   wrap.append(clr);
  }
  wrap.append(el('span',r.net||'—','pm-net-a11y'));return wrap;
 }
 async function bulkPromote(){
  if(!selected.size)return;const chosen=[...selected.values()];if(chosen.some(r=>r.kind!=='pin')){warn('批量引出只适用于实例引脚，请取消已选的本层端口。');return;}
  if(chosen.length>250){warn('每次最多引出 250 个引脚。');return;}
  const base=prefix.value.trim(),ops=chosen.map(r=>({op:'promote_pin',cell:r.cell,pin:r.pin,...(base?{name:base+(r.cell+'_'+r.pin).replace(/[^A-Za-z0-9_$]/g,'_')}:{})}));
  await commit(ops,stamp);
 }
 function auto(){
  const s=stamp,checked=new Set(selected.keys()),pairs=[];
  for(const m of info?.matches||[]){for(const target of m.targets){if(!checked.size||checked.has(id(target))||checked.has(id(m.source)))pairs.push({name:m.name,width:m.width,source:m.source,target});}}
  const {d,area,actions,err}=show('预览按同名自动互联',pairs.length?'取消':'关闭');
  area.append(el('p',(checked.size?'按已选端点筛选。':'扫描本层全部端点。')+'仅列出可确定唯一驱动且位宽一致的连接，不猜测名称。'));
  if(!pairs.length){area.append(el('p','没有可安全连接的同名端点。','pm-dialog-empty'));return;}
  const boxes=[];for(const p of pairs){const row=el('label'),c=el('input');c.type='checkbox';c.checked=true;row.append(c,document.createTextNode(label(p.source)+' → '+label(p.target)+' · '+p.width+' 位'));area.append(row);boxes.push([c,p]);}
  const confirm=btn('确认连接',async()=>{const ops=boxes.filter(([c])=>c.checked).map(([,p])=>({op:'manager_match',source:ref(p.source),target:ref(p.target)}));if(!ops.length||ops.length>250){err.textContent='请选择 1–250 对连接。';return;}await commit(ops,s,err);});
  confirm.className='primary';
  actions.append(confirm);
 }
 function fixes(r,container){
  if(r.code!=='UNCONNECTED_INPUT'||!r.cell||!r.pin)return;const target={kind:'pin',cell:r.cell,pin:r.pin},w=r.width||info?.widths?.[id(target)],s=stamp;
  const strip=el('span','','pm-fixes');container.append(strip);
  for(const bit of ['0','1'])strip.append(btn('接 '+bit,()=>commit([{op:'manager_set_net',...target,tie:bit,only_if_floating:true}],s)));
  strip.append(btn('引出端口',()=>commit([{op:'promote_pin',cell:r.cell,pin:r.pin}],s)));
  const exact=info?.nets?.find(n=>n.name===r.pin&&(!w||n.width===w)&&n.safe_driver===true);
  if(exact)strip.append(btn('接同名网',()=>commit([{op:'manager_set_net',...target,net:exact.name,only_if_floating:true,require_driver:true}],s)));
 }
 function networks(container,foot,q=''){
  const data=(info?.nets||[]).filter(n=>n.name.toLowerCase().includes(q.trim().toLowerCase()));const total=Math.ceil(data.length/50);netPage=Math.min(netPage,Math.max(0,total-1));
  if(!data.length){container.append(el('p','没有匹配的网络。','pm-empty'));return;}
  function endpoints(parent,arr,n){
   if(!arr.length){parent.append(el('span','无','pm-net-none'));return;}
   let offset=0;const appendNext=()=>{for(const e of arr.slice(offset,offset+80)){const b=btn(label(e)+(e.partial?'（部分位）':''),()=>host.locate({...e,net:n.name}));b.title='定位 '+label(e);parent.append(b);}
    offset+=80;if(offset<arr.length){const more=btn('再显示 '+Math.min(80,arr.length-offset)+' 项',()=>{more.remove();appendNext();});parent.append(more);}
   };appendNext();
  }
  for(const n of data.slice(netPage*50,netPage*50+50)){const row=el('details','','pm-net-group');const sum=el('summary',n.name+' · '+n.width+' 位 · '+n.drivers.length+' 个驱动 → '+n.loads.length+' 个负载');row.append(sum);row.ontoggle=()=>{if(!row.open||row.childNodes.length>1)return;if(n.named&&host.wrapperTools){const b=btn('引出此网为 Wrapper 端口',()=>host.wrapperTools.ports([{kind:'net',net:n.name}]));row.append(b);}for(const [title,arr] of [['驱动 Driver',n.drivers],['负载 Loads',n.loads]]){const group=el('div','','pm-net-endpoints');group.append(el('strong',title));endpoints(group,arr,n);row.append(group);}};container.append(row);}
  const rerender=()=>{container.replaceChildren();foot.replaceChildren();networks(container,foot,q);};const prev=btn('‹',()=>{netPage--;rerender();}),next=btn('›',()=>{netPage++;rerender();});prev.disabled=!netPage;next.disabled=netPage+1>=total;foot.append(el('span','共 '+data.length+' 条网络 · 第 '+(netPage+1)+' / '+total+' 页'),prev,next);
 }
 return {sync,load,checkbox,checkPage,netEditor,fixes,networks,close,selectedPins:()=>[...selected.values()].filter(r=>r.kind==="pin")};
}
