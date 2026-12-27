/* Wrapper construction uses the same revisioned operations as the schematic. */
const el=(tag,text='',cls='')=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;};
const button=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b;};
const input=(name,placeholder='')=>{const i=el('input');i.setAttribute('aria-label',name);i.placeholder=placeholder;return i;};
const identity=r=>JSON.stringify([r.kind,r.cell||'',r.pin||r.net||'']);
const describe=r=>r.kind==='pin'?r.cell+'.'+r.pin:r.net;
const stamp=c=>c?JSON.stringify([c.module,c.revision,c.scope]):'';
const rangeText=r=>r.range?.length===2?'['+r.range.join(':')+']':r.width+' 位';
export function createWrapperTools(host){
 let dialog=null;
 function open(title,ctx){
  if(dialog?.open)dialog.close();
  const d=el('dialog','','wrapper-dialog'),head=el('h2',title),body=el('div','','wrapper-body'),err=el('p','','err'),actions=el('div','','buttons');
  const cancel=button('取消',()=>d.close());actions.append(cancel);
  err.setAttribute('role','alert');d.append(head,body,err,actions);document.body.append(d);
  d.addEventListener('keydown',e=>e.stopPropagation());
  d.addEventListener('close',()=>{d.remove();if(dialog===d)dialog=null;},{once:true});
  dialog=d;d.showModal();
  const current=()=>d.open&&stamp(ctx)===stamp(host.context());
  const check=()=>{if(!current())throw Error('工程或层级已改变，请重新打开此窗口。');};
  return {d,body,err,actions,cancel,current,check};
 }
 const context=()=>host.context();
 async function create(){
  const ctx=context();if(!ctx)return;
  const w=open('创建 Wrapper',ctx);
  w.body.append(el('p','从本工程已有模块定义选择实例。新建独立模块，不改原顶层、不自动连接；完成后可在画布或 Manager 手动连接。'));
  try{
   const data=await host.api('/api/meta');w.check();if(data.revision!==ctx.revision)throw Error('工程已更新，请重新打开。');
   const name=input('Wrapper 模块名','例如 chip_wrapper'),nameLabel=el('label','新模块名称');nameLabel.append(name);w.body.append(nameLabel);
   const modules=[...data.modules].sort((a,b)=>a.localeCompare(b));const rows=el('div','','wrapper-scroll'),search=input('筛选可例化模块','筛选模块名…');w.body.append(search,rows);
   const chosen=new Map(),controls=[];
   function suggest(type){return 'u_'+type.replace(/[^A-Za-z0-9_$]/g,'_');}
   for(const type of modules){
    const row=el('div','','wrapper-module-row'),label=el('label'),check=el('input');check.type='checkbox';check.setAttribute('aria-label','选择模块 '+type);
    label.append(check,document.createTextNode(type));const alias=input('实例名 '+type);alias.value=suggest(type);alias.disabled=true;
    check.onchange=()=>{alias.disabled=!check.checked;if(check.checked)chosen.set(type,alias);else chosen.delete(type);};
    row.append(label,alias);rows.append(row);controls.push({type,row});
   }
   search.oninput=()=>{for(const {type,row} of controls)row.hidden=!type.toLowerCase().includes(search.value.toLowerCase());};
   const copies=el('div','','wrapper-scroll wrapper-copies');copies.hidden=true;
   const repeatHead=el('div','','wrapper-repeat-bar'),extra=[];
   const syncCopies=()=>{copies.hidden=extra.length===0;};
   const repeat=button('＋ 添加重复实例',()=>{
    const row=el('div','','wrapper-module-row');const select=el('select');select.setAttribute('aria-label','重复实例模块');
    for(const type of modules){const opt=el('option',type);opt.value=type;select.append(opt);}
    const alias=input('重复实例名');const setDefault=()=>alias.value=suggest(select.value)+'_'+(extra.length+2);setDefault();select.onchange=setDefault;
    const item={select,alias,row};extra.push(item);row.append(select,alias,button('×',()=>{extra.splice(extra.indexOf(item),1);row.remove();syncCopies();}));copies.append(row);syncCopies();
   });
   repeatHead.append(el('span','同一个模块可添加多个实例：'),repeat);
   w.body.append(repeatHead,copies);
   const submit=button('创建并打开',async()=>{submit.disabled=true;try{
    w.check();const n=name.value.trim(),instances=[...chosen].map(([type,i])=>({type,name:i.value.trim()})).concat(extra.map(({select,alias})=>({type:select.value,name:alias.value.trim()})));
    if(!n||!instances.length||instances.some(i=>!i.name))throw Error('填写模块名称，并至少选择一个有实例名的模块。');
    if(!await host.create(n,instances))throw Error('创建失败，请查看报错信息。');
    if(w.d.open)w.d.close();
    await host.enter(n);
   }catch(e){w.err.textContent=e.message;}finally{submit.disabled=false;}});
   submit.className='primary';w.actions.append(submit);name.focus();
  }catch(e){w.err.textContent=e.message;}
 }
 async function ports(preselected=[]){
  const ctx=context();if(!ctx)return;
  const w=open('引出为 Wrapper 端口',ctx);
  w.body.append(el('p','可选择悬空或已连接的实例引脚、命名网络。方向根据整根线网的驱动与负载建议；不会拆掉原有连接。可为每项指定名称和位段，留空则用完整信号与建议名称。'));
  try{
   const data=await host.api('/api/wrapper/ports?module='+encodeURIComponent(ctx.module));w.check();if(data.revision!==ctx.revision)throw Error('工程已更新，请重新打开。');
   const filters=el('div','','wrapper-filters'),search=input('筛选引脚或网络','搜索实例、引脚或网络…'),mode=el('select');
   for(const [value,label] of [['all','全部引脚、网络'],['floating','悬空引脚'],['connected','已接引脚'],['net','命名网络']]){const o=el('option',label);o.value=value;mode.append(o);}
   mode.setAttribute('aria-label','引出对象类型');filters.append(search,mode);w.body.append(filters);
   const rows=el('div','','wrapper-scroll wrapper-port-list'),pick=new Map(),items=[...(data.pins||[]),...(data.nets||[])],chosen=new Set(preselected.map(identity));
   const heading=el('div','','wrapper-port-row wrapper-head');for(const h of ['选择','对象','位段（可选）','端口名（可选）'])heading.append(el('span',h));w.body.append(heading,rows);
   let invalidated=()=>{};
   for(const r of items){
    const row=el('div','','wrapper-port-row'),c=el('input');c.type='checkbox';c.setAttribute('aria-label','引出 '+describe(r));
    c.checked=chosen.has(identity(r));const bits=input('位段 '+describe(r),r.range?.length===2?r.range.join(':'):'全部'),name=input('端口名 '+describe(r),'建议名称');
    bits.title='输入单个位编号或 msb:lsb，按声明方向填写';bits.disabled=!c.checked||r.width<=1;name.disabled=!c.checked;
    const label=el('span',describe(r)+' · '+rangeText(r)+(r.kind==='pin'?(r.partial?' · 部分悬空 ('+r.open_count+' 位)':r.connected?' · 已接':' · 悬空'):' · 网络'),'wrapper-object');
    if(r.warning)label.append(el('small',' · '+r.warning,'wrapper-warning'));
    row.append(c,label,bits,name);rows.append(row);const item={r,c,bits,name,row};pick.set(identity(r),item);
    c.onchange=()=>{bits.disabled=!c.checked||r.width<=1;name.disabled=!c.checked;invalidated();};
    bits.oninput=name.oninput=()=>invalidated();
   }
   function filter(){let q=search.value.toLowerCase();for(const {r,row} of pick.values())row.hidden=!describe(r).toLowerCase().includes(q)||!(mode.value==='all'||mode.value==='net'&&r.kind==='net'||mode.value==='floating'&&r.kind==='pin'&&(!r.connected||r.partial)||mode.value==='connected'&&r.kind==='pin'&&r.connected);}
   search.oninput=mode.onchange=filter;
   const quick=button('选择完全悬空引脚',()=>{for(const i of pick.values()){if(i.r.kind==='pin'&&!i.r.connected&&!i.r.warning){i.c.checked=true;i.c.onchange();}}});
   const clear=button('清空选择',()=>{for(const i of pick.values()){i.c.checked=false;i.c.onchange();}});filters.append(quick,clear);
   const plan=el('div','','wrapper-plan');plan.hidden=true;w.body.append(plan);
   let proposal=null,request=0;
   const apply=button('确认引出',async()=>{apply.disabled=true;try{w.check();if(!proposal)throw Error('请先预览。');if(!await host.ops([{op:'wrapper_promote',items:proposal}]))throw Error('未应用更改，请查看报错信息。');if(w.d.open)w.d.close();host.refresh?.();}catch(e){w.err.textContent=e.message;}finally{apply.disabled=!proposal;}});
   apply.className='primary';apply.disabled=true;
   invalidated=()=>{proposal=null;request++;apply.disabled=true;plan.replaceChildren();plan.hidden=true;w.err.textContent='';};
   function selected(){return [...pick.values()].filter(i=>i.c.checked).map(({r,bits,name})=>{
    const i=r.kind==='pin'?{kind:'pin',cell:r.cell,pin:r.pin}:{kind:'net',net:r.net};
    if(name.value.trim())i.name=name.value.trim();
    const t=bits.value.trim();if(t){const m=/^(-?\d+)(?:\s*:\s*(-?\d+))?$/.exec(t);if(!m)throw Error(describe(r)+' 位段应为单个位号或 msb:lsb');i.selection=[Number(m[1]),Number(m[2]??m[1])];}
    return i;
   });}
   const preview=button('预览引出',async()=>{invalidated();const ticket=request;preview.disabled=true;try{w.check();const values=selected();if(!values.length)throw Error('请选择要引出的信号。');
    const result=await host.api('/api/wrapper/preview',{module:ctx.module,revision:ctx.revision,items:values});if(!w.current()||ticket!==request)return;
    plan.hidden=false;
    plan.append(el('h3','端口预览 · '+result.ports.length+' 项'));
    const list=el('div','','wrapper-plan-list');
    for(const p of result.ports)list.append(el('p',p.name+' · '+p.direction+' · '+rangeText(p)+(p.action==='existing'?' · 已有端口':' · 新端口'),'wrapper-plan-item'));
    plan.append(list);
    proposal=values;apply.disabled=false;
   }catch(e){if(ticket===request)w.err.textContent=e.message;}finally{preview.disabled=false;}});
   w.actions.append(preview,apply);
  }catch(e){w.err.textContent=e.message;}
 }
 return {create,ports};
}
