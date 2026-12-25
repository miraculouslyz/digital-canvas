import { openCellReplacement } from "/ui/cell-replacement.js";
import { sv, icon } from "/ui/icons.js";
import { DEFAULT_WIDTH, terminalGeometry } from "/ui/symbols.js";
import {fitTextAnnotation,layoutTextAnnotation} from "/ui/text-annotation.js";

// Host callbacks are injected; mutable editor values are read at event time.
export function mountInspectorPanel({
  state: editorState, $, liveKdbMode, editorParked, canvas, idKey, btn, txtHtml, shortcuts,
  arrangedKeys, WIRE_INKS, wireMarksByModule, FIGURE_NAMES, paint, compact, resetPanels, status,
  api, centerView, focusOnWorldPoint, obscuredManualRoutes, editableBranches, junctionTargets,
  selectedWireMeta, setWireColor, junctionEligible, junctionPeers, largeEditorOverview,
  markOverviewCell, refreshVisualStates, sketch, field, textAnnotationSize, canMoveRoute,
  resizeDims, updateSelectionPill, arrangementObjects, removeSelectedPort, reanchorEndpointName,
  wireEndBlockReason, disconnectSelectedWire, removeSelection, ops, setMode, startTagPlacement,
  chosenSplitModel, showView, loadCode, canvasChildTarget, drill, canArrangeOffline, saveRoute,
  onTraceCone, onModuleQuickAction,
}) {
  // Right Inspector
  function figureInspector(place, key) {
    const f = editorState.s.figures[key], update = patch => {
      const next={...f,...patch};
      const empty=Object.hasOwn(patch,"text")&&!next.text.trim();
      return ops([{op:"annotation",id:key,value:empty?null:next.kind==="text"?fitTextAnnotation(next):next}]);
    };
    place.append(txtHtml("h3", FIGURE_NAMES[f.kind] + " · 标注"));
    if(!liveKdbMode) place.append(btn("顺时针旋转 90°",()=>{
      const w=f.width,h=f.height,nw=f.kind==="line"?-h:h,nh=w;
      update({x:f.x+(w-nw)/2,y:f.y+(h-nh)/2,width:nw,height:nh,...(f.kind==="text"?{rotation:((f.rotation||0)+90)%360}:{})});
    }));
    if (f.kind === "text") {
      const label = txtHtml("label", "文本内容（可双击画布原地编辑）"), inp = document.createElement("textarea");
      inp.rows = 4; inp.maxLength = 1000; inp.value = f.text; inp.placeholder = "输入说明文字"; inp.id = "figureText";
      inp.onchange = () => update({ text: inp.value }); label.append(inp); place.append(label);
      if(layoutTextAnnotation(f).overflow)place.append(txtHtml("small","现有文字超出框内可用高度，点击适应文字可完整显示。"));
      place.append(btn("适应文字",()=>update({})));
      field(place, "字号（画布单位）", "number", textAnnotationSize(f), n => {
        // Leave the layout alone when possible; always show at least one full glyph.
        const vertical=(f.rotation||0)%180!==0;
        const minW=10+Math.ceil(n*1.05), minH=8+Math.ceil(n*1.36);
        update({fontSize:n,width:Math.max(f.width,vertical?minH:minW),height:Math.max(f.height,vertical?minW:minH)});
      }, 6, 144, .5);
      field(place, "显示文本边框", "checkbox", f.showFrame !== false, v => update({showFrame:v}));

    }
    const lab = txtHtml("label", "线型"), style = document.createElement("select"); style.setAttribute("aria-label", "线型");
    for (const [k, v] of [["solid", "实线"], ["dash", "虚线"], ["dot", "点线"]]) style.append(new Option(v, k, false, k === f.style));
    style.onchange = () => update({ style: style.value }); lab.append(style); place.append(lab);
    field(place, "线宽", "number", f.stroke, n => update({ stroke: n }), 0.5, 12, 0.5);
    field(place, "线条颜色", "color", f.color || paint("label"), value => update({color:value}));
    const horizontal = f.kind === "line" ? "横向长度" : "宽度", vertical = f.kind === "line" ? "纵向长度" : "高度", min = f.kind === "line" ? -10000 : 8;
    field(place, horizontal, "number", Math.round(f.width), n => update({ width: n }), min, 10000);
    field(place, vertical, "number", Math.round(f.height), n => update({ height: n }), min, 10000);
    const del = btn("删除标注", () => removeSelection()); del.className = "delete"; place.append(del);
  }

  // One-layer endpoint navigation: identity is the current view + verified
  // conductor ID, never the caption, width, or a partial name match. No route
  // is created or rewritten here; lists are built only after a selection.
  let endpointNav = null;
  function clearEndpointNav() {
    endpointNav?.marker?.remove();
    endpointNav = null;
  }
  function visibleNetEndpoints(signalId) {
    const ends = new Map();
    const indexed = editorState.sceneIndex.edgesByNet.get(signalId);
    // RTL already indexes nets. KDB doesn't; inspect rendered edges lazily, on
    // selection only, then step through the deduplicated list in O(1).
    const records = indexed ? Array.from(indexed, k => editorState.renderedEdges.get(k)) : editorState.renderedEdges.values();
    for (const rec of records) {
      if (rec?.netMeta?.id !== signalId || rec.netMeta.constant) continue;
      for (const end of [rec.a, rec.b]) {
        if (end[0] !== "c" && end[0] !== "p") continue;
        const key = idKey(...end), pin = editorState.renderedPinEls.get(key)?.p;
        if (!pin || ends.has(key)) continue;
        const pinName = pin.native_name || end[2];
        const name = end[0] === "p" ? "端口 " + pinName : (pin.ownerCaption || end[1]) + "." + pinName;
        ends.set(key, {key, name});
      }
    }
    return [...ends.values()];
  }
  function appendEndpointNav(parent, signalId) {
    if (typeof signalId !== "string" || !signalId || editorState.sceneIndex?.data !== editorState.s) return;
    if (!endpointNav || endpointNav.data !== editorState.s || endpointNav.scene !== editorState.sceneIndex || endpointNav.id !== signalId) {
      clearEndpointNav();
      const items = visibleNetEndpoints(signalId);
      if (!items.length) return;
      endpointNav = {data:editorState.s, scene:editorState.sceneIndex, id:signalId, items, at:-1, marker:null};
    }
    const state = endpointNav;
    const section = txtHtml("div", ""); section.className = "endpoint-nav"; section.dataset.endpointNav = "";
    section.setAttribute("role", "group"); section.setAttribute("aria-label", "本层网络端点");
    const summary = txtHtml("small", ""); summary.setAttribute("role","status"); summary.setAttribute("aria-live","polite");
    const buttons = txtHtml("div","");
    // Let native buttons handle Enter/Space, rather than global canvas hotkeys.
    buttons.onkeydown = e => { if (e.key === "Enter" || e.key === " ") e.stopPropagation(); };
    const refresh = () => { const i=state.at, n=state.items.length;
      summary.textContent = i<0 ? "本层可见端点：" + n + " 个" : (i+1) + "/" + n + " · " + state.items[i].name;
      summary.title = summary.textContent;
    };
    function step(dir) {
      if (state !== endpointNav || editorState.s !== state.data || editorState.sceneIndex?.data !== editorState.s || !section.isConnected ||
          editorState.busy || editorState.drag || (liveKdbMode && (!editorState.liveContext || editorState.livePending))) return;
      if (state.scene !== editorState.sceneIndex) {
        const oldKey=state.items[state.at]?.key;
        state.items=visibleNetEndpoints(signalId); state.at=state.items.findIndex(item=>item.key===oldKey);
        state.scene=editorState.sceneIndex;
        if (!state.items.length) { clearEndpointNav(); section.remove(); return; }
      }
      const n=state.items.length, i=state.at<0 ? (dir>0?0:n-1) : (state.at+dir+n)%n;
      const pin=editorState.renderedPinEls.get(state.items[i].key);
      if (!pin?.el.isConnected) return;
      // Geometry may have been translated in place. Place the sight in the
      // terminal's local coordinates and center the camera in world coordinates.
      const local=terminalGeometry(pin.domX,pin.domY,pin.p,editorState.monochrome);
      const world=terminalGeometry(pin.x,pin.y,pin.p,editorState.monochrome);
      if (!state.marker) {
        state.marker=sv("g", {"data-endpoint-locator":"", "data-editor-only":"yes", "pointer-events":"none", "aria-hidden":"true", fill:"none"});
        for (const [r,color,w] of [[11,paint("background"),5],[11,paint("accent"),2.5]])
          state.marker.append(sv("circle",{r,stroke:color,"stroke-width":w,"vector-effect":"non-scaling-stroke"}));
      }
      state.marker.setAttribute("transform", "translate("+local.cx+" "+local.cy+")");
      pin.el.append(state.marker);
      state.at=i; refresh(); focusOnWorldPoint(world.cx,world.cy,false);
    }
    for (const [text,dir] of [["上一个",-1],["下一个",1]]) {
      const b=btn(text,()=>step(dir)); b.setAttribute("aria-label",text+"网络端点"); buttons.append(b);
    }
    refresh(); section.append(summary,buttons); parent.append(section);
  }
  let cellListData = null, cellListScope = "", cellListReport = null, cellListActive = null;
  const cellListRows = new Map();
  const scopeCellCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  const overviewCells = new Map();

  function cellScopeKey() {
    return JSON.stringify([liveKdbMode, editorState.mod, liveKdbMode ? editorState.liveActive : editorState.activeInstance]);
  }
  function syncScopeCellSelection() {
    const next = cellListRows.get(editorState.selected) || null;
    if (next === cellListActive) return;
    cellListActive?.setAttribute("aria-pressed", "false");
    next?.setAttribute("aria-pressed", "true");
    cellListActive = next;
  }
  function locateScopeCell(name, data = editorState.s, scope = cellScopeKey()) {
    if (!data || editorState.s !== data || scope !== cellScopeKey() || editorState.busy || editorState.drag ||
        (liveKdbMode && (!editorState.liveContext || editorState.livePending)) || editorParked()) return;
    const overview = largeEditorOverview();
    const geometry = overview ? overviewCells.get(name) : editorState.renderedCells.get(name);
    if (!geometry?.groupEl.isConnected || (!overview && editorState.sceneIndex?.data !== data)) return;
    if (editorState.shownView === "source") showView("schematic");
    if (editorState.mode !== "pointer" || editorState.figureTool) setMode("pointer");
    const prior = editorState.selected;
    arrangedKeys.clear();
    editorState.selected = name;
    editorState.selectedPort = editorState.selectedFigure = editorState.selectedOpenWire = "";
    editorState.selectedRoute = null;
    inspector();
    if (overview) {
      markOverviewCell(overviewCells.get(prior)?.groupEl, false);
      markOverviewCell(geometry.groupEl, true);
      updateSelectionPill();
    } else refreshVisualStates();
    const {x, y, w, h} = overview ? geometry : {
      x:geometry.c.xy[0], y:geometry.c.xy[1],
      w:geometry.c.dim[0], h:geometry.c.dim[1]
    };
    const scale = editorState.prevScale;
    if (canvas.clientWidth && canvas.clientHeight && Number.isFinite(scale) && scale > 0) {
      editorState.fitted = false;
      centerView(scale, x + w/2, y + h/2);
    }
  }
  const friendlyCellType = type => ({
    "$not":"NOT · 反相器", "$_NOT_":"NOT · 反相器",
    "$and":"AND · 与门", "$_AND_":"AND · 与门", "$or":"OR · 或门", "$_OR_":"OR · 或门",
    "$xor":"XOR · 异或门", "$xnor":"XNOR · 同或门", "$mux":"MUX · 多路选择器",
    "$dff":"DFF · 触发器", "$adff":"ADFF · 异步复位触发器", "$sdff":"SDFF · 同步复位触发器"
  })[type] || type;
  function displayScopeCellNames(cells) {
    for (const [i,c] of cells.entries()) {
      const rawType=c.verdi_definition || c.verdi_cell_class || c.type || "";
      const native=c.rtl_symbol?.label;
      const original=c.display_name || c.name;
      const generated=/^\$(?:auto\$|techmap\$|[^$\s]+\$)/.test(original);
      c.scopeType=friendlyCellType(rawType);
      c.scopeCaption=c.display_alias || (generated ?
        "u_" + (String(rawType || native || "cell").replace(/^dcg_/i,"").replace(/[^a-zA-Z0-9]+/g,"_").replace(/^_+|_+$/g,"").toLowerCase() || "cell") + "_" + String(i+1).padStart(3,"0") : original);
    }
  }
  function renderScopeCellPanel(report = cellListReport) {
    const scope = cellScopeKey(), data = editorState.s, changed = scope !== cellListScope;
    if (changed) $("scopeCellQuery").value = "";
    cellListData = data; cellListScope = scope; cellListReport = report;
    const list = $("scopeCellRows"), summaryOnly = report?.hierarchy_only === true;
    const cells = data && !summaryOnly ? data.cells : [];
    $("scopeCellCount").textContent = cells.length ? `（${cells.length}）` : "";
    $("scopeCellQuery").disabled = !cells.length;
    $("scopeCellSort").disabled = !cells.length;
    let note = !data ? "当前层未绘制，不能定位单元。" : summaryOnly ?
      "当前层仅显示层级，未绘制单元。可从左侧层级进入可绘制的子模块。" :
      !cells.length ? "当前层没有可定位的单元。" : data.focus ?
      "仅列出当前邻域内已绘制的单元。" : "";
    const query = $("scopeCellQuery").value.trim().toLowerCase();
    const rendered = document.createDocumentFragment();
    cellListRows.clear();
    const [field, direction] = $("scopeCellSort").value.split("-");
    const compare = (a,b) => scopeCellCollator.compare(a,b);
    const typeName = c => c.scopeType || c.type || "";
    const ordered = field === "original" ? cells : [...cells].sort((a,b) => {
      const key = field === "name" ? compare(a.name,b.name) : compare(typeName(a),typeName(b));
      return (direction === "desc" ? -key : key) || compare(a.name,b.name);
    });
    for (const c of ordered) {
      const label = c.scopeCaption || c.name;
      const type = typeName(c);
      if (query && ![label, c.name, c.display_name, c.type, c.verdi_definition, c.verdi_cell_class, c.rtl_symbol?.label, type].some(v => String(v || "").toLowerCase().includes(query))) continue;
      const row = btn("", () => locateScopeCell(c.name, data, scope));
      row.dataset.scopeCell = c.name;
      row.title = [label, c.live_scope || c.name, c.type, type].filter(Boolean).join(" · ");
      row.setAttribute("aria-pressed", "false");
      row.append(txtHtml("span", label), txtHtml("small", type));
      cellListRows.set(c.name, row);
      rendered.append(row);
    }
    if (query && cells.length && !cellListRows.size) note = "没有找到匹配的单元。";
    $("scopeCellNote").textContent = note;
    list.replaceChildren(rendered);
    cellListActive = null;
    if (changed) list.scrollTop = 0;
    syncScopeCellSelection();
  }
  $("scopeCellQuery").addEventListener("input", () => renderScopeCellPanel());
  $("scopeCellSort").addEventListener("change", () => { renderScopeCellPanel(); $("scopeCellRows").scrollTop = 0; });
  $("scopeCells").addEventListener("keydown", e => {
    if (e.target.matches("button, summary") && [" ", "Enter"].includes(e.key)) e.stopPropagation();
  });

  function inspector(listedNet = null) {
    if (!editorState.s && cellListData) renderScopeCellPanel(null);
    syncScopeCellSelection();
    const place = $("selection"), c = editorState.s?.cells.find(c => c.name === editorState.selected), pinfo = editorState.s?.ports.find(p => p.name === editorState.selectedPort);
    const signalId = arrangedKeys.size || editorState.selectedFigure ? null : pinfo ? pinfo.signal_id :
      (editorState.selectedRoute || editorState.selectedOpenWire) ? selectedWireMeta()?.id : c ? null : listedNet?.signal_id;
    if (endpointNav && (endpointNav.id !== signalId || endpointNav.data !== editorState.s || endpointNav.scene !== editorState.sceneIndex)) clearEndpointNav();
    const splitModel = chosenSplitModel(c);
    if (editorState.shownView === "split" && editorState.sourceOverride !== splitModel) {
      editorState.sourceOverride = splitModel;
      loadCode();
    }
    place.dataset.current = c?.name || "";
    place.replaceChildren();
    if (arrangedKeys.size) {
      const n = arrangementObjects().length;
      place.append(
        txtHtml("h3", `已选 ${n} 个对象`),
        txtHtml("p", "可直接拖动任一选中对象整体移动，或使用画布上方浮动栏一键对齐与删除。"),
        btn("取消多选", () => { arrangedKeys.clear(); inspector(); refreshVisualStates(); })
      );
      return;
    }
    if (pinfo) {
      const dir = { input: "输入端口", output: "输出端口", inout: "双向端口" }[pinfo.direction];
      place.append(txtHtml("h3", pinfo.marker_label || pinfo.name), txtHtml("p", pinfo.tag_unbound ?
        "仅放在图上，尚未绑定到线网。" :
        (pinfo.marker ? pinfo.marker_kind==="tag" ? "本层网络标签（非模块端口）" : "逻辑常量" : dir) + " · " + pinfo.width + " bit"));
      if (pinfo.marker_kind==="tag" && !pinfo.tag_unbound)
        place.append(txtHtml("p","所属线网："+(pinfo.tag_network||"未命名线网")+(pinfo.tag_selection ? " · 位选 "+pinfo.tag_selection : "")));
      if (pinfo.marker_kind==="tag" && !editorState.s.verdi_snapshot && !liveKdbMode && !largeEditorOverview()) {
        const rotate=btn("顺时针旋转 90°",()=>{
          const dirs=["right","down","left","up"];
          const direction=dirs[(dirs.indexOf(pinfo.tag_orientation || "right")+1)%dirs.length];
          return ops([{op:"orient_net_tag",marker:pinfo.name,orientation:direction}]);
        });
        rotate.id="rotateTag";place.append(rotate);
        if (pinfo.tag_unbound) {
          const bind=btn("绑定线网",()=>startTagPlacement(pinfo));bind.id="bindTagWire";place.append(bind);
        }
      }
      appendEndpointNav(place, signalId);
      if (onTraceCone && !pinfo.marker) {
        const tr = document.createElement("div"); tr.className = "detail-actions cone-actions";
        tr.append(
          btn("追踪上游 Fanin", () => onTraceCone({ kind: "port", id: pinfo.name, label: pinfo.name }, "fanin")),
          btn("追踪下游 Fanout", () => onTraceCone({ kind: "port", id: pinfo.name, label: pinfo.name }, "fanout"))
        );
        place.append(tr);
      }
      if (!editorState.s.verdi_snapshot) {
        const del = btn(pinfo.marker ? "删除标记" : "删除端口", removeSelectedPort); del.id = "removePort"; del.className = "delete"; place.append(del);
      }
      return;
    }
    if (editorState.selectedFigure && editorState.s?.figures[editorState.selectedFigure]) { figureInspector(place, editorState.selectedFigure); return; }
    if (editorState.selectedOpenWire && editorState.s?.open_wires?.[editorState.selectedOpenWire]) {
      const meta=selectedWireMeta();
      place.append(txtHtml("h3",meta?.name ? "悬空线 · "+meta.name : "悬空线"),
        txtHtml("p",meta?.name ? meta.width+" bit · 末端未连接；点空心端续接。" : "起点尚未绑定线网；点空心端续接。"));
      appendEndpointNav(place,signalId);
      const del=btn("删除悬空线",removeSelection);del.className="delete";place.append(del);
      return;
    }
    if (editorState.selectedRoute && editorState.s && editorState.renderedEdges.has(editorState.selectedRoute.key)) {
      const panel = txtHtml("div", ""); panel.className = "wire-inspector";
      const key = editorState.selectedRoute.key, edge = editorState.selectedRoute.edge, meta = selectedWireMeta();
      const title = txtHtml("h3", meta?.name || editorState.selectedRoute.net); title.className = "wire-inspector-name"; title.title = editorState.selectedRoute.net;
      const joined = editorState.s.wire_junctions?.[key];
      const modeCopy = joined ? "手动 T 形分支" : editorState.renderedEdges.get(key).branch ? "自动 T 形分支" : editorState.s.wire_routes[key] ? "手动走线" : "自动走线";
      const types = txtHtml("div", ""); types.className = "wire-inspector-types";
      types.append(txtHtml("small", editorState.selectedRoute.net.startsWith("端口") ? "端口连线" : "网络连线"), txtHtml("span", modeCopy));
      panel.append(types, title);
      appendEndpointNav(panel, signalId);
      if (!liveKdbMode) {
        panel.append(txtHtml("p","起点："+reanchorEndpointName(edge[0])+" → 接收端："+reanchorEndpointName(edge[1])));
        const reason=wireEndBlockReason(editorState.renderedEdges.get(key),"source");
        panel.append(txtHtml("small",reason || "拖动圆形起点或方形终点；浅亮为同网显示，按 9 才会持续标色。"));
        const loadReason=wireEndBlockReason(editorState.renderedEdges.get(key),"load");
        if (!reason && loadReason) panel.append(txtHtml("small",loadReason));
      }
      if (meta?.id) {
        const keys = txtHtml("div", ""); keys.className = "wire-inspector-keys";
        keys.append(txtHtml("span", "网络标色"));
        const sw = document.createElement("div"); sw.className = "swatch-row";
        const activeColor = wireMarksByModule.get(editorState.mod)?.get(meta.id);
        for (const color of WIRE_INKS) {
          const dot = document.createElement("button"); dot.type = "button";
          dot.className = "swatch-dot" + (activeColor === color ? " active" : "");
          dot.style.background = color;
          dot.onclick = () => setWireColor(meta.id, activeColor === color ? null : color);
          sw.append(dot);
        }
        keys.append(sw);
        panel.append(keys);
      }
      const manual = editableBranches.get(key);
      const note = txtHtml("p", liveKdbMode && !canArrangeOffline() ?
        (editorState.liveContext?.offline ? "开启“整理视图”后可调整线段。" : "实时视图只读。选中线后按 "+shortcuts.labelFor("mark")+" 标色，按 "+shortcuts.labelFor("unmark")+" 取消。") :
        obscuredManualRoutes.has(key) ? "原路径被挡住了，当前显示绕行。" :
        manual ? "直接拖线段或箭头手柄，只调整这条分支。原引脚和其他线不动。" :
        editorState.renderedEdges.get(key).branch ? "可在同网线上移动分支接点。" :
        canArrangeOffline() && junctionTargets.get(key)?.manualDeparture ? "拖线段调整走线，拖圆点移动同网分支接点。只改显示。" :
        "直接拖线段或箭头手柄，其他线不动。按 Esc 取消。");
      note.className = "wire-inspector-note"; panel.append(note);
      const actions = txtHtml("div", ""); actions.className = "wire-inspector-actions";
      const from = junctionTargets.get(key);
      if ((!liveKdbMode || (canArrangeOffline() && (from?.supportKey || from?.manualDeparture))) && editorState.mode === "pointer" && [...junctionPeers(from)].some(k=>junctionEligible(key,from,k,junctionTargets.get(k)))) {
        const move = btn(editorState.movingJunction ? "取消移动接点" : "移动分支接点", () => {
          if (editorState.movingJunction) { editorState.movingJunction = null; status("已取消移动分支接点。"); }
          else { editorState.movingJunction = { key, edge, module: editorState.mod, revision: editorState.rev }; status("点亮起的同网线路，按 Esc 取消。"); }
          inspector(); refreshVisualStates();
        }); move.id = "moveWireJunction"; actions.append(move);
      }
      if (canMoveRoute() && !editorState.s.wire_routes[key] && !joined && manual) {
        const convert = btn("转为手动", () => saveRoute(key, edge, manual)); convert.id = "editAutoBranch"; actions.append(convert);
      }
      if (canMoveRoute() && (editorState.s.wire_routes[key] || joined)) actions.append(btn("恢复自动", () => saveRoute(key, edge, null)));
      if (onTraceCone && meta?.id && !meta.constant) {
        actions.append(
          btn("追踪上游", () => onTraceCone({ kind: "net", id: meta.id, label: meta.name || editorState.selectedRoute.net }, "fanin")),
          btn("追踪下游", () => onTraceCone({ kind: "net", id: meta.id, label: meta.name || editorState.selectedRoute.net }, "fanout"))
        );
      }
      if (!editorState.s.verdi_snapshot) {
        const remove = btn("断开连线", disconnectSelectedWire); remove.className = "delete"; remove.id = "disconnectSelectedWire"; actions.append(remove);
      }
      if (actions.childElementCount) panel.append(actions);
      place.append(panel);
      return;
    }
    if (listedNet && !c) {
      place.append(txtHtml("h3", listedNet.name), txtHtml("p", "本层网络 · " + listedNet.width + " bit"));
      appendEndpointNav(place, signalId);
      if (!endpointNav) place.append(txtHtml("small", "当前视图没有可确认的完整端点列表；可点选一段已解析的连线。"));
      return;
    }
    if (!c) {
      if (!liveKdbMode && !editorState.s?.verdi_snapshot && editorState.s && onModuleQuickAction) {
        const card = document.createElement("div"); card.className = "module-quick-card";
        const head = document.createElement("div"); head.className = "mq-head";
        const nameEl = document.createElement("strong"); nameEl.textContent = editorState.mod || "top";
        const metaEl = document.createElement("small");
        const cellsN = editorState.s.cells?.length ?? 0;
        const portsN = (editorState.s.ports || []).filter(p => !p.marker).length;
        const netsN = editorState.s.nets?.length ?? 0;
        metaEl.textContent = `${cellsN} 实例 · ${portsN} 端口 · ${netsN} 网络`;
        head.append(nameEl, metaEl);
        const grid = document.createElement("div"); grid.className = "mq-actions";
        const canFill = Boolean($("fillEditableShell") && !$("fillEditableShell").disabled);
        grid.append(
          btn("添加端口 (P)", () => onModuleQuickAction("addPort")),
          btn("编辑引脚", () => onModuleQuickAction("editPins")),
          btn("自动布局", () => onModuleQuickAction("layout")),
          btn(canFill ? "RTL 填充" : "新建空壳", () => onModuleQuickAction(canFill ? "fillShell" : "newShell"))
        );
        const tip = document.createElement("p"); tip.className = "mq-tip";
        tip.textContent = "悬停引脚直接拖线 · 按 A 光标处放件";
        card.append(head, grid, tip);
        place.append(card);
        return;
      }
      place.append($("selectionHint").content.cloneNode(true));
      return;
    }
    const title = document.createElement("h3"); title.className = "pin-title"; title.textContent = c.scopeCaption || c.name; title.title = c.live_scope || c.name;
    const typ = document.createElement("div"); typ.className = "chip";
    typ.textContent = liveKdbMode && c.verdi_kind === "npiNlRTLInst" ? (c.rtl_symbol?.label || "未识别的 RTL 运算") : liveKdbMode ? (c.verdi_definition || c.verdi_cell_class || c.type) : c.type;
    if (liveKdbMode) typ.title = [c.verdi_cell_class,c.verdi_definition,c.display_name].filter(Boolean).join(" · ");
    place.append(title, typ);
    if (!liveKdbMode && !editorState.s.verdi_snapshot && c.type) {
      const model = btn("查看 Verilog 模型", () => {
        if (compact.matches) resetPanels();
        showView("split");
      });
      model.id = "viewSelectedCellModel";
      const modelActions = document.createElement("div");
      modelActions.className = "detail-actions";
      modelActions.append(model);
      place.append(modelActions);
    }
    if (largeEditorOverview()) {
      place.append(txtHtml("p", "大图只读预览。双击画布上的单元可查看邻域。"));
      return;
    }
    if (liveKdbMode && c.live_scope) { const path = txtHtml("small", c.live_scope); path.title = c.live_scope; place.append(path); }
    const act = document.createElement("div"); act.className = "detail-actions";
    if (canvasChildTarget(c)) act.append(btn("进入子模块", () => drill(c)));
    if (!liveKdbMode && editorState.s.symbol_types[c.type]) act.append(btn("编辑符号", () => editorState.symbolEditor.openSymbol(c.type)));
    if (!editorState.s.verdi_snapshot) {
      if (!liveKdbMode && (editorState.s.generic_cell_types?.includes(c.type) || (editorState.s.standard_cell_types?.includes(c.type) && (editorState.s.cell_groups?.[c.type] || editorState.s.standard_cell_origins?.[c.type] === "自建")))) {
        const openReplacement=initialScope=>openCellReplacement(c,{
          initialScope,
          context:()=>JSON.stringify([editorState.mod,editorState.rev,cellScopeKey(),editorState.selected]),
          options:name=>api("cell-replacement?"+new URLSearchParams({module:editorState.mod,cell:name})),
          apply:row=>ops([row]),error:message=>status(message,true)
        });
        const replacement=btn("替换标准单元",()=>openReplacement("single"));
        const batch=btn("同类型批量替换",()=>openReplacement("module"));
        replacement.id="replaceSelectedCell";batch.id="replaceSameTypeCells";
        act.append(replacement,batch);
      }
      const del = btn("删除实例", () => ops([{ op: "remove_cell", cell: c.name }]));
      del.className = "delete"; del.prepend(icon("trash")); act.append(del);
    }
    if (act.childElementCount) place.append(act);
    if (onTraceCone) {
      const coneBar = document.createElement("div"); coneBar.className = "cone-inline-bar";
      coneBar.append(
        btn("上游 Fanin", () => onTraceCone({ kind: "cell", id: c.name, label: c.scopeCaption || c.name }, "fanin")),
        btn("下游 Fanout", () => onTraceCone({ kind: "cell", id: c.name, label: c.scopeCaption || c.name }, "fanout"))
      );
      place.append(coneBar);
    }
    if (!editorState.s.verdi_snapshot) {
      const caption = field(place, "显示名称", "text", c.display_alias || "", async value => {
        if (value.trim() !== (c.display_alias || "")) await ops([{op:"set_cell_display_name",cell:c.name,value}]);
      });
      caption.id="cellDisplayName"; caption.maxLength=200; caption.placeholder="留空恢复默认名称";
      const rename = field(place, "实例名（Verilog）", "text", c.name, async value => {
        value = value.trim(); if (value === c.name) return;
        if (!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(value)) { status("实例名必须是合法的 Verilog 标识符", true); inspector(); return; }
        editorState.selected = value;
        if (!await ops([{ op: "rename_cell", cell: c.name, name: value }])) { editorState.selected = c.name; inspector(); sketch(); }
      });
      rename.id = "instanceRename";
    }
    if (!liveKdbMode) {
      const [cw, ch] = c.dim ?? [DEFAULT_WIDTH, Math.max(70, 48 + Math.max(...[0, 1].map(side => c.pins.filter(p => (p.direction === "output") === !!side).length)) * 20)];
      const locked = c.geometry?.locked ?? false;
      const r=c.geometry?.rotation||0,swap=r%180!==0;
      const update = (w, h, lock = locked, angle=r) => ops([{ op: "resize_cell", cell: c.name, width:swap?h:w,height:swap?w:h,locked:lock,rotation:angle }]);
      place.append(btn("顺时针旋转 90°",()=>update(cw,ch,locked,(r+90)%360)));
      field(place, "实例宽度", "number", Math.round(cw), v => { const [w, h] = resizeDims(cw, ch, v, ch, locked, 0); update(w, h); }, 48, 3000);
      field(place, "实例高度", "number", Math.round(ch), v => { const [w, h] = resizeDims(cw, ch, cw, v, locked, 1); update(w, h); }, 35, 3000);
      field(place, "锁定宽高比", "checkbox", locked, v => update(cw, ch, v));
    }
    let pinSearch = null;
    if (c.pins.length > 8) {
      pinSearch = document.createElement("input");
      pinSearch.type = "search"; pinSearch.className = "pin-filter-input"; pinSearch.placeholder = `过滤 ${c.pins.length} 个引脚…`;
      place.append(pinSearch);
    }
    const pinWrap = document.createElement("div");
    const renderPins = (q = "") => {
      pinWrap.replaceChildren();
      const lo = q.trim().toLowerCase();
      for (const p of c.pins) {
        if (lo && !p.name.toLowerCase().includes(lo) && !(p.net || "").toLowerCase().includes(lo)) continue;
        const label = document.createElement("label"); label.className = "pinrow"; label.textContent = p.name;
        const d = document.createElement("span"); d.textContent = p.direction + (p.width ? " / " + p.width + "b" : "");
        const inp = document.createElement("input");
        inp.readOnly = editorState.s.verdi_snapshot; inp.setAttribute("list", "nets"); inp.setAttribute("aria-label", c.name + "." + p.name);
        inp.placeholder = liveKdbMode ? "未绘制或未返回" : "未连接"; inp.value = p.net;
        inp.onchange = () => ops([{ op: "connect", cell: c.name, pin: p.name, net: inp.value }]);
        label.append(d, inp); pinWrap.append(label);
      }
    };
    if (pinSearch) pinSearch.oninput = () => renderPins(pinSearch.value);
    renderPins();
    place.append(pinWrap);
  }

  return {
    get endpointNav() { return endpointNav; }, overviewCells, cellScopeKey, locateScopeCell,
    displayScopeCellNames, renderScopeCellPanel, inspector,
  };
}
