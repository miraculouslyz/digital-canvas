import { chooseTagBits } from "/ui/tag-bit-picker.js";
import { sv } from "/ui/icons.js";
import { shortText, labelWidth } from "/ui/symbols.js";

// Host callbacks are injected; mutable editor values are read at event time.
export function mountTagPlacement({
  state, $, liveKdbMode, editorParked, canvas, arrangedKeys, locate, paint, txt, status, pt,
  wireHitKeys, largeEditorOverview, refreshVisualStates, updateSelectionPill, inspector, ops,
  undoCanvas, setMode,
}) {
  // Single click positions a preview, then a wire click binds it. A blank double
  // click commits only a drawing marker; the later bind does not move it.
  let tagPlacement = null;
  function clearTagPlacement() {
    if (!tagPlacement) return false;
    tagPlacement.view?.remove();
    tagPlacement = null;
    delete canvas.dataset.tagPlacement;
    $("placeTag").classList.remove("active");
    $("placeTag").setAttribute("aria-pressed","false");
    updateSelectionPill();
    return true;
  }
  function tagWireAt(e) {
    const keys=wireHitKeys(e);
    const r=state.renderedEdges.get(keys[0]);
    if (!r?.netMeta?.id || !r.netMeta.whole || r.blocked) return null;
    if (keys.some(k=>{
      const other=state.renderedEdges.get(k);
      return other && other.netMeta?.id!==r.netMeta.id;
    })) return null;
    return r;
  }
  function drawTagPlacement(xy, r=null) {
    if (!tagPlacement.view?.isConnected) {
      tagPlacement.view=sv("g",{"data-tag-preview":"yes","data-editor-only":"yes","pointer-events":"none"});
      canvas.append(tagPlacement.view);
    }
    const g=tagPlacement.view, host=sv("g",{transform:"translate("+xy.join(" ")+")","data-tag-preview-position":"yes"});
    const hint=r?.netMeta?.name ? shortText(r.netMeta.name,27) : "TAG";
    const w=Math.max(40,labelWidth(hint)+18), accent=paint("accent");
    g.replaceChildren();
    if (r) g.append(sv("path",{d:r.pathEl.getAttribute("d"),fill:"none",stroke:accent,"stroke-opacity":0.65,
      "stroke-width":5,"vector-effect":"non-scaling-stroke"}));
    if (tagPlacement.marker) return;
    host.append(sv("circle",{r:4,fill:paint("background"),stroke:accent,"stroke-width":1.25}),
      sv("rect",{x:6,y:-10,width:w,height:20,rx:4,fill:paint("cell"),stroke:accent,"stroke-dasharray":"3 2"}),
      txt(6+w/2,4,hint,{"text-anchor":"middle","font-size":12,fill:accent}));
    g.append(host);
  }
  function startTagPlacement(pinfo=null) {
    if (!state.s||liveKdbMode||state.s.verdi_snapshot||editorParked()||state.shownView==="source"||largeEditorOverview()||state.busy||state.drag) return;
    if (pinfo && (!pinfo.tag_unbound || !pinfo.xy)) return;
    setMode("pointer");
    tagPlacement={module:state.mod,revision:state.rev,xy:pinfo?.xy?.slice()??null,marker:pinfo?.name??null,view:null};
    canvas.dataset.tagPlacement=pinfo?"wire":"position";
    $("placeTag").classList.add("active");
    $("placeTag").setAttribute("aria-pressed","true");
    canvas.focus({preventScroll:true});
    if (pinfo) drawTagPlacement(tagPlacement.xy);
    status(pinfo ? "TAG：点要绑定的完整线网，按 Esc 取消。" :
      "TAG：单击放置后选线绑定，或双击空白先放置，按 Esc 取消。");
    updateSelectionPill();
  }
  $("placeTag").onclick=()=>{
    if (clearTagPlacement()) {status("已取消放置 TAG");return;}
    startTagPlacement();
  };
  canvas.addEventListener("dc-annotation-mode",clearTagPlacement);
  new MutationObserver(()=>{if(editorParked()) clearTagPlacement();}).observe(document.body,{attributes:true,attributeFilter:["data-workspace"]});
  canvas.addEventListener("pointermove",e=>{
    if (!tagPlacement||state.busy||state.spacePan) return;
    const p=pt(e);
    drawTagPlacement(tagPlacement.xy??[locate(p.x),locate(p.y)],tagPlacement.xy?tagWireAt(e):null);
  },true);
  canvas.addEventListener("pointerleave",()=>{
    if (!tagPlacement) return;
    if (tagPlacement.xy) drawTagPlacement(tagPlacement.xy);
    else {tagPlacement.view?.remove();tagPlacement.view=null;}
  });
  canvas.addEventListener("pointerdown",e=>{
    if (!tagPlacement || e.button!==0 || state.spacePan) return;
    e.preventDefault(); e.stopImmediatePropagation();
  },true);
  canvas.addEventListener("click",async e=>{
    const session=tagPlacement;
    if (!session || e.button!==0 || state.spacePan) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (state.busy || session.module!==state.mod || session.revision!==state.rev || editorParked()) {clearTagPlacement();return;}
    const blank=e.target===canvas || e.target.hasAttribute("data-blank");
    if (!session.xy) {
      const p=pt(e);
      session.xy=[locate(p.x),locate(p.y)];
      canvas.dataset.tagPlacement="wire";
      drawTagPlacement(session.xy);
      status("TAG：点一根完整线网绑定，或双击空白先放置。");
      updateSelectionPill();
      return;
    }
    const savePending=!session.marker && blank && e.detail===2;
    const r=savePending?null:tagWireAt(e);
    if (!savePending && !r) {status("请点一根明确的完整线网。常量、位选或不同网络的重叠处不绑定。",true);return;}
    let selection=null;
    if (r?.w>1) {
      const name=r.netMeta.name;
      // Net names and pin/port names are not interchangeable HDL indices.
      const info=state.s.ports.find(p=>!p.marker&&p.name===name)??state.s.nets.find(n=>n.name===name);
      const range=info?.range??[r.w-1,0];
      const answer=await chooseTagBits(name,range);
      if (answer===undefined || tagPlacement!==session || session.module!==state.mod || session.revision!==state.rev || editorParked()) return;
      selection=answer;
    }
    const old=new Set(state.s.ports.filter(p=>p.marker).map(p=>p.name));
    const q=savePending ? pt(e) : null;
    const write=savePending ? {op:"add_net_marker",kind:"tag",xy:[locate(q.x),locate(q.y)],unbound:true} :
      session.marker ? {op:"bind_net_tag_wire",marker:session.marker,edge:[r.a,r.b],label:r.netMeta.name} :
      {op:"add_net_marker",kind:"tag",edge:[r.a,r.b],label:r.netMeta.name,xy:session.xy};
    if (selection!==null) write.selection=selection;
    clearTagPlacement();
    if (await ops([write])) {
      const tag=state.s.ports.find(p=>p.marker&&(session.marker ? p.name===session.marker : !old.has(p.name)));
      if(tag) {
        arrangedKeys.clear();state.selected=state.selectedFigure="";state.selectedRoute=null;state.selectedPort=tag.name;
        inspector();refreshVisualStates();
        status(savePending ? "已放置未绑定 TAG；可在检查器里点“绑定线网”。" : "TAG 已绑定："+tag.marker_label,
          false,{tone:"success",actionLabel:"撤销",onAction:undoCanvas});
      }
    }
  },true);
  // A rapid wire click may be followed by a native dblclick on the same group;
  // don't let that gesture leak into canvas double-click actions.
  canvas.addEventListener("dblclick",e=>{
    if (tagPlacement) {e.preventDefault();e.stopImmediatePropagation();}
  },true);

  return {
    get tagPlacement() { return tagPlacement; }, clearTagPlacement, startTagPlacement,
  };
}
