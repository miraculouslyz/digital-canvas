// Manager uses editor's versioned/undoable ops, never its own electrical graph.
export function managerWiring(host,bar,refresh){
 let src=null,dst=null,key='',busy=false,msg='',gen=0;
 const display=r=>r?((r.cell?r.cell+'.':'')+r.pin):'未选';
 const ref=r=>({kind:r.kind,cell:r.cell||'',pin:r.pin});
 const button=(label,fn)=>{let b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;return b;};
 function reset(){src=dst=null;msg='';gen++;busy=false;paint();}
 function sync(k){if(k!==key){key=k;reset();}}
 function paint(){
  bar.replaceChildren();
  bar.dataset.active=String(Boolean(src||dst||msg));
  let text=document.createElement('span');text.textContent='表格连线 · 源：'+display(src)+' → 目标：'+display(dst);
  let go=button('连接',run);go.dataset.pmConnect='';go.disabled=!(src&&dst)||busy;
  let clear=button('取消',reset);clear.disabled=!(src||dst||msg)||busy;
  bar.append(text,go,clear);
  if(msg){let note=document.createElement('strong');note.textContent=msg;note.setAttribute('role','status');bar.append(note);}
 }
 async function run(){
   if(!src||!dst||busy)return;
   if(src.width!==dst.width||!src.width){msg='位宽不一致或未知，未连接';paint();return;}
   if(src.net&&dst.net){msg=src.net===dst.net?'两个端点已经在同一网络':'目标已接其他网络，请先断开';paint();return;}
   const target=dst,ctx=host.context();if(!ctx)return;const version=gen;
   busy=true;paint();
   try{
     const ok=await host.ops([{op:'manager_connect',source:ref(src),target:ref(dst)}]);
     if(!host.context()||host.context().scope!==ctx.scope||host.context().module!==ctx.module)return;
     if(ok){src=dst=null;msg='已连接 '+display(target);await refresh(true);if(host.context()?.scope===ctx.scope)host.locate(target);}
     else if(version===gen)msg='未连接，请查看底部错误信息';
   }finally{busy=false;paint();}
 }
 function add(group,r){const drive=r.kind==='port'?r.direction==='input':r.direction==='output';if(!['input','output'].includes(r.direction))return;
   const b=button(drive?'选源':'选目标',()=>{if(busy)return;if(drive)src=r;else dst=r;msg='';paint();});
   b.dataset.pmPick=drive?'source':'target';b.title=(drive?'选择驱动端 ':'选择负载端 ')+display(r);group.append(b);
 }
 paint();return {sync,reset,add};
}
