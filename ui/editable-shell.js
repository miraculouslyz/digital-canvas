export function mountShellUI({ops,context,notify}) {
 const create=document.getElementById('newEditableShell'), fill=document.getElementById('fillEditableShell');
 function open(mode){
  const start=context();if(!start.editable)return notify('请先打开可编辑的工程层级');
  const d=document.createElement('dialog');d.style.cssText='width:min(48rem,92vw);max-width:92vw;background:var(--panel,#263144);color:inherit;padding:1.2rem;border:1px solid #8791a0;border-radius:8px';
  d.innerHTML=mode==='create'?`<form><h3>新建子模块实例</h3><p>先放置只有接口的子模块，双击实例后可画内部电路。</p><label>模块定义名 <input name="def" required placeholder="filter_core"></label><br><label>本层实例名 <input name="inst" required placeholder="u_filter"></label><p>端口定义</p><table style="width:100%"><thead><tr><th>方向</th><th>类型</th><th>信号名</th><th>位宽</th><th>自定义范围</th><th></th></tr></thead><tbody data-pins></tbody></table><p><button type="button" data-add>＋ 添加端口</button></p><small>output 可记录 reg 声明意图；由画布连线驱动的结构网表仍导出 wire。</small><div><button type="submit">创建并放置</button> <button type="button" data-close>取消</button></div></form>`:`<form><h3>用 RTL 填充当前空壳</h3><p>只替换当前空定义的内部。所有引用这个定义的实例共享实现；父层实例与接线不变。模块名和端口必须匹配。</p><input type="file" name="files" required multiple accept=".v,.sv"><div><button type="submit">检查并导入</button> <button type="button" data-close>取消</button></div></form>`;
  document.body.append(d);d.showModal();d.onclose=()=>d.remove();d.querySelector('[data-close]').onclick=()=>d.close();
  const f=d.querySelector('form'), body=f.querySelector('[data-pins]');
  if(body){
   function add(direction='input'){
    const row=body.insertRow();row.innerHTML=`<td><select aria-label="方向" data-direction><option>input</option><option>output</option><option>inout</option></select></td><td><select aria-label="类型" data-kind><option>wire</option><option>reg</option></select></td><td><input aria-label="信号名" data-pin required placeholder="data_i" style="width:100%"></td><td><input aria-label="位宽" data-width type="number" min="1" max="4096" required value="1" style="width:5em"></td><td><input aria-label="自定义范围" data-range placeholder="[0:7]" style="width:6em"></td><td><button type="button" data-remove>删除</button></td>`;
    const dir=row.querySelector('[data-direction]'), kind=row.querySelector('[data-kind]'), range=row.querySelector('[data-range]'), width=row.querySelector('[data-width]');
    dir.value=direction;const sync=()=>{kind.options[1].disabled=dir.value!=='output';if(kind.options[1].disabled)kind.value='wire';};
    dir.onchange=sync;sync();range.oninput=()=>{width.disabled=!!range.value.trim();};row.querySelector('[data-remove]').onclick=()=>{if(body.rows.length>1)row.remove();};return row;
   }
   add();add('output');f.querySelector('[data-add]').onclick=()=>{if(body.rows.length<128)add().querySelector('[data-pin]').focus();};
  }
  f.onsubmit=async ev=>{ev.preventDefault();try{
   const now=context();if(now.rev!==start.rev||now.mod!==start.mod||!now.editable)throw Error('当前层或工程已变更，请重新打开');
   let op;if(mode==='create'){const seen=new Set();const ports=Array.from(body.rows).map((row,i)=>{
    const v=k=>row.querySelector('[data-'+k+']').value.trim(), name=v('pin'), width=Number(v('width')), range=v('range');
    if(!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(name))throw Error('第 '+(i+1)+' 行：信号名无效');
    if(seen.has(name))throw Error('端口名称重复：'+name);seen.add(name);
    if(range&&!/^\[\s*-?\d+\s*:\s*-?\d+\s*\]$/.test(range))throw Error('自定义范围格式示例：[0:7]');
    return {name,direction:v('direction'),kind:v('kind'),range:range||(width>1?'['+(width-1)+':0]':'')};
   });
   op={op:'create_shell',name:f.elements.def.value.trim(),instance:f.elements.inst.value.trim(),ports,center:now.center};
   }else{const files=Array.from(f.elements.files.files);op={op:'fill_shell',files:files.map(x=>x.name),sources:await Promise.all(files.map(x=>x.text()))};}
   if(await ops([op]))d.close();else{let msg=d.querySelector('output');if(!msg){msg=document.createElement('output');f.append(msg)}msg.textContent='未保存。请查看底部诊断；原工程未修改。'}
  }catch(err){let msg=d.querySelector('output');if(!msg){msg=document.createElement('output');f.append(msg)}msg.textContent=err.message;}};
 }
 create.onclick=()=>open('create');fill.onclick=()=>open('fill');
}
