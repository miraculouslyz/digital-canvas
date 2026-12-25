import { installImageExport } from "/ui/image-export.js";
import { showToast } from "/ui/toast.js";
import { setButtonBusy, flashButtonDone } from "/ui/micro-interactions.js";

// Host callbacks are injected; mutable editor values are read at event time.
export function mountExportDrawer({
  palette, state, $, liveKdbMode, canvas, paint, status, api, currentVisualBounds, pictureWires, download,
  canArrangeOffline,
}) {
  // Client-side cancellation discards the download; an already running local tool may finish.
  let pendingVerilogExport = null;
  function syncVerilogExportButton() {
    $("exportGates").disabled = $("exportV").disabled = !!pendingVerilogExport || !!state.s?.verdi_snapshot || liveKdbMode;
  }
  $("cancelVerilogExport").onclick = () => pendingVerilogExport?.abort();
  const exportMenuDialog=$("exportMenuDialog"),exportAnchor=$("exportMenu");
  const gatePartsDialog=$("gatePartsDialog"), exportImagePanel=$("exportImagePanel");
  const modeButtons=[$("exportV"),$("exportGates"),$("exportImageMode")];
  const gatePartInputs=[...gatePartsDialog.querySelectorAll('input[name="gatePart"]')];
  function positionExportMenu(){
    const r=exportAnchor.getBoundingClientRect();
    const top=Math.min(r.bottom+6,window.innerHeight-80);
    const w=exportMenuDialog.offsetWidth||260;
    exportMenuDialog.style.top=top+"px";
    exportMenuDialog.style.maxHeight=Math.max(60,window.innerHeight-top-8)+"px";
    exportMenuDialog.style.left=Math.max(8,Math.min(r.right-w,window.innerWidth-w-8))+"px";
  }
  function expandExport(panel,source){
    gatePartsDialog.hidden=panel!==gatePartsDialog;exportImagePanel.hidden=panel!==exportImagePanel;
    modeButtons.forEach(b=>b.setAttribute("aria-expanded",String(b===source)));
    positionExportMenu();
  }
  function openExportMenu(){
    syncVerilogExportButton();
    $("exportImageMode").hidden=$("exportSVG").hidden;
    $("exportV").hidden=$("exportGates").hidden=!!state.s?.verdi_snapshot || liveKdbMode;
    exportMenuDialog.hidden=false;exportAnchor.setAttribute("aria-expanded","true");
    expandExport(null,null);
  }
  function closeExportMenu(restore=false){
    if(exportMenuDialog.hidden)return;
    exportMenuDialog.hidden=true;exportAnchor.setAttribute("aria-expanded","false");
    if(restore)exportAnchor.focus({preventScroll:true});
  }
  exportAnchor.onclick=()=>{
    if(!exportMenuDialog.hidden)return closeExportMenu(true);
    openExportMenu();
    modeButtons.find(b=>!b.disabled&&!b.hidden)?.focus();
  };
  document.addEventListener("pointerdown", e=>{
    if(!exportMenuDialog.hidden&&!exportMenuDialog.contains(e.target)&&!exportAnchor.contains(e.target))closeExportMenu();
  });
  document.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&!exportMenuDialog.hidden){e.preventDefault();e.stopImmediatePropagation();closeExportMenu(true);}
  },true);
  window.addEventListener("resize",()=>{if(!exportMenuDialog.hidden)positionExportMenu();});
  $("exportV").onclick=()=>showParts(false);
  $("exportImageMode").onclick=()=>{expandExport(exportImagePanel,$("exportImageMode"));$("exportSVG").focus();};
  gatePartsDialog.addEventListener("change",()=>{$("submitGateParts").disabled=!gatePartInputs.some(el=>el.checked);});
  let gateExportCapture=null;
  const gateExportScope=$("gateExportScope");
  function showGateExportRoot(){
    if (!gateExportCapture) return;
    $("gateExportRoot").textContent = gateExportScope.value==="project" ? "工程顶层："+gateExportCapture.top :
        "当前实例："+gateExportCapture.path+"；模块："+gateExportCapture.module;
  }
  gateExportScope.onchange=showGateExportRoot;
  let gatePartsMode=true;
  $("exportGates").onclick = () => showParts(true);
  function showParts(gates) {
    if(pendingVerilogExport || liveKdbMode || state.s?.verdi_snapshot)return;
    gatePartsMode=gates;
    $("partsHeading").textContent=gates ? "导出门级网表" : "导出 Verilog";
    $("partsHelp").textContent=gates ? "映射到通用逻辑门并保留工程层级，不做工艺库映射。" : "按画布当前连线生成 Verilog，不做门级映射。";
    gateExportCapture={top:state.topName, module:state.mod, path:$("scopePath").textContent || state.mod};
    gateExportScope.value="scope";showGateExportRoot();
    if(exportMenuDialog.hidden)openExportMenu();
    expandExport(gatePartsDialog,gates ? $("exportGates") : $("exportV"));
    gateExportScope.focus();
  }
  $("submitGateParts").onclick=()=>{
    closeExportMenu(true);
    exportVerilogFile(gatePartsMode,gatePartInputs.filter(el=>el.checked).map(el=>el.value),gateExportScope.value==="scope" ? gateExportCapture?.module : null);
  };
  async function exportVerilogFile(gates, parts=null, root=null) {
    if (pendingVerilogExport || liveKdbMode || state.s?.verdi_snapshot) return;
    const ctl = pendingVerilogExport = new AbortController();
    const file = (state.s?.top || state.mod) + (gates ? ".gates.v" : ".v");
    const trigger = $("exportMenu");
    $("verilogExportProgress").hidden = false;
    setButtonBusy(trigger, true);
    if (document.activeElement === trigger) $("cancelVerilogExport").focus({ preventScroll: true });
    syncVerilogExportButton();
    try {
      const x = await api(parts ? "verilog?mode="+(gates ? "gates" : "rtl")+"&parts="+encodeURIComponent(parts.join(","))+(root ? "&root="+encodeURIComponent(root) : "") : "verilog", undefined, ctl.signal);
      if (ctl.signal.aborted) return;
      if (parts) {
        if (x.zip_b64) download(x.filename, Uint8Array.from(atob(x.zip_b64), c=>c.charCodeAt(0)), "application/zip");
        else download(x.filename, x.verilog, "text/plain");
        const partial = parts.length!==3 && x.dependencies.length;
        setButtonBusy(trigger, false); flashButtonDone(trigger);
        status("已导出："+x.files.join("、")+(partial ? "；仿真需另带未导出的定义" : "")+(x.ignored_init_count ? "；已忽略上电初值" : ""), false, {tone:partial || x.ignored_init_count ? "warn" : "success"});
        return;
      }
      download(file, x.verilog, "text/plain");
      setButtonBusy(trigger, false); flashButtonDone(trigger);
      status(x.unresolved.length ? "导出完成；未解析：" + x.unresolved.join(", ") : x.external_cells.length ? "导出完成；仿真需另带单元模型：" + x.external_cells.join(", ") : "已导出 Verilog", x.unresolved.length > 0, { tone: x.unresolved.length ? "warn" : "success" });
    } catch (e) {
      setButtonBusy(trigger, false);
      if (!ctl.signal.aborted) status("Verilog 导出失败：" + e.message, true);
    } finally {
      setButtonBusy(trigger, false);
      if (ctl.signal.aborted) status("已取消等待，不会下载；后台导出可能仍在运行。");
      const returnFocus = document.activeElement === $("cancelVerilogExport");
      pendingVerilogExport = null;
      syncVerilogExportButton();
      $("verilogExportProgress").hidden = true;
      if (returnFocus && !trigger.disabled) trigger.focus({ preventScroll: true });
    }
  };
  function prepareExportSvg() {
    if (!state.s || (canArrangeOffline() && state.drag)) return;
    const pic = canvas.cloneNode(true);
    pic.style.removeProperty("background-color");
    pic.removeAttribute("data-cone-trace");
    pic.removeAttribute("data-hover-trace");
    for (const el of pic.querySelectorAll("[data-cone-hit],[data-trace-hit]")) {
      el.removeAttribute("data-cone-hit");
      el.removeAttribute("data-trace-hit");
    }
    const imageBox = pictureWires.prepareExport(pic, currentVisualBounds());
    pic.setAttribute("viewBox", imageBox.join(" "));
    pic.setAttribute("width", Math.ceil(imageBox[2])); pic.setAttribute("height", Math.ceil(imageBox[3]));
    for (const g of pic.querySelectorAll("[data-grid],[data-grid-defs],[data-editor-only]")) g.remove();
    for (const g of pic.querySelectorAll("[data-export-stroke]")) {
      for (const e of g.querySelectorAll(":scope > [stroke]:not([stroke=transparent])")) e.setAttribute("stroke", g.dataset.exportStroke);
      delete g.dataset.exportStroke;
    }
    for (const path of pic.querySelectorAll("[data-selected-wire]")) {
      path.removeAttribute("data-selected-wire");
      path.setAttribute("stroke-width",Number(path.getAttribute("stroke-width"))-1.8);
    }
    if (state.monochrome) for (const node of pic.querySelectorAll("[data-marked-wire]")) node.setAttribute(node.tagName.toLowerCase() === "circle" ? "fill" : "stroke", paint("wire"));
    const bg = pic.querySelector("[data-blank]");
    if (bg) { bg.setAttribute("fill", paint("background")); for (const [k, v] of Object.entries({ x: imageBox[0], y: imageBox[1], width: imageBox[2], height: imageBox[3] })) bg.setAttribute(k, v); }
    return pic;
  }
  installImageExport({getSvg:prepareExportSvg,getName:()=>state.mod,palette,close:closeExportMenu,
    notify:text=>showToast(text,{tone:"success",timeout:2200})});
  $("exportSVG").onclick = evt => {
    evt.preventDefault();closeExportMenu(true);
    const pic=prepareExportSvg();if(!pic)return;
    download(state.mod + ".svg", new XMLSerializer().serializeToString(pic), "image/svg+xml");
    flashButtonDone(exportAnchor);
    showToast(`已导出 ${state.mod}.svg`, { tone: "success", timeout: 2200 });
  };

  return {
    syncVerilogExportButton,
  };
}
