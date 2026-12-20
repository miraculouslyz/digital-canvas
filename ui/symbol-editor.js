import { sv } from "/ui/icons.js";
import { edgePin, leadPoints, shortText, strokeNumber } from "/ui/symbols.js";
import { libraryGeometry, MAX_SYMBOL_PATHS, placeLibraryGeometry, reusableSymbols } from "/ui/symbol-compose.js";
import { uiConfirm } from "/ui/toast.js";

const SYMBOL_SIDES = [["left", "左"], ["right", "右"], ["top", "上"], ["bottom", "下"]];
const SYMBOL_HELP = {
  select: "点击轮廓可选中，拖轮廓可移动；拖方框缩放，拖圆点只改顶点。",
  line: "按住拖动，画一条直线。",
  rect: "按住拖动，画一个矩形。",
  ellipse: "按住拖动，画一个椭圆。",
  poly: "依次点击顶点，双击或按 Enter 完成；Esc 取消。",
  pin: "选中引脚，点击轮廓设接点；拖方形沿边移动外部端口。"
};

export function createSymbolEditor({ getScene, themePaint, getStrokeWidths, defaultStrokes, ops, opt, btn, field, txtHtml, status }) {
  const $ = id => document.getElementById(id);
  const symDialog = $("symbolDialog"), symPreview = $("symbolPreview");
  let paths = [], components = [], anchors = {}, anchorPin = "", shapeSelection = -1, symbolDrawMode = "select";
  let symDrag = null, symDraft = null, symTail = null;
  let symUndo = [], symRedo = [], symBaseline = "", symType = "";
  let symbolSnap = localStorage.getItem("dc-symbol-snap") !== "off";
  let symbolStep = Number(localStorage.getItem("dc-symbol-step")) || 5;
  if (![1, 2, 5, 10].includes(symbolStep)) symbolStep = 5;

  const editorPins = () => getScene()?.symbol_types[$("symbolCell").value] ?? [];
  const p100 = n => Math.min(100, Math.max(0, n));
  const symRound = n => Math.round(n * 100) / 100;
  const samePoint = (a, b) => a[0] === b[0] && a[1] === b[1];
  const symbolSnapshot = () => structuredClone({ paths, anchors, components });
  const componentFor = index => components.find(ids => ids.includes(index));
  const memberShapes = index => componentFor(index) ?? [index];
  const componentBounds = index => pathBounds(memberShapes(index).flatMap(i=>paths[i]??[]));
  const symbolState = () => JSON.stringify({ paths, anchors, components, kind: $("symbolKind").value });
  const symPolyPoints = line => line.map(k => k.join(",")).join(" ");

  function symWarn(message = "") {
    $("symbolError").textContent = message;
    $("symbolError").hidden = !message;
  }

  function symMark(before) {
    if (JSON.stringify(before) === JSON.stringify({ paths, anchors, components })) return;
    symUndo.push(before);
    if (symUndo.length > 100) symUndo.shift();
    symRedo = [];
    symWarn();
    drawPreview();
  }

  function symHistory(redo = false) {
    if (symDrag) return;
    if (symDraft) {
      if (!redo) { symDraft.pop(); if (!symDraft.length) symDraft = null; drawPreview(); }
      return;
    }
    const source = redo ? symRedo : symUndo, target = redo ? symUndo : symRedo;
    if (!source.length) return;
    target.push(symbolSnapshot());
    ({ paths, anchors, components } = source.pop());
    shapeSelection = -1;
    symWarn();
    renderPinRows();
  }

  function symbolAnchorRows(pins) {
    const before = { input: 0, output: 0 };
    const totals = { input: pins.filter(p => p.direction !== "output").length, output: pins.filter(p => p.direction === "output").length };
    const rows = {};
    for (const p of pins) {
      const group = p.direction === "output" ? "output" : "input", out = group === "output";
      const offset = 100 * (++before[group]) / (totals[group] + 1);
      rows[p.name] = { side: out ? "right" : "left", offset, x: out ? 80 : 20, y: offset };
    }
    return rows;
  }

  function renderSymbolPreview(svg, outline, pins, selectedPin = "") {
    const interactive = svg === symPreview;
    const previewFactor = interactive ? 1 : getStrokeWidths().standard / defaultStrokes.standard;
    for (const [index, line] of outline.entries()) {
      const active = interactive && memberShapes(shapeSelection).includes(index);
      if (line.length === 1) svg.append(sv("circle", { cx: line[0][0], cy: line[0][1], r: 1, fill: "currentColor", "pointer-events": "none" }));
      else if (line.length) {
        svg.append(sv("polyline", {
          points: symPolyPoints(line), fill: "none",
          stroke: active ? themePaint("accent") : "currentColor",
          "stroke-width": active ? 1 : strokeNumber(0.68 * previewFactor),
          "stroke-linejoin": "round", "pointer-events": "none"
        }));
        if (interactive && symbolDrawMode === "select")
          svg.append(sv("polyline", { points: symPolyPoints(line), fill: "none", stroke: "transparent", "stroke-width": 3.8, "pointer-events": "stroke", "data-shape-index": index }));
      }
    }
    for (const [name, p] of Object.entries(pins)) {
      const [x, y] = edgePin(p, 100, 100), active = name === selectedPin, ink = active ? themePaint("accent") : themePaint("output");
      svg.append(sv("polyline", { points: symPolyPoints(leadPoints(p, 100, 100)), stroke: ink, fill: "none", "stroke-width": strokeNumber(0.6 * previewFactor), "pointer-events": "none" }));
      const data = part => (interactive ? { "data-anchor-pin": name, "data-anchor-part": part } : {});
      const visible = interactive && active ? 2.1 : 1.5;
      svg.append(sv("rect", { x: x - visible, y: y - visible, width: 2 * visible, height: 2 * visible, fill: interactive ? themePaint("background") : ink, stroke: ink, "stroke-width": 0.7, ...data("edge") }));
      if (interactive) {
        svg.append(sv("circle", { cx: p.x, cy: p.y, r: active ? 1.6 : 1, fill: ink, ...data("attach") }));
        const side = p.side, vertical = side === "top" || side === "bottom";
        svg.append(sv("text", {
          x: x + (vertical ? 0 : side === "left" ? 3 : -3),
          y: y + (vertical ? (side === "top" ? -3 : 5) : -2),
          "text-anchor": vertical ? "middle" : side === "left" ? "start" : "end",
          fill: ink, "font-size": 3.3, "pointer-events": "none"
        }, shortText(name, 16)));
      }
    }
  }

  function pathBounds(path) {
    const xx = path.map(p => p[0]), yy = path.map(p => p[1]);
    return [Math.min(...xx), Math.min(...yy), Math.max(...xx), Math.max(...yy)];
  }

  function paintSymbolHandles() {
    const line = paths[shapeSelection];
    if (symbolDrawMode !== "select" || !line?.length) return;
    const grouped = componentFor(shapeSelection);
    const ink = themePaint("accent"), bg = themePaint("background"), [x, y, u, v] = componentBounds(shapeSelection);
    if (u - x >= 1 && v - y >= 1) {
      symPreview.append(sv("rect", { x, y, width: u - x, height: v - y, fill: "none", stroke: ink, "stroke-width": 0.3, "stroke-dasharray": "1.3 1", "pointer-events": "none" }));
      for (const [i, [a, b]] of [[x - 2, y - 2], [u + 2, y - 2], [u + 2, v + 2], [x - 2, v + 2]].entries())
        symPreview.append(sv("rect", { x: a - 1.05, y: b - 1.05, width: 2.1, height: 2.1, fill: bg, stroke: ink, "stroke-width": 0.45, "data-shape-resize": i }));
    }
    if (grouped) return;
    const closed = line.length > 2 && samePoint(line[0], line.at(-1));
    const vertices = line.length > 16 ? [0, Math.floor(line.length / 4), Math.floor(line.length / 2), Math.floor(line.length * 3 / 4)] : line.map((_, i) => i);
    for (const i of vertices) {
      if (closed && i === line.length - 1) continue;
      const [cx, cy] = line[i];
      symPreview.append(sv("circle", { cx, cy, r: 1.2, fill: bg, stroke: ink, "stroke-width": 0.5, "data-geometry-handle": i }));
    }
  }

  function drawPreview() {
    symPreview.replaceChildren();
    const step = symbolSnap ? symbolStep : 10, defs = sv("defs"), pat = sv("pattern", { id: "symbol-editor-grid", patternUnits: "userSpaceOnUse", width: step, height: step });
    pat.append(sv("circle", { r: step < 5 ? 0.22 : 0.34, fill: themePaint("major") }));
    defs.append(pat);
    symPreview.append(defs, sv("rect", { x: 0, y: 0, width: 100, height: 100, fill: "url(#symbol-editor-grid)", stroke: themePaint("major"), "stroke-width": 0.35, "data-symbol-blank": "yes" }));
    renderSymbolPreview(symPreview, paths, anchors, anchorPin);
    paintSymbolHandles();
    if (symDraft?.length) {
      const preview = (!symDrag && symbolDrawMode === "poly" && symTail) ? [...symDraft, symTail] : symDraft;
      symPreview.append(sv("polyline", { points: symPolyPoints(preview), fill: "none", stroke: themePaint("accent"), "stroke-width": 0.75, "stroke-dasharray": "2 1", "pointer-events": "none" }));
    }
    $("symbolUndo").disabled = symDraft ? !symDraft.length : !symUndo.length;
    $("symbolRedo").disabled = !symRedo.length || !!symDraft;
    $("symbolDeleteShape").disabled = shapeSelection < 0;
    $("symbolSplitComponent").disabled = !componentFor(shapeSelection);
    $("symbolComposeNote").textContent = componentFor(shapeSelection) ? "选中组件：可整体移、缩放；拆分后编辑各轮廓。" :
      paths.length + " / " + MAX_SYMBOL_PATHS + " 条轮廓，" + components.length + " 个组件。";
    $("clearStrokes").disabled = !paths.length;
    $("symbolFinish").disabled = symbolDrawMode !== "poly" || (symDraft?.length ?? 0) < 2;
    $("symbolEditorHint").textContent = SYMBOL_HELP[symbolDrawMode];
  }

  function setDrawMode(mode) {
    if (symDrag) return;
    symbolDrawMode = mode; symDraft = null; symTail = null;
    if (mode !== "select") shapeSelection = -1;
    for (const tool of $("symbolDraw").querySelectorAll("[data-symbol-tool]"))
      tool.setAttribute("aria-pressed", String(tool.dataset.symbolTool === mode));
    symPreview.dataset.mode = mode;
    symWarn();
    drawPreview();
  }

  function showDraw() { $("symbolDraw").hidden = $("symbolKind").value !== "custom"; drawPreview(); }

  function renderPinRows() {
    const target = $("anchorList"), tabs = $("symbolPinList"), pins = editorPins();
    target.replaceChildren(); tabs.replaceChildren();
    for (const p of pins) {
      const button = btn(p.name, () => {
        anchorPin = p.name; setDrawMode("pin"); renderPinRows();
        tabs.querySelector('button[aria-pressed="true"]')?.focus({ preventScroll: true });
      });
      button.setAttribute("aria-pressed", String(p.name === anchorPin));
      button.title = p.direction === "output" ? "输出" : p.direction === "inout" ? "双向" : "输入";
      tabs.append(button);
    }
    const p = pins.find(pin => pin.name === anchorPin), current = anchors[anchorPin];
    if (p && current) {
      const group = document.createElement("div"); group.className = "custom-pin-editor";
      group.dataset.customPin = p.name;
      group.append(txtHtml("h4", p.name + " · " + (p.direction === "output" ? "输出" : p.direction === "inout" ? "双向" : "输入")));
      const label = txtHtml("label", "引出边"), select = document.createElement("select");
      select.setAttribute("aria-label", p.name + " 引出边");
      for (const [k, v] of SYMBOL_SIDES) select.append(new Option(v, k, false, k === current.side));
      select.onchange = () => { const before = symbolSnapshot(); current.side = select.value; symMark(before); };
      label.append(select); group.append(label);
      for (const [key, caption] of [["offset", "边位置 %"], ["x", "接点 X %"], ["y", "接点 Y %"]]) {
        const input = field(group, caption + " " + p.name, "number", symRound(current[key]), v => {
          const before = symbolSnapshot(); current[key] = v; symMark(before);
        }, 0, 100, 0.01);
        input.dataset.anchorValue = key;
      }
      target.append(group);
    }
    drawPreview();
  }

  function loadSymbol() {
    const s = getScene();
    const type = $("symbolCell").value, def = s.symbols[type], pins = editorPins();
    $("symbolKind").value = def?.kind ?? "box";
    paths = structuredClone(def?.paths ?? []);
    const consumed = new Set();
    components = Array.isArray(def?.components) ? def.components.filter(ids =>
      Array.isArray(ids) && ids.length && ids.every(i=>Number.isInteger(i)&&i>=0&&i<paths.length&&!consumed.has(i)) &&
      new Set(ids).size===ids.length && ids.every(i=>(consumed.add(i),true))
    ).map(ids=>ids.slice()) : [];
    anchors = symbolAnchorRows(pins);
    if (def?.kind === "custom" && def.placement === "exact") {
      for (const [name, record] of Object.entries(def.anchors ?? {})) {
        if (!Object.hasOwn(anchors, name)) continue;
        anchors[name] = typeof record === "number" ? { ...anchors[name], offset: record, y: record } : structuredClone(record);
      }
    } else if (def?.kind === "custom") {
      const w = 170, h = Math.max(70, 48 + 20 * Math.max(pins.filter(p => p.direction === "output").length, pins.filter(p => p.direction !== "output").length));
      paths = paths.map(line => line.map(([x, y]) => [(27 + 1.16 * x) * 100 / w, (36 + (h - 45) * y / 100) * 100 / h]));
      for (const [name, record] of Object.entries(anchors)) {
        const old = def.anchors?.[name] ?? record.offset;
        const y = (38 + (h - 49) * old / 100) * 100 / h;
        anchors[name] = { ...record, offset: y, x: (record.side === "right" ? 143 : 27) * 100 / w, y };
      }
    }
    anchorPin = pins[0]?.name ?? ""; shapeSelection = -1; symDrag = null; symUndo = []; symRedo = [];
    const normal = pins.filter(p => p.direction === "input"), out = pins.filter(p => p.direction === "output");
    $("customMux").disabled = normal.length !== 3 || out.length !== 1 || pins.length !== 4;
    $("saveSymbol").disabled = !type;
    $("symbolSnap").checked = symbolSnap; $("symbolStep").value = String(symbolStep); $("symbolStep").disabled = !symbolSnap;
    refreshLibrarySources();
    setDrawMode("select"); renderPinRows(); showDraw();
    symType = type; symBaseline = symbolState();
  }

  function openSymbol(type) {
    const s = getScene();
    const choices = Object.keys(s?.symbol_types ?? {}).sort();
    if (!choices.length) { status("先导入带 Liberty 的网表，或打开包含黑盒单元的工程。", true); return; }
    opt($("symbolCell"), choices, choices.includes(type) ? type : choices[0]);
    loadSymbol();
    symDialog.showModal();
  }

  async function closeSymbolEditor() {
    if (symbolState() === symBaseline || await uiConfirm("放弃未保存的符号修改？", { title: "未保存的修改", okText: "放弃修改", danger: true }))
      symDialog.close();
  }

  $("symbolLibrary").onclick = () => openSymbol($("stdTypes").value);
  $("symbolCell").onchange = async () => {
    if (symbolState() !== symBaseline && !(await uiConfirm("放弃未保存的符号修改并切换单元？", { title: "切换单元", okText: "放弃并切换", danger: true }))) {
      $("symbolCell").value = symType;
      return;
    }
    loadSymbol();
  };
  $("symbolKind").onchange = () => { setDrawMode("select"); showDraw(); };
  $("closeSymbol").onclick = closeSymbolEditor;
  symDialog.addEventListener("cancel", e => { e.preventDefault(); closeSymbolEditor(); });
  for (const tool of $("symbolDraw").querySelectorAll("[data-symbol-tool]")) {
    tool.onclick = () => { setDrawMode(tool.dataset.symbolTool); symPreview.focus({ preventScroll: true }); };
  }
  $("symbolSnap").onchange = () => {
    symbolSnap = $("symbolSnap").checked; localStorage.setItem("dc-symbol-snap", symbolSnap ? "on" : "off");
    $("symbolStep").disabled = !symbolSnap; drawPreview();
  };
  $("symbolStep").onchange = () => { symbolStep = Number($("symbolStep").value); localStorage.setItem("dc-symbol-step", String(symbolStep)); drawPreview(); };
  let librarySources = new Map();
  function refreshLibrarySources() {
    const select = $("symbolSource"), prior = select.value;
    librarySources = new Map();
    select.replaceChildren();
    for (const [title, entries] of reusableSymbols(getScene())) {
      if (!entries.length) continue;
      const group = document.createElement("optgroup"); group.label = title;
      for (const item of entries) {
        const id = title + ":" + item.type;
        librarySources.set(id, item);
        group.append(new Option(item.label + (item.kind === "box" ? "（未绑定 · 方框）" : ""), id));
      }
      select.append(group);
    }
    if (librarySources.has(prior)) select.value = prior;
    previewLibrarySource();
  }

  function previewLibrarySource() {
    const source = librarySources.get($("symbolSource").value), preview = $("symbolSourcePreview");
    let outlines = [];
    try { outlines = libraryGeometry(source); } catch { /* invalid/unsupported geometry not selectable */ }
    preview.replaceChildren();
    if (outlines.length) {
      const all = outlines.flat();
      const [x,y,u,v] = pathBounds(all);
      preview.setAttribute("viewBox", [x-4,y-4,Math.max(8,u-x+8),Math.max(8,v-y+8)].join(" "));
      renderSymbolPreview(preview, outlines, {});
    }
    $("insertSymbolComponent").disabled = $("insertSymbolPieces").disabled = !outlines.length;
  }
  function insertLibrarySymbol(grouped) {
    if (symDrag || $("symbolKind").value !== "custom") return;
    let outlines = [];
    try { outlines = placeLibraryGeometry(librarySources.get($("symbolSource").value),paths); }
    catch { symWarn("这个符号目前没有可插入的轮廓。"); return; }
    if (!outlines.length) return;
    if (paths.length + outlines.length > MAX_SYMBOL_PATHS) { symWarn("插入后会超过 " + MAX_SYMBOL_PATHS + " 条轮廓上限。"); return; }
    const before = symbolSnapshot(), first = paths.length;
    paths.push(...outlines);
    if (grouped) components.push(outlines.map((_,i)=>first+i));
    shapeSelection = first;
    setDrawMode("select"); symMark(before);
    symPreview.focus({preventScroll:true});
  }
  $("symbolSource").onchange = previewLibrarySource;
  $("insertSymbolComponent").onclick = () => insertLibrarySymbol(true);
  $("insertSymbolPieces").onclick = () => insertLibrarySymbol(false);
  $("symbolSplitComponent").onclick = () => {
    const component = componentFor(shapeSelection);
    if (!component || symDrag) return;
    const before = symbolSnapshot();
    components = components.filter(x=>x!==component);
    symMark(before); symPreview.focus({preventScroll:true});
  };

  $("customMux").onclick = () => {
    const pins = editorPins(), inputs = pins.filter(p => p.direction === "input"), output = pins.find(p => p.direction === "output");
    if (inputs.length !== 3 || !output) return;
    const before = symbolSnapshot(), control = inputs.find(p => /^(s([01])?|sel(ect)?|ctrl|s_i)$/i.test(p.name)) ?? inputs[2];
    const [a, b] = inputs.filter(p => p !== control);
    components = [];
    paths = [[[29, 18], [77, 33], [77, 64], [29, 79], [29, 18]]];
    anchors[a.name] = { side: "left", offset: 36, x: 29, y: 36 };
    anchors[b.name] = { side: "left", offset: 59, x: 29, y: 59 };
    anchors[control.name] = { side: "bottom", offset: 54, x: 54, y: 71.19 };
    anchors[output.name] = { side: "right", offset: 49, x: 77, y: 49 };
    anchorPin = control.name; shapeSelection = -1; setDrawMode("pin"); symMark(before); renderPinRows();
  };

  function symPoint(e) {
    const xy = new DOMPoint(e.clientX, e.clientY).matrixTransform(symPreview.getScreenCTM().inverse());
    return [xy.x, xy.y];
  }
  const symCoordinate = (n, unsnapped) => p100(symRound(symbolSnap && !unsnapped ? Math.round(n / symbolStep) * symbolStep : n));
  function symAnchorMove(e, part) {
    const a = anchors[anchorPin]; if (!a) return;
    const [rawX, rawY] = symPoint(e), [x, y] = [rawX, rawY].map(n => symCoordinate(n, e.altKey));
    if (part === "edge") {
      const side = [["left", rawX], ["right", 100 - rawX], ["top", rawY], ["bottom", 100 - rawY]].sort((m, n) => m[1] - n[1])[0][0];
      a.side = side; a.offset = side === "left" || side === "right" ? y : x;
    } else { a.x = x; a.y = y; }
  }
  function symCreate(kind, start, end) {
    const [x, y] = start, [u, v] = end;
    if (kind === "line") return [start, end];
    if (kind === "rect") return [start, [u, y], end, [x, v], start];
    const cx = (x + u) / 2, cy = (y + v) / 2, rx = Math.abs(u - x) / 2, ry = Math.abs(v - y) / 2;
    const oval = Array.from({ length: 32 }, (_, i) => [symRound(cx + rx * Math.cos(i * Math.PI / 16)), symRound(cy + ry * Math.sin(i * Math.PI / 16))]);
    return [...oval, oval[0]];
  }
  function addSymbolOutline(line) {
    const valid = line?.filter((point, i) => !i || !samePoint(point, line[i - 1])) ?? [];
    if (valid.length < 2) { drawPreview(); return; }
    if (paths.length >= MAX_SYMBOL_PATHS) { symWarn("自绘符号最多保留 " + MAX_SYMBOL_PATHS + " 条轮廓。"); drawPreview(); return; }
    const before = symbolSnapshot(); paths.push(valid); shapeSelection = paths.length - 1; setDrawMode("select"); symMark(before);
  }
  function finishSymbolPolyline() {
    const line = symDraft; symDraft = null; symTail = null;
    if (line?.length >= 2) addSymbolOutline(line); else drawPreview();
  }
  function startSymDrag(e, data) {
    symDrag = { ...data, before: symbolSnapshot(), origin: symPoint(e), screen: [e.clientX, e.clientY], moved: false, pointerId: e.pointerId };
    symPreview.setPointerCapture(e.pointerId);
  }
  symPreview.addEventListener("pointerdown", e => {
    if (e.button !== 0 || symDrag) return;
    symPreview.focus({ preventScroll: true });
    const target = e.target.dataset;
    const point = symPoint(e).map(v => symCoordinate(v, e.altKey));
    if (symbolDrawMode === "poly") {
      if (!symDraft) symDraft = [];
      if (symDraft.length < 48 && (!symDraft.length || !samePoint(symDraft.at(-1), point))) symDraft.push(point);
      if (symDraft.length === 48 || e.detail >= 2) finishSymbolPolyline(); else { symTail = null; drawPreview(); }
      return;
    }
    if (["line", "rect", "ellipse"].includes(symbolDrawMode)) { startSymDrag(e, { kind: "draw", tool: symbolDrawMode, start: point }); return; }
    if (target.anchorPin && (symbolDrawMode === "select" || symbolDrawMode === "pin")) {
      anchorPin = target.anchorPin; shapeSelection = -1;
      startSymDrag(e, { kind: "pin", part: target.anchorPart }); renderPinRows(); return;
    }
    if (symbolDrawMode === "pin" && anchorPin) { const before = symbolSnapshot(); symAnchorMove(e, "attach"); symMark(before); renderPinRows(); return; }
    if (symbolDrawMode !== "select") return;
    const vertex = target.geometryHandle, resize = target.shapeResize, shape = target.shapeIndex;
    if (vertex !== undefined && paths[shapeSelection]) { startSymDrag(e, { kind: "vertex", shape: shapeSelection, vertex: Number(vertex) }); return; }
    if (resize !== undefined && paths[shapeSelection]) { startSymDrag(e, { kind: "resize", shape: shapeSelection, corner: Number(resize) }); return; }
    if (shape !== undefined) { shapeSelection = Number(shape); startSymDrag(e, { kind: "move", shape: shapeSelection }); drawPreview(); return; }
    shapeSelection = -1; drawPreview();
  });
  symPreview.addEventListener("pointermove", e => {
    if (!symDrag) {
      if (symbolDrawMode === "poly" && symDraft) { symTail = symPoint(e).map(n => symCoordinate(n, e.altKey)); drawPreview(); }
      return;
    }
    const d = symDrag; if (e.pointerId !== d.pointerId) return;
    d.moved ||= Math.hypot(e.clientX - d.screen[0], e.clientY - d.screen[1]) > 2;
    if (!d.moved) return;
    const raw = symPoint(e), at = raw.map(n => symCoordinate(n, e.altKey));
    if (d.kind === "draw") symDraft = symCreate(d.tool, d.start, at);
    else if (d.kind === "pin") symAnchorMove(e, d.part);
    else {
      const old = d.before.paths[d.shape], indices = memberShapes(d.shape);
      const [x, y, u, v] = pathBounds(indices.flatMap(i=>d.before.paths[i]));
      if (d.kind === "move") {
        const delta = raw.map((n, i) => { const diff = n - d.origin[i]; return symRound(symbolSnap && !e.altKey ? Math.round(diff / symbolStep) * symbolStep : diff); });
        const dx = Math.min(100 - u, Math.max(-x, delta[0])), dy = Math.min(100 - v, Math.max(-y, delta[1]));
        for(const i of indices) paths[i] = d.before.paths[i].map(([a,b])=>[symRound(a+dx),symRound(b+dy)]);
      } else if (d.kind === "vertex") {
        const local = old.map(t => t.slice()); local[d.vertex] = at;
        if (d.vertex === 0 && old.length > 2 && samePoint(old[0], old.at(-1))) local[local.length - 1] = at;
        paths[d.shape] = local;
      } else if (u - x >= 1 && v - y >= 1) {
        const corner = [[x, y], [u, y], [u, v], [x, v]][d.corner], pivot = [[u, v], [x, v], [x, y], [u, y]][d.corner];
        const moved = corner.map((n, i) => symCoordinate(n + raw[i] - d.origin[i], e.altKey));
        const size = moved.map((n, i) => {
          const prior = corner[i] - pivot[i], span = (n - pivot[i]) * Math.sign(prior);
          return Math.max(1, Math.abs(prior) < 1 ? 1 : span) / Math.abs(prior);
        });
        for(const index of indices) paths[index] = d.before.paths[index].map(point => point.map((n, i) => p100(symRound(pivot[i] + (n - pivot[i]) * size[i]))));
      }
    }
    drawPreview();
  });
  symPreview.addEventListener("pointerup", e => {
    const d = symDrag; if (!d || e.pointerId !== d.pointerId) return;
    symDrag = null;
    if (d.kind === "draw") {
      const line = symDraft; symDraft = null;
      if (!d.moved || !line) { drawPreview(); return; }
      if (d.tool !== "line") { const [x, y, u, v] = pathBounds(line); if (u - x < 0.5 || v - y < 0.5) { drawPreview(); return; } }
      addSymbolOutline(line); return;
    }
    if (d.moved) symMark(d.before);
    if (d.kind === "pin") renderPinRows(); else drawPreview();
  });
  function cancelSymbolDrag() {
    if (!symDrag) return false;
    const d = symDrag; ({ paths, anchors, components } = d.before); symDrag = null; symDraft = null;
    if (symPreview.hasPointerCapture(d.pointerId)) symPreview.releasePointerCapture(d.pointerId);
    renderPinRows(); return true;
  }
  symPreview.addEventListener("pointercancel", cancelSymbolDrag);
  symPreview.addEventListener("dblclick", e => { if (symbolDrawMode === "poly") { e.preventDefault(); finishSymbolPolyline(); } });
  $("symbolFinish").onclick = finishSymbolPolyline;
  $("symbolUndo").onclick = () => symHistory(false);
  $("symbolRedo").onclick = () => symHistory(true);
  function deleteSymbolShape() {
    if (shapeSelection < 0) return;
    const before = symbolSnapshot(), removed = new Set(memberShapes(shapeSelection));
    const mapping = new Map(), kept = [];
    paths.forEach((line,i)=>{if(!removed.has(i)){mapping.set(i,kept.length);kept.push(line);}});
    paths = kept;
    components = components.map(ids=>ids.filter(i=>mapping.has(i)).map(i=>mapping.get(i))).filter(ids=>ids.length);
    shapeSelection = -1; symMark(before);
  }
  $("symbolDeleteShape").onclick = deleteSymbolShape;
  $("clearStrokes").onclick = () => { const before = symbolSnapshot(); paths = []; components = []; shapeSelection = -1; symMark(before); };
  symDialog.addEventListener("keydown", e => {
    if ($("symbolDraw").hidden || e.target.closest("input,select,textarea,[contenteditable]")) return;
    const key = e.key.toLowerCase();
    if (key === "escape") {
      if (cancelSymbolDrag()) { e.preventDefault(); return; }
      if (symDraft) { e.preventDefault(); symDraft = null; symTail = null; drawPreview(); return; }
      if (symbolDrawMode !== "select" || shapeSelection >= 0) { e.preventDefault(); shapeSelection = -1; setDrawMode("select"); return; }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (key === "z" || key === "y")) { e.preventDefault(); if (!e.repeat) symHistory(e.shiftKey || key === "y"); return; }
    if (key === "backspace" && symDraft) { e.preventDefault(); symHistory(false); return; }
    if (key === "delete" && shapeSelection >= 0) { e.preventDefault(); deleteSymbolShape(); }
    if (key === "enter" && symbolDrawMode === "poly" && e.target === symPreview) { e.preventDefault(); finishSymbolPolyline(); }
  });
  $("symbolForm").onsubmit = async e => {
    e.preventDefault(); if (symDrag) return;
    if (symbolDrawMode === "poly" && symDraft) { finishSymbolPolyline(); return; }
    const type = $("symbolCell").value, kind = $("symbolKind").value, valid = paths.filter(line => line.length >= 2);
    if (kind === "custom") {
      if (!valid.length) { symWarn("先画一条轮廓，或使用 MUX 模板。"); return; }
      const used = new Map();
      for (const [pin, anchor] of Object.entries(anchors)) {
        const where = edgePin(anchor, 100, 100).map(symRound).join(",");
        if (used.has(where)) { symWarn("引脚 " + used.get(where) + " 与 " + pin + " 的外部端口重叠，请移动其中一个。"); return; }
        used.set(where, pin);
      }
    }
    const value = kind === "box" ? null : kind === "custom" ? { kind, paths: valid, anchors, components, placement: "exact" } : { kind };
    if (await ops([{ op: "symbol", type, value }])) symDialog.close();
    else symWarn($("status").textContent);
  };

  return { openSymbol, renderSymbolPreview, showDraw };
}
