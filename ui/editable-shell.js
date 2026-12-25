import { parsePortSnippet } from "/ui/port-parser.js";

export function mountShellUI({ops,context,notify}) {
 const create=document.getElementById('newEditableShell'), fill=document.getElementById('fillEditableShell');
 const placeholderByDir={input:'data_i',output:'data_o',inout:'io_pad'};
 function open(mode){
  const start=context();if(!start.editable)return notify('请先打开可编辑的工程层级');
  const d=document.createElement('dialog');
  d.className='shell-dialog'+(mode==='fill'?' shell-dialog-fill':'');
  d.innerHTML=mode==='create'
   ? `<form>
      <div class="shell-head">
        <div><h2>新建子模块实例</h2><p>先放置只有接口的空壳子模块，双击实例即可绘制内部电路。</p></div>
        <button type="button" class="icon-only shell-x" aria-label="关闭" title="关闭">×</button>
      </div>
      <div class="shell-meta-grid">
        <label>模块定义名<input name="def" required placeholder="filter_core" autocomplete="off" spellcheck="false"></label>
        <label>本层实例名<input name="inst" required placeholder="u_filter" autocomplete="off" spellcheck="false"></label>
      </div>
      <div class="shell-section-head">
        <span>端口定义</span>
        <button type="button" class="text-btn" data-add>＋ 添加端口</button>
      </div>
      <details class="port-paste-box">
        <summary>粘贴 Verilog 端口 / CSV 批量导入</summary>
        <textarea data-paste-text rows="3" spellcheck="false" placeholder="示例：input [31:0] data_i, output reg valid_o, input clk, rst_n  或  CSV: data_i, input, 8"></textarea>
        <div class="port-paste-bar">
          <small data-paste-msg></small>
          <button type="button" data-paste-apply>解析并填入</button>
        </div>
      </details>
      <div class="shell-table-wrap">
        <table class="shell-table">
          <thead><tr><th>方向</th><th>类型</th><th>信号名</th><th>位宽</th><th>自定义范围</th><th></th></tr></thead>
          <tbody data-pins></tbody>
        </table>
      </div>
      <small class="shell-note">output 可记录 reg 声明意图；由画布连线驱动的结构网表仍导出 wire。</small>
      <div class="buttons"><button type="button" data-close>取消</button><button type="submit" class="primary">创建并放置</button></div>
    </form>`
   : `<form>
      <div class="shell-head">
        <div><h2>用 RTL 填充当前空壳</h2><p>只替换当前空定义的内部；所有引用此定义的实例共享实现，父层接线保持不变。</p></div>
        <button type="button" class="icon-only shell-x" aria-label="关闭" title="关闭">×</button>
      </div>
      <label>选择 Verilog / SystemVerilog 源文件（模块名和端口需匹配）<input type="file" name="files" required multiple accept=".v,.sv"></label>
      <div class="buttons"><button type="button" data-close>取消</button><button type="submit" class="primary">检查并导入</button></div>
    </form>`;
  document.body.append(d);d.showModal();d.onclose=()=>d.remove();
  d.querySelector('[data-close]').onclick=()=>d.close();
  d.querySelector('.shell-x').onclick=()=>d.close();
  const f=d.querySelector('form'), body=f.querySelector('[data-pins]');
  if(body){
   function syncRemoveDisabled(){
    const only=body.rows.length<=1;
    for(const btn of body.querySelectorAll('[data-remove]'))btn.disabled=only;
   }
   function add(direction='input'){
    const row=body.insertRow();
    row.innerHTML=`<td><select aria-label="方向" data-direction><option>input</option><option>output</option><option>inout</option></select></td>`
     +`<td><select aria-label="类型" data-kind><option>wire</option><option>reg</option></select></td>`
     +`<td><input aria-label="信号名" data-pin required placeholder="${placeholderByDir[direction]||'data_i'}" autocomplete="off" spellcheck="false"></td>`
     +`<td><input aria-label="位宽" data-width type="number" min="1" max="4096" required value="1"></td>`
     +`<td><input aria-label="自定义范围" data-range placeholder="[7:0]" autocomplete="off" spellcheck="false"></td>`
     +`<td><button type="button" class="shell-remove" data-remove>删除</button></td>`;
    const dir=row.querySelector('[data-direction]'), kind=row.querySelector('[data-kind]'), pin=row.querySelector('[data-pin]'), range=row.querySelector('[data-range]'), width=row.querySelector('[data-width]');
    dir.value=direction;
    const sync=()=>{
     kind.options[1].disabled=dir.value!=='output';
     if(kind.options[1].disabled)kind.value='wire';
     pin.placeholder=placeholderByDir[dir.value]||'data_i';
    };
    dir.onchange=sync;sync();
    range.oninput=()=>{width.disabled=!!range.value.trim();};
    row.querySelector('[data-remove]').onclick=()=>{if(body.rows.length>1){row.remove();syncRemoveDisabled();}};
    syncRemoveDisabled();
    return row;
   }
   add('input');add('output');
   f.querySelector('[data-add]').onclick=()=>{if(body.rows.length<128)add().querySelector('[data-pin]').focus();};
   const pasteApply=f.querySelector('[data-paste-apply]');
   if(pasteApply){
    pasteApply.onclick=()=>{
     const text=f.querySelector('[data-paste-text]').value;
     const msgEl=f.querySelector('[data-paste-msg]');
     const {rows,errors}=parsePortSnippet(text,{maxRows:128});
     if(!rows.length||errors.length){msgEl.textContent=errors.join('；')||'未识别到有效端口';msgEl.className='err';return;}
     const allEmpty=Array.from(body.rows).every(r=>!r.querySelector('[data-pin]').value.trim());
     const existing=allEmpty?[]:Array.from(body.rows).map(r=>r.querySelector('[data-pin]').value.trim());
     if(rows.some(r=>existing.includes(r.name))||existing.length+rows.length>128){msgEl.textContent='存在重名或超出 128 个端口上限，请修改后重试';msgEl.className='err';return;}
     if(allEmpty)body.replaceChildren();
     for(const item of rows){
      if(body.rows.length>=128)break;
      const tr=add(item.direction);
      tr.querySelector('[data-pin]').value=item.name;
      tr.querySelector('[data-kind]').value=item.direction==='output'?item.kind:'wire';
      tr.querySelector('[data-width]').value=String(item.width||1);
      if(item.range&&item.range!=='['+(item.width-1)+':0]'){
       tr.querySelector('[data-range]').value=item.range;
       tr.querySelector('[data-width]').disabled=true;
      }
     }
     msgEl.className='';
     msgEl.textContent='已导入 '+rows.length+' 个端口'+(errors.length?'（'+errors.join('；')+'）':'');

    };
   }
  }
  function showErr(text){
   let msg=d.querySelector('output');
   if(!msg){msg=document.createElement('output');msg.className='err shell-output';msg.setAttribute('role','alert');f.querySelector('.buttons').before(msg);}
   msg.textContent=text;
  }
  f.onsubmit=async ev=>{ev.preventDefault();try{
   const now=context();if(now.rev!==start.rev||now.mod!==start.mod||!now.editable)throw Error('当前层或工程已变更，请重新打开');
   let op;
   if(mode==='create'){
    const seen=new Set();
    const ports=Array.from(body.rows).map((row,i)=>{
     const v=k=>row.querySelector('[data-'+k+']').value.trim(), name=v('pin'), width=Number(v('width')), range=v('range');
     if(!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(name))throw Error('第 '+(i+1)+' 行：信号名无效');
     if(seen.has(name))throw Error('端口名称重复：'+name);seen.add(name);
     if(range&&!/^\[\s*-?\d+\s*:\s*-?\d+\s*\]$/.test(range))throw Error('自定义范围格式示例：[0:7]');
     return {name,direction:v('direction'),kind:v('kind'),range:range||(width>1?'['+(width-1)+':0]':'')};
    });
    op={op:'create_shell',name:f.elements.def.value.trim(),instance:f.elements.inst.value.trim(),ports,center:now.center};
   }else{
    const files=Array.from(f.elements.files.files);
    op={op:'fill_shell',files:files.map(x=>x.name),sources:await Promise.all(files.map(x=>x.text()))};
   }
   if(await ops([op]))d.close();else showErr('未保存。请查看底部诊断；原工程未修改。');
  }catch(err){showErr(err.message);}};
 }
 create.onclick=()=>open('create');fill.onclick=()=>open('fill');
}
