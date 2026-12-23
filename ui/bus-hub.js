// Click independent nets MSB first, then place the wiring-only bus hub.
export function mountBusHub({ button, canvas, state, pick, point, setMode, status, refresh, ops }) {
  let session = null;
  const clear = () => {
    if (!session) return false;
    session = null;
    delete canvas.dataset.tagPlacement;
    button.classList.remove("active");
    button.setAttribute("aria-pressed","false");
    refresh();
    return true;
  };
  const cancel = () => { if (clear()) status("已取消集线器"); };
  const redraw = () => {
    const width = session.inputs.reduce((n,x)=>n+x.w,0);
    const parts = session.inputs.map(r=>{
      const hi = width - 1 - r.offset, lo = hi - r.w + 1;
      return "["+(hi===lo ? hi : hi+":"+lo)+"]=" + r.netMeta.name;
    });
    session.width=width;
    session.mapping=parts.join("，");
    refresh();
  };
  button.onclick = () => {
    if (session) return cancel();
    const ctx = state();
    if (!ctx.editable) return;
    setMode("pointer");
    session = { module:ctx.module, revision:ctx.revision, inputs:[], width:0, mapping:"", phase:"pick" };
    button.classList.add("active");
    button.setAttribute("aria-pressed","true");
    canvas.dataset.tagPlacement="wire";
    canvas.focus({preventScroll:true});
    status("集线器：按从高位到低位的顺序点击各根独立线网。");
    refresh();
  };
  const arm = (newPhase="place") => {
    if (!session || session.inputs.length<2) return;
    session.phase=newPhase;
    canvas.dataset.tagPlacement=newPhase==="place"?"position":"wire";
    refresh();
  };
  const pop = () => {
    if (!session?.inputs.length || session.phase!=="pick") return;
    session.inputs.pop();redraw();
  };
  const consume = e => {
    if (!session || e.button!==0 || state().spacePan) return false;
    e.preventDefault();e.stopImmediatePropagation();return true;
  };
  canvas.addEventListener("pointerdown",consume,true);
  canvas.addEventListener("dblclick",consume,true);
  canvas.addEventListener("dc-annotation-mode",clear);
  new MutationObserver(()=>{if(session&&!state().editable)clear();}).observe(document.body,{attributes:true,attributeFilter:["data-workspace"]});
  canvas.addEventListener("click",async e=>{
    if (!consume(e)) return;
    const ctx=state(), active=session;
    if (!ctx.editable || active.module!==ctx.module || active.revision!==ctx.revision) {clear();return;}
    if (active.phase==="pick") {
      const r=pick(e);
      if (!r) {status("请点一根完整、无歧义的线网。",true);return;}
      if (active.inputs.some(x=>x.netMeta.id===r.netMeta.id)) {status("已选择这根线网；若要调整顺序，可先移除最后一根。",true);return;}
      if (active.inputs.length>=16 || active.width+r.w>4096) {status("最多 16 路输入、合计 4096 位。",true);return;}
      active.inputs.push({binding:r.binding,w:r.w,netMeta:r.netMeta,offset:active.width});
      redraw();
      return;
    }
    // Avoid covering an existing wire/pin when requesting the placement itself.
    if (e.target!==canvas && !e.target.hasAttribute("data-blank")) {
      status("请点击画布空白处放置集线器。",true);return;
    }
    const center=point(e);
    const sources=active.inputs.map(x=>x.binding);
    const width=active.width;
    clear();
    if (await ops([{op:"add_bus_hub",sources,center}])) {
      status("已生成 "+width+" 位总线。点 TAG，再点集线器输出线，即可绑定整条或选位。");
    }
  },true);
  return { get session() {return session;}, clear, cancel, arm, pop };
}
