export async function openCellReplacement(cell, host) {
  if (document.querySelector("dialog[open]")) return;
  try {
    const key=host.context(), snapshot=await host.options(cell.name);
    if (host.context()!==key || document.querySelector("dialog[open]")) return;
    const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!=null)n.textContent=value;if(cls)n.className=cls;return n;};
    const dialog=el("dialog",null,"replace-cell-dialog"), form=el("form"), target=el("select"), mapPanel=el("section",null,"replace-pin-panel");
    dialog.id="replace-cell-dialog";
    target.setAttribute("aria-label","目标库单元");
    const addOption=(select,value,label)=>{
      const option=el("option",label);option.value=value;select.append(option);
    };
    addOption(target,"","选择目标单元");
    const groups=new Map();
    for(const t of snapshot.targets){
      const count=t.pin_count ?? t.pins.length;
      if(!groups.has(count)){
        const group=el("optgroup");group.label=count+" 个引脚";
        target.append(group);groups.set(count,group);
      }
      addOption(groups.get(count),t.type,t.type+" · "+t.group);
    }
    const head=el("div",null,"replace-head");
    const title=el("h2","替换标准单元");
    const closeX=el("button","×","icon-only shell-x");closeX.type="button";closeX.setAttribute("aria-label","关闭");closeX.title="关闭";closeX.onclick=()=>dialog.close();
    title.append(closeX);
    const meta=el("p",snapshot.instance+" · "+snapshot.type,"replace-meta");
    head.append(title,meta);
    const notice=el("p","只检查引脚方向和位宽，不判断功能等价。请核对时钟沿、复位极性、使能及功能。","replace-notice");
    const targetWrap=el("label","目标库单元","replace-target-label");targetWrap.append(target);
    const scope=el("select");scope.id="replacementScope";
    scope.setAttribute("aria-label","替换范围");
    const counts={single:1,module:snapshot.scope_count??1,project:snapshot.project_count??1};
    addOption(scope,"single","仅当前实例（1 个）");
    addOption(scope,"module","本层所有同类型（"+counts.module+" 个）");
    addOption(scope,"project","整个工程同类型（"+counts.project+" 个，"+(snapshot.project_modules??1)+" 个定义）");
    scope.value=host.initialScope??"single";
    const scopeWrap=el("label","替换范围","replace-target-label");scopeWrap.append(scope);
    const keep=el("input");keep.type="checkbox";keep.id="preserveReplacementSymbol";keep.checked=true;
    const keepLabel=el("label",null,"replace-confirm");keepLabel.append(keep,el("span","优先保留原符号（同引脚数时映射原图形到新引脚；否则使用目标符号）"));
    const rangeHint=el("p",null,"replace-meta");
    const alert=el("p",null,"replace-alert");alert.setAttribute("role","status");
    const approve=el("input");approve.type="checkbox";approve.id="replace-cell-confirm-equivalence";
    const confirmLabel=el("label",null,"replace-confirm");confirmLabel.hidden=true;
    confirmLabel.append(approve,el("span","我已核对引脚映射和功能等价。"));
    const apply=el("button","确认替换","primary");apply.type="submit";apply.disabled=true;
    const cancel=el("button","取消");cancel.type="button";cancel.onclick=()=>dialog.close();
    const actions=el("div",null,"buttons");actions.append(cancel,apply);
    form.append(head,notice,scopeWrap,rangeHint,targetWrap,mapPanel,keepLabel,confirmLabel,alert,actions);
    if(!snapshot.targets.length)alert.textContent="没有可映射的库单元。请检查引脚方向和位宽。";
    let rows=[], autoMatchedCount=0;
    const validate=()=>{
      const found=rows.map(v=>v.select.value), complete=rows.length>0&&found.every(Boolean);
      const duplicate=new Set(found.filter(Boolean)).size!==found.filter(Boolean).length;
      const to=snapshot.targets.find(t=>t.type===target.value);
      const extras=complete&&to ? to.pins.filter(p=>!found.includes(p.name)).map(p=>p.name) : [];
      if(snapshot.targets.length){
        alert.textContent=duplicate?"同一个目标引脚不能重复使用。"
          :extras.length?"以下额外输出保持未连接："+extras.join("、")
          :(autoMatchedCount>0&&!approve.checked)?"已按同名引脚自动预匹配 "+autoMatchedCount+" 项，请核对后勾选确认。":"";
      }
      const count=counts[scope.value];
      rangeHint.textContent="将替换 "+count+" 个 "+snapshot.type+" 实例；"+(scope.value==="project"?"按模块定义计数，库定义不改动。":"一次提交，可整批撤销。");
      apply.textContent=count===1?"确认替换":"确认替换 "+count+" 个";
      apply.disabled=!approve.checked||!complete||duplicate||!count;
    };
    target.onchange=()=>{
      rows=[];autoMatchedCount=0;mapPanel.replaceChildren();approve.checked=false;
      const to=snapshot.targets.find(t=>t.type===target.value);
      confirmLabel.hidden=!to;
      if(to){
        mapPanel.append(el("h3","引脚映射"));
        const claimed=new Set();
        for(const p of snapshot.pins){
          const row=el("label",null,"replace-pin-row"), select=el("select");
          select.setAttribute("aria-label",p.name+" 的目标引脚");
          addOption(select,"","请选择");
          const candidates=to.pins.filter(q=>q.direction===p.direction&&q.width===p.width);
          for(const q of candidates)addOption(select,q.name,q.name);
          const exact=candidates.find(q=>q.name===p.name&&!claimed.has(q.name));
          if(exact){select.value=exact.name;claimed.add(exact.name);autoMatchedCount++;}
          select.onchange=()=>{autoMatchedCount=0;approve.checked=false;validate();};
          const srcInfo=el("span",null,"replace-src-pin");
          srcInfo.append(el("strong",p.name),el("small",p.direction+" · "+p.width+" bit"));
          row.append(srcInfo,el("span","→","replace-arrow"),select);
          mapPanel.append(row);rows.push({pin:p.name,select});
        }
      }
      validate();
    };
    scope.onchange=()=>{approve.checked=false;validate();};
    keep.onchange=validate;
    approve.onchange=validate;
    validate();
    form.onsubmit=async e=>{
      e.preventDefault(); if(apply.disabled)return;
      if(host.context()!==key){alert.textContent="工程已更新，请重新打开替换窗口。";return;}
      const op={op:"replace_generic_cell",cell:cell.name,target:target.value,
        mapping:Object.fromEntries(rows.map(r=>[r.pin,r.select.value])),confirmed:true,
        scope:scope.value,expected_count:counts[scope.value],preserve_symbol:keep.checked};
      const fields=[...form.querySelectorAll("button,select,input")];
      const disabled=fields.map(el=>el.disabled);fields.forEach(el=>el.disabled=true);
      try{if(await host.apply(op)){dialog.close();return;}alert.textContent="未替换。请查看底部状态信息。";}
      finally{fields.forEach((el,i)=>el.disabled=disabled[i]);}
    };
    dialog.append(form);document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
  } catch(e) {host.error(e.message);}
}
