// Click independent conductors MSB first, optionally slicing any bus.
export function mountBusHub({ button, canvas, state, pick, chooseBits, point, setMode, status, refresh, ops }) {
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
    if(!session)return;
    const width = session.inputs.reduce((n,x)=>n+x.w,0);
    let offset=0;
    const parts = session.inputs.map(r=>{
      r.offset=offset;offset+=r.w;
      const hi = width - 1 - r.offset, lo = hi - r.w + 1;
      r.mapping="["+(hi===lo ? hi : hi+":"+lo)+"]=" + r.label;
      return r.mapping;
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
    session = { module:ctx.module, revision:ctx.revision, inputs:[], width:0, mapping:"", phase:"pick",choosing:false };
    button.classList.add("active");
    button.setAttribute("aria-pressed","true");
    canvas.dataset.tagPlacement="wire";
    canvas.focus({preventScroll:true});
    status("集线器：按输出高位到低位点击线网；总线可选单 bit、连续段或离散位。");
    refresh();
  };
  const arm = (newPhase="place") => {
    if (!session || session.choosing || (session.inputs.length<2 && newPhase==="place")) return;
    session.phase=newPhase;
    canvas.dataset.tagPlacement=newPhase==="place"?"position":"wire";
    refresh();
  };
  const remove = index => {
    if (!session || session.choosing || index<0 || index>=session.inputs.length)return;
    session.inputs.splice(index,1);
    session.phase="pick";canvas.dataset.tagPlacement="wire";redraw();
  };
  const pop = () => { if(session?.inputs.length)remove(session.inputs.length-1); };
  const reset = () => {
    if(!session||session.choosing)return;
    session.inputs=[];session.phase="pick";canvas.dataset.tagPlacement="wire";redraw();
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
    if(active.choosing)return;
    if (active.phase==="pick") {
      const r=pick(e);
      if (!r) {status("请点一根无歧义的电气线网。",true);return;}
      if(active.inputs.length>=16){status("最多 16 路输入。",true);return;}
      const range=r.range||[r.w-1,0], [left,right]=range;
      const conductors=r.conductors||Array.from({length:r.w},(_,i)=>r.netMeta.id+":"+i);
      if(conductors.length!==r.w||Math.abs(left-right)+1!==r.w){status("线网位序无法确认，请重新选择。",true);return;}
      let selection=null;
      if(r.w>1){
        active.choosing=true;
        try{selection=await chooseBits(r.netMeta.name,range);}
        finally{active.choosing=false;}
        const now=state();
        if(selection===undefined||session!==active||!now.editable||now.module!==active.module||now.revision!==active.revision)return;
      }
      const step=left<=right?1:-1;
      const indices=selection===null?Array.from({length:r.w},(_,i)=>left+i*step):selection.split(",").flatMap(part=>{
        const [a,b=a]=part.split(":").map(Number),stride=a<=b?1:-1;
        return Array.from({length:Math.abs(a-b)+1},(_,i)=>a+i*stride);
      });
      const selected=indices.map(i=>conductors[left<=right?right-i:i-right]);
      if(!selected.length||selected.some(x=>x===undefined)||new Set(selected).size!==selected.length){
        status("选位无效，请重新选择。",true);return;
      }
      if (active.inputs.some(x=>x.conductors.some(b=>selected.includes(b)))) {
        status("选中的位与已有输入重叠；可删除旧项，或选择其他 bit。",true);return;
      }
      if (active.width+selected.length>4096) {status("集线器输出最多 4096 位。",true);return;}
      const binding={...r.binding};
      if(r.label)binding.label=r.label;
      if(selection!==null)binding.selection=selection;
      const name=r.netMeta.name||"未命名线网";
      const label=selection===null?name:selection.includes(",")?name+"{"+selection+"}":name+"["+selection+"]";
      active.inputs.push({binding,w:selected.length,netMeta:r.netMeta,conductors:selected,label});
      redraw();
      return;
    }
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
  return { get session() {return session;}, clear, cancel, arm, pop, remove, reset };
}
