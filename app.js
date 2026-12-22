import {createPortManager} from '/ui/port-manager.js?v=0.5.0-canvas1';
let portManager=null;
import {appendWirePoint, rebaseBranch, cutBranch} from "/ui/manual-wire-drawing.js";
import { createPictureWires } from "/ui/picture-wires.js";
import { replayRoute, fixedOccupancy, sharedConflict, singleAutoRoute, savedLayout, spanning,
  privateTail, manualTaps, followTrunkTaps, reassignJunctionChildren, materializeJunctionChildren, materializeJunctionPath } from "/ui/fixed-routes.js";
import { kdbWireSignals } from "/ui/kdb-display.js";
import { windowApiPath } from "/ui/project-window.js";
import { mountWorkspaceTabs } from "/workspace-tabs.js";
import { createShortcutPanel } from "/shortcuts.js";
import { sv, icon, iconButton, hydrateIcons } from "/ui/icons.js";
import { showToast, uiConfirm, uiPrompt, uiAlert } from "/ui/toast.js";
import { renderVerilogHtml } from "/ui/verilog-highlight.js";
import { mountViewBookmarks } from "/ui/view-bookmarks.js";
import { encodeDrawing, decodeDrawing } from "/ui/offline-drawing-codec.js";
import { createMinimap } from "/ui/minimap.js";
import { openContextMenu, closeContextMenu } from "/ui/context-menu.js";
import { createCommandPalette } from "/ui/command-palette.js";
import { mountLayoutSplitters } from "/ui/layout-splitters.js";
import { mountDraggableDock } from "/ui/dock-drag.js";
import { createSymbolEditor } from "/ui/symbol-editor.js";
import {
  WIRE_EPS, MAX_TRACKS, ROUTE_NORMALS, pathPoints, isWholeEdge, wireRays,
  routeBody, routeLegs, compactOrthogonal, simpleRouteSpec, validManualConnector, isWireT,
  wireBook, rememberRoute, pathCrowding, reserveJunction, reserveTerminal, exteriorLead,
  drawnLength, drawnCost, autoConnector, obstacleRoute, orderedJunctionEdges,
  junctionProjection, projectJunction, wireCorner, sharedWireBranch, fastDragRoute
} from "/ui/routing.js";
import {
  COMPARATOR_GLYPHS, GATES, DFF_VARIANTS, DEFAULT_WIDTH,
  MODULE_PORT_WIDTH, MODULE_PORT_LABEL_GAP, MODULE_PORT_BODY_GAP,
  shortText, strokeNumber, labelWidth, signalLabel, modulePortLabel,
  fitModuleLabel, pinRows, cellPins, inferredOperator, gateIcon,
  terminalGeometry, buildLogicSymbol, buildInferredSymbol, buildModuleBox
} from "/ui/symbols.js";

const $ = id => document.getElementById(id);
const liveKdbMode = location.pathname === "/workspace/verdi";
const editorParked = () => !liveKdbMode && document.body.dataset.workspace === "verdi";
const canvas = $("canvas");
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const idKey = (...a) => JSON.stringify(a);

function btn(text, fn) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  b.onclick = fn;
  return b;
}
function opt(el, values, cur) {
  el.replaceChildren(...values.map(x => new Option(x, x, false, x === cur)));
}
function txtHtml(tag, value) {
  const el = document.createElement(tag);
  el.textContent = value;
  return el;
}

// Hydrate icons & dialog close buttons
hydrateIcons(document);
const shortcuts = createShortcutPanel(document);
for (const el of document.querySelectorAll("dialog:not(.cmd-dialog)")) {
  const h2 = el.querySelector("h2");
  if (!h2 || h2.querySelector(".dialog-close")) continue;
  const close = btn("", () => el.close());
  close.className = "icon-only dialog-close";
  iconButton(close, "close", "关闭");
  h2.append(close);
}

// Motion preferences
const root = document.documentElement;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const timing = { fast: 155, soft: 245, off: 0 };
let motionLevel = localStorage.getItem("dc-motion") || "fast";
if (!Object.hasOwn(timing, motionLevel)) motionLevel = "fast";
let duration = 0;
function updateMotion() {
  duration = reduced.matches ? 0 : timing[motionLevel];
  root.dataset.motion = duration ? motionLevel : "off";
  root.style.setProperty("--motion", duration + "ms");
  $("motionLevel").value = motionLevel;
  $("motionHelp").textContent = reduced.matches ? "已按系统的减少动态效果设置关闭动效。" : "选择缩放和切换速度。拖动与连线即时响应。";
}
$("motionLevel").onchange = e => {
  motionLevel = Object.hasOwn(timing, e.target.value) ? e.target.value : "fast";
  localStorage.setItem("dc-motion", motionLevel);
  updateMotion();
};
reduced.addEventListener("change", updateMotion);
updateMotion();

// Core workbench state
let s = null, rev = 0, mod = "", selected = "", mode = "pointer", draft = null, filter = "", focus = "";
let drag = null, busy = false, spacePan = false;
let canUndo = false, canRedo = false;
const arrangedKeys = new Map();
let selectedPort = "", selectedFigure = "", selectedOpenWire = "", selectedRoute = null, figureTool = "", draftFigure = null, canvasClipboard = null;
const WIRE_INKS = ["#e9434e", "#31a879", "#459aff", "#eea940", "#a774e8", "#1bafbd", "#e66caa", "#83a93e"];
const wireMarksByModule = new Map(), wireHints = new Map();
const hiddenSignalsByModule = new Map();
let signalVisibilitySelection = null;

// Rendered SVG layers & cached route geometry for O(degree) style/selection & drag updates
const svgLayers = { grid: null, wires: null, selectedLegs: null, junctions: null, cells: null, pins: null, figures: null, overlay: null, focusWires: null, wireEnds: null };
let renderedEdges = new Map();     // key -> { pathEl, a, b, w, an, bn, netMeta, full, blocked, branch, join, hint, owner, ax, ay, bx, by, ss, ts }
let renderedCells = new Map();     // cellName -> { groupEl, c, rows, bodyEl, instLabelEl, regCapEl }
let renderedPoints = new Map();    // pid -> [x, y, p]
let renderedPinEls = new Map();    // pid -> { el, x, y, p, kind }
let sceneIndex = null;             // pre-indexed scene adjacency & pin maps for O(degree) click/drag
let dragRaf = 0, pendingDragEvent = null, minimapRaf = 0;
function ownerKey(kind, name) { return kind + "\0" + name; }
function wireMarksSignature() {
  const m = wireMarksByModule.get(mod);
  if (!m?.size) return "";
  let sig = String(m.size);
  for (const [k, v] of m) sig += "|" + k + "=" + v;
  return sig;
}
function scheduleMinimapRender() {
  if (minimapRaf || $("minimapCard")?.hidden) return;
  minimapRaf = requestAnimationFrame(() => { minimapRaf = 0; minimap.render(); });
}

// Wire tooltip
let shownWireHint = "";
const wireTooltip = document.createElement("div");
wireTooltip.className = "wire-tooltip";
wireTooltip.id = "wireTooltip";
wireTooltip.hidden = true;
wireTooltip.setAttribute("role", "tooltip");
document.body.append(wireTooltip);
function hideWireTooltip() { shownWireHint = ""; wireTooltip.hidden = true; }
function wireHint(meta, from, to) {
  const shown = meta?.name || from || to || "未命名网络";
  const ports = meta?.ports ?? [];
  return (meta?.constant ? "常量 " : ports.includes(shown) ? "端口 " : "网络 ") + shown +
    (ports.some(p => p !== shown) ? " ｜ 端口 " + ports.filter(p => p !== shown).join("、") : "");
}
// Use endpoint identities, not string parsing of dotted instance or signal names.
function endpointHover(kind, name, pin, p) {
  const heading = kind === "p" ? "模块端口" : kind === "k" ? "常量端" : "引脚";
  const live = liveKdbMode || s?.verdi_snapshot;
  const knownNative = Object.hasOwn(p, "native_net");
  const displayed = p.native_name || (kind === "c" ? pin : name);
  const network = knownNative ? p.native_net : p.net;
  const unnamed = n => String(n).replace(/(^|[,{])#(\d+)(?=[,}]|$)/g, "$1未命名位#$2");
  const dir = { input: "输入", output: "输出", inout: "双向" }[p.direction];
  const range = Array.isArray(p.range) && p.range.length === 2 ? " [" + p.range.join(":") + "]" : "";
  const lines = [heading + "：" + (kind === "k" ? p.net : displayed)];
  // Old KDB snapshots have only display aliases. Never imply that missing means disconnected.
  const missing = live ? "当前数据库视图未提供可确认的网络" : "未连接";
  lines.push("所属网络：" + (network ? unnamed(network) : missing));
  if (dir || p.width) lines.push([dir, p.width ? p.width + " 位" + range : ""].filter(Boolean).join(" · "));
  if (kind === "c") lines.push("实例：" + (p.ownerCaption || name));
  return lines.join("\n");
}

canvas.addEventListener("pointermove", e => {
  if (s && !drag) {
    const p = pt(e);
    $("cursorCoords").textContent = `X ${Math.round(p.x)}  Y ${Math.round(p.y)}`;
  }
  if (drag || busy || e.buttons || e.pointerType === "touch") { hideWireTooltip(); return; }
  const marker = e.target.closest?.("[data-endpoint-key],[data-pin-lead]");
  const cell = marker?.closest("[data-cell]");
  const endpointKey = marker?.dataset.endpointKey ?? (cell && marker?.dataset.pinLead ? idKey("c",cell.dataset.cell,marker.dataset.pinLead) : null);
  const el = e.target.closest?.("[data-route-hit],[data-wire-tap],[data-route]");
  const key = endpointKey ?? el?.dataset.routeHit ?? el?.dataset.wireTap ?? el?.dataset.route;
  // Repeated pointer events within the same target never scan the netlist.
  const point = endpointKey && renderedPoints.get(endpointKey);
  const text = shownWireHint === key && !wireTooltip.hidden ? wireTooltip.textContent :
    point ? endpointHover(...JSON.parse(endpointKey),point[2]) : wireHints.get(key);
  if (!text) { hideWireTooltip(); return; }
  if (shownWireHint !== key) { shownWireHint = key; wireTooltip.textContent = text; wireTooltip.hidden = false; }
  const x = Math.max(6, Math.min(e.clientX + 14, innerWidth - wireTooltip.offsetWidth - 8));
  const down = e.clientY + 16;
  const y = down + wireTooltip.offsetHeight + 6 < innerHeight ? down : Math.max(4, e.clientY - wireTooltip.offsetHeight - 10);
  wireTooltip.style.left = x + "px";
  wireTooltip.style.top = y + "px";
});
canvas.addEventListener("pointerleave", () => { hideWireTooltip(); $("cursorCoords").textContent = ""; });
canvas.addEventListener("pointerdown", hideWireTooltip, true);
window.addEventListener("blur", hideWireTooltip);

// Theme, Monochrome, Strokes & Grid settings
const FIGURE_NAMES = { line: "直线", rect: "矩形", ellipse: "椭圆", text: "文本框" };
let light = localStorage.getItem("dc-theme") === "light";
let monochrome = localStorage.getItem("dc-monochrome") === "on";
let minimapVisible = localStorage.getItem("dc-minimap") === "on";
let nativeKdb = false;
const DEFAULT_STROKES = Object.freeze({ gate: 2.1, standard: 1.6, module: 1.15, wire: 1.6 });
const strokeInputs = { gate: "strokeGate", standard: "strokeStandard", module: "strokeModule", wire: "strokeWire" };
const validStroke = n => typeof n === "number" && Number.isFinite(n) && n >= 0.5 && n <= 6;
function loadStrokeWidths() {
  const widths = { ...DEFAULT_STROKES };
  try {
    const saved = JSON.parse(localStorage.getItem("dc-stroke-widths") || "{}");
    for (const category of Object.keys(widths)) if (validStroke(saved?.[category])) widths[category] = saved[category];
  } catch {}
  return widths;
}
let strokeWidths = loadStrokeWidths();
const cellStroke = c => strokeWidths[c.child ? "module" : s?.generic_cell_types?.includes(c.type) ? "gate" : "standard"];
const previewStroke = cat => strokeNumber(1.6 * strokeWidths[cat] / DEFAULT_STROKES[cat]);
let uniformWires = localStorage.getItem("dc-uniform-wire") === "on";
let wireBaseInk = localStorage.getItem("dc-wire-ink");
if (!/^#[0-9a-f]{6}$/i.test(wireBaseInk || "")) wireBaseInk = "#37699b";
const normalWireInk = () => uniformWires && !monochrome ? wireBaseInk : paint("wire");
const validWireOpacity = n => Number.isInteger(n) && n >= 10 && n <= 100;
const savedWireOpacity = Number(localStorage.getItem("dc-wire-opacity-percent"));
let wireOpacityPercent = validWireOpacity(savedWireOpacity) ? savedWireOpacity : null;
const wireBaseOpacity = legacy => wireOpacityPercent === null ? legacy : wireOpacityPercent / 100;
const electricalOpacity = (matches, active, current, ink) =>
  filter && !matches && !current ? 0.14 : active || current || monochrome || ink ? 1 : wireBaseOpacity(uniformWires ? 1 : 0.86);
const electricalStroke = (bits, active) => strokeNumber(strokeWidths.wire * (!uniformWires && bits > 1 ? 1.75 : 1) * (active ? 1.38 : 1));
function refreshStrokeSettings() {
  $("uniformWireColor").value = wireBaseInk;
  $("wireOpacityPercent").value = wireOpacityPercent ?? "";
  $("uniformWireActive").textContent = uniformWires ? "所有普通电气连线已统一" : "按主题和位宽绘制";
  for (const [cat, id] of Object.entries(strokeInputs)) $(id).value = strokeWidths[cat];
}
function applyStrokeSettings() {
  localStorage.setItem("dc-stroke-widths", JSON.stringify(strokeWidths));
  for (const ic of $("gates").querySelectorAll(".gate-icon")) ic.setAttribute("stroke-width", previewStroke("gate"));
  if (s) updateStdChoice();
  sketch();
}
$("applyUniformWires").onclick = () => {
  if (!$("strokeWire").checkValidity()) return;
  wireBaseInk = $("uniformWireColor").value;
  uniformWires = true;
  localStorage.setItem("dc-wire-ink", wireBaseInk);
  localStorage.setItem("dc-uniform-wire", "on");
  refreshStrokeSettings(); applyStrokeSettings();
};
$("resetUniformWires").onclick = () => {
  uniformWires = false; localStorage.removeItem("dc-uniform-wire");
  refreshStrokeSettings(); applyStrokeSettings();
};
for (const [cat, id] of Object.entries(strokeInputs)) {
  $(id).onchange = () => {
    const v = $(id).valueAsNumber;
    if (!validStroke(v) || !$(id).checkValidity()) return;
    strokeWidths[cat] = v;
    applyStrokeSettings();
  };
}
const updateWireOpacity = n => {
  wireOpacityPercent = n;
  if (n === null) localStorage.removeItem("dc-wire-opacity-percent");
  else localStorage.setItem("dc-wire-opacity-percent", String(n));
  refreshStrokeSettings(); applyStrokeSettings();
};
$("wireOpacityPercent").onchange = () => {
  const input = $("wireOpacityPercent");
  if (!input.checkValidity()) return;
  if (input.value === "") updateWireOpacity(null);
  else if (validWireOpacity(input.valueAsNumber)) updateWireOpacity(input.valueAsNumber);
};
$("resetWireOpacity").onclick = () => updateWireOpacity(null);
$("resetStrokeWidths").onclick = () => { strokeWidths = { ...DEFAULT_STROKES }; refreshStrokeSettings(); applyStrokeSettings(); };

const DEFAULT_GRID = 20, GRID_PRESETS = [5, 10, 20, 40], GRID_MIN = 1, GRID_MAX = 200;
const validStep = n => Number.isInteger(n) && n >= GRID_MIN && n <= GRID_MAX;
const storedStep = Number(localStorage.getItem("dc-grid-step"));
let gridStep = validStep(storedStep) ? storedStep : DEFAULT_GRID;
const VALID_GRID_STYLES = ["dots", "lines", "none"];
const readGridStyle = () => VALID_GRID_STYLES.includes(localStorage.getItem("dc-grid-style")) ? localStorage.getItem("dc-grid-style") : "dots";
let gridStyle = readGridStyle();
let blankPan = localStorage.getItem("dc-blank-pan") === "on";
const canvasBgKey = () => "dc-canvas-bg-" + (light ? "light" : "dark");
function updateCanvasAppearance() {
  const saved = localStorage.getItem(canvasBgKey());
  const custom = /^#[0-9a-f]{6}$/i.test(saved || "") ? saved : null;
  // A custom display color never changes an exported picture or design document.
  if (!monochrome && custom) canvas.style.backgroundColor = custom;
  else canvas.style.removeProperty("background-color");
  const normal = getComputedStyle(canvas).getPropertyValue("--canvas").trim();
  $("canvasBackground").value = monochrome ? "#ffffff" : (custom || (/^#[0-9a-f]{6}$/i.test(normal) ? normal : themePaint("background")));
  $("canvasBackground").disabled = monochrome;
  $("canvasBgReset").disabled = monochrome || !custom;
  $("canvasBlankPan").checked = blankPan;
  $("canvasGridStyle").value = gridStyle;
}
let snapGrid = localStorage.getItem("dc-snap-grid") !== "off";
let smartGuide = localStorage.getItem("dc-smart-guide") !== "off", guideLines = [];
let autoReroute = localStorage.getItem("dc-auto-reroute") === "on";
// Drawing coordinates are signed; keep the existing persisted canvas range.
const MIN_CANVAS_COORD = -99999, MAX_CANVAS_COORD = 999999;
const validCanvasCoord = x => x >= MIN_CANVAS_COORD && x <= MAX_CANVAS_COORD;
const locate = x => clamp(snapGrid ? Math.round(x / gridStep) * gridStep : x, MIN_CANVAS_COORD, MAX_CANVAS_COORD);

// Refined Silicon Palette
const INKS = {
  label: ["#dbe4f8", "#1f3652"], title: ["#f2f5ff", "#15253b"], instance: ["#d4e0fa", "#243e5c"],
  gate: ["#1b2438", "#e8f1fd"], gateSelected: ["#29274d", "#ece8ff"], outline: ["#7ec0ff", "#255a96"],
  cell: ["#151a27", "#f8faff"], cellSelected: ["#1f223b", "#f3f0ff"], library: ["#7ebeff", "#255b8a"],
  module: ["#a78bfa", "#6d28d9"], moduleEdge: ["#7b68c4", "#8b78d6"], libraryEdge: ["#5682b8", "#6f9fd0"],
  wire: ["#7ca8eb", "#3b71b0"], accent: ["#6cb4ff", "#2563eb"], bubble: ["#111520", "#ffffff"],
  draft: ["#fbbf24", "#d97706"], unwired: ["#10131c", "#ffffff"], unknown: ["#f6b756", "#b45309"],
  input: ["#60a5fa", "#1d63b8"], output: ["#3dd9b3", "#047c64"],
  inputFill: ["#13243b", "#ebf4ff"], outputFill: ["#112c2a", "#e6f8f3"],
  background: ["#101219", "#ffffff"], minor: ["#242938", "#dfe3ee"], major: ["#363e54", "#c2c8db"]
};
const themePaint = key => INKS[key][light ? 1 : 0];
const MONO_INKS = {
  gate: "none", gateSelected: "none", cell: "none", cellSelected: "none", inputFill: "none", outputFill: "none",
  background: "#fff", bubble: "#fff", unwired: "none", minor: "#e2e2e2", major: "#cccccc"
};
const paint = key => (monochrome ? (MONO_INKS[key] ?? "#000") : themePaint(key));
const txt = (x, y, text, opts = {}) => sv("text", { x, y, fill: paint("label"), "font-family": "Cascadia Mono, Consolas, monospace", "font-size": 12.5, ...opts }, text);

function updateControls() {
  document.documentElement.dataset.theme = light ? "light" : "dark";
  canvas.dataset.monochrome = monochrome ? "on" : "off";
  updateCanvasAppearance();
  $("monoInk").checked = monochrome;
  $("quickMono").setAttribute("aria-pressed", String(monochrome));
  $("smartGuide").checked = smartGuide;
  $("autoReroute").checked = autoReroute;
  iconButton($("theme"), light ? "moon" : "sun", light ? "切换深色模式" : "切换浅色模式");
  $("theme").setAttribute("aria-pressed", String(light));
  $("gridSnap").checked = snapGrid;
  $("gridStatus").textContent = snapGrid ? "吸附 · " + gridStep : "自由拖动";
  $("minimapCard").hidden = !minimapVisible;
  $("toggleMinimap").setAttribute("aria-pressed", String(minimapVisible));
  updatePanCursor();
}
function updatePanCursor() {
  const isPan = mode === "pan" || spacePan;
  canvas.classList.toggle("pan", isPan);
  canvas.classList.toggle("panning", Boolean(drag?.pan));
  canvas.classList.toggle("wire-mode", mode === "wire" && !spacePan);
  canvas.classList.toggle("select-mode", mode === "pointer" && !spacePan);
}
window.addEventListener("storage", e => {
  if (["dc-grid-style","dc-blank-pan","dc-grid-step","dc-snap-grid","dc-smart-guide"].includes(e.key)) {
    blankPan = localStorage.getItem("dc-blank-pan") === "on";
    gridStyle = readGridStyle();
    const step = Number(localStorage.getItem("dc-grid-step"));
    gridStep = validStep(step) ? step : DEFAULT_GRID;
    snapGrid = localStorage.getItem("dc-snap-grid") !== "off";
    smartGuide = localStorage.getItem("dc-smart-guide") !== "off";
    updateControls(); refreshWorldGrid();
  }
  if (e.key === canvasBgKey()) updateCanvasAppearance();
  if (e.key === "dc-theme") { light = e.newValue === "light"; updateControls(); if (s) sketch(); }
  if (e.key === "dc-monochrome") { monochrome = e.newValue === "on"; updateControls(); if (s) sketch(); }
});
$("theme").onclick = () => { light = !light; localStorage.setItem("dc-theme", light ? "light" : "dark"); updateControls(); sketch(); minimap.render(); };
$("quickMono").onclick = () => {
  monochrome = !monochrome;
  localStorage.setItem("dc-monochrome", monochrome ? "on" : "off");
  updateControls();
  sketch();
  minimap.render();
  showToast(monochrome ? "已切换为黑白线稿（导出 SVG 同步生效）" : "已恢复彩色原理图", { tone: "info", timeout: 2200 });
};
$("toggleMinimap").onclick = () => {
  minimapVisible = !minimapVisible;
  localStorage.setItem("dc-minimap", minimapVisible ? "on" : "off");
  updateControls();
  minimap.render();
};

function updateStepField() {
  const custom = $("gridStepChoice").value === "custom";
  $("gridCustomRow").hidden = !custom;
  $("gridCustomStep").disabled = !custom;
}
$("settings").onclick = () => {
  updateCanvasAppearance();
  refreshStrokeSettings();
  $("gridStepChoice").value = GRID_PRESETS.includes(gridStep) ? String(gridStep) : "custom";
  $("gridCustomStep").value = String(gridStep);
  updateStepField();
  $("settingsDialog").showModal();
};
$("gridSettings").onclick = $("settings").onclick;
$("canvasBackground").oninput = () => {
  if (monochrome) return;
  localStorage.setItem(canvasBgKey(), $("canvasBackground").value);
  updateCanvasAppearance();
};
$("canvasBgReset").onclick = () => { localStorage.removeItem(canvasBgKey()); updateCanvasAppearance(); };
$("canvasBlankPan").onchange = () => {
  blankPan = $("canvasBlankPan").checked;
  localStorage.setItem("dc-blank-pan", blankPan ? "on" : "off");
};
$("canvasGridStyle").onchange = () => {
  gridStyle = $("canvasGridStyle").value;
  localStorage.setItem("dc-grid-style", gridStyle);
  refreshWorldGrid();
};
$("gridStepChoice").onchange = () => { updateStepField(); if (!$("gridCustomStep").disabled) $("gridCustomStep").focus(); };
$("settingsForm").onsubmit = e => {
  const step = $("gridStepChoice").value === "custom" ? $("gridCustomStep").valueAsNumber : Number($("gridStepChoice").value);
  if (!validStep(step)) { e.preventDefault(); return; }
  if (step !== gridStep) { gridStep = step; localStorage.setItem("dc-grid-step", String(step)); updateControls(); refreshWorldGrid(); }
};
$("monoInk").onchange = () => { monochrome = $("monoInk").checked; localStorage.setItem("dc-monochrome", monochrome ? "on" : "off"); updateControls(); sketch(); minimap.render(); };
$("autoReroute").onchange = () => { autoReroute = $("autoReroute").checked; localStorage.setItem("dc-auto-reroute", autoReroute ? "on" : "off"); };
$("smartGuide").onchange = () => { smartGuide = $("smartGuide").checked; localStorage.setItem("dc-smart-guide", smartGuide ? "on" : "off"); clearGuides(); };
$("gridSnap").onchange = () => { snapGrid = $("gridSnap").checked; localStorage.setItem("dc-snap-grid", snapGrid ? "on" : "off"); updateControls(); refreshWorldGrid(); };

// Left Activity Rail Tab Switching
let activeRail = localStorage.getItem("dc-rail") || "hierarchy";
let signalKindFilter = "all"; // "all" | "port" | "net"
function setRailTab(tab) {
  if (tab !== "hierarchy" && tab !== "library") tab = "hierarchy";
  if (liveKdbMode && tab === "library") tab = "hierarchy";
  activeRail = tab;
  if (!liveKdbMode) localStorage.setItem("dc-rail", tab);
  for (const b of document.querySelectorAll(".rail-btn[data-rail]")) {
    const on = b.dataset.rail === tab;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", String(on));
  }
  for (const pane of document.querySelectorAll(".rail-pane[data-pane]")) {
    const on = pane.dataset.pane === tab;
    pane.hidden = !on;
    pane.classList.toggle("active", on);
  }
}
for (const b of document.querySelectorAll(".rail-btn[data-rail]")) {
  b.onclick = () => {
    if (shell.classList.contains("hide-left")) togglePanel("left", true);
    setRailTab(b.dataset.rail);
  };
}

// Panels & Responsive Drawer
const shell = document.querySelector(".shell"), editorWs = $("editorWorkspace"), compact = matchMedia("(max-width:980px)");
function panelState(left, right) {
  shell.classList.toggle("hide-left", !left);
  shell.classList.toggle("hide-right", !right);
  editorWs?.classList.toggle("hide-left", !left);
  editorWs?.classList.toggle("hide-right", !right);
  $("scrim").hidden = !compact.matches || !(left || right);
}
function resetPanels() { panelState(!compact.matches, !compact.matches); }
function togglePanel(side, show) {
  const other = side === "left" ? "right" : "left";
  const keep = !compact.matches && !shell.classList.contains("hide-" + other);
  panelState(side === "left" ? show : keep, side === "right" ? show : keep);
  const suffix = side === "left" ? "Palette" : "Inspector";
  $((show ? "close" : "open") + suffix)?.focus({ preventScroll: true });
}
for (const [side, name] of [["left", "Palette"], ["right", "Inspector"]]) {
  $("open" + name).onclick = () => togglePanel(side, true);
  $("close" + name).onclick = () => togglePanel(side, false);
}
$("scrim").onclick = resetPanels;
compact.addEventListener("change", resetPanels);
resetPanels();
setRailTab(liveKdbMode ? "hierarchy" : activeRail);
mountLayoutSplitters();
const dockDrag = mountDraggableDock({
  dock: $("canvasDock"),
  grip: $("dockGrip"),
  viewport: $("viewport"),
  selectionPill: $("selectionPill"),
  storageKey: liveKdbMode ? "dc-dock-pos-live" : "dc-dock-pos"
});

// Status & API helpers
function status(t, err = false, toastOpts = null) {
  $("status").textContent = t;
  $("status").classList.toggle("err", err);
  if (err) { portManager?.record(t); showToast(t, { tone: "error", timeout: 4200 }); }
  else if (toastOpts) showToast(t, toastOpts);
}
function updateHistoryButtons() {
  $("undoCanvas").disabled = liveKdbMode || !canUndo;
  $("redoCanvas").disabled = liveKdbMode || !canRedo;
}
async function api(path, b, signal) {
  if (editorParked() && b !== undefined) throw Error("请先切换至编辑工程。");
  if (largeEditorOverview() && b !== undefined && ["ops", "undo", "redo", "source-models", "layout"].includes(path))
    throw Error("大图预览只读，请先打开局部邻域再编辑。");
  if (liveKdbMode && !["verdi-live/status", "verdi-live/open", "verdi-live/scope", "verdi-live/focus"].includes(path))
    throw Error("KDB 实时视图只读，不访问或写入 Canvas 工程。");
  const r = await fetch(windowApiPath("/api/" + path), b === undefined ? { signal } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
  const d = await r.json();
  if (!r.ok) {
    const e = Error(d.error ?? r.status);
    if (Array.isArray(d.locations)) { e.locations = d.locations; e.details = d.details; }
    if (d.code === "editor_scope_limit") e.editorScopeLimit = d;
    throw e;
  }
  if (typeof d.can_undo === "boolean") canUndo = d.can_undo;
  if (typeof d.can_redo === "boolean") canRedo = d.can_redo;
  updateHistoryButtons();
  return d;
}

// Camera, ViewBox & Minimap
let box = [0, 0, 1000, 550], dims = [1000, 550], fitted = true, bounds = [0, 0, 1000, 550];
let viewFrame = 0, destination = null, prevScale = 1;
// Dense offline SVGs cost more to paint than to calculate. Fold wheel samples into
// one target per display frame, without discarding ticks or changing their anchors.
let wheelFrame = 0, wheelTarget = null;
function denseOfflineView() {
  return liveKdbMode && liveContext?.offline && s && (s.cells.length >= 256 || s.edges.length >= 512);
}
function cancelWheelView() {
  if (wheelFrame) cancelAnimationFrame(wheelFrame);
  wheelFrame = 0; wheelTarget = null;
}
function flushWheelView() {
  const target = wheelTarget;
  cancelWheelView();
  if (!target || target.scene !== s || target.context !== liveContext) return;
  box = target.box; setView();
}
function queueWheelView(to) {
  if (!wheelFrame) {
    stopCamera();
    wheelFrame = requestAnimationFrame(flushWheelView);
  }
  wheelTarget = { box: to, scene: s, context: liveContext };
  fitted = false;
}

const minimap = createMinimap({
  canvasEl: $("minimapCanvas"),
  cardEl: $("minimapCard"),
  getState: () => ({ scene: s, bounds, viewBox: box, selected, arrangedKeys, light, monochrome }),
  onPanTo: (wx, wy) => {
    stopCamera();
    fitted = false;
    box = [wx - box[2] / 2, wy - box[3] / 2, box[2], box[3]];
    setView();
  }
});

function setView() {
  canvas.setAttribute("viewBox", box.join(" "));
  const scale = Math.min(canvas.clientWidth / box[2], canvas.clientHeight / box[3]);
  if (!scale) return;
  prevScale = scale;
  $("zoomValue").textContent = Math.max(1, Math.round(scale * 100)) + "%";
  $("zoomIn").disabled = box[2] / 1.2 < 180;
  $("zoomOut").disabled = box[2] * 1.2 > 300000;
  const gridHost = svgLayers.grid?.isConnected ? svgLayers.grid : canvas;
  const dots = gridHost.querySelectorAll("pattern circle");
  dots.forEach((dot, i) => dot.setAttribute("r", (i ? 1.2 : 0.86) / scale));
  for (const el of gridHost.querySelectorAll("[data-view-bg]")) {
    for (const [i, k] of ["x", "y", "width", "height"].entries()) el.setAttribute(k, box[i]);
    const kind = el.getAttribute("data-grid");
    if (kind) el.setAttribute("visibility", scale * gridStep >= (kind === "minor" ? 11 : 2) ? "visible" : "hidden");
  }
  layoutSelectedWireEnds();
  minimap.render();
}
function stopCamera() {
  cancelWheelView();
  if (viewFrame) cancelAnimationFrame(viewFrame);
  viewFrame = 0; destination = null;
}
function moveCamera(to, ms) {
  stopCamera();
  if (!ms || drag || box.every((v, i) => Math.abs(v - to[i]) < 1e-6)) {
    box = to; setView(); return;
  }
  const start = performance.now(), from = box.slice(), ratio = Math.log(to[2] / from[2]);
  destination = to;
  function frame(now) {
    const t = duration ? Math.min(1, Math.max(0, (now - start + 7) / ms)) : 1;
    const eased = 1 - (1 - t) ** 3;
    const k = Math.abs(ratio) < 0.00001 ? eased : Math.expm1(eased * ratio) / Math.expm1(ratio);
    box = t === 1 ? to : from.map((v, i) => v + (to[i] - v) * k);
    setView();
    if (t < 1) viewFrame = requestAnimationFrame(frame);
    else { viewFrame = 0; destination = null; }
  }
  frame(start);
}
// Subsequent clicks, pans and key commands must hit-test the committed geometry.
window.addEventListener("pointerdown", () => { if (wheelFrame) flushWheelView(); }, true);
window.addEventListener("keydown", () => { if (wheelFrame) flushWheelView(); }, true);
canvas.addEventListener("pointerdown", stopCamera, true);
function centerView(scale, x, y, ms = 0) {
  const w = canvas.clientWidth / scale, h = canvas.clientHeight / scale;
  moveCamera([x - w / 2, y - h / 2, w, h], ms);
}
// Use the same model-space extents for a full render and for an incremental
// move. No DOM measurement, routing, redraw or camera changes are needed.
function visualExtent(data, points, draft) {
  let leftEdge = Infinity, rightEdge = -Infinity, topEdge = Infinity, bottomEdge = -Infinity;
  const include = (x, y) => {
    leftEdge = Math.min(leftEdge, x); rightEdge = Math.max(rightEdge, x);
    topEdge = Math.min(topEdge, y); bottomEdge = Math.max(bottomEdge, y);
  };
  for (const c of data.cells) { include(...c.xy); include(c.xy[0] + c.dim[0], c.xy[1] + c.dim[1]); }
  for (const f of [...Object.values(data.figures), ...(draft ? [draft] : [])]) {
    include(f.x, f.y); include(f.x + f.width, f.y + f.height);
  }
  for (const [x, y, p] of points.values()) {
    if (p.kind==="port" && p.marker_kind==="tag") {
      const b=tagBody(x,y,p,p.marker_label || p.net); include(x-5,y-5);include(x+5,y+5);
      include(b.cx-b.w/2-1,b.cy-b.h/2-1); include(b.cx+b.w/2+1,b.cy+b.h/2+1);
    } else if (p.kind === "port") {
      const extent = MODULE_PORT_WIDTH + MODULE_PORT_LABEL_GAP + MODULE_PORT_BODY_GAP + labelWidth(modulePortLabel(p.net, p)) + 3;
      include(x + (p.target ? extent : -extent), y - 9); include(x, y + 9);
    } else if (p.kind !== "cell") include(x + (p.target ? 112 : -112), y);
    else { const t = terminalGeometry(x, y, p, monochrome); include(t.wireX, t.wireY); }
    if (p.label) {
      const { anchor, dx, dy, extent } = p.label;
      include(x + dx - (anchor === "start" ? 0 : anchor === "middle" ? extent / 2 : extent), y + dy - 13);
      include(x + dx + (anchor === "end" ? 0 : anchor === "middle" ? extent / 2 : extent), y + dy + 4);
    }
  }
  return {include, get right() { return rightEdge; }, finish() {
    if (!Number.isFinite(leftEdge)) return [0, 0, 745, 345];
    const W = Math.max(680, rightEdge - leftEdge + 56), H = Math.max(340, bottomEdge - topEdge + 72);
    return [(leftEdge + rightEdge - W) / 2, (topEdge + bottomEdge - H) / 2, W, H];
  }};
}
function currentVisualBounds() {
  // Basic movements keep a cheap conservative extent for the minimap. An
  // exact consumer can shrink old extrema after the gate or port moves back.
  if (sceneIndex?.visualBoundsDirty && sceneIndex.data === s) {
    const extent = visualExtent(s, renderedPoints, null);
    for (const r of sceneIndex.routes.values())
      for (const p of r.stubs || r.path) extent.include(...p);
    bounds = extent.finish();
    sceneIndex.visualBoundsDirty = false;
  }
  return bounds;
}
function fit(smooth = false) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const [x, y, W, H] = currentVisualBounds();
  const scale = Math.min(w / W, Math.max(1, h - Math.min(110, h * 0.24)) / H);
  fitted = true;
  centerView(scale, x + W / 2, y + H / 2 - Math.min(10, h * 0.02) / scale, smooth ? duration : 0);
}
function focusOnWorldPoint(wx, wy, smooth = true) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  fitted = false;
  const scale = Math.max(prevScale, 0.85);
  centerView(scale, wx, wy, smooth ? duration : 0);
}
new ResizeObserver(() => {
  if (!canvas.clientWidth || !canvas.clientHeight) return;
  if (fitted) fit();
  else centerView(prevScale, box[0] + box[2] / 2, box[1] + box[3] / 2);
}).observe($("viewport"));

function zoomAt(p, r, wheel = false) {
  const denseWheel = wheel && !drag && denseOfflineView();
  const base = (denseWheel && wheelTarget?.box) || destination || box;
  if (base[2] * r < 180 || base[2] * r > 300000) return;
  fitted = false;
  const x = (p.x - box[0]) / box[2], y = (p.y - box[1]) / box[3];
  const to = [base[0] + x * base[2] * (1 - r), base[1] + y * base[3] * (1 - r), base[2] * r, base[3] * r];
  if (denseWheel) queueWheelView(to);
  else moveCamera(to, duration * (wheel ? 0.65 : 1));
}
const center = () => ({ x: box[0] + box[2] / 2, y: box[1] + box[3] / 2 });
$("zoomIn").onclick = () => zoomAt(center(), 1 / 1.2);
$("zoomOut").onclick = () => zoomAt(center(), 1.2);
$("zoomValue").onclick = () => zoomAt(center(), canvas.clientWidth / (destination || box)[2]);
function pt(e) {
  const c = canvas.getScreenCTM();
  if (!c) return { x: 0, y: 0 };
  return new DOMPoint(e.clientX, e.clientY).matrixTransform(c.inverse());
}
function worldToViewportPx(wx, wy) {
  const c = canvas.getScreenCTM();
  if (!c) return { x: 0, y: 0 };
  const p = new DOMPoint(wx, wy).matrixTransform(c);
  const vr = $("viewport").getBoundingClientRect();
  return { x: p.x - vr.left, y: p.y - vr.top };
}
updateControls();

// Smart Alignment Guides
function clearGuides() {
  guideLines = [];
  for (const e of canvas.querySelectorAll("[data-smart-guide]")) e.remove();
}
function guideBox(x, y, w = 0, h = 0) {
  return { x: Math.min(x, x + w), y: Math.min(y, y + h), w: Math.abs(w), h: Math.abs(h) };
}
function dragGuideTargets(kind, key) {
  const boxes = [];
  for (const c of s.cells) if (!(kind === "cell" && c.name === key) && c.dim) boxes.push(guideBox(...c.xy, ...c.dim));
  for (const p of s.ports) if (!(kind === "port" && p.name === key) && p.drawXY) boxes.push(guideBox(...p.drawXY));
  for (const [id, a] of Object.entries(s.figures)) if (!(kind === "figure" && id === key)) boxes.push(guideBox(a.x, a.y, a.width, a.height));
  return boxes;
}
function connectedRowTargets(name) {
  const cells = new Map(s.cells.map(c => [c.name, c])), ports = new Map(s.ports.map(p => [p.name, p]));
  const pins = new Map(), targets = [];
  function anchor(e) {
    if (e[0] === "p") {
      const p = ports.get(e[1]);
      if (!p?.drawXY) return null;
      return { at: p.drawXY, local: [0, 0], side: p.direction === "output" ? "left" : "right" };
    }
    const c = e[0] === "c" && cells.get(e[1]); if (!c?.dim) return null;
    if (!pins.has(c)) pins.set(c, new Map(cellPins(c, pinRows(c)).map(i => [i.p.name, i])));
    const a = pins.get(c).get(e[2]); return a ? { at: c.xy, local: [a.x, a.y], side: a.edge } : null;
  }
  for (const [a, b] of s.edges) {
    if (s.wire_routes[JSON.stringify([a, b])]) continue;
    const own = a[0] === "c" && a[1] === name ? a : b[0] === "c" && b[1] === name ? b : null;
    const peer = own === a ? b : a; if (!own || (peer[0] === "c" && peer[1] === name)) continue;
    const m = anchor(own), f = anchor(peer);
    if (!m || !f || !(m.side === "left" && f.side === "right" || m.side === "right" && f.side === "left")) continue;
    const [dx, dy] = m.local, fx = f.at[0] + f.local[0], fy = Number((f.at[1] + f.local[1]).toFixed(6));
    targets.push({ dx, dy, fx, fy, side: m.side, peer: peer[0] === "c" ? peer[1] : null });
  }
  return { targets, obstacles: s.cells.filter(c => c.name !== name && c.dim).map(c => ({ name: c.name, x: c.xy[0], y: c.xy[1], w: c.dim[0], h: c.dim[1] })) };
}
function connectedRowGuide(d, name, bx, y, zoom, threshold) {
  const { targets, obstacles } = d.pinRows ??= connectedRowTargets(name);
  let win = null, rank = null;
  for (const t of targets) {
    const x = bx + t.dx, delta = t.fy - t.dy - y, dist = Math.abs(delta), held = t === d.heldRow;
    if (!validCanvasCoord(t.fy - t.dy) || dist > (held ? threshold + 2 / zoom : threshold)) continue;
    if ((t.side === "left" ? x - t.fx : t.fx - x) < 22) continue;
    const lo = Math.min(t.fx, x), hi = Math.max(t.fx, x);
    if (obstacles.some(o => o.name !== t.peer && hi > o.x - 8 && lo < o.x + o.w + 8 && t.fy > o.y - 8 && t.fy < o.y + o.h + 8)) continue;
    const score = [t.peer === null ? 1 : 0, held ? 0 : 1, dist, hi - lo];
    if (!rank || score.some((v, i) => v < rank[i] && score.slice(0, i).every((a, j) => a === rank[j]))) { rank = score; win = t; }
  }
  d.heldRow = win;
  return win ? { line: win.fy, top: win.fy - win.dy, other: guideBox(win.fx, win.fy), cross: "x", crossExtent: "w" } : null;
}
function pointWithGuides(d, kind, key, x, y, relative) {
  const plain = [locate(x), locate(y)];
  guideLines = []; d.smart = [false, false];
  if (!smartGuide) return plain;
  const ct = canvas.getScreenCTM();
  if (!ct) return plain;
  const zoom = Math.max(0.08, Math.abs(ct.a)), threshold = 6 / zoom, padding = 20 / zoom;
  const boxes = d.guideTargets ??= dragGuideTargets(kind, key);
  const moving = { x: x + relative.x, y: y + relative.y, w: relative.w, h: relative.h };
  const best = [null, null];
  for (const [i, axis, extent, cross, crossExtent] of [[0, "x", "w", "y", "h"], [1, "y", "h", "x", "w"]]) {
    for (const other of boxes) {
      const span = Math.max(0, other[cross] - (moving[cross] + moving[crossExtent]), moving[cross] - (other[cross] + other[crossExtent]));
      if (span > 320 / zoom) continue;
      for (const f of [0, 0.5, 1]) for (const g of [0, 0.5, 1]) {
        const line = other[axis] + g * other[extent];
        const shift = line - (moving[axis] + f * moving[extent]), dabs = Math.abs(shift);
        if (dabs > threshold || !validCanvasCoord((i === 0 ? x : y) + shift)) continue;
        const score = dabs + (f === g ? 0 : 0.07 / zoom) + span * 0.0003;
        if (best[i] && score >= best[i].score) continue;
        best[i] = { score, line, shift, other, cross, crossExtent };
      }
    }
  }
  const bx = best[0] ? x + best[0].shift : plain[0];
  const pin = kind === "cell" ? connectedRowGuide(d, key, bx, y, zoom, threshold) : null;
  if (pin) best[1] = pin;
  const by = pin ? pin.top : best[1] ? y + best[1].shift : plain[1];
  const final = { x: bx + relative.x, y: by + relative.y, w: relative.w, h: relative.h };
  best.forEach((b, i) => {
    if (!b) return;
    d.smart[i] = true;
    const from = Math.min(final[b.cross], b.other[b.cross]) - padding;
    const to = Math.max(final[b.cross] + final[b.crossExtent], b.other[b.cross] + b.other[b.crossExtent]) + padding;
    guideLines.push(i === 0 ? [b.line, from, b.line, to] : [from, b.line, to, b.line]);
  });
  return [bx, by];
}
function drawSmartGuides(parent = svgLayers.overlay || canvas, existing = null) {
  if (existing) {
    for (const n of existing) n.remove();
  } else {
    for (const e of parent.querySelectorAll("[data-smart-guide]")) e.remove();
  }
  const added = [];
  if (!drag) return added;
  for (const [x1, y1, x2, y2] of guideLines) {
    const line = sv("line", {
      x1, y1, x2, y2, stroke: monochrome ? "#555" : paint("accent"), "stroke-width": 1.35,
      "stroke-dasharray": "5 4", "vector-effect": "non-scaling-stroke", "pointer-events": "none",
      "data-smart-guide": "yes", "data-editor-only": "yes"
    });
    parent.append(line);
    added.push(line);
  }
  return added;
}

// Wire marks & junctions state
const obscuredManualRoutes = new Set();
const drawableWireTaps = new Map(), drawableWirePins = new Map(), editableBranches = new Map();
const junctionTargets = new Map(), junctionOwners = new Map();
let movingJunction = null;
let wireStartGesture = null, wireCursor = null;

// Move keyboard focus into the selected KDB iframe even if the previously
// focused control was its path/filter input. Preserve actual text entry.
canvas.addEventListener("pointerdown", e => {
  if (liveKdbMode && mode === "pointer" && e.button === 0 && e.target.closest?.("[data-route-hit],[data-route]")) {
    canvas.focus({preventScroll:true});
  }
}, true);
function selectedWireMeta() {
  if (!s) return null;
  if (selectedOpenWire) return openWireNet(openWireEndpoint(selectedOpenWire));
  return renderedEdges.get(selectedRoute?.key)?.netMeta ?? null;
}
function setWireColor(netId, color) {
  if (!netId) return false;
  const map = wireMarksByModule.get(mod) ?? new Map();
  if (color) {
    map.set(netId, color);
    wireMarksByModule.set(mod, map);
  } else {
    map.delete(netId);
    if (!map.size) wireMarksByModule.delete(mod);
  }
  refreshVisualStates();
  inspector();
  updateSelectionPill();
  return true;
}
function changeWireMark(add) {
  const meta = selectedWireMeta();
  if (!meta?.id) {
    if (liveKdbMode && selectedRoute) {status("此连线没有已核实的网络标识，不能按名称推测同网。",true);return true;}
    return false;
  }
  const map = wireMarksByModule.get(mod) ?? new Map();
  if (add && !map.has(meta.id)) {
    const used = new Set(map.values());
    const next = WIRE_INKS.find(c => !used.has(c)) ?? WIRE_INKS[map.size % WIRE_INKS.length];
    return setWireColor(meta.id, next);
  }
  if (!add) return setWireColor(meta.id, null);
  return true;
}

// Terminal & Grid Builders
function refreshWorldGrid() {
  const host = svgLayers.grid?.isConnected ? svgLayers.grid : canvas;
  const blank = host.querySelector(":scope > [data-blank]");
  if (!blank) return;
  for (const el of host.querySelectorAll(":scope > [data-grid-defs], :scope > [data-grid]")) el.remove();
  const fragment = document.createDocumentFragment();
  addWorldGrid(fragment);
  host.insertBefore(fragment, blank);
  setView();
}
function addWorldGrid(parent) {
  if (gridStyle === "none") return;
  const defs = sv("defs", { "data-grid-defs": "yes" });
  const shades = [paint("minor"), paint("major")];
  for (const [i, name] of ["minor", "major"].entries()) {
    const g = gridStep * (i ? 5 : 1), id = "dc-grid-" + name;
    const pat = sv("pattern", { id, x: -g / 2, y: -g / 2, width: g, height: g, patternUnits: "userSpaceOnUse", viewBox: [0, 0, g, g].join(" ") });
    if (gridStyle === "lines") {
      pat.append(sv("path", { d: "M 0 " + g/2 + " H " + g + " M " + g/2 + " 0 V " + g, fill: "none", stroke: shades[i], "stroke-width": i ? 1 : 0.65, "vector-effect": "non-scaling-stroke" }));
    } else pat.append(sv("circle", { cx: g / 2, cy: g / 2, r: 1, fill: shades[i] }));
    defs.append(pat);
  }
  parent.append(defs);
  for (const kind of ["minor", "major"])
    parent.append(sv("rect", { "data-view-bg": "yes", "data-grid": kind, fill: "url(#dc-grid-" + kind + ") none", opacity: snapGrid ? 1 : 0.55, "pointer-events": "none" }));
}

function buildPinMarksMap() {
  const marks = new Map();
  const inks = wireMarksByModule.get(mod);
  if (!s || !inks?.size) return marks;
  const hidden = hiddenSignalsByModule.get(mod);
  for (const [index, [a, b]] of s.edges.entries()) {
    const netId = s.wire_signals?.[index]?.id;
    const ink = netId ? inks.get(netId) : null;
    if (!ink) continue;
    const A = renderedPoints.get(idKey(...a)), B = renderedPoints.get(idKey(...b));
    if (hidden?.size && ((A && hiddenSignalMatches(hidden, A[2].net)) || (B && hiddenSignalMatches(hidden, B[2].net)))) continue;
    for (const ep of [a, b]) {
      const k = idKey(...ep);
      if (!marks.has(k)) marks.set(k, new Set());
      marks.get(k).add(ink);
    }
  }
  return marks;
}

function applyPinMarksToElement(g, x, y, p, kind, inks) {
  g.querySelector("[data-pin-marks]")?.remove();
  if (!inks?.size) return;
  const port = kind !== "c", output = port ? p.target : p.source;
  const { cx, cy, r } = terminalGeometry(x, y, p, monochrome);
  const colors = WIRE_INKS.filter(ink => inks.has(ink));
  if (!colors.length) return;
  const a = Math.max(2, r - 0.55);
  const overlay = sv("g", { "data-pin-marks": colors.join(","), "data-editor-only": "yes", "aria-hidden": "true", "pointer-events": "none" });
  if (monochrome && output && p.marker_kind !== "tag") {
    const width = (2 * a) / colors.length;
    colors.forEach((ink, i) => overlay.append(sv("rect", { x: cx - a + i * width, y: cy - a, width, height: 2 * a, fill: ink })));
  } else if (colors.length === 1) {
    overlay.append(sv("circle", { cx, cy, r: a, fill: colors[0] }));
  } else {
    colors.forEach((ink, i) => {
      const angle = j => -Math.PI / 2 + (2 * Math.PI * j) / colors.length;
      const point = j => [cx + a * Math.cos(angle(j)), cy + a * Math.sin(angle(j))].join(" ");
      overlay.append(sv("path", { d: `M ${cx} ${cy} L ${point(i)} A ${a} ${a} 0 0 1 ${point(i + 1)} Z`, fill: ink }));
    });
  }
  const ref = g.querySelector("[data-role=terminal-mark]");
  if (ref) ref.after(overlay);
  else g.append(overlay);
}

// The body turns around the fixed electrical anchor. The caption is never upside down.
function tagBody(x,y,p,label) {
  const caption=modulePortLabel(label,p), length=Math.max(31,Math.ceil(labelWidth(caption))+16);
  const [nx,ny]=({left:[-1,0],up:[0,-1],down:[0,1]})[p.tag_orientation] ?? [1,0];
  const radius=MODULE_PORT_BODY_GAP+length/2, cx=x+nx*radius, cy=y+ny*radius;
  return {caption,cx,cy,w:ny?20:length,h:ny?length:20,vertical:!!ny};
}

function terminal(key, x, y, p, label, kind, pinInks = null) {
  const port = kind !== "c", output = port ? p.target : p.source;
  const tag = kind === "p" && p.marker_kind === "tag";
  const { cx, cy, r, stroke, wireX, wireY } = terminalGeometry(x, y, p, monochrome);
  const color = paint(tag ? "label" : output ? "output" : "input");
  const g = sv("g", { style: "cursor:crosshair", "data-pin": port ? kind + ":" + p.net : p.cell + "." + p.pin });
  const sign = (port ? !p.target : p.source) ? -1 : 1;
  const value = signalLabel(label, p, port ? 14 : 30);
  if (tag) {
    const body=tagBody(x,y,p,label), {cx,cy,w,h,caption}=body;
    g.dataset.tagOrientation=p.tag_orientation || "right";
    if (p.tag_unbound) g.dataset.tagUnbound="yes";
    g.append(
      sv("rect", { x: cx-w/2, y: cy-h/2, width: w, height: h, rx: 4, fill: monochrome ? "none" : paint("cell"), stroke: color,
        "stroke-width": 1, "pointer-events": "all", "data-role": "tag-outline", ...(p.tag_unbound ? {"stroke-dasharray":"3 2"} : {}) }),
      txt(cx, cy+4, caption, { ...(body.vertical ? {transform:"rotate(-90 "+cx+" "+cy+")"} : {}), "text-anchor": "middle", "font-size": 12, fill: color, "data-role": "tag-label" })
    );
  } else if (kind === "p") {
    const w = MODULE_PORT_WIDTH;
    const start = sign < 0 ? x - w - MODULE_PORT_BODY_GAP : x + MODULE_PORT_BODY_GAP;
    const tx = sign < 0 ? start - MODULE_PORT_LABEL_GAP : start + w + MODULE_PORT_LABEL_GAP;
    g.append(
      sv("path", { d: "M" + start + " " + (y - 7) + "h" + (w - 5) + "l5 7-5 7h-" + (w - 5) + "z", fill: paint(output ? "outputFill" : "inputFill"), stroke: color, "stroke-opacity": monochrome ? 1 : 0.65, "stroke-width": 1, "pointer-events": "all", "data-role": "port-outline" }),
      txt(tx, y + 4, modulePortLabel(label, p), { "text-anchor": sign < 0 ? "end" : "start", "font-size": 12, fill: color, "data-role": "module-port-label" })
    );
  } else if (port) {
    const w = Math.max(42, Math.ceil(value.length * 6.6) + 15);
    const start = sign < 0 ? x - w - 6 : x + 6;
    g.append(
      sv("path", { d: "M" + start + " " + (y - 10) + "h" + (w - 5) + "l5 10-5 10h-" + (w - 5) + "z", fill: paint(output ? "outputFill" : "inputFill"), stroke: color, "stroke-opacity": monochrome ? 1 : 0.55, "stroke-width": 0.9, "pointer-events": "all", "data-role": "port-outline" }),
      txt(start + w / 2 - 2, y + 4, value, { "text-anchor": "middle", "font-size": 12, fill: color, "data-role":"module-port-label" })
    );
  } else if (p.label) {
    const { dx, dy, anchor, drift, halo } = p.label;
    const vertical = p.side === "top" || p.side === "bottom";
    if (Math.abs(drift) > 0.5) {
      const xs = Math.sign(dx), ys = Math.sign(dy);
      const pts = vertical ? [[wireX, wireY], [x + dx, y + ys * 11]] : [[wireX, wireY], [x + xs * 11, y + drift]];
      g.append(sv("polyline", { points: pts.map(pt => pt.join(",")).join(" "), fill: "none", stroke: color, "stroke-opacity": 0.7, "stroke-width": 1, "data-role": "pin-label-leader", "pointer-events": "none" }));
    }
    const attrs = { "font-size": 11.5, "text-anchor": anchor, "pointer-events": "none", "data-role": "pin-label" };
    if (halo) Object.assign(attrs, { "paint-order": "stroke", stroke: paint("background"), "stroke-width": 1.6, "stroke-linejoin": "round" });
    g.append(txt(x + dx, y + dy, p.label.text ?? value, attrs));
  }
  g.append(sv("circle", { cx, cy, r: 11, fill: "transparent", "data-editor-only": "yes" }));
  const mark = {
    fill: monochrome ? "none" : draft?.key === key ? paint("draft") : p.net ? color : paint("unwired"),
    stroke: monochrome ? "#000" : p.direction === "unknown" ? paint("unknown") : p.net ? paint("background") : color,
    "stroke-width": stroke, "pointer-events": "none", "data-role": "terminal-mark"
  };
  if (!p.net || p.direction === "unknown") mark["stroke-dasharray"] = "2 1.3";
  if (monochrome && output && !tag) g.append(sv("rect", { x: cx - r, y: cy - r, width: 2 * r, height: 2 * r, ...mark }));
  else g.append(sv("circle", { cx, cy, r, ...mark }));
  if (pinInks?.size) applyPinMarksToElement(g, x, y, p, kind, pinInks);
  if (monochrome && draft?.key === key)
    g.append(sv("circle", { cx, cy, r: 7, fill: "none", stroke: "#000", "stroke-width": 1.35, "stroke-dasharray": "2 1.7", "pointer-events": "none", "data-editor-only": "yes" }));
  return g;
}

// Junction eligibility & interaction
function junctionEligible(key, from, k, to) {
  if (k === key || !from?.verified || !to?.verified || from.owner !== to.owner || !to.path.some((p, i) => i && drawnLength([to.path[i - 1], p]) > WIRE_EPS)) return false;
  const seen = new Set([key, k]);
  let parent = to.supportKey;
  while (parent) {
    // A formerly dependent route can become the new display support.
    // Save materializes its old upstream geometry before rebinding.
    if (parent===key) return !liveKdbMode || canArrangeOffline();
    if (seen.has(parent)) return false;
    seen.add(parent); parent = junctionTargets.get(parent)?.supportKey;
  }
  return true;
}
function junctionPeers(from) {
  return from?.whole ? junctionOwners.get(from.owner) ?? [] : [];
}
function wireHitKeys(e) {
  return [...new Set(document.elementsFromPoint(e.clientX,e.clientY).map(el=>{
    const row=el.closest?.("[data-route-hit],[data-wire-tap],[data-route]");
    return row?.dataset.routeHit ?? row?.dataset.wireTap ?? row?.dataset.route;
  }).filter(Boolean))];
}
function ambiguousWireHit(keys, candidate, xy, distance, tie) {
  const selected=junctionTargets.get(candidate);
  return selected && keys.some(key=>{
    const other=junctionTargets.get(key);
    return other && other.owner!==selected.owner && !renderedEdges.get(key)?.pathEl.dataset.pictureHidden &&
      (junctionProjection(other.path,xy,false)?.distance ?? Infinity)<=distance+tie;
  });
}
function junctionPick(point, hitKey, action = movingJunction, hits = []) {
  if (!action) return null;
  const { key, module, revision } = action, from = junctionTargets.get(key);
  if (module !== mod || revision !== rev || !from) return null;
  const m = canvas.getScreenCTM(), scale = Math.max(0.01,m ? Math.hypot(m.a,m.b) : 1);
  const near = 9/scale, explicitNear = 4/scale, tie = 0.75/scale, xy = [point.x, point.y];
  const taps=(sceneIndex?.dotsByOwner?.get(from.owner) ?? [])
    .filter(p=>Math.hypot(p[0]-xy[0],p[1]-xy[1])<=explicitNear);
  let best = null;
  const evaluate=(target,to,pos,explicit) => {
    if (!pos || pos.distance>near) return;
    // A real bend or T within four screen pixels wins over an inferred
    // straight-segment projection. Existing wire geometry remains the tie-breaker.
    const score=pos.distance-(explicit?3/scale:0);
    const row={from,target,to,pos,score,explicit};
    if (!best || score<best.score-tie) { best=row; return; }
    if (Math.abs(score-best.score)>tie) return;
    if (explicit!==best.explicit) { if (explicit) best=row; return; }
    const coincident=pos.axis===best.pos.axis && Math.abs(pos.point[1-pos.axis]-best.pos.point[1-pos.axis])<WIRE_EPS;
    if (target===hitKey && best.target!==hitKey || coincident && pos.length>best.pos.length+WIRE_EPS) best=row;
  };
  for (const target of junctionPeers(from)) {
    const to=junctionTargets.get(target);
    if (!junctionEligible(key, from, target, to)) continue;
    const corner=wireCorner(to.path,xy,explicitNear);
    evaluate(target,to,corner,Boolean(corner));
    evaluate(target,to,junctionProjection(to.path,xy),false);
    for (const p of taps) {
      let path=to.path;
      let c=wireCorner(path,p), leg=spanning(path,p);
      // The first point is a real tap, not a port. For a dependent we must
      // retain its old feed before the selected feeder can rejoin this path.
      if (!c && !leg && to.supportKey && drawnLength([path[0],p])<WIRE_EPS) {
        // Only the direct child is promoted. An indirect child's tap is
        // still offered on its original upstream route, so the committed
        // support does not refer to geometry only present in the preview.
        if (to.supportKey!==key) continue;
        const promoted=materializeJunctionPath(sceneIndex,target);
        if (!promoted) continue;
        path=promoted; c=wireCorner(path,p); leg=spanning(path,p);
      }
      const pos=c ?? (leg ? junctionProjection(path,p,false) : null);
      if (!pos || pos.distance>WIRE_EPS) continue;
      evaluate(target,path===to.path?to:{...to,path},{...pos,point:p,distance:Math.hypot(p[0]-xy[0],p[1]-xy[1])},true);
    }
  }
  if (best && hitKey && hitKey !== key && hitKey !== best.target) {
    const front = junctionTargets.get(hitKey);
    if (front && front.owner !== from.owner) {
      const frontPos = junctionProjection(front.path, xy, false);
      if (frontPos && (canArrangeOffline() ? frontPos.distance <= best.pos.distance + tie : frontPos.distance + tie < best.pos.distance)) return null;
    }
  }
  return best && ambiguousWireHit(hits,best.target,xy,best.pos.distance,tie) ? null : best;
}
const manualJunctionBudget = () => ({ remaining: 1600, manual: true });
function refreshJunctionOccupancy(scene) {
  const used=[], book=wireBook(used);
  for (const r of scene.routes.values()) {
    book.widths.set(r.owner,r.w);
    if (r.stubs) { rememberRoute(used,r.stubs.slice(0,2),r.owner); rememberRoute(used,r.stubs.slice(2),r.owner); }
    else if (r.path.length>1) rememberRoute(used,r.path,r.owner);
  }
  for (const p of scene.pins.values()) reserveTerminal(used,p.tip,p.normal,p.owners,p.behind,p.extension);
  for (const d of scene.dots) reserveJunction(d.point,used,d.owner);
  for (const view of junctionTargets.values()) view.used=used;
  scene.junctionOccupancyDirty=false;
  return used;
}
function manualJunction(from,to,point,exact=null) {
  const used=sceneIndex?.junctionOccupancyDirty ? refreshJunctionOccupancy(sceneIndex) : from.used;
  // An explicit same-net attachment has one chosen anchor. Try a clear
  // path first, then allow a tight path without sliding the anchor.
  for (const rects of [from.obstacles,[]]) {
    const built=sharedWireBranch(to.path,from.end,from.normal,rects,used,from.owner,manualJunctionBudget(),point,exact);
    if (built) return built;
  }
  // Keep the user's exact anchor even if no automatic corridor exists.
  // A manual crossing is simply drawn, never welded to another signal.
  const hit=exact ?? projectJunction(to.path,point), end=from.end;
  if (!hit || drawnLength([hit.point,end])<WIRE_EPS) return null;
  const dirs=hit.corner ? [ROUTE_NORMALS.top,ROUTE_NORMALS.bottom,ROUTE_NORMALS.left,ROUTE_NORMALS.right]
    .filter(dir=>!hit.arms.some(arm=>arm[0]===dir[0] && arm[1]===dir[1]))
    : (hit.axis===0 ? [ROUTE_NORMALS.top, ROUTE_NORMALS.bottom] : [ROUTE_NORMALS.left, ROUTE_NORMALS.right]);
  dirs.sort((a,b)=>a[0]*(hit.point[0]-end[0])+a[1]*(hit.point[1]-end[1])-
    b[0]*(hit.point[0]-end[0])-b[1]*(hit.point[1]-end[1]));
  const dir=dirs[0], a=hit.point.map((n,i)=>n+12*dir[i]), b=end.map((n,i)=>n+12*from.normal[i]);
  const turn=dir[0] ? [a[0],b[1]] : [b[0],a[1]];
  const body=[hit.point,a,turn,b,end].filter((p,i,all)=>!i || p[0]!==all[i-1][0] || p[1]!==all[i-1][1]);
  return {body,junction:hit.point,relaxed:true};
}
canvas.addEventListener("pointermove", e => {
  if (!movingJunction) return;
  const marker = canvas.querySelector("[data-junction-preview]"); if (!marker) return;
  const hit = e.target.closest?.("[data-route-hit],[data-route]");
  const picked = junctionPick(pt(e), hit?.dataset.routeHit ?? hit?.dataset.route,movingJunction,wireHitKeys(e));
  if (!picked) { marker.setAttribute("visibility", "hidden"); return; }
  marker.setAttribute("cx", picked.pos.point[0]); marker.setAttribute("cy", picked.pos.point[1]);
  marker.setAttribute("visibility", "visible");
});
canvas.addEventListener("pointerleave", () => canvas.querySelector("[data-junction-preview]")?.setAttribute("visibility", "hidden"));
canvas.addEventListener("pointerdown", e => {
  if (!movingJunction || mode !== "pointer" || e.button !== 0 || busy || spacePan) return;
  e.stopImmediatePropagation(); e.preventDefault();
  const hit = e.target.closest?.("[data-route-hit],[data-route]");
  const picked = junctionPick(pt(e), hit?.dataset.routeHit ?? hit?.dataset.route,movingJunction,wireHitKeys(e));
  if (!picked) { status("请点同一网络、同一驱动上的另一条线（高亮处），按 Esc 取消。", true); return; }
  const { from, to, pos } = picked;
  const built=manualJunction(from,to,pos.point,picked.explicit?pos:null);
  if (!built) { status("该处无法形成独立的 T 形分支，请沿高亮线换个位置。", true); return; }
  const { key } = movingJunction;
  movingJunction = null;
  saveJunction(key,to.edge,built).then(ok => {
    if (ok) status("T 形接点已移动，网络连接不变。", false, { tone: "success" });
    else { inspector(); sketch(); }
  });
}, true);

let draftPinMark = null;
function refreshWireDraft() {
  draftPinMark?.removeAttribute("data-active-wire-start");
  draftPinMark=renderedPinEls.get(draft?.key)?.el.querySelector("[data-role=terminal-mark]") ?? null;
  if (draftPinMark) draftPinMark.setAttribute("data-active-wire-start","true");
  rebuildOverlay();
}
function updateWirePreview() {
  const ghost = canvas.querySelector("[data-wire-preview]");
  if (!ghost) return;
  if (!wireCursor || mode !== "wire" || !draft) { ghost.removeAttribute("d"); return; }
  const path=appendWirePoint(draft.fixed||[draft.anchor], wireCursor, draft.side);
  ghost.setAttribute("d",pathPoints(path));
}

canvas.addEventListener("click",e=>{
  if(mode==="wire" && draft && !busy && !liveKdbMode && e.target.hasAttribute("data-blank")){
    e.stopPropagation();openWireBlank(e);
  }
});
function openWireEndpoint(id) {
  const stub=s?.open_wires?.[id];
  if (!stub) return null;
  const key=JSON.stringify(stub.endpoint), first=stub.path[0];
  const anchor=drawableWirePins.get(key) ?? (drawableWireTaps.has(key) ? tapPoint(key,{x:first[0],y:first[1]}) : null);
  let fixed=[anchor?.anchor??first];
  for(const q of stub.path.slice(1))fixed=appendWirePoint(fixed,q,anchor?.side);
  return {key:anchor?.key??key,anchor,stubId:id,fixed};
}
function useOpenWire(e,id) {
  if (busy || e.button!==0 || figureTool || spacePan || mode==="pan" || draft?.stubId===id) return;
  const info=openWireEndpoint(id);
  if (!info?.anchor) {status("找不到悬空线起点，请先恢复原引脚或线网。",true);return;}
  if (mode!=="wire") setMode("wire");
  e.stopPropagation();
  const target={...info.anchor,key:info.key,stubId:id,fixed:info.fixed};
  if (draft) {wireClick(info.key,target,e.shiftKey);return;}
  draft=target; wireCursor=info.fixed.at(-1);
  wireStartGesture={key:info.key,stubId:id,clientX:e.clientX,clientY:e.clientY};
  refreshWireDraft();
  status("正在续接：点引脚或线网，默认整理新线。按住 Shift 续接可保留草稿折点。");
}
function openWireNet(info) {
  const {anchor,key}=info??{}, vector=anchor?.bits;
  const id=renderedEdges.get(key)?.netMeta?.id ?? anchor?.signal_id ??
    (Array.isArray(vector)&&vector.length&&vector.every(Number.isInteger)?[...new Set(vector)].sort((a,b)=>a-b).join("."):null);
  return {id,name:anchor?.net||"",width:anchor?.width??1};
}
canvas.addEventListener("pointerdown",e=>{
  if (!selectedOpenWire || e.button!==0 || e.target.closest?.("[data-open-wire-hit],[data-open-end]")) return;
  selectedOpenWire="";
  requestAnimationFrame(()=>{if(!selectedOpenWire){inspector();refreshVisualStates();}});
},true);
function paintOpenWires(ov){
  if(liveKdbMode || s.verdi_snapshot)return;
  for(const id of Object.keys(s.open_wires||{})){
    if(draft?.stubId===id)continue;
    const info=openWireEndpoint(id),{fixed}=info,last=fixed.at(-1);
    const {id:sig,name:net,width}=openWireNet(info);
    const ink=sig&&wireMarksByModule.get(mod)?.get(sig), on=id===selectedOpenWire;
    const caption=net ? net+" · "+width+" bit · 末端悬空" : "末端悬空 · 起点还未绑定线网";
    const d=pathPoints(fixed);
    const path=sv("path",{d,fill:"none",stroke:ink||(on?paint("accent"):normalWireInk()),"stroke-width":electricalStroke(width,on)+(on?1.6:0),
      opacity:electricalOpacity(Boolean(filter&&net.toLowerCase().includes(filter)),false,on,ink),
      "pointer-events":"none","data-open-wire":id,"data-open-wire-net":net,"data-selected-open-wire":on?"yes":undefined});
    path.append(sv("title",{},caption));
    const hit=sv("path",{d,fill:"none",stroke:"transparent","stroke-width":12,"vector-effect":"non-scaling-stroke",
      "data-editor-only":"yes","data-open-wire-hit":id,style:"cursor:pointer"});
    hit.append(sv("title",{},caption));
    hit.addEventListener("pointerdown",e=>{
      if(e.button!==0||mode!=="pointer"||figureTool||spacePan||busy)return;
      e.stopPropagation();
      selectedOpenWire=id;selected=selectedPort=selectedFigure="";selectedRoute=null;arrangedKeys.clear();
      canvas.focus({preventScroll:true});inspector();refreshVisualStates();
    });
    ov.append(path,hit);
    const tip=sv("circle",{cx:last[0],cy:last[1],r:6,fill:paint("background"),stroke:ink||paint("accent"),"stroke-width":2,
      "pointer-events":"all","data-open-end":id,style:"cursor:crosshair"});
    tip.append(sv("title",{},caption+"；可从任一端续接。"));
    tip.addEventListener("pointerdown",e=>useOpenWire(e,id));
    ov.append(tip);
  }
}
async function openWireBlank(e){
  const q=pt(e),end=[q.x,q.y];
  const fixed=appendWirePoint(draft.fixed||[draft.anchor],end,draft.side);
  if(fixed.length>248){status("此线的折点过多",true);return;}
  draft.fixed=fixed; wireCursor=end;updateWirePreview();
  if(e.detail!==2 || fixed.length<2)return;
  const prior=draft;
  const id=prior.stubId || "stub_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,8);
  const ok=await ops([{op:"open_wire",id,value:{endpoint:JSON.parse(prior.key),path:fixed}}]);
  if(ok){draft=null;wireStartGesture=null;refreshWireDraft();status("已保留悬空端；点空心端点可继续布线。");}
}

function largeEditorOverview() {
  return !!s && !liveKdbMode && !s.focus && s.cells.length > 600;
}

function markOverviewCell(rect, on) {
  if (!rect) return;
  rect.setAttribute("fill", paint(on ? "cellSelected" : "cell"));
  rect.setAttribute("stroke", paint(on ? "accent" : "label"));
  rect.setAttribute("stroke-width", on ? 2.5 : 1);
}
function paintLargeEditorOverview() {
  sceneIndex = null;
  overviewCells.clear();
  hideWireTooltip(); wireHints.clear(); renderedEdges.clear(); renderedCells.clear(); renderedPoints.clear(); renderedPinEls.clear();
  drawableWireTaps.clear(); drawableWirePins.clear(); editableBranches.clear(); junctionTargets.clear(); junctionOwners.clear(); obscuredManualRoutes.clear();
  canvas.replaceChildren();
  addWorldGrid(canvas);
  canvas.append(sv("rect", { fill: "transparent", "data-blank": "yes", "data-view-bg": "yes" }));
  const points = new Map(), boxes = [];
  let xmin = Infinity, ymin = Infinity, xmax = -Infinity, ymax = -Infinity;
  const add = (type, name, kind, x, y, w, h) => {
    x = Math.round(x); y = Math.round(y);
    const b = { type, name, kind, x, y, w, h };
    boxes.push(b); points.set(type + "\0" + name, b);
    xmin = Math.min(xmin, x); ymin = Math.min(ymin, y);
    xmax = Math.max(xmax, x + w); ymax = Math.max(ymax, y + h);
  };
  for (const [i, c] of s.cells.entries()) {
    const good = Array.isArray(c.xy) && c.xy.length === 2 && c.xy.every(Number.isFinite);
    const [x, y] = good ? c.xy : [220 + (i % 20) * 145, 80 + Math.floor(i / 20) * 64];
    add("c", c.name, c.type, x, y, 112, 34);
  }
  const right = xmax + 130, left = xmin - 190;
  for (const [i, p] of s.ports.entries()) {
    const isOut = p.direction === "output", good = Array.isArray(p.xy) && p.xy.length === 2 && p.xy.every(Number.isFinite);
    const [x, y] = good ? p.xy : [isOut ? right : left, 80 + i * 48];
    add("p", p.name, p.direction, x, y, 92, 25);
  }
  const scalar = [], buses = [];
  for (const [a, b, w] of s.edges) {
    const u = points.get(a[0] + "\0" + a[1]), v = points.get(b[0] + "\0" + b[1]);
    if (!u || !v) continue;
    const aim = v.x + v.w / 2 >= u.x + u.w / 2;
    (w > 1 ? buses : scalar).push("M" + (u.x + (aim ? u.w : 0)) + " " + Math.round(u.y + u.h / 2) + "L" + (v.x + (aim ? 0 : v.w)) + " " + Math.round(v.y + v.h / 2));
  }
  const layer = document.createDocumentFragment();
  for (const [paths, opacity] of [[scalar, 0.25], [buses, 0.48]]) if (paths.length)
    layer.append(sv("path", { d: paths.join(""), fill: "none", stroke: uniformWires ? normalWireInk() : paint("label"), opacity: monochrome ? (uniformWires ? 1 : opacity) : wireBaseOpacity(uniformWires ? 1 : opacity), "stroke-width": uniformWires ? strokeWidths.wire : 1, "vector-effect": "non-scaling-stroke", "pointer-events": "none" }));
  const go = name => {
    if (!largeEditorOverview() || busy) return;
    focus = name; filter = ""; $("netQuery").value = name; doLoad(mod, true);
  };
  for (const b of boxes) {
    const rect = sv("rect", { x: b.x, y: b.y, width: b.w, height: b.h, rx: 4, fill: paint("cell"), stroke: paint("label"), "stroke-width": 1, "vector-effect": "non-scaling-stroke", "data-large-cell": b.type === "c" ? b.name : undefined });
    rect.append(sv("title", {}, b.name + " · " + b.kind + "（双击打开邻域）"));
    if (b.type === "c") {
      overviewCells.set(b.name, {...b, groupEl:rect});
      if (b.name === selected) markOverviewCell(rect,true);
    }
    rect.addEventListener("dblclick", () => go(b.name));
    layer.append(rect);
    if (b.type === "p") layer.append(txt(b.x + 5, b.y + 16, b.name, { "pointer-events": "none" }));
  }
  canvas.append(layer);
  bounds = isFinite(xmin) ? [xmin - 45, ymin - 45, Math.max(200, xmax - xmin + 90), Math.max(140, ymax - ymin + 90)] : [0, 0, 745, 345];
  setView();
}

function paintEdgeStyle(key, rec, inks) {
  const { pathEl, an, bn, w, netMeta } = rec;
  const ink = inks?.get(netMeta?.id);
  const matches = filter && (
    an.net.toLowerCase().includes(filter) || bn.net.toLowerCase().includes(filter) ||
    String(an.cell ?? "").toLowerCase().includes(filter) || String(bn.cell ?? "").toLowerCase().includes(filter)
  );
  const active = matches || (selected && (an.cell === selected || bn.cell === selected));
  const current = selectedRoute?.key === key;
  pathEl.setAttribute("stroke", ink ?? (active || current ? paint("accent") : normalWireInk()));
  pathEl.setAttribute("opacity", electricalOpacity(matches, active, current, ink));
  const single=!liveKdbMode && current;
  pathEl.setAttribute("stroke-width", electricalStroke(w, active || current)+(single?1.8:0));
  if (single) pathEl.dataset.selectedWire="true";
  else delete pathEl.dataset.selectedWire;
  if (ink) pathEl.dataset.markedWire = "true";
  else delete pathEl.dataset.markedWire;
}

function paintCellSelection(rec, on) {
  const { c, bodyEl, instLabelEl, regCapEl } = rec;
  if (bodyEl) {
    if (bodyEl.dataset.role === "module-outline") {
      bodyEl.setAttribute("fill", on ? paint("cellSelected") : paint("cell"));
      bodyEl.setAttribute("stroke", on ? paint("accent") : paint(c.child ? "moduleEdge" : "libraryEdge"));
      bodyEl.setAttribute("stroke-width", strokeNumber(cellStroke(c) * (on ? 1.35 : 1)));
    } else {
      bodyEl.setAttribute("fill", on ? paint("gateSelected") : paint("gate"));
      bodyEl.setAttribute("stroke", on ? paint("accent") : paint("outline"));
      if (instLabelEl) instLabelEl.setAttribute("fill", on ? paint("accent") : paint("instance"));
    }
  }
  if (regCapEl) regCapEl.setAttribute("fill", on ? paint("accent") : paint("outline"));
}

// Fast visual highlight & overlay updater — O(degree) on selection changes, ZERO A* re-routing!
function refreshVisualStates({ forceFull = false } = {}) {
  if (!s || largeEditorOverview() || !svgLayers.overlay) { sketch(); return; }
  const inks = wireMarksByModule.get(mod);
  const marksSig = wireMarksSignature();
  const curRouteKey = selectedRoute?.key || "";
  const canFastPath = !forceFull && sceneIndex && sceneIndex.data === s &&
    filter === sceneIndex.prevFilter && marksSig === sceneIndex.prevMarksSig &&
    arrangedKeys.size === 0 && sceneIndex.prevArrangedSize === 0 &&
    !movingJunction && !(mode === "wire" && draft) && drag?.kind !== "marquee";

  if (canFastPath) {
    const prevCell = sceneIndex.prevSelected;
    const prevRouteKey = sceneIndex.prevSelectedRouteKey;
    if (prevCell !== selected) {
      if (prevCell && renderedCells.has(prevCell)) paintCellSelection(renderedCells.get(prevCell), false);
      if (selected && renderedCells.has(selected)) paintCellSelection(renderedCells.get(selected), true);
    }
    if (prevCell !== selected || prevRouteKey !== curRouteKey) {
      const dirtyKeys = new Set();
      if (prevCell) for (const k of sceneIndex.edgesByCell.get(prevCell) ?? []) dirtyKeys.add(k);
      if (selected) for (const k of sceneIndex.edgesByCell.get(selected) ?? []) dirtyKeys.add(k);
      if (prevRouteKey) dirtyKeys.add(prevRouteKey);
      if (curRouteKey) dirtyKeys.add(curRouteKey);
      for (const k of dirtyKeys) {
        const rec = renderedEdges.get(k);
        if (rec) paintEdgeStyle(k, rec, inks);
      }
    }
    if (prevCell !== selected || sceneIndex.prevSelectedPort !== selectedPort ||
        sceneIndex.prevSelectedFigure !== selectedFigure || sceneIndex.prevSelectedOpenWire !== selectedOpenWire || prevRouteKey !== curRouteKey) {
      rebuildOverlay();
    }
    sceneIndex.prevSelected = selected;
    sceneIndex.prevSelectedPort = selectedPort;
    sceneIndex.prevSelectedRouteKey = curRouteKey;
    sceneIndex.prevSelectedFigure = selectedFigure;
    sceneIndex.prevSelectedOpenWire = selectedOpenWire;
    syncSourceCrossProbe();
    updateSelectionPill();
    layoutSelectedWireEnds();
    scheduleMinimapRender();
    return;
  }

  // Full in-place refresh (used when filter, wire color marks, or multi-select changed)
  for (const [key, rec] of renderedEdges) paintEdgeStyle(key, rec, inks);
  for (const [name, rec] of renderedCells) paintCellSelection(rec, name === selected);
  const pinMarks = buildPinMarksMap();
  for (const [k, rec] of renderedPinEls) {
    applyPinMarksToElement(rec.el, rec.domX, rec.domY, rec.p, rec.kind, pinMarks.get(k));
  }
  rebuildOverlay();
  if (sceneIndex && sceneIndex.data === s) {
    sceneIndex.prevSelected = selected;
    sceneIndex.prevSelectedPort = selectedPort;
    sceneIndex.prevSelectedRouteKey = curRouteKey;
    sceneIndex.prevSelectedFigure = selectedFigure;
    sceneIndex.prevSelectedOpenWire = selectedOpenWire;
    sceneIndex.prevArrangedSize = arrangedKeys.size;
    sceneIndex.prevFilter = filter;
    sceneIndex.prevMarksSig = marksSig;
  }
  syncSourceCrossProbe();
  updateSelectionPill();
  layoutSelectedWireEnds();
  scheduleMinimapRender();
}

function rebuildOverlay() {
  const ov = svgLayers.overlay;
  if (!ov || !s) return;
  ov.replaceChildren();

  paintWireNetFocus(ov);
  paintOpenWires(ov);
  // Port selection ring
  if (selectedPort) {
    const p = s.ports.find(x => x.name === selectedPort);
    if (p?.drawXY) {
      ov.append(sv("circle", { cx: p.drawXY[0], cy: p.drawXY[1], r: 9, fill: "none", stroke: paint("accent"), "stroke-width": 2, "pointer-events": "none", "data-editor-only": "yes", "data-port-ring": selectedPort }));
    }
  }

  // Moving junction candidates
  if (movingJunction?.module === mod && movingJunction.revision === rev) {
    const key = movingJunction.key, from = junctionTargets.get(key);
    for (const k of junctionPeers(from)) {
      const to=junctionTargets.get(k);
      if (!junctionEligible(key, from, k, to)) continue;
      ov.append(sv("path", { d: pathPoints(to.path), fill: "none", stroke: "#46a5e9", "stroke-width": 3, "stroke-opacity": 0.72, "vector-effect": "non-scaling-stroke", "pointer-events": "none", "data-editor-only": "yes", "data-junction-candidate": k }));
    }
    ov.append(sv("circle", { r: 5, fill: "#46a5e9", stroke: paint("background"), "stroke-width": 1.2, visibility: "hidden", "pointer-events": "none", "data-editor-only": "yes", "data-junction-preview": "true" }));
  }

  // Wire draft preview
  if (mode === "wire" && draft) {
    ov.append(sv("path", { fill: "none", stroke: paint("accent"), "stroke-width": 1.6, "stroke-dasharray": "4 3", "pointer-events": "none", "data-editor-only": "yes", "data-wire-preview": "yes" }));
    updateWirePreview();
  }

  // Cell resize handle
  const picked = s.cells.find(c => c.name === selected);
  if (picked && !liveKdbMode && mode === "pointer" && !figureTool) {
    const handle = visualHandle(picked.xy[0] + picked.dim[0], picked.xy[1] + picked.dim[1], "调整实例尺寸");
    handle.dataset.resizeCell = picked.name;
    handle.addEventListener("pointerdown", e => {
      if (e.button !== 0 || busy) return; e.stopPropagation();
      beginVisualDrag(e, { kind: "resize", name: picked.name, start: picked.dim.slice(), locked: picked.geometry?.locked ?? false });
    });
    ov.append(handle);
  }

  // Figure resize handles
  if (selectedFigure && s.figures[selectedFigure] && mode === "pointer" && !figureTool && (!liveKdbMode || canArrangeOffline())) {
    const f = s.figures[selectedFigure];
    const handle = visualHandle(f.x + f.width, f.y + f.height, "调整标注尺寸");
    handle.dataset.resizeFigure = selectedFigure;
    handle.addEventListener("pointerdown", e => {
      if (e.button !== 0 || busy) return; e.stopPropagation();
      beginVisualDrag(e, { kind: "resizeFigure", key: selectedFigure, start: { ...f } });
    });
    ov.append(handle);
    if (f.kind === "line") {
      const from = visualHandle(f.x, f.y, "移动直线起点");
      from.dataset.resizeFigureStart = selectedFigure;
      from.addEventListener("pointerdown", e => {
        if (e.button !== 0 || busy) return; e.stopPropagation();
        beginVisualDrag(e, { kind: "resizeStart", key: selectedFigure, start: { ...f } });
      });
      ov.append(from);
    }
  }

  // Multi-selection outlines
  showArrangement(ov);
  drawSmartGuides(ov);

  // Active marquee box
  if (drag?.kind === "marquee" && drag.rect) {
    const { x, y, w, h } = drag.rect;
    ov.append(sv("rect", {
      x, y, width: w, height: h,
      fill: monochrome ? "rgba(0,0,0,0.06)" : "rgba(108,180,255,0.12)",
      stroke: paint("accent"), "stroke-width": 1.25, "stroke-dasharray": "4 3",
      "vector-effect": "non-scaling-stroke", "pointer-events": "none", "data-editor-only": "yes"
    }));
  }
}

// Fast O(degree) 60fps drag preview (single object & multi-select groupMove, zero full scans, zero overlay rebuilds)
function applyDragPreview(d, dx, dy) {
  const scene = sceneIndex;
  if (!scene || scene.data !== s || !svgLayers.overlay) return;
  if (!d.preview) {
    const nodeSet = new Set();
    const ends = [];
    const collectOwner = (kind, name) => {
      const ok = ownerKey(kind, name);
      if (kind === "c") {
        const rec = renderedCells.get(name);
        if (rec) nodeSet.add(rec.groupEl);
      }
      for (const pinEl of scene.pinsByOwner.get(ok) ?? []) nodeSet.add(pinEl);
      const ownerEnds = scene.endsByOwner.get(ok);
      if (ownerEnds) for (const end of ownerEnds.values()) ends.push(end);
    };
    if (d.kind === "groupMove") {
      for (const o of d.items) {
        if (o.kind === "cell") collectOwner("c", o.name);
        else if (o.kind === "port") collectOwner("p", o.name);
        else if (o.kind === "figure") {
          const el = svgLayers.figures?.querySelector(`[data-figure="${CSS.escape(o.name)}"]`);
          if (el) nodeSet.add(el);
        }
      }
      for (const selEl of svgLayers.overlay.querySelectorAll("[data-alignment-selection]")) nodeSet.add(selEl);
    } else if (d.port) {
      collectOwner("p", d.port);
      const ring = svgLayers.overlay.querySelector("[data-port-ring]");
      if (ring) nodeSet.add(ring);
    } else if (d.cell) {
      collectOwner("c", d.cell);
      const handle = svgLayers.overlay.querySelector("[data-resize-cell]");
      if (handle) nodeSet.add(handle);
    }
    const tailsEl = sv("path", {
      fill: "none", stroke: paint("accent"), "stroke-width": 1.75,
      "stroke-dasharray": "4 2", "pointer-events": "none", "data-editor-only": "yes", "data-drag-tails": "yes"
    });
    svgLayers.overlay.append(tailsEl);
    d.preview = {
      nodes: [...nodeSet].map(el => [el, el.getAttribute("transform")]),
      tailsEl,
      ends
    };
  }
  const tf = `translate(${dx} ${dy})`;
  for (const [el, base] of d.preview.nodes) {
    el.setAttribute("transform", base ? tf + " " + base : tf);
  }
  // Elastic orthogonal leads join moving pins back to stationary routed nets without mutating shared trunks/bends.
  const tails = [];
  for (const [ax, ay, side] of d.preview.ends) {
    const h = side === "left" || side === "right";
    tails.push("M" + ax + " " + ay + (h ? " V" + (ay + dy) + " H" + (ax + dx) : " H" + (ax + dx) + " V" + (ay + dy)));
  }
  d.preview.tailsEl.setAttribute("d", tails.join(" "));
  d.guideNodes = drawSmartGuides(svgLayers.overlay, d.guideNodes ?? null);
}

function retireDragPreview(d) {
  if (!d) return;
  if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; pendingDragEvent = null; }
  if (d.guideNodes) { for (const n of d.guideNodes) n.remove(); d.guideNodes = null; }
  if (d.preview) {
    for (const [el, base] of d.preview.nodes) {
      if (base == null) el.removeAttribute("transform");
      else el.setAttribute("transform", base);
    }
    d.preview.tailsEl.remove();
    d.preview = null;
  }
}

// Full schematic render (layered SVG with complete obstacle routing)
const pictureWires = createPictureWires({
  canvas, active: () => typeof canArrangeOffline === "function" && canArrangeOffline(),
  visible: () => liveKdbMode && liveContext?.offline && liveGeometry && s,
  scope: () => liveActive, project: () => liveContext, world: pt,
  controls: {group:$("pictureWireTools"),draw:$("pictureDrawWire"),erase:$("pictureEraseWire"),reset:$("pictureResetWires")},
  ports: key => {
    const point = renderedPoints.get(key); if (!point) return null;
    const g = terminalGeometry(...point,monochrome); return [g.wireX,g.wireY];
  },
  edges: () => renderedEdges, targets: () => junctionTargets, status: message => status(message), monochrome: () => monochrome
});
// A bounded cache of display-only polylines keyed by the immutable offline
// geometry state. It keeps no SVG nodes or electrical project data.
const offlinePaintRoutes = new Map();
const offlineCameras = new WeakMap();
function replayedOfflineRoutes(state=liveGeometry) {
  if (!liveKdbMode || !liveContext?.offline || !state) return null;
  const entry=offlinePaintRoutes.get(state);
  if (!entry || entry.monochrome!==monochrome) return null;
  offlinePaintRoutes.delete(state); offlinePaintRoutes.set(state,entry);
  return entry.layout;
}
function cacheOfflineRoutes(state, layout) {
  if (!state || !liveContext?.offline) return;
  offlinePaintRoutes.delete(state);
  offlinePaintRoutes.set(state,{monochrome,layout});
  while (offlinePaintRoutes.size>24) offlinePaintRoutes.delete(offlinePaintRoutes.keys().next().value);
}
function captureOfflineRoutes(scene) {
  const layout={};
  for (const [k,r] of scene.routes) {
    if (r.stubs) { layout[k]={stubs:r.stubs,base:r.base,frozen:true}; continue; }
    if (r.path.length<2) continue;
    const support=r.supportKey && scene.routes.get(r.supportKey);
    layout[k]={path:r.path,taps:r.taps,base:r.base,frozen:true,free:r.free,manual:r.manual,relaxed:r.relaxed};
    if (support) layout[k].trunk=support.edge;
  }
  return layout;
}
function rememberOfflineCamera(scope) {
  if (!liveContext?.offline || !scope || !sceneIndex || sceneIndex.data!==s) return;
  if (wheelFrame) flushWheelView();
  let map=offlineCameras.get(liveContext);
  if (!map) offlineCameras.set(liveContext,map=new Map());
  map.delete(scope); map.set(scope,{box:box.slice(),fitted});
  while (map.size>64) map.delete(map.keys().next().value);
}
function sketch(options) {
  sceneIndex = null;
  if (!s) return;
  if (largeEditorOverview()) { paintLargeEditorOverview(); return; }
  overviewCells.clear();

  const hidden = hiddenSignalsByModule.get(mod), inks = wireMarksByModule.get(mod);
  hideWireTooltip(); wireHints.clear();
  renderedEdges.clear(); renderedCells.clear(); renderedPoints.clear(); renderedPinEls.clear();
  canvas.replaceChildren();
  const nextScene = {
    data: s,
    edgesByCell: new Map(),
    edgesByPort: new Map(),
    edgesByNet: new Map(),
    pinsByOwner: new Map(),
    endsByOwner: new Map(),
    prevSelected: selected,
    prevSelectedPort: selectedPort,
    prevSelectedRouteKey: selectedRoute?.key || "",
    prevSelectedFigure: selectedFigure,
    prevSelectedOpenWire: selectedOpenWire,
    prevArrangedSize: arrangedKeys.size,
    prevFilter: filter,
    prevMarksSig: wireMarksSignature()
  };
  const pushMap = (map, k, v) => { let list = map.get(k); if (!list) map.set(k, list = []); list.push(v); };
  const addSet = (map, k, v) => { let set = map.get(k); if (!set) map.set(k, set = new Set()); set.add(v); };

  const points = new Map(), rowsByCell = new Map(), pinsByCell = new Map();
  let mx = 700, my = 300;
  for (const c of s.cells) {
    const [x, y] = c.xy, rows = pinRows(c), { left, right, kind } = rows;
    rows.op = inferredOperator(c, s.types);
    rowsByCell.set(c, rows);
    const h = Math.max(70, 48 + Math.max(left.length, right.length) * 20);
    c.normalDim = [DEFAULT_WIDTH, h];
    const stockDimensions = Object.hasOwn(COMPARATOR_GLYPHS, kind) ? [136, 88]
      : rows.ice ? [112, DFF_VARIANTS[kind]?.pins.length === 4 ? 164 : kind === "DFFR" ? 136 : 144]
      : c.normalDim;
    c.dim = c.geometry ? [c.geometry.width, c.geometry.height] : stockDimensions;
    const arranged = cellPins(c, rows), q=(c.geometry?.rotation||0)/90;
    c.bodyDim=c.dim;
    if(q){
      const [w,h]=c.bodyDim,sides=["left","top","right","bottom"];
      if(q%2)c.dim=[h,w];
      for(const item of arranged){
        const {x:px,y:py}=item;
        [item.x,item.y]=q===1?[h-py,px]:q===2?[w-px,h-py]:[py,w-px];
        item.edge=sides[(sides.indexOf(item.edge)+q)%4];
        if(item.label){
          const [dx,dy,anchor]={left:[7,4,"start"],right:[-7,4,"end"],top:[0,14,"middle"],bottom:[0,-7,"middle"]}[item.edge];
          item.label={...item.label,dx,dy,anchor,drift:0};
        }
      }
    }
    mx = Math.max(mx, x + c.dim[0] + 165); my = Math.max(my, y + c.dim[1] + 40);
    pinsByCell.set(c, arranged);
    for (const { p, x: px, y: py, edge, label } of arranged) {
      points.set(idKey("c", c.name, p.name), [x + px, Number((y + py).toFixed(6)), { ...p, label, side: edge, shape: kind, kind: "cell", cell: c.name, ownerCaption: c.scopeCaption || c.name, pin: p.name, source: p.direction === "output", target: p.direction !== "output" }]);
    }
  }
  let il = 0, ir = 0;
  for (const p of s.ports) {
    const side = p.direction === "output" ? 1 : 0, index = side ? ir++ : il++;
    const [x, row] = p.xy ?? [side ? mx - 116 : 119, 58 + 29 * index], y = Number(row.toFixed(6));
    p.drawXY = [x, y];
    my = Math.max(my, y + 46);
    points.set(idKey("p", p.name, p.name), [x, y, { ...p, kind: "port", source: !p.tag_unbound && !side, target: !p.tag_unbound && (!!side || p.marker_kind === "tag"), net: p.tag_unbound ? "" : p.marker_label || p.name, width: p.width, range: p.range, direction: p.direction }]);
  }
  for (const k of ["0", "1", "x", "z"]) if (s.edges.some(e => e[0][0] === "k" && e[0][1] === k)) {
    const y = 68 + 29 * il++;
    points.set(idKey("k", k, k), [119, y, { net: "1'b" + k, width: 1, source: true, kind: "constant" }]);
    my = Math.max(my, y + 45);
  }
  renderedPoints = points;

  const extent = visualExtent(s, points, draftFigure);
  for (const f of [...Object.values(s.figures), ...(draftFigure ? [draftFigure] : [])]) {
    mx = Math.max(mx, f.x, f.x + f.width); my = Math.max(my, f.y, f.y + f.height);
  }

  // Create clean SVG layer stack
  svgLayers.grid = sv("g", { "data-layer": "grid" });
  addWorldGrid(svgLayers.grid);
  svgLayers.grid.append(sv("rect", { fill: "transparent", "data-blank": "yes", "data-view-bg": "yes" }));
  svgLayers.focusWires = sv("g", { "data-layer": "wire-net-focus", "data-editor-only": "yes", "pointer-events": "none" });
  svgLayers.wires = sv("g", { "data-layer": "wires" });
  svgLayers.selectedLegs = sv("g", { "data-layer": "selected-legs", "data-editor-only": "yes" });
  svgLayers.junctions = sv("g", { "data-layer": "junctions" });
  svgLayers.cells = sv("g", { "data-layer": "cells" });
  svgLayers.pins = sv("g", { "data-layer": "pins" });
  svgLayers.figures = sv("g", { "data-layer": "figures" });
  svgLayers.overlay = sv("g", { "data-layer": "overlay", "data-editor-only": "yes" });
  const pictureLines = sv("g", {"data-layer":"picture-wires"});
  svgLayers.wireEnds = sv("g", { "data-layer": "wire-ends", "data-editor-only": "yes" });
  canvas.append(svgLayers.grid, svgLayers.focusWires, svgLayers.wires, svgLayers.selectedLegs, svgLayers.junctions, svgLayers.cells, svgLayers.pins,
    svgLayers.figures, pictureLines, svgLayers.overlay, svgLayers.wireEnds);
  pictureWires.attach(pictureLines);

  const get = e => points.get(idKey(...e));
  const obstacles = s.cells.map(c => { const [x, y] = c.xy, [w, h] = c.dim, cl = 8; return [x - cl, y - cl, x + w + cl, y + h + cl]; });
  const tightObstacles = obstacles.map(([l, t, r, b]) => [l + 5, t + 5, r - 5, b - 5]);
  const routingBudget = { remaining: 12000 }, usedRoutes = [], blockedNets = [];
  const branchBudget = { remaining: 0, branch: true }, trunks = new Map(), junctions = new Map();
  const joins = s.wire_junctions ?? {}, drawnEdges = new Map();
  const cachedRoutes = replayedOfflineRoutes();
  const layout = liveKdbMode ? (liveContext?.offline ? cachedRoutes ?? liveGeometry?.wireLayout : null) : s.wire_layout;
  const parents = { ...joins };
  for (const [key, record] of Object.entries(layout ?? {})) if (record.trunk) parents[key] = record;
  nextScene.routes = new Map();
  nextScene.dots = [];
  nextScene.dotsByOwner = new Map();
  nextScene.pins = new Map();
  nextScene.obstacles = obstacles;
  nextScene.tightObstacles = tightObstacles;
  drawableWireTaps.clear(); drawableWirePins.clear(); editableBranches.clear(); junctionTargets.clear(); junctionOwners.clear(); obscuredManualRoutes.clear();

  const edgeOwner = (a, b, w, an, bn, meta) => isWholeEdge(meta, w, an, bn) ? JSON.stringify([a, meta?.id ?? an.net, w]) : JSON.stringify([a, b, w]);
  const pinOwners = new Map();
  for (const [index, [a, b, w]] of s.edges.entries()) {
    const A = get(a), B = get(b); if (!A || !B) continue;
    const an = A[2], bn = B[2], owner = edgeOwner(a, b, w, an, bn, s.wire_signals?.[index]), key = JSON.stringify([a, b]);
    wireBook(usedRoutes).widths.set(owner, w);
    addSet(pinOwners, A, owner); addSet(pinOwners, B, owner);
    if (layout?.[key]?.frozen) continue;
    const ends = [[A, an.side ?? "right", "right"], [B, bn.side ?? "left", "left"]].map(([r, side, normal]) => {
      const g = terminalGeometry(r[0], r[1], r[2], monochrome), p = [g.wireX, g.wireY], N = ROUTE_NORMALS[side];
      const q = side === normal ? p : [p[0] + 12 * N[0], p[1] + 12 * N[1]];
      const lead = exteriorLead(q, N, tightObstacles);
      return { p, q, N, lead };
    });
    const [i, o] = ends, bend = s.wire_routes[key];
    if (bend) {
      const spec = bend.tracks ? bend : Array.isArray(bend) ? { first: "h", tracks: [bend[0], bend[1], o.q[0] - 12] } : null;
      if (spec) {
        const path = compactOrthogonal([i.p, ...routeBody(...i.q, ...o.q, spec), o.p]);
        if (spec.free || validManualConnector(path, i.N, o.N, tightObstacles)) { rememberRoute(usedRoutes, path, owner, true); continue; }
      }
    }
    for (const { p, q, lead } of ends) if (lead) rememberRoute(usedRoutes, [p, q, lead], owner, true);
  }
  // Include open pins too. Module ports extend back from the terminal into
  // the arrow, whereas cell pins end at the module outline.
  for (const [id, point] of points) {
    const [px, py, p] = point, g = terminalGeometry(px, py, p, monochrome);
    const natural = p.source ? "right" : "left", side = p.side ?? natural;
    const behind = p.kind === "cell" ? 2 * g.r + g.stroke : MODULE_PORT_WIDTH + MODULE_PORT_BODY_GAP + 5;
    const pin = { tip:[g.wireX, g.wireY], normal:ROUTE_NORMALS[side], owners:pinOwners.get(point), behind, extension:side === natural ? 0 : 12 };
    nextScene.pins.set(id, pin);
    reserveTerminal(usedRoutes, pin.tip, pin.normal, pin.owners, behind, pin.extension);
  }

  // Share a real port stem only for the verified complete, ordered bus.
  // Authored bends, joins and frozen replay are never reshuffled.
  const order=liveRouteOrder(orderedJunctionEdges(s.edges,parents),parents,get);
  const portFamilies=new Map(), preferredPortStems=new Set();
  for (const [slot,[i,[a,b,w]]] of order.entries()) {
    const A=get(a), B=get(b), meta=s.wire_signals?.[i];
    if (a[0]!=="p" || !A || !B || meta?.whole!==true || !meta.id || A[2].direction!=="input") continue;
    const owner=edgeOwner(a,b,w,A[2],B[2],meta), edge=JSON.stringify([a,b]);
    const family=portFamilies.get(owner) ?? {slots:[],rows:[],authored:false,width:w};
    family.slots.push(slot);
    family.rows.push({row:order[slot],d:Math.abs(A[0]-B[0])+Math.abs(A[1]-B[1])});
    family.authored ||= !!(s.wire_routes[edge] || parents[edge] || layout?.[edge]);
    portFamilies.set(owner,family);
  }
  for (const [owner,family] of portFamilies) {
    if (family.authored || family.slots.length<2 || !liveGeometry?.reroute && (family.width===1 || family.slots.length<4)) continue;
    preferredPortStems.add(owner);
    // For denser families route the far load first, so intermediate loads
    // can leave the same physical line at successive explicit T junctions.
    // Reuse ordering slots to leave every unrelated family in place.
    family.rows.sort((a,b)=>b.d-a.d || a.row[0]-b.row[0]);
    family.slots.forEach((slot,i)=>order[slot]=family.rows[i].row);
  }
  for (const [index, [a, b, w]] of order) {
    const A = get(a), B = get(b); if (!A || !B) continue;
    const netMeta = s.wire_signals?.[index], ink = inks?.get(netMeta?.id);
    const hint = wireHint(netMeta, A[2].net, B[2].net);
    const [sx, sy, an] = A, [tx, ty, bn] = B;
    const { wireX: ax, wireY: ay } = terminalGeometry(sx, sy, an, monochrome);
    const { wireX: bx, wireY: by } = terminalGeometry(tx, ty, bn, monochrome);
    const key = JSON.stringify([a, b]), owner = edgeOwner(a, b, w, an, bn, netMeta), bend = s.wire_routes[key], join = joins[key];
    const ss = an.side ?? "right", ts = bn.side ?? "left", S = ROUTE_NORMALS[ss], T = ROUTE_NORMALS[ts];
    const outward = (x, y, side, normal) => side === normal ? [x, y] : [x + ROUTE_NORMALS[side][0] * 12, y + ROUTE_NORMALS[side][1] * 12];
    const [x, y] = outward(ax, ay, ss, "right"), [u, v] = outward(bx, by, ts, "left");
    const matches = filter && (an.net.toLowerCase().includes(filter) || bn.net.toLowerCase().includes(filter) || String(an.cell ?? "").toLowerCase().includes(filter) || String(bn.cell ?? "").toLowerCase().includes(filter));
    const active = matches || selected && (an.cell === selected || bn.cell === selected);
    let body, blocked = null;
    const frozen=layout?.[key]?.frozen;
    const whole = isWholeEdge(netMeta, w, an, bn), trunkKey = whole ? owner : "";
    const parent = parents[key];
    const support = parent ? drawnEdges.get(JSON.stringify(parent.trunk)) : trunks.get(trunkKey);
    const trunk = support?.owner === owner ? support.path : null;
    const fixed = frozen ? replayRoute(layout[key],whole && trunk,[ax,ay],[bx,by],S,T,[]) : null;
    if (!fixed && bend?.tracks) body = compactOrthogonal(routeBody(x, y, u, v, bend));
    else if (!fixed && Array.isArray(bend)) body = compactOrthogonal(routeBody(x, y, u, v, { first: "h", tracks: [bend[0], bend[1], u - 12] }));
    if (body && !bend.free) {
      const check = compactOrthogonal([[ax, ay], ...body, [bx, by]]);
      if (!validManualConnector(check, S, T, tightObstacles)) { obscuredManualRoutes.add(key); body = null; }
    }
    const replay = fixed ?? (!body && replayRoute(layout?.[key], whole && trunk, [ax, ay], [bx, by], S, T, join || layout?.[key]?.relaxed ? [] : tightObstacles));
    if (replay) {
      blocked = replay.blocked ?? null;
      body = replay.branch || blocked ? [] : compactOrthogonal([[x,y], ...replay.path.slice(1,-1), [u,v]]);
    }
    const prefer=preferredPortStems.has(owner) && !replay && !body && trunk;
    const joinTrunk=()=>sharedWireBranch(trunk,[bx,by],T,tightObstacles,usedRoutes,owner,
      join ? manualJunctionBudget() : branchBudget,join?.anchor);
    let shared=prefer ? joinTrunk() : null;
    // Avoid doing a competing whole connection search when there is already
    // a clean, short orthogonal departure from the existing port trunk.
    const efficient=shared && pathCrowding(shared.body,usedRoutes,owner)<1 &&
      drawnLength(shared.body)<=Math.abs(bx-ax)+Math.abs(by-ay)+64;
    if (!body && !efficient) ({ body, blocked } = autoConnector([x, y], [u, v], S, T, [ax, ay], [bx, by], obstacles, tightObstacles, usedRoutes, owner, routingBudget, index));
    let branch = replay ? replay.branch : !bend && trunk && (!blocked || join || efficient) ? (prefer ? shared : joinTrunk()) : null;
    if (efficient) body=[];
    if (branch && join) blocked = null;
    if (join && !branch) obscuredManualRoutes.add(key);
    const ordinary = replay ? replay.path : blocked ? [] : compactOrthogonal([[ax, ay], ...body, [bx, by]]);
    if (!efficient && !replay && branch && !join && (pathCrowding(branch.body, usedRoutes, owner) > pathCrowding(ordinary, usedRoutes, owner) + 1 ||
        drawnCost(branch.body, usedRoutes, owner) > drawnCost(ordinary, usedRoutes, owner) + (prefer ? 36 : 8))) branch = null;
    const full = branch?.body ?? ordinary;
    const prefix = branch ? [...support.prefix,...trunk.slice(0,branch.segment)] : [];
    nextScene.routes.set(key, { key, edge:[a,b], w, owner, whole, path:full, supportKey:branch ? support.key : null,
      stubs:blocked ? [[ax,ay],blocked[0],[bx,by],blocked[1]] : null, base:fixed ? cachedRoutes?.[key]?.base : undefined,
      manual:fixed ? !!layout[key].manual : !!bend && !obscuredManualRoutes.has(key), free:fixed ? !!layout[key].free : !!bend?.free, relaxed:!!replay && !!layout?.[key]?.relaxed, taps:[], index });
    const hideRoute = hidden?.size && (hiddenSignalMatches(hidden, an.net) || hiddenSignalMatches(hidden, bn.net));
    if (full.length) {
      rememberRoute(usedRoutes, full, owner);
      const record = { key, path: full, owner, prefix };
      drawnEdges.set(key, record);
      if (trunkKey && !join && !trunk) trunks.set(trunkKey, record);
      if (branch) reserveJunction(branch.junction, usedRoutes, owner);
    }
    const data = blocked ? "M " + ax + " " + ay + " L " + blocked[0].join(" ") + " M " + bx + " " + by + " L " + blocked[1].join(" ") : pathPoints(full);
    for (const [px, py] of blocked ? [[ax, ay], [bx, by], ...blocked] : full) { extent.include(px, py); mx = Math.max(mx, px); my = Math.max(my, py); }
    // A geometry-only edit cannot turn a chance overlap into a new tap.
    // Track existing departures separately from SVG crossings, including
    // those of peers crossed by the newly placed wire.
    const established = fixed ? layout[key].taps : bend?.free ? bend.taps ?? [] : replay || bend ? layout?.[key]?.taps : null;
    if (whole) for (let i=branch ? 0 : 1; i<full.length-1; i++) {
      if (established && !established.includes(i)) continue;
      const point=full[i], id=owner+"|"+point.join(",");
      const dot=junctions.get(id) ?? { point, owner, w, active, keys:[], vertices:[], frozen:false };
      dot.frozen ||= !!established || !!join && i===0;
      dot.vertices.push([key,i]);
      if (i===0) dot.keys.push(key);
      junctions.set(id,dot);
    }
    if (hideRoute) continue;
    if (full.length) {
      junctionTargets.set(key, { edge: [a, b], path: full, owner, whole, verified: netMeta?.whole===true && Boolean(netMeta.id), end: [bx, by], normal: T, obstacles: tightObstacles, used: usedRoutes, supportKey: branch ? support.key : null });
      if (whole) addSet(junctionOwners,owner,key);
    }
    const current = selectedRoute?.key === key;
    const pathEl = sv("path", {
      d: data, fill: "none",
      stroke: ink ?? (active || current ? paint("accent") : normalWireInk()),
      opacity: electricalOpacity(matches, active, current, ink),
      "stroke-width": electricalStroke(w, active || current)+(!liveKdbMode && current?1.8:0),
      ...(!liveKdbMode && current ? {"data-selected-wire":"true"} : {}),
      "stroke-linejoin": "round", "data-route": key
    });
    if (blocked) { pathEl.setAttribute("stroke-dasharray", "3 3"); pathEl.setAttribute("data-route-blocked", "true"); blockedNets.push(an.net + " → " + bn.net); }
    if (obscuredManualRoutes.has(key)) pathEl.dataset.routeFallback = "manual-overlap";
    const extra = blocked ? " · 自动走线受阻，调整重叠对象" : obscuredManualRoutes.has(key) ? " · 旧手动拐点受阻，暂按自动路线显示" : "";
    const nativeReported = Object.hasOwn(an, "native_net") || Object.hasOwn(bn, "native_net");
    const verified = an.native_net && an.native_net === bn.native_net ? an.native_net : "";
    const wireName = nativeReported ? (verified || "当前数据库视图未提供可确认的网络") : (netMeta?.name || an.net || bn.net || "未命名");
    const endLabel = p => p.kind === "cell" ? (p.ownerCaption || p.cell) + " / " + (p.native_name || p.pin) : (p.native_name || p.net || "未知端口");
    wireHints.set(key, "所属网络：" + wireName + "\n起点：" + endLabel(an) + "\n终点：" + endLabel(bn) + "\n" + w + " 位" + extra);
    if (ink) pathEl.dataset.markedWire = "true";
    pathEl.setAttribute("aria-label", hint);
    renderedEdges.set(key, { pathEl, a, b, w, an, bn, netMeta, full, blocked, branch, join, hint, owner, ax, ay, bx, by, ss, ts });
    if (!liveKdbMode && netMeta?.id) addSet(nextScene.edgesByNet,netMeta.id,key);
    if (a[0] === "c") addSet(nextScene.edgesByCell, a[1], key);
    else if (a[0] === "p") addSet(nextScene.edgesByPort, a[1], key);
    if (b[0] === "c") addSet(nextScene.edgesByCell, b[1], key);
    else if (b[0] === "p") addSet(nextScene.edgesByPort, b[1], key);
    for (const [ep, px, py, side] of [[a, ax, ay, ss], [b, bx, by, ts]]) {
      const ok = ownerKey(ep[0], ep[1]);
      let ends = nextScene.endsByOwner.get(ok);
      if (!ends) nextScene.endsByOwner.set(ok, ends = new Map());
      ends.set(idKey(...ep), [px, py, side]);
    }

    pathEl.addEventListener("pointerdown", e => { if (mode === "pointer" && !figureTool) selectRouteLeg(e,key); });
    svgLayers.wires.append(pathEl);
    if (branch) {
      pathEl.dataset.wireBranch = "true";
      if (join) pathEl.dataset.manualJunction = "true";
      const pathForEdit = compactOrthogonal([[x, y], ...prefix.slice(1), ...branch.body.slice(0, -1), [u, v]]);
      const trunkStartsAtSource = prefix[0][0] === ax && prefix[0][1] === ay;
      if (trunkStartsAtSource && pathForEdit.length >= 2 && pathForEdit.length <= MAX_TRACKS+3) {
        const spec = simpleRouteSpec(pathForEdit);
        // The persisted schema needs at least one track, even for an L.
        if (!spec.tracks.length) spec.tracks.push(pathForEdit[1][spec.first === "h" ? 0 : 1]);
        editableBranches.set(key, spec);
      }
    }
    if (!liveKdbMode && !s.verdi_snapshot && !blocked) {
      const net = w > 1 ? (whole ? an.net : "") : (bn.net && bn.width === 1 ? bn.net : an.net && an.width === 1 ? an.net : "");
      const hit = sv("path", { d: data, fill: "none", stroke: "transparent", "stroke-width": 13, "pointer-events": "stroke", "data-editor-only": "yes", "data-wire-tap": key, style: "cursor:crosshair" });
      drawableWireTaps.set(key, { full, net, width: w, targetKey: idKey(...b) });
      hit.addEventListener("pointerdown", e => {
        if (mode !== "wire" || e.button !== 0 || busy || spacePan) return; e.stopPropagation();
        const tap = tapPoint(key, pt(e), e);
        if (!tap) return;
        if (!draft) wireStartGesture={key:tap.key,clientX:e.clientX,clientY:e.clientY};
        wireClick(tap.key,tap,e.shiftKey);
      });
      svgLayers.wires.append(hit);
    }
    {
      const rec = renderedEdges.get(key);
      const spec = editableBranches.get(key);
      const editBody = branch ? (spec ? compactOrthogonal(routeBody(x, y, u, v, spec)) : []) : body;
      const legs = blocked ? [{ p: [ax, ay], q: blocked[0] }, { p: [bx, by], q: blocked[1] }] :
        editBody.length >= 2 ? routeLegs(editBody, branch ? full : editBody) :
          full.slice(1).map((q, i) => ({ p: full[i], q }));
      rec.legs = legs;
      rec.geometry = { anchors: [[ax, ay], [x, y], [u, v], [bx, by]], S, T, tightObstacles };
      for (const [i, leg] of legs.entries()) {
        const hit = sv("path", {
          d: pathPoints([leg.p, leg.q]), fill: "none", stroke: "transparent", "stroke-width": 12,
          "pointer-events": "stroke", "data-editor-only": "yes", "data-route-hit": key, "data-route-segment": i,
          "data-route-axis": leg.move?.axis ?? "", style: "cursor:" + routeCursor(leg)
        });
        hit.addEventListener("pointerdown", e => { if (mode === "pointer" && !figureTool) selectRouteLeg(e,key,leg); });
        svgLayers.wires.append(hit);
      }
    }
  }

  for (const { point, owner, w, active, keys, vertices, frozen } of junctions.values()) {
    if (frozen ? ![7,11,13,14,15].includes(wireRays(point,usedRoutes,owner)) :
        !isWireT(point,usedRoutes,owner)) continue;
    for (const [key,i] of vertices) {
      const r=nextScene.routes.get(key), from=junctionTargets.get(key);
      r.taps.push(i);
      if ((!liveKdbMode || liveContext?.offline) && r.manual && from && !from.manualDeparture &&
          [...junctionPeers(from)].some(k => k !== key && spanning(junctionTargets.get(k).path,point))) {
        keys.push(key);
        from.manualDeparture=point;
      }
    }
    const [x,y]=point;
    nextScene.dots.push({point,owner});
    pushMap(nextScene.dotsByOwner,owner,point);
    if ((junctionOwners.get(owner)?.size ?? 0) < 2) continue;
    svgLayers.junctions.append(sv("circle", { cx: x, cy: y, r: Math.max(3, electricalStroke(w, active) * 0.8), fill: monochrome || light ? "#000" : "#f1f5fb", "pointer-events": "none", "data-wire-junction": "true" }));
    if ((liveKdbMode ? liveContext?.offline : !s.verdi_snapshot) && keys.some(key=>junctionTargets.get(key)?.whole)) {
      const hit=sv("circle",{cx:x,cy:y,r:Math.max(6,electricalStroke(w,active)*1.4),fill:"transparent",
        "data-editor-only":"yes",[liveKdbMode?"data-offline-junction-hit":"data-editor-junction-hit"]:keys[0],style:"cursor:move"});
      hit.append(sv("title",{},"拖动 T 形接点（仅限同网主线）"));
      hit.addEventListener("pointerdown",e=>{
        if (e.button!==0 || busy || spacePan || drag || !canMoveRoute()) return;
        // Coincident fan-out dots may belong to multiple branch legs. Move the
        // selected branch; otherwise require selecting one to disambiguate.
        const key=keys.includes(selectedRoute?.key)?selectedRoute.key:keys.length===1?keys[0]:null;
        const from=junctionTargets.get(key);
        if (!key || !from?.whole || !(from.supportKey || from.manualDeparture)) {
          e.stopPropagation(); status("此处重合多条分支；请先选中要移动的分支线。");return;
        }
        const rec=renderedEdges.get(key);
        if (!rec) return;
        e.stopPropagation();
        arrangedKeys.clear();selected="";selectedPort="";selectedFigure="";
        selectedRoute={key,edge:[rec.a,rec.b],net:rec.hint,shared:true};
        movingJunction={key,edge:from.edge,module:mod,revision:rev};
        beginVisualDrag(e,{kind:"junctionDrag",junctionDrag:true,initial:[x,y],scene:sceneIndex,module:mod,revision:rev,scope:liveActive});
        inspector();refreshVisualStates();
      });
      svgLayers.junctions.append(hit);
    }
  }
  // Diagnostic hints for blocked / stale routes
  let blockedHint = $("blockedRouteHint");
  if (blockedNets.length) {
    if (!blockedHint) { blockedHint = document.createElement("p"); blockedHint.id = "blockedRouteHint"; blockedHint.className = "warn"; $("diagnostic").append(blockedHint); }
    const msg = blockedNets.length + " 条自动走线受阻，虚线短端仍有电气连接。" + (liveKdbMode ? "可尝试重新布局。" : "请移开重叠器件后重试。");
    if (blockedHint.textContent !== msg) blockedHint.textContent = msg;
    blockedHint.title = blockedNets.slice(0, 8).join(" / ");
  } else blockedHint?.remove();
  let staleHint = $("manualRouteHint");
  if (obscuredManualRoutes.size) {
    if (!staleHint) { staleHint = document.createElement("p"); staleHint.id = "manualRouteHint"; staleHint.className = "warn"; $("diagnostic").append(staleHint); }
    const msg = obscuredManualRoutes.size + " 条旧手动走线会穿过器件或反向入线，已暂用自动路线显示。";
    if (staleHint.textContent !== msg) staleHint.textContent = msg;
  } else staleHint?.remove();

  // Render cells
  const symCtx = { paint, txt, cellStroke, monochrome, light };
  for (const c of s.cells) {
    const [x, y] = c.xy, [w, h] = c.bodyDim, on = c.name === selected;
    const g = sv("g", { "data-cell": c.name });
    const [nw, nh] = c.normalDim, original = { ...c, xy: [0, 0], dim: c.normalDim };
    const scaled = sv("g", { transform: "translate(" + x + " " + y + ") scale(" + w / nw + " " + h / nh + ")" });
    const rows = rowsByCell.get(c), op = rows.op;
    const symbol = rows.kind ? buildLogicSymbol(original, on, rows, {...symCtx, symbolScale:[w/nw,h/nh]}) : op ? buildInferredSymbol(original, on, rows, op, symCtx) : null;
    if (symbol && op) {
      symbol.dataset.rtlOperator = c.type;
      symbol.dataset.rtlShape = op.shape;
      if (c.rtl_symbol) symbol.dataset.rtlStock = c.rtl_symbol.kind;
    }
    if (symbol) for (const ink of symbol.querySelectorAll("[stroke]")) ink.setAttribute("vector-effect", "non-scaling-stroke");
    const captions = symbol ? [...symbol.querySelectorAll("text")] : [];
    for (const node of captions) node.remove();
    if (symbol) { scaled.append(symbol); g.append(scaled); }
    else g.append(buildModuleBox({...c,dim:c.bodyDim}, on, symCtx));
    for (const caption of captions) {
      const atX = Number(caption.getAttribute("x")), atY = Number(caption.getAttribute("y")), size = Number(caption.getAttribute("font-size")) || 13;
      const lw = caption.textContent.length * size * 0.62;
      if (w * 0.43 < lw + 8 || h * 0.38 < size + 5) continue;
      caption.setAttribute("x", x + atX * w / nw); caption.setAttribute("y", y + atY * h / nh);
      caption.setAttribute("data-role", "symbol-caption"); caption.setAttribute("pointer-events", "none");
      g.append(caption);
    }
    if (symbol) {
      const budget = Math.max(2, Math.min(21, Math.floor((w - 4) / 7.3)));
      const labelY = y + Math.min(17, Math.max(10, 17 * h / nh));
      g.append(txt(x + w / 2, labelY, shortText(c.scopeCaption || c.name, budget), { "text-anchor": "middle", fill: on ? paint("accent") : paint("instance"), "font-size": 12, "data-role": "instance-label", "pointer-events": liveKdbMode ? "none" : "all" }));
      if (rows.ice && h >= 58) {
        const top = 31 * h / nh, bottom = (nh - 3) * h / nh;
        for (const line of [67 * h / nh + 5, bottom - 3, top + 18]) {
          if (line - 16 < top || line + 2 > bottom) continue;
          const span = [w * 28 / nw + 6, w * 142 / nw - 7];
          for (const item of pinsByCell.get(c) ?? []) {
            const { label, x: px, y: py, w: tw } = item;
            if (!label || Math.abs(py + label.dy - line) > 14) continue;
            const tx = px + label.dx;
            if (item.edge === "left" && label.anchor === "start") span[0] = Math.max(span[0], tx + tw + 5);
            if (item.edge === "right" && label.anchor === "end") span[1] = Math.min(span[1], tx - tw - 5);
          }
          const capText = DFF_VARIANTS[rows.kind]?.caption ?? "DFF", size = DFF_VARIANTS[rows.kind] ? 11 : 17;
          if (span[1] - span[0] >= Math.max(39, capText.length * size * 0.62 + 5)) {
            g.append(txt(x + (span[0] + span[1]) / 2, y + line, capText, { "text-anchor": "middle", fill: on ? paint("accent") : paint("outline"), "font-size": size, "font-weight": "bold", "data-role": "register-caption", "pointer-events": "none" }));
            break;
          }
        }
      }
    } else {
      const unnamedRTL = liveKdbMode && c.verdi_kind === "npiNlRTLInst";
      const brief = c.scopeCaption || c.name;
      const label = fitModuleLabel(brief, "", w - 16);
      if (label) g.append(txt(x + 8, y + 17, label, { fill: paint("title"), "font-size": 12, "font-weight": 600, "data-role": "instance-label", "pointer-events": liveKdbMode ? "none" : "all" }));
    }
    if(c.geometry?.rotation){
      const r=c.geometry.rotation, [tx,ty]=r===90?[h,0]:r===180?[w,h]:[0,w];
      const body=sv("g",{"data-rotation":r,transform:`translate(${x+tx} ${y+ty}) rotate(${r}) translate(${-x} ${-y})`});
      body.append(...Array.from(g.childNodes));g.append(body);
    }
    const native = c.rtl_symbol?.native ? c.rtl_symbol : null;
    (g.querySelector("[data-role=symbol-body],[data-role=module-outline]") || g).append(sv("title", {}, (native ? native.label + " | Verdi NPI RTL\n" : op ? op.name + " | inferred RTL\n" : "") + (liveKdbMode ? (c.display_name || c.name) : c.name) + " : " + (liveKdbMode ? (c.verdi_definition || c.verdi_cell_class || c.type) : c.type) + (canvasChildTarget(c) ? "（双击进入）" : "")));
    g.style.cursor = !liveKdbMode ? "grab" : "pointer";
    g.addEventListener("pointerdown", e => {
      if(e.button===0 && mode==="wire" && !liveKdbMode && !busy && !spacePan && !e.target.closest("[data-wire-pin-key],[data-pin-lead]")){
        e.stopPropagation();setMode("pointer");selected=c.name;selectedPort="";selectedRoute=null;selectedFigure="";
        inspector();refreshVisualStates();return;
      }
      if (e.button !== 0 || mode !== "pointer" || figureTool || busy || spacePan) return;
      e.stopPropagation();
      // Multi-select group drag!
      const mk = arrangementKey("cell", c.name);
      if (!liveKdbMode && arrangedKeys.size >= 2 && arrangedKeys.has(mk)) {
        beginGroupDrag(e);
        return;
      }
      arrangedKeys.clear();
      selected = c.name; selectedPort = ""; selectedFigure = ""; selectedRoute = null;
      if (liveKdbMode && !canArrangeOffline()) { inspector(); refreshVisualStates(); return; }
      const k = pt(e);
      drag = { cell: c.name, pointerId: e.pointerId, x: k.x, y: k.y, clientX: e.clientX, clientY: e.clientY, start: c.xy.slice(), moved: false, scene: nextScene, object: c };
      inspector(); refreshVisualStates(); drag.scene = sceneIndex;
    });
    renderedCells.set(c.name, {
      groupEl: g, c, rows, domX:x, domY:y,
      bodyEl: g.querySelector("[data-role=symbol-body], [data-role=module-outline]"),
      instLabelEl: g.querySelector("[data-role=instance-label]"),
      regCapEl: g.querySelector("[data-role=register-caption]")
    });
    svgLayers.cells.append(g);
  }

  // Render terminals & ports (with multi-color net marks!)
  const pinMarks = buildPinMarksMap();
  for (const [key, [x, y, p]] of points) {
    const [kind, name, pn] = JSON.parse(key);
    const label = kind === "c" ? pn : (p.marker_label || p.net || name);
    const g = terminal(key, x, y, p, label, kind, pinMarks.get(key));
    renderedPinEls.set(key, { el: g, x, y, domX:x, domY:y, p, kind });
    pushMap(nextScene.pinsByOwner, ownerKey(kind, name), g);
    if (kind === "p") g.dataset.modulePort = name;
    if (kind === "k") g.setAttribute("data-pin", "k:" + name);
    g.dataset.endpointKey = key;
    g.setAttribute("aria-label", (kind === "c" ? "引脚 " : kind === "p" ? "端口 " : "常量 ") + label);
    if (!liveKdbMode && !s.verdi_snapshot) {
      const { wireX, wireY } = terminalGeometry(x, y, p, monochrome);
      drawableWirePins.set(key, { ...p, anchor: [wireX, wireY], side: p.side ?? (p.source ? "right" : "left") });
      g.dataset.wirePinKey = key;
    }
    g.style.cursor = kind === "p" && !liveKdbMode ? "grab" : "pointer";
    g.addEventListener("pointerdown", e => {
      if (e.button !== 0 || figureTool || spacePan || mode === "pan") return;
      e.stopPropagation();
      if (mode === "wire") {
        if (busy) return;
        const pin = drawableWirePins.get(key);
        if (!draft) wireStartGesture = { key, clientX: e.clientX, clientY: e.clientY };
        const q = pt(e); wireCursor = [q.x, q.y];
        wireClick(key, pin,e.shiftKey); return;
      }
      if (kind === "p") {
        if (busy) return;
        const mk = arrangementKey("port", name);
        if (!liveKdbMode && arrangedKeys.size >= 2 && arrangedKeys.has(mk)) { beginGroupDrag(e); return; }
        arrangedKeys.clear();
        const k = pt(e); selected = ""; selectedFigure = ""; selectedRoute = null; selectedPort = name;
        if (liveKdbMode && !canArrangeOffline()) { inspector(); refreshVisualStates(); return; }
        drag = { port: name, pointerId: e.pointerId, x: k.x, y: k.y, clientX: e.clientX, clientY: e.clientY, start: s.ports.find(q => q.name===name)?.drawXY.slice() ?? [x,y], moved: false, scene: nextScene, object: s.ports.find(q => q.name === name) };
        inspector(); refreshVisualStates(); drag.scene = sceneIndex;
      } else if (kind === "c") {
        // The 11-unit transparent pin halo can cover a whole row. Leave
        // clicks on the actual terminal alone, but expose a wire under it.
        if (canMoveRoute() && !busy) {
          const current=renderedPinEls.get(key), q = pt(e), t = terminalGeometry(current.x,current.y,p,monochrome);
          if (Math.hypot(q.x - t.cx, q.y - t.cy) > t.r + t.stroke / 2) {
            for (const el of document.elementsFromPoint(e.clientX, e.clientY)) {
              const wire = el.dataset.routeHit, leg = renderedEdges.get(wire)?.legs?.[el.dataset.routeSegment];
              if (!leg?.move || Math.abs((leg.axis ? q.y : q.x) - leg.move.base) > 3) continue;
              selectRouteLeg(e, wire, leg); return;
            }
          }
        }
        arrangedKeys.clear(); selected = p.cell; selectedPort = ""; selectedFigure = ""; selectedRoute = null;
        inspector(); refreshVisualStates();
      }
    });
    svgLayers.pins.append(g);
  }

  for (const [key, f] of Object.entries(s.figures)) renderFigure(key, f, svgLayers.figures);
  if (draftFigure) renderFigure("", draftFigure, svgLayers.figures);

  sceneIndex = nextScene;
  if (liveKdbMode && liveContext?.offline && liveGeometry && !livePending) {
    cacheOfflineRoutes(liveGeometry,captureOfflineRoutes(nextScene)); rememberLiveGeometry();
  }
  dims = [Math.max(mx + 45, extent.right + 30), my + 45];
  bounds = extent.finish();
  rebuildOverlay();
  pictureWires.sync();
  if (!options?.deferCamera) setView();
  updateSelectionPill();
  syncSourceCrossProbe();
}

function refreshFigureLayer() {
  if (!s || !svgLayers.figures?.isConnected) return;
  svgLayers.figures.replaceChildren();
  for (const [key,f] of Object.entries(s.figures)) renderFigure(key,f,svgLayers.figures);
  if (draftFigure) renderFigure("",draftFigure,svgLayers.figures);
}

// Inline Double-Click Text Annotation Editor
function openInlineTextEditor(key, pendingFigure = null) {
  const f = pendingFigure ?? s?.figures?.[key];
  if (!f || f.kind !== "text" || (liveKdbMode && !canArrangeOffline())) return;
  const scopeAtOpen = mod, sessionAtOpen = liveKdbMode ? liveContext : null;
  const editor = $("inlineTextEditor");
  const tl = worldToViewportPx(f.x, f.y);
  const br = worldToViewportPx(f.x + f.width, f.y + f.height);
  editor.style.left = Math.max(4, tl.x) + "px";
  editor.style.top = Math.max(4, tl.y) + "px";
  editor.style.width = Math.max(140, br.x - tl.x) + "px";
  editor.style.height = Math.max(54, br.y - tl.y) + "px";
  editor.style.fontSize = Math.max(6, textAnnotationSize(f) * Math.abs(canvas.getScreenCTM()?.a || 1)) + "px";
  editor.maxLength = 1000;
  editor.value = f.text || "";
  editor.hidden = false;
  editor.focus();
  editor.select();
  const commit = async save => {
    editor.onblur = null;
    editor.onkeydown = null;
    editor.hidden = true;
    if (!save || scopeAtOpen !== mod || (liveKdbMode && sessionAtOpen !== liveContext)) return;
    const text=editor.value, existing=s?.figures?.[key];
    if (pendingFigure) {
      // A new text annotation is only a textarea until nonblank text is committed.
      if (!text.trim() || existing) return;
      if (!canArrangeOffline()) selectedFigure=key;
      await ops([{op:"annotation",id:key,value:{...f,text}}]);
    } else if (existing && text !== f.text) {
      // An explicit save that clears existing text removes its box as one undo step.
      if(!text.trim())selectedFigure="";
      await ops([{op:"annotation",id:key,value:text.trim()?{...existing,text}:null}]);
    }
  };
  editor.onblur = () => commit(true);
  editor.onkeydown = e => {
    if (e.key === "Escape") { e.preventDefault(); commit(false); }
    else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); commit(true); }
  };
}

// Figures & Handles
function field(parent, label, type, value, onChange, min, max, step = 1) {
  const lab = txtHtml("label", label); lab.className = "visual-field";
  const el = document.createElement("input");
  el.type = type; el.setAttribute("aria-label", label);
  if (type === "checkbox") el.checked = value; else el.value = value;
  if (type === "number") { el.min = min; el.max = max; el.step = step; el.required = true; }
  el.onchange = () => { if (el.reportValidity()) onChange(type === "checkbox" ? el.checked : type === "number" ? el.valueAsNumber : el.value); };
  lab.append(el); parent.append(lab); return el;
}
function visualHandle(x, y, label) {
  const scale = Math.max(0.6, Math.min(2.4, 1 / (canvas.getScreenCTM()?.a || 1))), half = 5 * scale;
  const h = sv("rect", { x: x - half, y: y - half, width: 2 * half, height: 2 * half, rx: 2, fill: paint("background"), stroke: paint("accent"), "stroke-width": 1.6, "vector-effect": "non-scaling-stroke", "data-editor-only": "yes", style: "cursor:nwse-resize", "aria-label": label });
  h.append(sv("title", {}, label)); return h;
}
// Figures saved before typography settings used a visible frame and 12.5-unit type.
const textAnnotationSize = f => Number.isFinite(f.fontSize) ? clamp(f.fontSize, 6, 144) : 12.5;
function renderFigure(key, f, parent = svgLayers.figures || canvas) {
  const g = sv("g", { "data-figure": key });
  const active = key && key === selectedFigure;
  const attrs = { stroke: (!monochrome && f.color) || paint(active ? "accent" : "label"), "stroke-width": f.stroke + (monochrome && active ? 0.6 : 0), fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" };
  if (f.style !== "solid") attrs["stroke-dasharray"] = (f.style === "dash" ? [f.stroke * 4, f.stroke * 2] : [f.stroke * 0.4, f.stroke * 2.6]).join(" ");
  const { x, y, width: w, height: h } = f;
  if (active && !f.color) g.dataset.exportStroke = paint("label");
  if (f.kind === "line") {
    if (key) g.append(sv("line", { x1: x, y1: y, x2: x + w, y2: y + h, stroke: "transparent", "stroke-width": 14, "data-editor-only": "yes" }));
    g.append(sv("line", { x1: x, y1: y, x2: x + w, y2: y + h, ...attrs }));
  } else if (f.kind === "rect" || f.kind === "ellipse") {
    const shape = f.kind === "rect" ? {x,y,width:w,height:h} : {cx:x+w/2,cy:y+h/2,rx:w/2,ry:h/2};
    // A surrounding outline must not intercept the components inside it.
    // The invisible, continuous stroke makes skinny and dashed borders easy to grab.
    if (key) g.append(sv(f.kind, {...shape,fill:"none",stroke:"transparent","stroke-width":12,
      "vector-effect":"non-scaling-stroke","pointer-events":"stroke","data-figure-outline-hit":"yes","data-editor-only":"yes"}));
    g.append(sv(f.kind,{...shape,...attrs,"pointer-events":key?"stroke":"none"}));
  } else {
    // Unframed text still needs a hit target for moving and inline editing.
    // Remove that transparent hit area from exports, including selected text.
    const hitOnly = f.kind === "text" && f.showFrame === false;
    g.append(sv("rect", { x, y, width: w, height: h, rx: 3, ...attrs, ...(hitOnly ? {stroke:"none","data-editor-only":"yes"} : {}), fill: monochrome ? "none" : "transparent", "pointer-events": "all" }));
    if (f.kind === "text" && w > 10 && h > 10) {
      const r=f.rotation||0, tw=r%180?h:w, th=r%180?w:h;
      const win = sv("svg", { x:x+(w-tw)/2+5,y:y+(h-th)/2+4,width:tw-10,height:th-8, ...(r?{transform:`rotate(${r} ${x+w/2} ${y+h/2})`}:{}),overflow: "hidden", "pointer-events": "none" });
      const fontSize=textAnnotationSize(f), scale=fontSize/12.5, lineHeight=17*scale;
      const lines = (f.text || "").split("\n").flatMap(line => {
        const rows = []; let row = "", used = 0;
        for (const ch of line) { const sz = (ch.codePointAt(0) > 255 ? 13 : 8) * scale; if (used + sz > tw - 10 && row) { rows.push(row); row = ""; used = 0; } row += ch; used += sz; }
        rows.push(row); return rows;
      });
      lines.slice(0, Math.ceil(th / lineHeight)).forEach((line, i) => win.append(txt(0, 13*scale + i*lineHeight, line, {
        "font-size":fontSize, "xml:space": "preserve", "pointer-events": "none"
      })));
      g.append(win);
    }
  }
  if (key) {
    g.addEventListener("pointerdown", e => {
      if (mode !== "pointer" || figureTool || (liveKdbMode && !canArrangeOffline()) || e.button !== 0 || busy || spacePan) return; e.stopPropagation();
      const mk = arrangementKey("figure", key);
      if (!liveKdbMode && arrangedKeys.size >= 2 && arrangedKeys.has(mk)) { beginGroupDrag(e); return; }
      arrangedKeys.clear(); selected = ""; selectedPort = ""; selectedRoute = null; selectedFigure = key;
      beginVisualDrag(e, { kind: "moveFigure", key, start: { ...f } });
      inspector(); refreshVisualStates();
    });
    g.addEventListener("dblclick", e => {
      if (mode === "pointer" && !figureTool && (!liveKdbMode || canArrangeOffline()) && f.kind === "text") { e.stopPropagation(); openInlineTextEditor(key); }
    });
  }
  if (!key) g.dataset.editorOnly = "yes";
  parent.append(g);
}

// Multi-selection Group Drag
function beginGroupDrag(e) {
  stopCamera(); fitted = false;
  const q = pt(e);
  const items = arrangementObjects();
  drag = {
    kind: "groupMove", pointerId: e.pointerId, scene: sceneIndex,
    x: q.x, y: q.y, clientX: e.clientX, clientY: e.clientY, moved: false,
    dx: 0, dy: 0,
    items: items.map(o => ({ ...o }))
  };
}
function beginVisualDrag(e, data) {
  stopCamera(); fitted = false;
  const q = pt(e);
  drag = { visual: true, ...data, pointerId: e.pointerId, x: q.x, y: q.y, clientX: e.clientX, clientY: e.clientY, moved: false };
}
function canMoveRoute() {
  return mode === "pointer" && !figureTool && !movingJunction && !canvas.dataset.pictureTool &&
    (liveKdbMode ? canArrangeOffline() : !largeEditorOverview());
}
function routeCursor(leg) {
  return leg.move && canMoveRoute() ? (leg.axis === 0 ? "ew-resize" : "ns-resize") : "pointer";
}
function selectRouteLeg(e, key, leg) {
  if (e.button !== 0 || busy || spacePan || drag) return;
  if (!e.target.closest("[data-route-handle]")) {
    // Overlapping transparent hit strokes must not let SVG paint order
    // decide which leg the user meant. A tie favours the selected path.
    const q = pt(e);
    let best = Infinity;
    for (const el of document.elementsFromPoint(e.clientX, e.clientY)) {
      const k = el.dataset.routeHit, v = renderedEdges.get(k)?.legs?.[el.dataset.routeSegment];
      if (!v) continue;
      const d = Math.hypot(...[q.x, q.y].map((n,i) => n - clamp(n, Math.min(v.p[i],v.q[i]), Math.max(v.p[i],v.q[i]))));
      if (d < best || (d === best && selectedRoute?.key === k)) { best = d; key = k; leg = v; }
    }
  }
  const rec = renderedEdges.get(key);
  if (!rec) return;
  e.stopPropagation();
  arrangedKeys.clear(); selected = ""; selectedPort = ""; selectedFigure = "";
  const edge = [rec.a, rec.b];
  selectedRoute = { key, edge, net: rec.hint, shared: !!rec.branch };
  if (leg?.move && canMoveRoute()) {
    beginVisualDrag(e, { kind: "route", key, edge, leg, ...leg.move, geometry: rec.geometry,
      scene: sceneIndex, module: mod, revision: rev, offlineRoute: liveKdbMode, scope: liveActive });
    try { canvas.setPointerCapture(e.pointerId); drag.captured = true; } catch {}
  }
  inspector(); refreshVisualStates();
}
function resizeDims(w, h, targetW, targetH, locked, axis) {
  if (!locked) return [Math.round(clamp(targetW, 48, 3000)), Math.round(clamp(targetH, 35, 3000))];
  const ratio = clamp(axis === 0 ? targetW / w : targetH / h, Math.max(48 / w, 35 / h), Math.min(3000 / w, 3000 / h));
  return [clamp(w * ratio, 48, 3000), clamp(h * ratio, 35, 3000)];
}
function routeDelta(d, delta) {
  let n = d.base + delta;
  if (snapGrid) n = Math.round(n / gridStep) * gridStep;
  return clamp(n, -99999, 999999);
}
function updateVisualDrag(e) {
  const d = drag, p = pt(e), dx = p.x - d.x, dy = p.y - d.y;
  const travel = d.kind === "route" ? Math.abs(d.axis === 0 ? e.clientX - d.clientX : e.clientY - d.clientY) : Math.hypot(e.clientX - d.clientX, e.clientY - d.clientY);
  d.moved ||= travel > 3;
  if (!d.moved) return;
  if (!d.captured && d.pointerId != null) { d.captured = true; try { canvas.setPointerCapture(d.pointerId); } catch {} }
  if (d.wireEndpoint) { previewWireEndpoint(d,e,p); return; }
  if (d.junctionDrag) {
    const pointed=document.elementFromPoint(e.clientX,e.clientY)?.closest?.("[data-route-hit],[data-route]");
    const choice=junctionPick(p,pointed?.dataset.routeHit ?? pointed?.dataset.route,movingJunction,wireHitKeys(e));
    d.junctionChoice=choice;
    const marker=canvas.querySelector("[data-junction-preview]");
    if (marker) {
      marker.setAttribute("visibility",choice?"visible":"hidden");
      if (choice) { marker.setAttribute("cx",choice.pos.point[0]); marker.setAttribute("cy",choice.pos.point[1]); }
    }
    return;
  }
  if (d.kind === "createFigure") {
    const [x, y] = d.start, u = locate(p.x), v = locate(p.y);
    Object.assign(draftFigure, figureTool === "line" ? { x, y, width: clamp(u - x, -10000, 10000), height: clamp(v - y, -10000, 10000) }
      : { x: Math.min(x, u), y: Math.min(y, v), width: clamp(Math.abs(u - x), 8, 10000), height: clamp(Math.abs(v - y), 8, 10000) });
  } else if (d.kind === "resize") {
    const cell = s.cells.find(c => c.name === d.name); if (!cell) return;
    const [w, h] = d.start, tw = locate(w + dx), th = locate(h + dy);
    const [width, height] = resizeDims(w, h, tw, th, d.locked, Math.abs(dx / w) >= Math.abs(dy / h) ? 0 : 1);
    const rotation=cell.geometry?.rotation||0,swap=rotation%180!==0;
    cell.geometry = { width:swap?height:width, height:swap?width:height, locked: d.locked, rotation };
  } else if (d.kind === "route") {
    const tracks = d.spec.tracks.slice();
    tracks[d.index] = routeDelta(d, d.axis === 0 ? dx : dy);
    previewRoute(d, { first: d.spec.first, tracks });
    return;
  } else {
    const f = d.start;
    const [x, y] = d.kind === "moveFigure" ? pointWithGuides(d, "figure", d.key, f.x + dx, f.y + dy, guideBox(0, 0, f.width, f.height)) : [locate(f.x + dx), locate(f.y + dy)];
    const w = locate(f.x + f.width + dx) - f.x, h = locate(f.y + f.height + dy) - f.y;
    const signed = n => (snapGrid ? Math.round(n / gridStep) * gridStep : n);
    s.figures[d.key] = {
      ...f, ...(d.kind === "moveFigure" ? { x, y } : d.kind === "resizeStart"
        ? { x, y, width: clamp(f.x + f.width - x, -10000, 10000), height: clamp(f.y + f.height - y, -10000, 10000) }
        : { width: clamp(f.kind === "line" ? signed(f.width + dx) : w, f.kind === "line" ? -10000 : 8, 10000), height: clamp(f.kind === "line" ? signed(f.height + dy) : h, f.kind === "line" ? -10000 : 8, 10000) })
    };
  }
  if (d.kind === "resize") sketch();
  else { refreshFigureLayer(); rebuildOverlay(); }
}
async function finishVisualDrag(d) {
  if (d.wireEndpoint) { await finishWireEndpoint(d); return; }
  if (d.junctionDrag) { finishJunctionDrag(d); return; }
  if (d.kind === "route") { finishRoute(d); return; }
  if (d.kind === "createFigure") {
    const f = draftFigure; draftFigure = null;
    if (!f) return;
    if (!d.moved) { f.width = f.kind === "text" ? 160 : 110; f.height = f.kind === "line" ? 0 : 64; }
    if (f.kind === "line" && f.width === 0 && f.height === 0) f.width = 1;
    const key = "figure_" + crypto.randomUUID().replaceAll("-", "");
    // Offline Verdi markup is a drawing tool: leave it armed between strokes.
    // The RTL editor keeps its existing one-shot selection behavior.
    if (canArrangeOffline()) selectedFigure = "";
    else { selectedFigure = f.kind==="text" ? "" : key; setMode("pointer"); }
    if(f.kind==="text") {
      refreshFigureLayer();
      openInlineTextEditor(key,f);
    } else await ops([{op:"annotation",id:key,value:f}]);
    return;
  }
  if (!d.moved) return;
  if (d.kind === "resize") {
    const c = s.cells.find(c => c.name === d.name);
    if (c) ops([{ op: "resize_cell", cell: c.name, ...c.geometry }]);
  } else ops([{ op: "annotation", id: d.key, value: s.figures[d.key] }]);
}

// Contextual Floating Selection Pill
function updateSelectionPill() {
  const pill = $("selectionPill");
  if (!pill || !s || shownView === "source") { if (pill) pill.hidden = true; return; }
  pill.replaceChildren();

  // Case 1: Multi-selection (>= 2 objects)
  const items = arrangementObjects();
  if (items.length >= 2 && !liveKdbMode) {
    const tag = txtHtml("span", `已选 ${items.length} 项`);
    tag.className = "pill-tag";
    pill.append(tag);
    const aligns = [
      ["left", "左"], ["center", "水平中"], ["right", "右"],
      ["top", "顶"], ["middle", "垂直中"], ["bottom", "底"],
      ["distribute-x", "横等距"], ["distribute-y", "纵等距"]
    ];
    for (const [act, label] of aligns) {
      const b = btn(label, async () => {
        try {
          const rows = arrangementPlan(arrangementObjects(), act);
          if (rows.length) await ops(rows);
        } catch (err) { status(err.message, true); }
      });
      if (act.startsWith("distribute") && items.length < 3) b.disabled = true;
      pill.append(b);
    }
    const del = btn("删除所选", removeSelection);
    del.className = "danger";
    pill.append(del);
    pill.hidden = false;
    dockDrag.sync();
    return;
  }

  // Case 2: Wire selected
  if (selectedRoute && renderedEdges.has(selectedRoute.key)) {
    const meta = selectedWireMeta(), key = selectedRoute.key, edge = selectedRoute.edge;
    const tag = txtHtml("span", shortText(meta?.name || selectedRoute.net, 22));
    tag.className = "pill-tag";
    pill.append(tag);
    if (meta?.id) {
      const activeColor = wireMarksByModule.get(mod)?.get(meta.id);
      const sw = document.createElement("div"); sw.className = "swatch-row";
      for (const color of WIRE_INKS) {
        const dot = document.createElement("button");
        dot.type = "button"; dot.className = "swatch-dot" + (activeColor === color ? " active" : "");
        dot.style.background = color; dot.title = "标记网络颜色";
        dot.onclick = () => setWireColor(meta.id, activeColor === color ? null : color);
        sw.append(dot);
      }
      if (activeColor) {
        const clr = btn("清除色", () => setWireColor(meta.id, null));
        clr.className = "swatch-clear";
        sw.append(clr);
      }
      pill.append(sw);
    }
    const joined = s.wire_junctions?.[key], manual = editableBranches.get(key);
    if (canMoveRoute() && !s.wire_routes[key] && !joined && manual)
      pill.append(btn("转手动", () => saveRoute(key, edge, manual)));
    if (canMoveRoute() && (s.wire_routes[key] || joined))
      pill.append(btn("恢复自动", () => saveRoute(key, edge, null)));
    if (!s.verdi_snapshot) {
      const rm = btn("断开", disconnectSelectedWire);
      rm.className = "danger";
      pill.append(rm);
    }
    pill.hidden = false;
    dockDrag.sync();
    return;
  }

  // Case 3: Submodule cell selected
  const c = s.cells.find(x => x.name === selected);
  if (canvasChildTarget(c)) {
    const tag = txtHtml("span", shortText(c.name, 22));
    tag.className = "pill-tag";
    pill.append(tag, btn("进入子模块 (E)", () => drill(c)));
    if (!liveKdbMode) pill.append(btn("分屏看源码", () => showView("split")));
    pill.hidden = false;
    dockDrag.sync();
    return;
  }

  pill.hidden = true;
}

// Right-click Context Menu on Canvas
canvas.addEventListener("contextmenu", e => {
  e.preventDefault();
  if (!s || busy || largeEditorOverview()) return;
  const p = pt(e);
  const cellEl = e.target.closest("[data-cell]");
  const routeEl = e.target.closest("[data-route-hit],[data-route]");
  const portEl = e.target.closest("[data-module-port]");
  const figEl = e.target.closest("[data-figure]");

  if (cellEl) {
    const name = cellEl.dataset.cell, c = s.cells.find(x => x.name === name);
    if (!c) return;
    arrangedKeys.clear(); selected = name; selectedPort = ""; selectedFigure = ""; selectedRoute = null;
    inspector(); refreshVisualStates();
    const items = [];
    if (canvasChildTarget(c)) items.push({ label: "进入子模块", icon: "cube", shortcut: "E", onClick: () => drill(c) });
    if (!liveKdbMode) items.push({ label: "分屏查看源码", icon: "split", onClick: () => showView("split") });
    items.push({ label: "高亮关联网络", icon: "wire", onClick: () => { $("netQuery").value = name; applyFilter(); } });
    if (!liveKdbMode) items.push({ label: "打开局部邻域", icon: "focus", onClick: () => { focus = name; $("netQuery").value = name; doLoad(mod, true); } });
    if (!liveKdbMode && s.symbol_types[c.type]) items.push({ label: "编辑器件符号", icon: "shapes", onClick: () => symbolEditor.openSymbol(c.type) });
    if (!s.verdi_snapshot) {
      items.push({ sep: true });
      items.push({ label: "重命名实例", icon: "code", shortcut: "F2", onClick: () => focusRenameInput() });
      items.push({ label: "复制实例", icon: "copy", shortcut: "Ctrl+C", onClick: () => copyCanvasSelection() });
      items.push({ label: "删除实例", icon: "trash", shortcut: "Del", danger: true, onClick: () => removeSelection() });
    }
    openContextMenu({ x: e.clientX, y: e.clientY, title: `${c.name} · ${c.type}`, items });
    return;
  }

  if (routeEl) {
    const key = routeEl.dataset.routeHit ?? routeEl.dataset.route;
    const rec = renderedEdges.get(key);
    if (!rec) return;
    arrangedKeys.clear(); selected = ""; selectedPort = ""; selectedFigure = "";
    selectedRoute = { key, edge: [rec.a, rec.b], net: rec.hint, shared: !!rec.branch };
    inspector(); refreshVisualStates();
    const meta = rec.netMeta, netName = meta?.name || rec.an.net;
    const activeColor = meta?.id ? wireMarksByModule.get(mod)?.get(meta.id) : null;
    const items = [];
    if (meta?.id) items.push({ swatches: WIRE_INKS, activeColor, label: "标色", onPick: color => setWireColor(meta.id, color) });
    items.push({ label: "高亮整条网络", icon: "wire", onClick: () => { $("netQuery").value = netName; applyFilter(); } });
    if (!liveKdbMode && netName) items.push({ label: "打开网络邻域", icon: "focus", onClick: () => { focus = netName; $("netQuery").value = netName; doLoad(mod, true); } });
    if (netName) items.push({ label: "隐藏此信号", icon: "eyeOff", onClick: () => toggleSignalHiddenByName(netName) });
    if (canMoveRoute() && (s.wire_routes[key] || s.wire_junctions?.[key]))
      items.push({ label: "恢复自动走线", icon: "back", onClick: () => saveRoute(key, [rec.a, rec.b], null) });
    if (!s.verdi_snapshot) {
      items.push({ sep: true });
      items.push({ label: "断开连线", icon: "trash", shortcut: "Del", danger: true, onClick: () => disconnectSelectedWire() });
    }
    openContextMenu({ x: e.clientX, y: e.clientY, title: rec.hint, items });
    return;
  }

  if (portEl) {
    const pname = portEl.dataset.modulePort;
    arrangedKeys.clear(); selected = ""; selectedFigure = ""; selectedRoute = null; selectedPort = pname;
    inspector(); refreshVisualStates();
    const items = [
      { label: "高亮端口网络", icon: "wire", onClick: () => { $("netQuery").value = pname; applyFilter(); } },
      { label: "隐藏此信号", icon: "eyeOff", onClick: () => toggleSignalHiddenByName(pname) }
    ];
    if (!s.verdi_snapshot) {
      items.push({ sep: true });
      items.push({ label: "删除端口", icon: "trash", shortcut: "Del", danger: true, onClick: () => removeSelectedPort() });
    }
    openContextMenu({ x: e.clientX, y: e.clientY, title: "端口 · " + pname, items });
    return;
  }

  if (figEl) {
    const fk = figEl.dataset.figure, f = s.figures[fk];
    if (!f || (liveKdbMode && !canArrangeOffline())) return;
    arrangedKeys.clear(); selected = ""; selectedPort = ""; selectedRoute = null; selectedFigure = fk;
    inspector(); refreshVisualStates();
    const items = [];
    if (f.kind === "text") items.push({ label: "原地编辑文本", icon: "code", onClick: () => openInlineTextEditor(fk) });
    items.push({ label: "复制标注", icon: "copy", shortcut: "Ctrl+C", onClick: () => copyCanvasSelection() });
    items.push({ label: "删除标注", icon: "trash", shortcut: "Del", danger: true, onClick: () => removeSelection() });
    openContextMenu({ x: e.clientX, y: e.clientY, title: FIGURE_NAMES[f.kind] + "标注", items });
    return;
  }

  // Blank canvas menu
  const items = [];
  if (!liveKdbMode && !s.verdi_snapshot) {
    items.push({ label: "在此添加端口…", icon: "port", shortcut: "P", onClick: () => openPortDialog() });
    if (canvasClipboard) items.push({ label: "粘贴到此处", icon: "copy", shortcut: "Ctrl+V", onClick: () => pasteCanvasSelection(p) });
    items.push({ label: "自动布局", icon: "layout", onClick: () => $("layout").click() });
    items.push({ sep: true });
  }
  items.push({ label: "适应画布", icon: "fit", shortcut: "F", onClick: () => fit(true) });
  items.push({ label: minimapVisible ? "隐藏缩略图小地图" : "显示缩略图小地图", icon: "map", shortcut: "M", onClick: () => $("toggleMinimap").click() });
  items.push({ label: monochrome ? "切换彩色模式" : "切换黑白线稿", icon: "contrast", onClick: () => $("quickMono").click() });
  if (!liveKdbMode) items.push({ label: "打开命令面板…", icon: "search", shortcut: "Ctrl+K", onClick: () => commandPalette.open() });
  openContextMenu({ x: e.clientX, y: e.clientY, title: mod || "画布", items });
});

// Arrangement & Multi-selection
const arrangementKey = (kind, name) => JSON.stringify([kind, name]);
function arrangementObjects() {
  if (!s) return [];
  const result = [];
  for (const [kind, name] of arrangedKeys.values()) {
    let x, y, w = 0, h = 0, anchorX, anchorY, figure = null;
    if (kind === "cell") {
      const cell = s.cells.find(c => c.name === name); if (!cell || !cell.dim) continue;
      [x, y] = cell.xy; [w, h] = cell.dim; [anchorX, anchorY] = [x, y];
    } else if (kind === "port") {
      const port = s.ports.find(p => p.name === name); if (!port || !port.drawXY) continue;
      [x, y] = port.drawXY; [anchorX, anchorY] = [x, y];
    } else {
      figure = s.figures[name]; if (!figure) continue;
      [anchorX, anchorY] = [figure.x, figure.y];
      x = Math.min(figure.x, figure.x + figure.width); y = Math.min(figure.y, figure.y + figure.height);
      w = Math.abs(figure.width); h = Math.abs(figure.height);
    }
    result.push({ kind, name, figure, anchorX, anchorY, x, y, w, h });
  }
  return result;
}
function showArrangement(parent = svgLayers.overlay || canvas) {
  const items = arrangementObjects();
  const labelSpan = $("arrangeObjects").querySelector("span");
  if (labelSpan) labelSpan.textContent = items.length > 1 ? "对齐·" + items.length : "对齐";
  $("arrangeObjects").disabled = items.length < 2;
  for (const o of items) {
    const shape = o.kind === "port" ? sv("circle", { cx: o.x, cy: o.y, r: 9 }) : sv("rect", { x: o.x - 4, y: o.y - 4, width: o.w + 8, height: o.h + 8, rx: 4 });
    for (const [k, v] of Object.entries({ fill: "none", stroke: paint("accent"), "stroke-width": 1.6, "stroke-dasharray": "5 3", "vector-effect": "non-scaling-stroke", "pointer-events": "none", "data-editor-only": "yes", "data-alignment-selection": o.name }))
      shape.setAttribute(k, v);
    parent.append(shape);
  }
}
function addToArrangement(target) {
  const candidate = target.closest("[data-cell],[data-figure],[data-module-port]");
  if (!candidate) return false;
  const chosen = candidate.dataset.cell ? ["cell", candidate.dataset.cell] : candidate.dataset.modulePort ? ["port", candidate.dataset.modulePort] : ["figure", candidate.dataset.figure];
  if (!chosen[1]) return false;
  const k = arrangementKey(...chosen);
  const initial = selected ? ["cell", selected] : selectedPort ? ["port", selectedPort] : selectedFigure ? ["figure", selectedFigure] : null;
  if (!arrangedKeys.size && initial && arrangementKey(...initial) !== k) arrangedKeys.set(arrangementKey(...initial), initial);
  if (arrangedKeys.has(k)) arrangedKeys.delete(k);
  else if (arrangedKeys.size < 200) arrangedKeys.set(k, chosen);
  else { status("每次最多选择 200 个对象。", true); return true; }
  selected = selectedPort = selectedFigure = ""; selectedRoute = null; draft = null;
  inspector(); refreshVisualStates(); return true;
}
function arrangementPlan(items, action) {
  const horiz = ["left", "center", "right", "distribute-x"].includes(action);
  const axis = horiz ? "x" : "y", extent = horiz ? "w" : "h";
  const lo = Math.min(...items.map(o => o[axis]));
  const hi = Math.max(...items.map(o => o[axis] + o[extent]));
  const shifts = new Map();
  if (action.startsWith("distribute")) {
    if (items.length < 3) throw Error("等距分布至少需要选择三个对象。");
    const ordered = items.slice().sort((a, b) => a[axis] - b[axis] || a[extent] - b[extent] || a.name.localeCompare(b.name));
    const start = ordered[0][axis], last = ordered.at(-1), end = last[axis] + last[extent];
    const total = ordered.reduce((n, o) => n + o[extent], 0);
    const gap = (end - start - total) / (ordered.length - 1);
    if (gap < -0.001) throw Error("首尾间距不足。先拉开两端，再等距分布。");
    let cursor = start;
    for (const o of ordered) { shifts.set(o, cursor - o[axis]); cursor += o[extent] + Math.max(0, gap); }
  } else {
    for (const o of items) {
      const diff = ["left", "top"].includes(action) ? lo - o[axis] : ["right", "bottom"].includes(action) ? hi - o[axis] - o[extent] : (lo + hi - o[extent]) / 2 - o[axis];
      shifts.set(o, diff);
    }
  }
  const rows = [];
  for (const [o, offset] of shifts) {
    if (Math.abs(offset) < 0.0001) continue;
    const x = o.anchorX + (horiz ? offset : 0), y = o.anchorY + (horiz ? 0 : offset);
    if (!validCanvasCoord(x) || !validCanvasCoord(y)) throw Error("对齐会把对象移到画布可编辑范围之外。");
    if (o.kind === "cell") rows.push({ op: "move", cell: o.name, x, y });
    if (o.kind === "port") rows.push({ op: "move_port", port: o.name, x, y });
    if (o.kind === "figure") rows.push({ op: "annotation", id: o.name, value: { ...o.figure, x, y } });
  }
  return rows;
}
$("arrangeObjects").onclick = () => {
  const items = arrangementObjects(); if (items.length < 2 || busy) return;
  $("arrangeCount").textContent = items.length + " 个对象已选中；从不改变端口连接。";
  $("arrangeError").textContent = "";
  $("arrangeDialog").querySelectorAll('[data-arrange^="distribute"]').forEach(b => { b.disabled = items.length < 3; });
  $("arrangeDialog").showModal();
};
$("arrangeClose").onclick = () => $("arrangeDialog").close();
$("arrangeDialog").onclick = async e => {
  const action = e.target.closest("[data-arrange]")?.dataset.arrange;
  const items = arrangementObjects();
  if (!action || busy || items.length < 2) return;
  try {
    const rows = arrangementPlan(items, action);
    if (rows.length && !await ops(rows)) { $("arrangeError").textContent = $("status").textContent; return; }
    $("arrangeDialog").close();
  } catch (error) { $("arrangeError").textContent = error.message; }
};

// Copy / Paste / Delete (supporting Multi-select Batch Delete!)
function chooseFigure(kind) {
  if (liveKdbMode && !canArrangeOffline()) return;
  canvas.dispatchEvent(new Event("dc-annotation-mode"));
  setMode("pointer");
  arrangedKeys.clear(); figureTool = kind; canvas.dataset.figureTool=kind; $("figureTool").value = kind; $("figureTools").dataset.active = String(Boolean(kind)); selectedPort = "";
  if (!kind) return;
  $("empty").hidden = true; selected = ""; selectedFigure = ""; selectedRoute = null;
  status("拖动画出" + FIGURE_NAMES[kind] + "，或单击放置默认大小");
  inspector(); rebuildOverlay(); refreshVisualStates(); canvas.focus({preventScroll:true});
}
function copyCanvasSelection() {
  if (arrangedKeys.size && !s.verdi_snapshot) {
    const cells=arrangementObjects();
    if (cells.some(o=>o.kind!=="cell")) {status("批量复制只支持实例，请取消选中的端口或标注。",true); return false;}
    const clip={kind:"group", mod, cells, count:0};canvasClipboard=clip;
    clip.ready=api("copy-cells",{module:mod,cells:cells.map(o=>o.name),revision:rev})
      .then(r=>r.token).catch(e=>{if(canvasClipboard===clip)canvasClipboard=null;status(e.message,true);return null;});
    status("已选 "+cells.length+" 个实例待粘贴 · 仅保留组内连接");return true;
  }
  const figure = s.figures[selectedFigure], c = s.cells.find(c => c.name === selected);
  if (figure) {
    canvasClipboard = { kind: "figure", data: structuredClone(figure), count: 0 };
    status("已复制" + FIGURE_NAMES[figure.kind], false, { tone: "info", timeout: 1800 }); return true;
  }
  if (c && !s.verdi_snapshot) {
    canvasClipboard = { kind: "cell", type: c.type, name: c.name, xy: c.xy.slice(), geometry: c.geometry && { ...c.geometry }, count: 0 };
    status("已复制实例 " + c.name + "（粘贴后引脚未连接）", false, { tone: "info", timeout: 2200 }); return true;
  }
  return false;
}
async function pasteCanvasSelection(atPoint = null) {
  const clip = canvasClipboard;
  if (!clip || busy || drag || (liveKdbMode && (!canArrangeOffline() || clip.kind!=="figure"))) return;
  arrangedKeys.clear(); selectedPort = "";
  const offset = (snapGrid ? gridStep * Math.max(1, Math.ceil(24 / gridStep)) : 24) * ((clip.count % 8) + 1);
  const shifted = n => locate(n + offset);
  const targetX = atPoint ? locate(atPoint.x) : null, targetY = atPoint ? locate(atPoint.y) : null;
  const previous = { selected, selectedFigure, selectedRoute, focus, filter, query: $("netQuery").value };
  let rows = [], success = "";
  if (clip.kind === "figure") {
    const id = "figure_" + crypto.randomUUID().replaceAll("-", "");
    selected = ""; selectedRoute = null; selectedFigure = id;
    rows = [{ op: "annotation", id, value: { ...clip.data, x: targetX ?? shifted(clip.data.x), y: targetY ?? shifted(clip.data.y) } }];
    success = "已粘贴" + FIGURE_NAMES[clip.data.kind];
  } else if (clip.kind==="group") {
    if (clip.mod!==mod || s.verdi_snapshot) {status("请在复制实例的模块内粘贴。",true);return;}
    const token=await clip.ready;if(!token || busy)return;
    const used=new Set(s.cells.map(c=>c.name)), minX=Math.min(...clip.cells.map(o=>o.x)), minY=Math.min(...clip.cells.map(o=>o.y));
    const targets=clip.cells.map(o=>{
      let base=(/^[A-Za-z_]/.test(o.name)?o.name:"u_"+o.name).replace(/[^A-Za-z0-9_$]/g,"_").slice(0,200)+"_copy";
      if(s.total_cells>s.cells.length)base+="_"+crypto.randomUUID().slice(0,8);
      let n=base,j=1;while(used.has(n))n=base+(++j);used.add(n);
      return {name:n,x:o.x+(targetX==null?offset:targetX-minX),y:o.y+(targetY==null?offset:targetY-minY)};
    });
    selected=selectedFigure="";selectedRoute=null;
    rows=[{op:"paste_cells",targets,token}];success="已粘贴 "+targets.length+" 个实例 · 未连接原网络";
  } else {
    if (s.verdi_snapshot || !s.types.includes(clip.type)) { status("当前模块不能放置这个实例。", true); return; }
    const prefix = (/^[A-Za-z_]/.test(clip.name) ? clip.name : "u_" + clip.name).replace(/[^A-Za-z0-9_$]/g, "_").slice(0, 220) + "_copy";
    const taken = new Set(s.cells.map(c => c.name)); let i = 1, name = prefix;
    if (s.total_cells > s.cells.length) name = prefix + "_" + crypto.randomUUID().slice(0, 8);
    else while (taken.has(name)) name = prefix + (++i);
    selected = name; selectedFigure = ""; selectedRoute = null;
    rows = [{ op: "cell", name, type: clip.type, x: targetX ?? shifted(clip.xy[0]), y: targetY ?? shifted(clip.xy[1]) }];
    if (clip.geometry) rows.push({ op: "resize_cell", cell: name, ...clip.geometry });
    if (focus) { focus = s.total_cells >= 600 ? name : ""; filter = ""; $("netQuery").value = focus; }
    success = "已粘贴 " + name + " · 引脚未连接";
  }
  setMode("pointer");
  if (await ops(rows)) { clip.count++;
    if(clip.kind==="group"){for(const t of rows[0].targets)arrangedKeys.set(arrangementKey("cell",t.name),["cell",t.name]);inspector();refreshVisualStates();}
    status(success + " · rev " + rev, false, { tone: "success", timeout: 2200 }); }
  else {
    const message = $("status").textContent;
    selected = previous.selected; selectedFigure = previous.selectedFigure; selectedRoute = previous.selectedRoute;
    if (focus !== previous.focus) { focus = previous.focus; filter = previous.filter; $("netQuery").value = previous.query; await doLoad(mod); }
    else { sketch(); inspector(); }
    status(message, true);
  }
}
async function removeSelectedPort() {
  if (busy || !s || s.verdi_snapshot || !selectedPort) return;
  const port = selectedPort;
  if (!s.ports.some(v=>v.name===port && v.marker) && s.edges.some(([a, b]) => [a, b].some(ep => ep[0] === "p" && ep[1] === port)) &&
    !(await uiConfirm(`删除端口 ${port}？此模块内仍使用的网络会保留，但不再是对外端口。`, { title: "删除端口", okText: "删除", danger: true }))) return;
  selectedPort = "";
  if (await ops([{ op: "remove_port", port }])) {
    showToast(`已删除端口 ${port}`, { tone: "info", actionLabel: "撤销", onAction: undoCanvas });
  } else { selectedPort = port; inspector(); sketch(); }
}
function reanchorEndpointName(ep) { return ep[0]==="c" ? ep[1]+"."+ep[2] : ep[1]; }

function canDragWireEnds(rec) {
  return Boolean(rec && !liveKdbMode && s && !s.verdi_snapshot && !largeEditorOverview() &&
    mode==="pointer" && !figureTool && rec.netMeta?.whole===true);
}

function paintWireNetFocus(overlay) {
  const paths=svgLayers.focusWires;
  if (!paths?.isConnected || liveKdbMode) return;
  paths.replaceChildren();
  const net=selectedWireMeta()?.id;
  const edges=net && sceneIndex?.edgesByNet.get(net);
  if (!edges) return;
  const ink=monochrome ? "#424a56" : paint("accent");
  const pins=new Set();
  for (const key of edges) {
    const e=renderedEdges.get(key); if (!e) continue;
    const d=e.pathEl.getAttribute("d");
    if (d) paths.append(sv("path",{d,fill:"none",stroke:ink,"stroke-width":e.w>1?7:5.4,
      "stroke-opacity":light?0.32:0.44,"stroke-linecap":"round","stroke-linejoin":"round",
      "vector-effect":"non-scaling-stroke","data-selected-net-wire":key}));
    pins.add(idKey(...e.a));pins.add(idKey(...e.b));
  }
  for (const key of pins) {
    const entry=renderedPinEls.get(key);if (!entry) continue;
    const t=terminalGeometry(entry.x,entry.y,entry.p,monochrome);
    overlay.append(sv("circle",{cx:t.cx,cy:t.cy,r:t.r+2.5,fill:"none",stroke:ink,
      "stroke-width":1.35,"stroke-opacity":0.76,"vector-effect":"non-scaling-stroke",
      "pointer-events":"none","data-selected-net-pin":key,"data-editor-only":"yes"}));
  }
}

function wireEndBlockReason(rec,side) {
  if (liveKdbMode || s?.verdi_snapshot) return "快照只读，不能修改电气端点。";
  if (!rec?.netMeta?.whole) return "此连线含位选、拼接或不完整的端点；请在检查器中编辑。";
  if (side==="load" && (rec.b[0]!=="c" || rec.bn.direction!=="input"))
    return "此终点不是独立输入引脚；模块输出端口不通过拖动改网。";
  return "";
}

function wireHandlePoint(at,next,screenRect,controls,avoid=[]) {
  const right=Math.min(screenRect.right,innerWidth), bottom=Math.min(screenRect.bottom,innerHeight);
  const left=Math.max(screenRect.left,0), top=Math.max(screenRect.top,0), margin=12;
  if (right-left<2*margin || bottom-top<2*margin ||
      at.x<left-15 || at.x>right+15 || at.y<top-15 || at.y>bottom+15) return null;
  const dx=next.x-at.x,dy=next.y-at.y,len=Math.hypot(dx,dy),u=len?[dx/len,dy/len]:[1,0];
  const proposals=[[u[0]*13,u[1]*13],[-u[1]*16,u[0]*16],[u[1]*16,-u[0]*16], [0,24],[0,-24],[25,0],[-25,0],
    [0,45],[0,-45],[45,0],[-45,0],[32,28],[-32,28],[32,-28],[-32,-28],[52,0],[-52,0],[0,58],[0,-58],[0,0]];
  for (const [dx,dy] of proposals) {
    const x=clamp(at.x+dx,left+margin,right-margin), y=clamp(at.y+dy,top+margin,bottom-margin);
    if (avoid.some(p=>Math.hypot(p.x-x,p.y-y)<23)) continue;
    if (controls.some(r=>x+margin>r.left && x-margin<r.right && y+margin>r.top && y-margin<r.bottom)) continue;
    return new DOMPoint(x,y);
  }
  return null;
}

// Keep direct drag targets above crossing wires but below junctions. The
// offset grips live above the pin halos and stay a constant size on screen.
function layoutRouteHandles(host, rec, key, m, scale, screen, controls, avoid) {
  if (!canMoveRoute()) return;
  const inv = m.inverse();
  for (const [i, leg] of (rec.legs ?? []).entries()) {
    if (!leg.move) continue;
    const { p, q, axis } = leg, style = "cursor:" + routeCursor(leg);
    const press = e => selectRouteLeg(e, key, leg);
    const hit = sv("path", { d:pathPoints([p,q]), fill:"none", stroke:"transparent", "stroke-width":12,
      "vector-effect":"non-scaling-stroke", "pointer-events":"stroke", "data-route-hit":key,
      "data-route-segment":i, "data-route-axis":axis, style });
    hit.addEventListener("pointerdown", press);
    svgLayers.selectedLegs.append(hit);
    const a = new DOMPoint(...p).matrixTransform(m), b = new DOMPoint(...q).matrixTransform(m);
    const lo = Math.max(axis ? screen.left : screen.top, axis ? Math.min(a.x,b.x) : Math.min(a.y,b.y));
    const hi = Math.min(axis ? screen.right : screen.bottom, axis ? Math.max(a.x,b.x) : Math.max(a.y,b.y));
    if (hi - lo < 14) continue;
    const mid = (lo + hi) / 2, at = axis ? new DOMPoint(mid, a.y) : new DOMPoint(a.x, mid);
    const side = axis ? [0, -1] : [-1, 0];
    const handle = wireHandlePoint(at, new DOMPoint(at.x+side[0], at.y+side[1]), screen, controls, avoid);
    if (!handle) continue;
    avoid.push(handle);
    const pos = handle.matrixTransform(inv), center = at.matrixTransform(inv);
    const cue = axis ? "上下拖动线段" : "左右拖动线段", ink = paint("accent");
    const g = sv("g", { "data-route-handle":i, "data-route-axis":axis, "aria-label":cue, style,
      transform:"translate("+pos.x+" "+pos.y+") scale("+(1/scale)+")" });
    host.append(sv("path", { d:pathPoints([[center.x,center.y],[pos.x,pos.y]]), stroke:ink,
      "stroke-width":1.5, "vector-effect":"non-scaling-stroke", "pointer-events":"none" }));
    g.append(sv("circle", { r:11, fill:"transparent", "pointer-events":"all" }),
      sv("rect", { x:-8, y:-8, width:16, height:16, rx:5, fill:paint("background"), stroke:ink, "stroke-width":1.6 }),
      sv("path", { d:"M-2 -3 L-5 0 L-2 3 M2 -3 L5 0 L2 3", transform:axis?"rotate(90)":"", fill:"none",
        stroke:ink, "stroke-width":1.6, "stroke-linejoin":"round" }), sv("title", {}, cue));
    g.addEventListener("pointerdown", press);
    host.append(g);
  }
}

function layoutSelectedWireEnds() {
  const host=svgLayers.wireEnds;
  if (!host?.isConnected || drag?.wireEndpoint) return;
  host.replaceChildren();
  svgLayers.selectedLegs?.replaceChildren();
  const key=selectedRoute?.key, rec=renderedEdges.get(key);
  if (!rec || !canMoveRoute() || rec.pathEl.dataset.pictureHidden) return;
  const m=canvas.getScreenCTM(), scale=m&&Math.hypot(m.a,m.b);
  if (!m || !scale) return;
  const inv=m.inverse(), screen=canvas.getBoundingClientRect();
  const controls=[...canvas.parentElement.querySelectorAll(".canvas-dock,.selection-pill,.viewport-hud-br > *")]
    .filter(el=>!el.hidden && el.getClientRects().length>0).map(el=>el.getBoundingClientRect());
  const atScreen=xy=>new DOMPoint(...xy).matrixTransform(m), chosen=[];
  const offlineEnd = canArrangeOffline();
  const sides = offlineEnd ? (junctionTargets.get(key)?.whole ? ["source"] : []) :
    (!liveKdbMode && !s.verdi_snapshot ? ["source","load"] : []);
  for (const side of sides) {
    const start=side==="source", path=rec.full;
    const at=start ? (path[0] ?? [rec.ax,rec.ay]) : [rec.bx,rec.by];
    const next=start ? path[1] : path.at(-2);
    const handle=wireHandlePoint(atScreen(at),atScreen(next??[at[0]+(start?1:-1),at[1]]),screen,controls,chosen.map(x=>x.handle));
    if (!handle) continue;
    const key=idKey(...(start?rec.a:rec.b)), terminal=renderedPinEls.get(key);
    const center=terminal&&terminalGeometry(terminal.x,terminal.y,terminal.p,monochrome);
    const pin=center ? atScreen([center.cx,center.cy]) : null;
    chosen.push({side,start,at,handle,pin});
  }
  layoutRouteHandles(host, rec, key, m, scale, screen, controls, chosen.flatMap(c => [c.handle,c.pin].filter(Boolean)));
  for (const {side,start,at,handle,pin} of chosen) {
    const reason=offlineEnd ? "" : wireEndBlockReason(rec,side), hp=handle.matrixTransform(inv);
    const ink=reason ? paint("wire") : start ? paint("accent") : (light?"#87540e":"#ffcc7e");
    const cue=reason || (start?"拖到同网线段或拐角整理走线；重叠时按 Alt 优先选新驱动":"拖终点到未连线的同位宽输入");
    const handleLabel=offlineEnd ? "把支线接点拖到同网络的另一段线（只改图）" : cue;
    const g=sv("g",{"data-wire-end-handle":side,"data-selected-route-key":key,"data-editor-only":"yes","aria-label":handleLabel,
      style:"cursor:"+(reason?"not-allowed":"grab")});
    g.append(sv("path",{d:"M"+at.join(" ")+" L"+[hp.x,hp.y].join(" "),stroke:ink,
      "stroke-width":1.8,"vector-effect":"non-scaling-stroke","pointer-events":"none"}));
    // Explicit hit regions above all terminals; maintain a 24px diameter even
    // at zoom extremes. The actual connected pin is also a valid grab point.
    g.append(sv("circle",{cx:hp.x,cy:hp.y,r:12/scale,fill:"transparent","pointer-events":"all","data-wire-end-hit":side}));
    if (pin && pin.x>=screen.left && pin.x<=screen.right && pin.y>=screen.top && pin.y<=screen.bottom &&
        !chosen.some(o=>o.side!==side&&(Math.hypot(o.handle.x-pin.x,o.handle.y-pin.y)<20 ||
          o.pin && Math.hypot(o.pin.x-pin.x,o.pin.y-pin.y)<16))) {
      const p=pin.matrixTransform(inv);
      g.append(sv("circle",{cx:p.x,cy:p.y,r:8/scale,fill:"transparent","pointer-events":"all","data-wire-end-anchor-hit":side}));
    }
    const attrs={fill:paint("background"),stroke:ink,"stroke-width":2.5,"vector-effect":"non-scaling-stroke","pointer-events":"none"};
    g.append(start ? sv("circle",{cx:hp.x,cy:hp.y,r:6/scale,...attrs}) :
      sv("rect",{x:hp.x-6/scale,y:hp.y-6/scale,width:12/scale,height:12/scale,rx:1.5/scale,...attrs}));
    g.append(sv("title",{},handleLabel));
    host.append(g);
  }
}

function pickSelectedWireEnd(e) {
  const handle=e.target.closest?.("[data-wire-end-handle]"), key=selectedRoute?.key;
  if (!handle || handle.dataset.selectedRouteKey!==key || e.button!==0) return false;
  const offlineEnd=canArrangeOffline();
  if (liveKdbMode && !offlineEnd) return false;
  e.preventDefault();e.stopImmediatePropagation();
  if (busy || spacePan || drag) return true;
  const side=handle.dataset.wireEndHandle, rec=renderedEdges.get(key);
  if (offlineEnd && (side!=="source" || !junctionTargets.get(key)?.whole)) return true;
  const reason=offlineEnd ? "" : wireEndBlockReason(rec,side);
  if (reason) {status(reason);return true;}
  if (!offlineEnd && !canDragWireEnds(rec)) return true;
  beginVisualDrag(e,{kind:"wireEndpoint",wireEndpoint:true,side,rec,key,revision:rev,module:mod,offlineEnd,scope:liveActive});
  drag.captured=true;try{canvas.setPointerCapture(e.pointerId);}catch {}
  canvas.dataset.wireEndDragging="yes";
  return true;
}

function wireEndpointSnap(d,e,q) {
  const {side,rec,key}=d, hits=document.elementsFromPoint(e.clientX,e.clientY), seen=new Set();
  // Same-net geometry wins at a crowded corner, even when a different pin is under the cursor.
  // Alt explicitly prioritizes an electrical pin drop; it still requires the existing confirmation.
  if (d.offlineEnd || (side==="source" && !e.altKey)) {
    if (d.offlineEnd && (!canArrangeOffline() || liveActive!==d.scope || selectedRoute?.key!==key)) return null;
    const hit=hits.map(el=>el.closest?.("[data-route-hit],[data-route]")).find(el=>el &&
      (el.dataset.routeHit ?? el.dataset.route)!==key);
    const picked=junctionPick(q,hit?.dataset.routeHit ?? hit?.dataset.route,d,wireHitKeys(e));
    if (picked) return {...picked,kind:"junction",at:picked.pos.point};
    if (d.offlineEnd) return null;
  }
  for (const el of hits) {
    const marker=el.closest?.("[data-endpoint-key],[data-pin-lead]"), cell=marker?.closest("[data-cell]");
    const k=marker?.dataset.endpointKey ?? (cell && marker?.dataset.pinLead ? idKey("c",cell.dataset.cell,marker.dataset.pinLead) : null);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    const end=JSON.parse(k), data=renderedPoints.get(k), p=data?.[2];
    if (!p || p.width!==rec.w) continue;
    const source=end[0]==="p" && p.direction==="input" || end[0]==="c" && p.direction==="output";
    const load=end[0]==="c" && p.direction==="input" && !p.net;
    if ((side==="source" && source && JSON.stringify(end)!==JSON.stringify(rec.a)) || (side==="load" && load)) {
      const geo=terminalGeometry(data[0],data[1],p,monochrome);
      return {kind:"pin",end,at:[geo.wireX,geo.wireY],normal:ROUTE_NORMALS[p.side ?? (source?"right":"left")],net:p.net};
    }
  }
  if (side!=="source") return null;
  const hitKeys=wireHitKeys(e);
  const picked=e.altKey && junctionPick(q,hitKeys.find(k=>k!==key),d,hitKeys);
  if (picked) return {...picked,kind:"junction",at:picked.pos.point};
  const from=junctionTargets.get(key), m=canvas.getScreenCTM(), near=11/Math.max(0.05,m?.a??1);
  for (const el of hits) {
    const route=el.closest?.("[data-route-hit],[data-route]"), k=route?.dataset.routeHit ?? route?.dataset.route;
    if (!k || k===key || seen.has(k)) continue;
    seen.add(k);
    const to=junctionTargets.get(k), next=renderedEdges.get(k);
    if (!to || !next || !next.netMeta?.whole || next.w!==rec.w || !next.netMeta?.id) continue;
    if (next.netMeta.id===rec.netMeta.id || next.a[0]==="k") continue;
    const xy=[q.x,q.y], corner=wireCorner(to.path,xy,near/2);
    const pos=corner ?? junctionProjection(to.path,xy,false);
    if (pos && pos.distance<=near && !ambiguousWireHit(hitKeys,k,xy,pos.distance,near/12)) return {kind:"network",to,from,pos,at:pos.point,end:next.a,net:next.netMeta.name};
  }
  return null;
}

function previewWireEndpoint(d,e,p) {
  const snap=wireEndpointSnap(d,e,p);
  d.snap=snap;const q=snap?.at ?? [p.x,p.y];
  const start=d.side==="source", rec=d.rec, fixedSource=rec.full[0]??[rec.ax,rec.ay];
  const a=start?q:fixedSource, b=start?[rec.bx,rec.by]:q;
  const corner=snap?.pos?.corner && snap.pos;
  const tangent=corner ? Object.values(ROUTE_NORMALS).filter(n=>
      !corner.arms.some(u=>u[0]===n[0] && u[1]===n[1]))
    .sort((u,v)=>(v[0]-u[0])*(b[0]-a[0])+(v[1]-u[1])*(b[1]-a[1]))[0] :
    snap?.pos ? (snap.pos.axis===0?[0,Math.sign(b[1]-a[1])||1]:[Math.sign(b[0]-a[0])||1,0]) : null;
  const sourceNormal=start ? (snap?.normal ?? tangent ?? ROUTE_NORMALS.right) : ROUTE_NORMALS[rec.ss];
  const targetNormal=start ? ROUTE_NORMALS[rec.ts] : (snap?.normal ?? ROUTE_NORMALS.left);
  if (!d.endpointPreview) {
    const group=sv("g",{"data-wire-end-preview":"yes","data-editor-only":"yes","pointer-events":"none"});
    d.path=sv("path",{fill:"none","stroke-width":2.4,"stroke-dasharray":"6 3","vector-effect":"non-scaling-stroke"});
    d.ring=sv("circle",{fill:"none","stroke-width":2,"vector-effect":"non-scaling-stroke"});
    group.append(d.path,d.ring);svgLayers.overlay.append(group);d.endpointPreview=group;
  }
  const ink=snap ? paint("output") : paint("accent"), m=canvas.getScreenCTM();
  d.path.setAttribute("d",pathPoints(fastDragRoute(...a,...b,sourceNormal,targetNormal)));
  d.path.setAttribute("stroke",ink);d.ring.setAttribute("stroke",ink);
  d.ring.setAttribute("r",6/Math.max(0.05,m?.a??1));d.ring.setAttribute("cx",q[0]);d.ring.setAttribute("cy",q[1]);
  d.ring.setAttribute("visibility",snap?"visible":"hidden");
}

async function finishWireEndpoint(d) {
  delete canvas.dataset.wireEndDragging;
  d.endpointPreview?.remove();
  layoutSelectedWireEnds();
  if (d.moved && !d.snap) {status("没有落到兼容的端点；原连线未改。");return;}
  if (d.offlineEnd) {
    if (!d.moved || !d.snap || !canArrangeOffline() || liveActive!==d.scope ||
        d.module!==mod || d.revision!==rev || busy || selectedRoute?.key!==d.key) return;
    const { target,pos,to }=d.snap, from=junctionTargets.get(d.key);
    if (!junctionEligible(d.key,from,target,junctionTargets.get(target))) return;
    if (from.supportKey===target && drawnLength([from.path[0],pos.point])<WIRE_EPS) return;
    const built=manualJunction(from,to,pos.point,d.snap.explicit?pos:null);
    if (!built) { status("此处画不出可用的 T 形分支，原走线未改。",true); return; }
    if (await saveJunction(d.key,to.edge,built)) canvas.focus({preventScroll:true});
    return;
  }
  if (!d.moved || !d.snap || !canDragWireEnds(d.rec) || d.module!==mod || d.revision!==rev || busy) return;
  const {rec,snap}=d, original=[rec.a,rec.b], name=reanchorEndpointName;
  const showSelection=(a,b)=>{
    const key=JSON.stringify([a,b]), next=renderedEdges.get(key);
    selectedRoute=next?{key,edge:[a,b],net:next.hint,shared:!!next.branch}:null;
    inspector();refreshVisualStates();canvas.focus({preventScroll:true});
  };
  if (snap.kind==="junction") {
    const {to,from,pos}=snap;
    if (!junctionEligible(d.key,from,JSON.stringify(to.edge),to)) return;
    const built=manualJunction(from,to,pos.point,snap.explicit?pos:null);
    if (!built) {status("该处无法形成独立的 T 形分支，请沿同网线换个位置。",true);return;}
    if (await saveJunction(d.key,to.edge,built)) {
      showSelection(...original);status("已吸附到同网线段；原引脚与电气连接不变。",false,{tone:"success"});
    }
    return;
  }
  if (rec.b[0]!=="c" || rec.bn.direction!=="input") {
    status("此线不是独立的实例输入；只支持在同一网络内移动接点。",true); return;
  }
  const start=d.side==="source", oldNet=rec.netMeta?.name || name(rec.a);
  const edge = start ? [snap.end,rec.b] : [rec.a,snap.end];
  const scene = sceneIndex, plan = fixedOccupancy(scene,d.key,edge);
  const cornerTarget = start && snap.kind==="network" && snap.pos?.corner ? snap.to : null;
  let cornerJoin=null, record;
  if (cornerTarget) {
    const visual=manualJunction({...cornerTarget,end:[rec.bx,rec.by],normal:ROUTE_NORMALS[rec.ts]},cornerTarget,snap.at);
    if (visual && !sharedConflict(plan,visual.body,true)) {
      cornerJoin={trunk:cornerTarget.edge,anchor:visual.junction};
      record={trunk:cornerTarget.edge,path:visual.body,taps:[0]};
    }
  } else record=singleAutoRoute(plan);
  if (!record) {
    status("该端点没有可用通道，或改接会影响其他分支的公共接点。原连接未改。",true);return;
  }
  const body=start
    ? "把接收端 "+name(rec.b)+" 从 "+oldNet+" 改接到 "+(snap.net||name(snap.end))+"（"+name(snap.end)+"）？只改这个输入，原网络的其他分支保持连接。"
    : "把 "+oldNet+" 的这条分支从 "+name(rec.b)+" 移到 "+name(snap.end)+"？原输入将断开，其他分支保持连接。";
  if (!(await uiConfirm(body,{title:"修改所选线的电气连接",okText:"只修改这条线"}))) {
    if (mod===d.module && rev===d.revision) canvas.focus({preventScroll:true});
    return;
  }
  if (mod!==d.module || rev!==d.revision || busy || selectedRoute?.key!==d.key || scene!==sceneIndex) return;
  const row=start?{op:"replace_wire_source",edge:original,source:snap.end}:{op:"replace_wire_load",edge:original,load:snap.end};
  const wire_layout=savedLayout(scene,d.key,{edge,record});
  const edits=cornerJoin ? [row,{op:"route_wire",edge,junction:cornerJoin,wire_layout}] : [{...row,wire_layout}];
  if (await ops(edits)) {
    showSelection(...(start?[snap.end,rec.b]:[rec.a,snap.end]));
    status("已更换所选线的"+(start?"起点":"终点")+" · 其他分支不变",false,{tone:"success",actionLabel:"撤销",onAction:undoCanvas});
  }
}

function cancelWireEndpoint() {
  if (!drag?.wireEndpoint) return false;
  delete canvas.dataset.wireEndDragging;
  drag.endpointPreview?.remove();retireDragPreview(drag);
  const pointerId=drag.pointerId;drag=null;pendingDragEvent=null;
  if (pointerId!=null && canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
  layoutSelectedWireEnds();
  return true;
}
async function disconnectSelectedWire() {
  if (!selectedRoute || !s || busy) return;
  if (s.verdi_snapshot) { status("Verdi RTL 快照是只读的，不能删除连线。", true); return; }
  const route = selectedRoute;
  if (await ops([{ op: "disconnect_wire", edge: route.edge }])) {
    selectedRoute = null; inspector(); sketch();
    status("已断开选中的连线", false, { tone: "info", actionLabel: "撤销", onAction: undoCanvas });
  }
}
async function removeSelection() {
  if (busy || !s) return;
  if (liveKdbMode) {
    if (canArrangeOffline() && selectedFigure && s.figures[selectedFigure]) {
      const key = selectedFigure; selectedFigure = "";
      await ops([{op:"annotation", id:key, value:null}]);
    }
    return;
  }
  if (selectedOpenWire && s.open_wires?.[selectedOpenWire]) {
    const id=selectedOpenWire;selectedOpenWire="";
    if(await ops([{op:"open_wire",id,value:null}]))status("已删除悬空线，原网络连接不变。");
    return;
  }
  if (arrangedKeys.size) {
    const items = arrangementObjects();
    const rows = [];
    for (const o of items) {
      if (o.kind === "figure") rows.push({ op: "annotation", id: o.name, value: null });
      else if (o.kind === "cell" && !s.verdi_snapshot) rows.push({ op: "remove_cell", cell: o.name });
      else if (o.kind === "port" && !s.verdi_snapshot) rows.push({ op: "remove_port", port: o.name });
    }
    if (!rows.length) return;
    if (rows.length >= 4 && !(await uiConfirm(`确定批量删除已选的 ${rows.length} 个对象？`, { title: "批量删除", okText: "删除全部", danger: true }))) return;
    arrangedKeys.clear();
    if (await ops(rows)) {
      status(`已批量删除 ${rows.length} 个对象`, false, { tone: "info", actionLabel: "撤销", onAction: undoCanvas });
    }
    return;
  }
  if (selectedPort && !s.verdi_snapshot) { removeSelectedPort(); return; }
  if (selectedFigure) {
    const key = selectedFigure; selectedFigure = "";
    if (await ops([{ op: "annotation", id: key, value: null }]))
      showToast("已删除标注", { tone: "info", actionLabel: "撤销", onAction: undoCanvas });
  } else if (selected && !s.verdi_snapshot) {
    const key = selected; selected = "";
    if (await ops([{ op: "remove_cell", cell: key }]))
      showToast(`已删除实例 ${key}`, { tone: "info", actionLabel: "撤销", onAction: undoCanvas });
  } else if (selectedRoute) disconnectSelectedWire();
}
function focusRenameInput() {
  const input = $("instanceRename");
  if (input) {
    if (shell.classList.contains("hide-right")) togglePanel("right", true);
    input.focus(); input.select();
  }
}

$("pictureWireTools").addEventListener("click", () => {
  if (liveKdbMode && (figureTool || selectedFigure)) { selectedFigure=""; setMode("pointer"); inspector(); }
}, true);
$("figureTool").onchange = () => chooseFigure($("figureTool").value);
$("canvasKeys").onclick = () => shortcuts.open();
$("editShortcuts").onclick = () => { if ($("settingsDialog").open) $("settingsDialog").close(); shortcuts.open(); };

// Right Inspector
function figureInspector(place, key) {
  const f = s.figures[key], update = patch => ops([{ op: "annotation", id: key, value: { ...f, ...patch } }]);
  place.append(txtHtml("h3", FIGURE_NAMES[f.kind] + " · 标注"));
  if(!liveKdbMode) place.append(btn("顺时针旋转 90°",()=>{
    const w=f.width,h=f.height,nw=f.kind==="line"?-h:h,nh=w;
    update({x:f.x+(w-nw)/2,y:f.y+(h-nh)/2,width:nw,height:nh,...(f.kind==="text"?{rotation:((f.rotation||0)+90)%360}:{})});
  }));
  if (f.kind === "text") {
    const label = txtHtml("label", "文本内容（可双击画布原地编辑）"), inp = document.createElement("textarea");
    inp.rows = 4; inp.maxLength = 1000; inp.value = f.text; inp.placeholder = "输入说明文字"; inp.id = "figureText";
    inp.onchange = () => update({ text: inp.value }); label.append(inp); place.append(label);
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
  const indexed = sceneIndex.edgesByNet.get(signalId);
  // RTL already indexes nets. KDB doesn't; inspect rendered edges lazily, on
  // selection only, then step through the deduplicated list in O(1).
  const records = indexed ? Array.from(indexed, k => renderedEdges.get(k)) : renderedEdges.values();
  for (const rec of records) {
    if (rec?.netMeta?.id !== signalId || rec.netMeta.constant) continue;
    for (const end of [rec.a, rec.b]) {
      if (end[0] !== "c" && end[0] !== "p") continue;
      const key = idKey(...end), pin = renderedPinEls.get(key)?.p;
      if (!pin || ends.has(key)) continue;
      const pinName = pin.native_name || end[2];
      const name = end[0] === "p" ? "端口 " + pinName : (pin.ownerCaption || end[1]) + "." + pinName;
      ends.set(key, {key, name});
    }
  }
  return [...ends.values()];
}
function appendEndpointNav(parent, signalId) {
  if (typeof signalId !== "string" || !signalId || sceneIndex?.data !== s) return;
  if (!endpointNav || endpointNav.data !== s || endpointNav.scene !== sceneIndex || endpointNav.id !== signalId) {
    clearEndpointNav();
    const items = visibleNetEndpoints(signalId);
    if (!items.length) return;
    endpointNav = {data:s, scene:sceneIndex, id:signalId, items, at:-1, marker:null};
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
    if (state !== endpointNav || s !== state.data || sceneIndex?.data !== s || !section.isConnected ||
        busy || drag || (liveKdbMode && (!liveContext || livePending))) return;
    if (state.scene !== sceneIndex) {
      const oldKey=state.items[state.at]?.key;
      state.items=visibleNetEndpoints(signalId); state.at=state.items.findIndex(item=>item.key===oldKey);
      state.scene=sceneIndex;
      if (!state.items.length) { clearEndpointNav(); section.remove(); return; }
    }
    const n=state.items.length, i=state.at<0 ? (dir>0?0:n-1) : (state.at+dir+n)%n;
    const pin=renderedPinEls.get(state.items[i].key);
    if (!pin?.el.isConnected) return;
    // Geometry may have been translated in place. Place the sight in the
    // terminal's local coordinates and center the camera in world coordinates.
    const local=terminalGeometry(pin.domX,pin.domY,pin.p,monochrome);
    const world=terminalGeometry(pin.x,pin.y,pin.p,monochrome);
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
const overviewCells = new Map();

function cellScopeKey() {
  return JSON.stringify([liveKdbMode, mod, liveKdbMode ? liveActive : activeInstance]);
}
function syncScopeCellSelection() {
  const next = cellListRows.get(selected) || null;
  if (next === cellListActive) return;
  cellListActive?.setAttribute("aria-pressed", "false");
  next?.setAttribute("aria-pressed", "true");
  cellListActive = next;
}
function locateScopeCell(name, data = s, scope = cellScopeKey()) {
  if (!data || s !== data || scope !== cellScopeKey() || busy || drag ||
      (liveKdbMode && (!liveContext || livePending)) || editorParked()) return;
  const overview = largeEditorOverview();
  const geometry = overview ? overviewCells.get(name) : renderedCells.get(name);
  if (!geometry?.groupEl.isConnected || (!overview && sceneIndex?.data !== data)) return;
  if (shownView === "source") showView("schematic");
  if (mode !== "pointer" || figureTool) setMode("pointer");
  const prior = selected;
  arrangedKeys.clear();
  selected = name;
  selectedPort = selectedFigure = selectedOpenWire = "";
  selectedRoute = null;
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
  const scale = prevScale;
  if (canvas.clientWidth && canvas.clientHeight && Number.isFinite(scale) && scale > 0) {
    fitted = false;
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
  const scope = cellScopeKey(), data = s, changed = scope !== cellListScope;
  if (changed) $("scopeCellQuery").value = "";
  cellListData = data; cellListScope = scope; cellListReport = report;
  const list = $("scopeCellRows"), summaryOnly = report?.hierarchy_only === true;
  const cells = data && !summaryOnly ? data.cells : [];
  $("scopeCellCount").textContent = cells.length ? `（${cells.length}）` : "";
  $("scopeCellQuery").disabled = !cells.length;
  let note = !data ? "当前层未绘制，不能定位单元。" : summaryOnly ?
    "当前层仅显示层级，未绘制单元。可从左侧层级进入可绘制的子模块。" :
    !cells.length ? "当前层没有可定位的单元。" : data.focus ?
    "仅列出当前邻域内已绘制的单元。" : "";
  const query = $("scopeCellQuery").value.trim().toLowerCase();
  const rendered = document.createDocumentFragment();
  cellListRows.clear();
  for (const c of cells) {
    const label = c.scopeCaption || c.name;
    const type = c.scopeType || c.type || "";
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
$("scopeCells").addEventListener("keydown", e => {
  if (e.target.matches("button, summary") && [" ", "Enter"].includes(e.key)) e.stopPropagation();
});

function inspector(listedNet = null) {
  if (!s && cellListData) renderScopeCellPanel(null);
  syncScopeCellSelection();
  const place = $("selection"), c = s?.cells.find(c => c.name === selected), pinfo = s?.ports.find(p => p.name === selectedPort);
  const signalId = arrangedKeys.size || selectedFigure ? null : pinfo ? pinfo.signal_id :
    (selectedRoute || selectedOpenWire) ? selectedWireMeta()?.id : c ? null : listedNet?.signal_id;
  if (endpointNav && (endpointNav.id !== signalId || endpointNav.data !== s || endpointNav.scene !== sceneIndex)) clearEndpointNav();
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
    if (pinfo.marker_kind==="tag" && !s.verdi_snapshot && !liveKdbMode && !largeEditorOverview()) {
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
    if (!s.verdi_snapshot) {
      const del = btn(pinfo.marker ? "删除标记" : "删除端口", removeSelectedPort); del.id = "removePort"; del.className = "delete"; place.append(del);
    }
    return;
  }
  if (selectedFigure && s?.figures[selectedFigure]) { figureInspector(place, selectedFigure); return; }
  if (selectedOpenWire && s?.open_wires?.[selectedOpenWire]) {
    const meta=selectedWireMeta();
    place.append(txtHtml("h3",meta?.name ? "悬空线 · "+meta.name : "悬空线"),
      txtHtml("p",meta?.name ? meta.width+" bit · 末端未连接；点空心端续接。" : "起点尚未绑定线网；点空心端续接。"));
    appendEndpointNav(place,signalId);
    const del=btn("删除悬空线",removeSelection);del.className="delete";place.append(del);
    return;
  }
  if (selectedRoute && s && renderedEdges.has(selectedRoute.key)) {
    const panel = txtHtml("div", ""); panel.className = "wire-inspector";
    const key = selectedRoute.key, edge = selectedRoute.edge, meta = selectedWireMeta();
    const title = txtHtml("h3", meta?.name || selectedRoute.net); title.className = "wire-inspector-name"; title.title = selectedRoute.net;
    const joined = s.wire_junctions?.[key];
    const modeCopy = joined ? "手动 T 形分支" : renderedEdges.get(key).branch ? "自动 T 形分支" : s.wire_routes[key] ? "手动走线" : "自动走线";
    const types = txtHtml("div", ""); types.className = "wire-inspector-types";
    types.append(txtHtml("small", selectedRoute.net.startsWith("端口") ? "端口连线" : "网络连线"), txtHtml("span", modeCopy));
    panel.append(types, title);
    appendEndpointNav(panel, signalId);
    if (!liveKdbMode) {
      panel.append(txtHtml("p","起点："+reanchorEndpointName(edge[0])+" → 接收端："+reanchorEndpointName(edge[1])));
      const reason=wireEndBlockReason(renderedEdges.get(key),"source");
      panel.append(txtHtml("small",reason || "拖动圆形起点或方形终点；浅亮为同网显示，按 9 才会持续标色。"));
      const loadReason=wireEndBlockReason(renderedEdges.get(key),"load");
      if (!reason && loadReason) panel.append(txtHtml("small",loadReason));
    }
    if (meta?.id) {
      const keys = txtHtml("div", ""); keys.className = "wire-inspector-keys";
      keys.append(txtHtml("span", "网络标色"));
      const sw = document.createElement("div"); sw.className = "swatch-row";
      const activeColor = wireMarksByModule.get(mod)?.get(meta.id);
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
      (liveContext?.offline ? "开启“整理视图”后可调整线段。" : "实时视图只读。选中线后按 "+shortcuts.labelFor("mark")+" 标色，按 "+shortcuts.labelFor("unmark")+" 取消。") :
      obscuredManualRoutes.has(key) ? "原路径被挡住了，当前显示绕行。" :
      manual ? "直接拖线段或箭头手柄，只调整这条分支。原引脚和其他线不动。" :
      renderedEdges.get(key).branch ? "可在同网线上移动分支接点。" :
      canArrangeOffline() && junctionTargets.get(key)?.manualDeparture ? "拖线段调整走线，拖圆点移动同网分支接点。只改显示。" :
      "直接拖线段或箭头手柄，其他线不动。按 Esc 取消。");
    note.className = "wire-inspector-note"; panel.append(note);
    const actions = txtHtml("div", ""); actions.className = "wire-inspector-actions";
    const from = junctionTargets.get(key);
    if ((!liveKdbMode || (canArrangeOffline() && (from?.supportKey || from?.manualDeparture))) && mode === "pointer" && [...junctionPeers(from)].some(k=>junctionEligible(key,from,k,junctionTargets.get(k)))) {
      const move = btn(movingJunction ? "取消移动接点" : "移动分支接点", () => {
        if (movingJunction) { movingJunction = null; status("已取消移动分支接点。"); }
        else { movingJunction = { key, edge, module: mod, revision: rev }; status("点亮起的同网线路，按 Esc 取消。"); }
        inspector(); refreshVisualStates();
      }); move.id = "moveWireJunction"; actions.append(move);
    }
    if (canMoveRoute() && !s.wire_routes[key] && !joined && manual) {
      const convert = btn("转为手动", () => saveRoute(key, edge, manual)); convert.id = "editAutoBranch"; actions.append(convert);
    }
    if (canMoveRoute() && (s.wire_routes[key] || joined)) actions.append(btn("恢复自动", () => saveRoute(key, edge, null)));
    if (!s.verdi_snapshot) {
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
  if (!c) { place.append($("selectionHint").content.cloneNode(true)); return; }
  const title = document.createElement("h3"); title.className = "pin-title"; title.textContent = c.scopeCaption || c.name; title.title = c.live_scope || c.name;
  const typ = document.createElement("div"); typ.className = "chip";
  typ.textContent = liveKdbMode && c.verdi_kind === "npiNlRTLInst" ? (c.rtl_symbol?.label || "未识别的 RTL 运算") : liveKdbMode ? (c.verdi_definition || c.verdi_cell_class || c.type) : c.type;
  if (liveKdbMode) typ.title = [c.verdi_cell_class,c.verdi_definition,c.display_name].filter(Boolean).join(" · ");
  place.append(title, typ);
  if (largeEditorOverview()) {
    place.append(txtHtml("p", "大图只读预览。双击画布上的单元可查看邻域。"));
    return;
  }
  if (liveKdbMode && c.live_scope) { const path = txtHtml("small", c.live_scope); path.title = c.live_scope; place.append(path); }
  const act = document.createElement("div"); act.className = "detail-actions";
  if (canvasChildTarget(c)) act.append(btn("进入子模块", () => drill(c)));
  if (!liveKdbMode && s.symbol_types[c.type]) act.append(btn("编辑符号", () => symbolEditor.openSymbol(c.type)));
  if (!s.verdi_snapshot) {
    const del = btn("删除实例", () => ops([{ op: "remove_cell", cell: c.name }]));
    del.className = "delete"; del.prepend(icon("trash")); act.append(del);
  }
  if (act.childElementCount) place.append(act);
  if (!s.verdi_snapshot) {
    const caption = field(place, "显示名称", "text", c.display_alias || "", async value => {
      if (value.trim() !== (c.display_alias || "")) await ops([{op:"set_cell_display_name",cell:c.name,value}]);
    });
    caption.id="cellDisplayName"; caption.maxLength=200; caption.placeholder="留空恢复默认名称";
    const rename = field(place, "实例名（Verilog）", "text", c.name, async value => {
      value = value.trim(); if (value === c.name) return;
      if (!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(value)) { status("实例名必须是合法的 Verilog 标识符", true); inspector(); return; }
      selected = value;
      if (!await ops([{ op: "rename_cell", cell: c.name, name: value }])) { selected = c.name; inspector(); sketch(); }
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
      inp.readOnly = s.verdi_snapshot; inp.setAttribute("list", "nets"); inp.setAttribute("aria-label", c.name + "." + p.name);
      inp.placeholder = liveKdbMode ? "未绘制或未返回" : "未连接"; inp.value = p.net;
      inp.onchange = () => ops([{ op: "connect", cell: c.name, pin: p.name, net: inp.value }]);
      label.append(d, inp); pinWrap.append(label);
    }
  };
  if (pinSearch) pinSearch.oninput = () => renderPins(pinSearch.value);
  renderPins();
  place.append(pinWrap);
}

// Breadcrumbs Navigation & Up Scope Button
let topName = "", activeInstance = [], navSeq = 0, treeSeq = 0, definitionTrail = [];
const treeCache = new Map(), openBranches = new Set(["[]"]), showCounts = new Map();
const branchKey = a => JSON.stringify(a);

function canGoUpScope() {
  if (liveKdbMode) return Boolean(liveParent.get(liveActive));
  return Boolean(activeInstance?.length || (activeInstance === null && definitionTrail.length));
}
async function goUpScope() {
  if (!canGoUpScope() || busy) return;
  if (liveKdbMode) {
    const parent = liveParent.get(liveActive);
    if (parent) loadLiveScope(parent);
    return;
  }
  if (activeInstance === null) {
    await navigate(definitionTrail.at(-1), null, definitionTrail.slice(0, -1));
  } else {
    const next = activeInstance.slice(0, -1);
    const branch = await fetchBranch(next, 0);
    await navigate(branch.module, next);
  }
}
$("upScope").onclick = goUpScope;

function renderBreadcrumbs() {
  const nav = $("breadcrumbs");
  nav.replaceChildren();
  $("upScope").disabled = !canGoUpScope();

  if (liveKdbMode) {
    const scope = liveActive || mod || "";
    const parts = scope ? scope.split(".") : [];
    if (!parts.length) {
      const span = txtHtml("span", $("title").textContent || "Verdi KDB 实时");
      span.className = "crumb-btn current";
      nav.append(span);
      return;
    }
    parts.forEach((seg, i) => {
      if (i) { const sep = txtHtml("span", "›"); sep.className = "crumb-sep"; nav.append(sep); }
      const targetScope = parts.slice(0, i + 1).join(".");
      const b = btn(seg, () => { if (targetScope !== liveActive) loadLiveScope(targetScope); });
      b.className = "crumb-btn" + (i === parts.length - 1 ? " current" : "");
      b.title = targetScope;
      nav.append(b);
    });
    return;
  }

  if (activeInstance === null) {
    const trail = [...definitionTrail, mod];
    trail.forEach((m, i) => {
      if (i) { const sep = txtHtml("span", "›"); sep.className = "crumb-sep"; nav.append(sep); }
      const b = btn(m, () => { if (i < trail.length - 1) navigate(m, null, trail.slice(0, i)); });
      b.className = "crumb-btn" + (i === trail.length - 1 ? " current" : "");
      b.title = "模块定义 · " + m;
      nav.append(b);
    });
    return;
  }

  const parts = [topName, ...activeInstance].filter(Boolean);
  parts.forEach((seg, i) => {
    if (i) { const sep = txtHtml("span", "›"); sep.className = "crumb-sep"; nav.append(sep); }
    const b = btn(seg, async () => {
      if (i === parts.length - 1) return;
      const targetPath = parts.slice(1, i + 1);
      const branch = await fetchBranch(targetPath, 0);
      await navigate(branch.module, targetPath);
    });
    b.className = "crumb-btn" + (i === parts.length - 1 ? " current" : "");
    b.title = parts.slice(0, i + 1).join(".");
    nav.append(b);
  });
}

// Project & Scope Loading
let fullEditorScope = null, pendingFullEditorScope = null;
function resetFullEditorPrompt() { pendingFullEditorScope = null; $("fullScopePrompt").hidden = true; }
$("fullScopeOpen").onclick = () => {
  if (liveKdbMode || editorParked() || !pendingFullEditorScope) return;
  fullEditorScope = pendingFullEditorScope; focus = ""; filter = ""; $("netQuery").value = "";
  status("正在打开整图，大模块可能需要几秒…");
  doLoad(mod, true);
};
const visualOnlyOps = new Set(["orient_net_tag","open_wire","move", "move_port", "resize_cell", "route_wire", "annotation", "layout"]);

async function doLoad(target, reset = false, path = undefined, visualRevision = null) {
  closeWireSlice();
  if (liveKdbMode) return;
  selectedOpenWire="";
  clearTagPlacement();
  cancelJunctionDrag();
  cancelRouteDrag();
  cancelWireEndpoint();
  resetFullEditorPrompt();
  const seq = ++navSeq;
  const wasLarge = largeEditorOverview();
  try {
    const info = await api("meta"); if (seq !== navSeq) return;
    movingJunction = null;
    const next = target && info.modules.includes(target) ? target : info.top;
    if (path !== undefined) activeInstance = path;
    else if (!target || next !== mod) activeInstance = next === info.top ? [] : null;
    const projectChanged = topName !== info.top, changed = projectChanged || rev !== info.revision;
    const keepLeft = Boolean(s) && !projectChanged && next === mod && !reset && path === undefined && visualRevision === info.revision;
    if (projectChanged) { definitionTrail = []; wireMarksByModule.clear(); }
    if (reset || projectChanged || next !== mod) arrangedKeys.clear();
    if (projectChanged && path === undefined) activeInstance = next === info.top ? [] : null;
    if (changed && !keepLeft) {
      ++treeSeq; treeCache.clear();
      if (activeInstance?.length) {
        const query = new URLSearchParams();
        activeInstance.forEach(part => query.append("instance", part));
        const current = await api("hierarchy?" + query).catch(() => null);
        if (seq !== navSeq) return;
        if (!current || current.module !== next) activeInstance = null;
      }
    }
    topName = info.top; nativeKdb = info.kdb_direct; rev = info.revision; mod = next;
    $("title").textContent = mod;
    document.documentElement.dataset.projectName=topName;
    if(!editorParked())document.title=topName+" · Digital Canvas";
    const scope = activeInstance === null ? ("模块定义 · " + mod) : [topName, ...activeInstance].join(".");
    $("scopePath").textContent = scope; $("scopePath").title = scope; $("title").title = scope;
    renderBreadcrumbs();
    const editorScopeKey = JSON.stringify([mod, scope, activeInstance]);
    if (projectChanged || fullEditorScope !== editorScopeKey) fullEditorScope = null;
    if (!keepLeft) paintHierarchy();
    if ((shownView === "source" || shownView === "split") && !keepLeft) loadCode();
    try {
      const query = new URLSearchParams({ module: mod, focus });
      if (!focus && fullEditorScope === editorScopeKey) query.set("full", "1");
      const data = await api("view?" + query); if (seq !== navSeq) return;
      if (keepLeft && data.revision !== info.revision) return doLoad(target, reset, path);
      s = data; s.wire_routes = { ...s.wire_routes, ...s.wire_tracks };
      const marks = wireMarksByModule.get(mod);
      if (!focus && marks?.size) {
        const ids = new Set(s.wire_signals?.map(net => net.id));
        for (const id of marks.keys()) if (!ids.has(id)) marks.delete(id);
        if (!marks.size) wireMarksByModule.delete(mod);
      }
    } catch (e) {
      if (seq !== navSeq) return;
      if (keepLeft) throw e;
      s = null; hideWireTooltip(); canvas.replaceChildren(); $("counts").textContent = ""; $("empty").hidden = true;
      $("ports").replaceChildren(); $("signalNetRows").replaceChildren(); $("signalNetCount").textContent = "内部网络（0）";
      syncSignalVisibility(); $("types").replaceChildren(); $("types").disabled = true; $("openModule").disabled = true; $("addType").disabled = true;
      $("stdTypes").replaceChildren(); $("stdPreview").hidden = true; $("diagnostic").textContent = ""; inspector();
      const limit = e.editorScopeLimit;
      if (limit?.can_expand === true) {
        pendingFullEditorScope = editorScopeKey;
        $("fullScopeCopy").textContent = "本层有 " + limit.total.toLocaleString() + " 个单元。可先打开邻域，或手动载入整图（最多 " + limit.full_limit.toLocaleString() + " 个）。";
        $("fullScopePrompt").hidden = false;
        status("大模块：请选择打开邻域或整图。");
        return;
      }
      if (limit?.code === "editor_scope_limit") { status(e.message); return; }
      throw e;
    }
    if (reset || projectChanged) { selected = ""; selectedPort = ""; draft = null; selectedFigure = ""; selectedRoute = null; draftFigure = null; }
    if (!keepLeft) {
      const direct = s.child_module_types, previous = $("types").value;
      const definitions = [...direct, ...s.submodule_types.filter(t => t !== mod && !direct.includes(t))];
      const choice = direct.includes(previous) ? previous : (direct[0] ?? (definitions.includes(previous) ? previous : definitions[0]));
      opt($("types"), definitions, choice);
      setupStdChoices(); updateStdChoice(); updateOpenModule();
      $("types").disabled = !$("types").value;
      if (!$("types").value) $("types").append(new Option("暂无子模块", ""));
      $("stdTypes").disabled = !$("stdTypes").value;
      if (!$("stdTypes").value) $("stdTypes").append(new Option("暂无标准单元", ""));
      $("addType").disabled = s.verdi_snapshot || !$("types").value;
      $("addModule").disabled = s.verdi_snapshot;
      $("renameModuleDef").hidden = Boolean(s.verdi_snapshot);
      $("renameModuleDef").disabled = largeEditorOverview();
      $("newStd").disabled = s.verdi_snapshot;
      for (const button of $("gates").querySelectorAll("button")) button.disabled = s.verdi_snapshot;
    }
    paintScopeData(reset);
    if (largeEditorOverview()) status("大图轻量预览 · 只读 · 双击单元查看邻域。");
    else if (wasLarge) status(s.focus ? "已打开详细邻域。" : "已打开模块。");
  } catch (e) { status(e.message, true); }
}

function toggleSignalHiddenByName(name) {
  if (!s || busy || !name) return;
  const hidden = hiddenSignalsByModule.get(mod) ?? new Set(), show = hidden.has(name);
  if (show) hidden.delete(name); else hidden.add(name);
  if (hidden.size) hiddenSignalsByModule.set(mod, hidden); else hiddenSignalsByModule.delete(mod);
  if (!show && $("netQuery").value.trim() === name) { $("netQuery").value = ""; filter = ""; }
  selectedRoute = null; draft = null;
  syncSignalVisibility(); sketch(); inspector();
  status((show ? "已显示 " : "已隐藏 ") + name + " · 不改连接", false, { tone: "info", timeout: 2000 });
}

function renderPortAndNetLists() {
  if (!s) return;
  const sigQuery = ($("signalFilter")?.value || "").trim().toLowerCase();
  const hidden = hiddenSignalsByModule.get(mod);
  const showPorts = signalKindFilter !== "net";
  const showNets = signalKindFilter !== "port";
  const filteredPorts = showPorts ? s.ports.filter(p => !p.tag_unbound && (!sigQuery || p.name.toLowerCase().includes(sigQuery))) : [];
  $("ports").hidden = !showPorts;
  $("ports").replaceChildren(...filteredPorts.map(p => {
    const wrap = document.createElement("div"); wrap.className = "port-item";
    const d = btn("", () => {
      arrangedKeys.clear(); selected = ""; selectedFigure = ""; selectedRoute = null; selectedPort = p.name;
      signalVisibilitySelection = { module: mod, name: p.name };
      $("netQuery").value = filter === p.name.toLowerCase() ? "" : p.name;
      applyFilter(); inspector();
    });
    d.className = "port-row"; d.dataset.dir = p.direction; d.dataset.net = p.name.toLowerCase(); d.dataset.signalName = p.name; d.title = "高亮 " + p.name;
    const x = document.createElement("span"), bits = document.createElement("small");
    x.textContent = p.direction === "input" ? "IN" : p.direction === "output" ? "OUT" : "IO";
    bits.textContent = p.width + "b"; bits.dataset.signalWidth = bits.textContent;
    d.append(x, p.name, bits);
    const isHid = Boolean(hidden?.has(p.name));
    const eye = btn("", () => toggleSignalHiddenByName(p.name));
    eye.className = "icon-only eye-btn"; eye.dataset.hidden = String(isHid);
    iconButton(eye, isHid ? "eyeOff" : "eye", isHid ? "显示 " + p.name : "隐藏 " + p.name);
    wrap.append(d, eye);
    return wrap;
  }));
  $("signalNets").hidden = !showNets;
  const matchedNetCount = showNets ? renderSignalNets() : 0;
  if (sigQuery && matchedNetCount > 0) $("signalNets").open = true;
  const emptyEl = $("signalEmptyMatch");
  if (emptyEl) {
    const totalShown = filteredPorts.length + matchedNetCount;
    emptyEl.hidden = !(totalShown === 0 && (sigQuery || s.ports.length || s.nets.length));
    emptyEl.textContent = sigQuery
      ? `「${s.module || mod}」中无匹配 “${$("signalFilter").value.trim()}” 的信号`
      : signalKindFilter === "port" ? "本层暂无端口" : signalKindFilter === "net" ? "本层暂无内部网络" : "本层暂无信号";
  }
  syncSignalVisibility();
}
$("signalFilter").oninput = renderPortAndNetLists;
for (const b of document.querySelectorAll(".sig-tab[data-sig-kind]")) {
  b.onclick = () => {
    signalKindFilter = b.dataset.sigKind;
    for (const other of document.querySelectorAll(".sig-tab[data-sig-kind]")) {
      const on = other === b;
      other.classList.toggle("active", on);
      other.setAttribute("aria-pressed", String(on));
    }
    renderPortAndNetLists();
  };
}

function paintScopeData(reset, liveReport = null, savedCamera = null) {
  queueMicrotask(()=>portManager?.scopeChanged());
  $("counts").textContent = s.cells.length + (s.focus ? "/" + s.total_cells : "") + " 实例 · " + s.ports.filter(p=>!p.tag_unbound).length + " 端口" + (s.omitted_neighbors ? " · 已截断 " + s.omitted_neighbors : "");
  $("nets").replaceChildren(...s.nets.map(n => new Option(n.name + " (" + n.width + " bit)", n.name)));
  const scopeTag = $("signalScopeTag");
  if (scopeTag) {
    const scopeName = liveKdbMode ? (s.module || mod.split(".").at(-1)) : mod;
    scopeTag.textContent = scopeName;
    scopeTag.title = "当前显示模块：" + scopeName;
  }
  const badge = $("signalRailBadge");
  const totalSigs = s.ports.filter(p => !p.tag_unbound).length + s.nets.filter(n => !s.ports.some(p => p.name === n.name)).length;
  badge.textContent = totalSigs > 99 ? "99+" : String(totalSigs);
  badge.hidden = totalSigs === 0;
  const directions = { input: 0, output: 0, inout: 0 };
  for (const p of s.ports) if (!p.tag_unbound && Object.hasOwn(directions, p.direction)) directions[p.direction]++;
  $("portCount").textContent = [["input", "入"], ["output", "出"], ["inout", "双向"]].filter(([dir]) => directions[dir]).map(([dir, l]) => l + " " + directions[dir]).join(" · ");
  renderPortAndNetLists();

  $("diagnostic").replaceChildren();
  syncVerilogExportButton();
  for (const k of ["wire", "addPort", "addPortToolbar", "placeTag", "addNet"]) $(k).disabled = s.verdi_snapshot;
  if (s.verdi_snapshot && mode === "wire") setMode("pointer");
  if (liveReport?.hierarchy_only === true) {
    $("diagnostic").append(txtHtml("p", "当前层只读浏览：未生成连线图，因此没有可供核对的本层连线省略统计。"));
  } else if (liveReport) {
    const p = txtHtml("p", "Verdi KDB 实时 · 只读 · 仅绘制当前层确认的连接");
    const details = txtHtml("details", "");
    const omissions = Array.isArray(liveReport.omissions) ? liveReport.omissions : [];
    const count = omissions.reduce((n, item) => n + (Number(item.count) || 0), 0);
    details.append(txtHtml("summary", count ? "未绘制关系：" + count : "无报告的连接省略"));
    if (count) {
      const ul = document.createElement("ul");
      const reasons = {
        unsupported_port_metadata: "端口方向或位宽信息不完整", ambiguous_duplicate_pin: "存在同名引脚",
        no_npi_net: "NPI 未返回网络", slice_concat_constant_or_other: "位选、拼接、常量或非完整导线",
        outside_exact_scope: "连接不在当前实例直属范围", unmatched_range_or_width: "端口和网络位宽/范围不一致",
        inconsistent_net_bounds: "同一网络索引边界不一致", unresolved_bidirectional: "双向接点驱动关系不明确",
        drawing_fanout_bound: "扇出超过绘制上限", no_supported_driver: "未确定同层驱动"
      };
      for (const item of omissions) ul.append(txtHtml("li", (Object.hasOwn(reasons, item.reason) ? reasons[item.reason] : item.reason) + "：" + item.count));
      details.append(ul, txtHtml("p", "省略不等于电路断开，未推测位选或拼接连接。"));
    }
    $("diagnostic").append(p, details);
  } else if (s.verdi_snapshot) {
    const p = document.createElement("p"); p.className = "warn"; p.textContent = "Verdi RTL 快照 · 未绘制连接 " + s.snapshot_omissions + " 处；不用于还原 Verilog。";
    $("diagnostic").append(p, btn("查看导入报告", async () => { try { const x = await api("verdi-report"); download("verdi-report.json", JSON.stringify(x, null, 2), "application/json"); } catch (e) { status(e.message, true); } }));
  }
  s.unknown.slice(0, 15).forEach(n => { const x = document.createElement("div"); x.className = "warn"; x.textContent = "未解析引脚方向：" + n; $("diagnostic").append(x); });
  $("empty").hidden = Boolean(s.cells.length || s.ports.length || Object.keys(s.figures).length || figureTool);
  // A fresh SVG grid must be initialized, but not with the outgoing scope's
  // camera and not with a transient Fit before applying the saved camera.
  const deferCamera = reset && liveKdbMode && liveContext?.offline &&
    (savedCamera || (canvas.clientWidth > 0 && canvas.clientHeight > 0));
  displayScopeCellNames(s.cells);
  sketch({ deferCamera }); renderScopeCellPanel(liveReport); inspector();
  if (savedCamera) {
    stopCamera(); box = savedCamera.box.slice(); fitted = savedCamera.fitted; setView();
  } else if (reset) fit();
}

// Ops, Undo & Redo
async function ops(rows) {
  if (busy) return false;
  if (liveKdbMode) {
    // Only edit the presentation clone; /api/ops is never called from the KDB workspace.
    if (!canArrangeOffline() || !rows.length || !rows.every(r=>r.op==="annotation")) return false;
    const figures = {...(liveGeometry.figures ?? liveGeometryBase.figures)};
    for (const row of rows) {
      if (row.value == null) delete figures[row.id]; else figures[row.id] = {...row.value};
    }
    applyOfflineGeometry({...liveGeometry, figures}, "已更新本层标注 · 仅更改快照图稿");
    return true;
  }
  if (largeEditorOverview()) { status("大图预览只读。双击单元或输入网络名打开邻域后可编辑。"); return false; }
  busy = true;
  try {
    const result = await api("ops", { module: mod, ops: rows, revision: rev });
    await doLoad(mod, false, undefined, rows.every(r => visualOnlyOps.has(r.op)) ? result.revision : null);
    status(rows.length === 1 && rows[0].op === "route_wire" ?
      "已保存 · 只调整所选走线，电气连接不变 · rev " + rev : "已保存 · rev " + rev);
    return true;
  } catch (e) { await doLoad(mod); status(e.message, true); return false; }
  finally { busy = false; }
}
async function undoOrRedo(isRedo = false) {
  if (liveKdbMode || !s || busy || drag || document.querySelector("dialog[open]")) return;
  if (!isRedo && draft) { draft = null; wireStartGesture = null; refreshWireDraft(); refreshVisualStates(); status("已取消尚未接上的预览线"); return; }
  busy = true;
  try {
    const result = await api(isRedo ? "redo" : "undo", { revision: rev });
    const changed = isRedo ? result.redone : result.undone;
    if (!changed) { status(isRedo ? "没有可重做的编辑" : "没有可撤销的编辑"); return; }
    const target = mod, existingFocus = focus, current = await api("meta");
    arrangedKeys.clear(); selected = ""; selectedPort = ""; selectedFigure = ""; selectedRoute = null;
    treeCache.clear(); showCounts.clear();
    const same = current.modules.includes(target);
    let next = same ? target : result.top, restoredPath = same ? undefined : [];
    // Undoing a definition rename keeps the actual instance path alive.
    if (!same && activeInstance?.length) {
      const query=new URLSearchParams();
      activeInstance.forEach(n=>query.append("instance",n));
      const node=await api("hierarchy?"+query).catch(()=>null);
      if(node && current.modules.includes(node.module)){next=node.module;restoredPath=activeInstance;}
    }
    let focusWasRemoved = false;
    if (same && existingFocus) {
      try { await api("view?" + new URLSearchParams({ module: target, focus: existingFocus })); } catch { focusWasRemoved = true; }
    }
    if (!same || focusWasRemoved) { focus = ""; filter = ""; $("netQuery").value = ""; }
    await doLoad(next, false, restoredPath);
    status((isRedo ? "已重做 · rev " : "已撤销上一步 · rev ") + rev, false, { tone: "info", timeout: 1800 });
  } catch (e) { await doLoad(mod); status(e.message, true); }
  finally { busy = false; }
}
const undoCanvas = () => undoOrRedo(false);
const redoCanvas = () => undoOrRedo(true);
$("undoCanvas").onclick = undoCanvas;
$("redoCanvas").onclick = redoCanvas;

// Wiring Logic
function tapPoint(key, q, event) {
  const tap = drawableWireTaps.get(key); if (!tap) return null;
  let best = null;
  for (let i = 1; i < tap.full.length; i++) {
    const a = tap.full[i - 1], b = tap.full[i], h = a[1] === b[1];
    const cl = (v, k) => Math.min(Math.max(v, Math.min(a[k], b[k])), Math.max(a[k], b[k]));
    const anchor = h ? [cl(q.x, 0), a[1]] : [a[0], cl(q.y, 1)];
    const dist = Math.hypot(q.x - anchor[0], q.y - anchor[1]);
    if (!best || dist < best.dist) best = { anchor, dist, side: h ? (q.y < a[1] ? "top" : "bottom") : (q.x < a[0] ? "left" : "right") };
  }
  if (!best) return null;
  const scale=Math.hypot(canvas.getScreenCTM()?.a ?? 1,canvas.getScreenCTM()?.b ?? 0)||1;
  const xy=[q.x,q.y];
  if (event && ambiguousWireHit(wireHitKeys(event),key,xy,best.dist,0.75/scale)) {
    status("这里有不同网络的线重叠，请点该线不重叠的部分。",true);
    return null;
  }
  let route=junctionTargets.get(key), snapKey=key;
  const corner=wireCorner(tap.full,xy,4/scale);
  if (corner) best={...best,anchor:corner.point,attach:corner};
  if (route?.verified) {
    let closest=corner?.distance ?? Infinity;
    for (const p of sceneIndex?.dotsByOwner?.get(route.owner) ?? []) {
      const distance=Math.hypot(p[0]-xy[0],p[1]-xy[1]);
      if (distance>=closest || distance>4/scale) continue;
      const base=junctionTargets.get(key);
      const owner=spanning(base.path,p) || wireCorner(base.path,p) ? base : junctionTargets.get(base.supportKey);
      if (!owner?.verified) continue;
      const hinge=wireCorner(owner.path,p);
      const pos=hinge ?? (spanning(owner.path,p) ? junctionProjection(owner.path,p,false) : null);
      if (!pos || pos.distance>WIRE_EPS) continue;
      closest=distance; best={...best,anchor:p,attach:pos};
      snapKey=JSON.stringify(owner.edge);
    }
  }
  if(!best.attach && route?.verified)best.attach=junctionProjection(tap.full,best.anchor,false);
  const picked=drawableWireTaps.get(snapKey) ?? tap;
  return {...picked,...best,kind:"wire",source:true,target:false,key:snapKey};
}
// Join two draft halves at their free tips, preserving authored orthogonal bends.
function completeDraftPath(a,p) {
  let path=a.fixed?.length ? a.fixed : [a.anchor];
  path=appendWirePoint(path,p.fixed?.at(-1)??p.anchor,a.side);
  if(p.fixed?.length>1)for(const q of p.fixed.slice(0,-1).reverse())path=appendWirePoint(path,q);
  return path;
}
// Build a route for two validated visual endpoints; the caller owns electrical binding.
function finalDraftRoute(a,p,edge,reverse=false){
  if(!(a.fixed?.length>1 || p.fixed?.length>1) || !p.anchor)return null;
  let path=completeDraftPath(a,p);if(reverse)path=path.slice().reverse();
  if(path.length<2 || path.length>256)return null;
  const spec=simpleRouteSpec(path),record={path,relaxed:true};
  return {op:"route_wire",edge,bend:spec.tracks.length?{...spec,free:true}:null,
    wire_layout:savedLayout(sceneIndex,JSON.stringify(edge),{edge,record})};
}
// Route only the newly completed connection against the previous scene.
// Freeze unaffected auto geometry; the ordinary renderer can retry a blocked new edge.
function completedStubAutoRoute(edge,width) {
  if(!sceneIndex)return null;
  const key=JSON.stringify(edge), src=JSON.stringify(edge[0]);
  const routes=new Map(sceneIndex.routes);
  if(!routes.has(key)) {
    const peer=[...routes.values()].find(r=>r.whole && r.w===width && JSON.stringify(r.edge[0])===src);
    routes.set(key,{key,edge,w:width,owner:peer?.owner??key,path:[],taps:[],whole:true,index:routes.size});
  }
  const plan=fixedOccupancy({...sceneIndex,routes},key);
  const auto=singleAutoRoute(plan);
  const record=auto?.path.length>=2&&auto.path.length<=256?auto:null;
  return {op:"route_wire",edge,bend:null,wire_layout:savedLayout(sceneIndex,key,record?{edge,record}:null)};
}
let wireSlicePopover=null;
function closeWireSlice(){wireSlicePopover?.remove();wireSlicePopover=null;}
function askWireSlice(key,p,preserve){
  closeWireSlice();
  const width=Number(p.width), range=Array.isArray(p.range)?p.range:[width-1,0];
  const [left,right]=range.map(Number);
  if(!Number.isInteger(left)||!Number.isInteger(right)||Math.abs(left-right)+1!==width)return wireClick(key,p,preserve,true);
  const box=document.createElement("div");wireSlicePopover=box;
  box.setAttribute("role","dialog");box.setAttribute("aria-label","选择引脚位段");box.id="wireSlicePopover";
  box.style.cssText="position:fixed;z-index:9999;padding:10px;display:grid;gap:6px;border:1px solid #8292ab;border-radius:7px;background:var(--panel,#202634);color:var(--text,#fff);box-shadow:0 4px 24px #0005";
  const pt=p.anchor?new DOMPoint(...p.anchor).matrixTransform(canvas.getScreenCTM()):null;
  box.style.left=Math.max(4,Math.min(innerWidth-290,(pt?.x??200)+12))+"px";box.style.top=Math.max(4,Math.min(innerHeight-170,(pt?.y??100)+12))+"px";
  const label=document.createElement("strong");label.textContent=(p.cell?p.cell+".":"")+(p.pin||p.name)+" ["+left+":"+right+"]";
  const fields=document.createElement("div");fields.style.display="flex";fields.style.gap="6px";
  const number=(title,v)=>{const x=document.createElement("input");x.type="number";x.min=Math.min(left,right);x.max=Math.max(left,right);x.value=v;x.setAttribute("aria-label",title);x.style.width="68px";return x;};
  const hi=number("起始位",left),lo=number("结束位",right);
  const note=document.createElement("span");note.textContent="单 bit 可将两端填成同一位";
  const go=indices=>{closeWireSlice();return wireClick(key,{...p,indices},preserve,true);};
  const btn=(id,name,fn)=>{const v=document.createElement("button");v.id=id;v.type="button";v.textContent=name;v.onclick=fn;return v;};
  fields.append(hi,lo,btn("wireSliceApply","使用位段",()=>{if(!hi.checkValidity()||!lo.checkValidity()||hi.value===""||lo.value===""){note.textContent="请输入声明范围内的位号";return;}const indices=[+hi.value,+lo.value];if((left>right&&indices[0]<indices[1])||(left<right&&indices[0]>indices[1])){note.textContent="请按声明的方向选择位段";return;}go(indices);}));
  const full=btn("wireSliceFull","全宽（默认）",()=>go(null));const actions=document.createElement("div");actions.append(full,btn("wireSliceCancel","取消",closeWireSlice));box.append(label,fields,note,actions);
  box.addEventListener("keydown",e=>{if(e.key==="Escape"){e.stopPropagation();closeWireSlice();}else e.stopPropagation();});
  document.body.append(box);full.focus({preventScroll:true});
}

async function wireClick(key, p, preserveDraftBends=false, skipSlice=false) {
  if (!p || busy || mode !== "wire" || s.verdi_snapshot) return;
  if(!skipSlice && !p.marker && !p.stubId && ["cell","port"].includes(p.kind) && p.width>1 && ["input","output"].includes(p.direction))return askWireSlice(key,p,preserveDraftBends);
  if (p.kind==="wire") key=p.key;
  const name = p.net || (p.cell ? p.cell + "." + p.pin : "");
  if (p.kind === "wire" && (!p.net || p.net.includes("#"))) { status("该线的位选或拼接无法确定，请在检查器里连接。", true); return; }
  if (p.tag_unbound) { status("这个 TAG 未绑定。先选中 TAG，再点检查器里的“绑定线网”。"); return; }
  if (!p.source && !p.target) { status("这个引脚的方向未知，请用检查器。", true); return; }
  if (!draft) {
    draft = { ...p, key };
    status(name + (p.target ? "：点已有导线、输入端口或输出 pin。" : "：点要连接的输入 pin 或输出端口。"));
    refreshWireDraft(); return;
  }
  const original=draft;
  if (key === original.key) {
    if(original.stubId || p.stubId) {status("请选择另一个引脚或线网，不能把悬空端接回自己的起点。",true);return;}
    draft = null; refreshWireDraft(); return;
  }
  // Clicking a second endpoint onto an existing stub is just the reverse gesture.
  let a=original;
  if (p.stubId && !a.stubId) {a=p;p=original;key=original.key;}
  const removeStubs=[...new Set([a.stubId,p.stubId].filter(Boolean))].map(id=>({op:"open_wire",id,value:null}));
  const cleanStub=removeStubs.length>0&&!preserveDraftBends;
  if (a.marker || p.marker) {
    const marker = a.marker ? a : p, endpoint = a.marker ? p : a;
    if (endpoint.marker || !["port","cell"].includes(endpoint.kind)) { status("标签或常量请接到端口或元件引脚。", true); return; }
    const ep = JSON.parse(a.marker ? key : a.key);
    const opsList=[...removeStubs,{op:"bind_net_marker",marker:marker.name,endpoint:ep}];
    if(a.fixed?.length>1 || p.fixed?.length>1){
      const mark=JSON.parse(a.marker ? a.key : key);
      const driving=endpoint.kind==="port" ? ["input","inout"].includes(endpoint.direction) : endpoint.direction==="output";
      const edge=driving?[ep,mark]:[mark,ep];
      if(cleanStub) {
        const auto=completedStubAutoRoute(edge,marker.width??1);
        if(auto)opsList.push(auto);
      } else {
        let path=completeDraftPath(a,p);
        if(!!a.marker===driving)path=path.slice().reverse();
        const spec=path.length>=2 && path.length<=256 && simpleRouteSpec(path);
        if(spec?.tracks?.length)opsList.push({op:"route_wire",edge,bend:{...spec,free:true}});
      }
    }
    if (await ops(opsList)) {
      draft=null; wireStartGesture=null; refreshWireDraft(); status("已连接 " + marker.marker_label);
    }
    return;
  }
  let source, target, targetKey;
  if (a.source && p.target) { source = a; target = p; targetKey = key; }
  else if (p.source && a.target) { source = p; target = a; targetKey = a.key; }
  else { status("请配对驱动端与接收端；不能并接两个输出。", true); return; }
  if(source.indices||target.indices){
    if(source.stubId||target.stubId||![source.kind,target.kind].every(k=>["cell","port"].includes(k))){
      status("位选连线请直接选择两个普通引脚",true);return;
    }
    const ref=x=>({kind:x.kind==="cell"?"pin":"port",cell:x.cell,pin:x.kind==="cell"?x.pin:x.name,indices:x.indices??null});
    if(await ops([{op:"connect_slice",source:ref(source),target:ref(target)}])){
      draft=null;wireStartGesture=null;refreshWireDraft();status("已连接所选位段");
    }
    return;
  }
  if (source.kind === "wire" && source.targetKey === targetKey) {
    if (removeStubs.length && !await ops(removeStubs)) return;
    draft = null; wireStartGesture=null; refreshWireDraft();
    if(removeStubs.length)status("已接回原线网，悬空端已收起。");
    return;
  }
  if (source.width && target.width && source.width !== target.width) { status("位宽不同；请用检查器选择位选或拼接。", true); return; }
  if (source.net && target.net && source.net !== target.net) { status("这个 pin 已接到其他网络；请先断开。", true); return; }
  if (!source.net && target.net && target.kind !== "port") { status("这个输入已接到网络；请先断开。", true); return; }
  let n = source.net || target.net; const rows = [];
  if (!n) {
    let i = s.nets.length + 1;
    while (s.nets.some(x => x.name === "net_" + i)) i++;
    n = "net_" + i; rows.push({ op: "net", name: n, width: source.width || target.width || 1 });
  }
  if (source.kind === "cell" && !source.net) rows.push({ op: "connect", cell: source.cell, pin: source.pin, net: n, undriven: true });
  if (target.kind === "cell" && !target.net) rows.push({ op: "connect", cell: target.cell, pin: target.pin, net: n });
  if (source.attach && target.kind==="cell" && !target.net) {
    const to=junctionTargets.get(source.key);
    if (!to?.verified || to.edge[0][0]==="k") {
      status("这个拐角不是完整的单一驱动信号，请直接选择引脚。",true); return;
    }
    const visual=manualJunction({...to,end:target.anchor,normal:ROUTE_NORMALS[target.side]},to,source.anchor,source.attach);
    if (!visual) {status("这个拐角无法画出独立的分支，请选该线的另一段。",true);return;}
    let chosen=visual.body;
    if(!cleanStub && (a.fixed?.length>1 || p.fixed?.length>1)){
      let custom=completeDraftPath(a,p);
      if(a!==source)custom=custom.slice().reverse();
      // Leave the trunk in the chosen departure direction, then honor all clicks.
      if(custom.length>=2){
        const anchor=source.anchor,lead=visual.body[1];
        const dep=lead.map((v,i)=>anchor[i]+Math.sign(v-anchor[i])*Math.min(6,Math.abs(v-anchor[i])));
        let path=[anchor,dep];
        for(const v of custom.slice(1))path=appendWirePoint(path,v);
        if(path.length<=256 && replayRoute({trunk:to.edge,path,relaxed:true},to.path,anchor,target.anchor,[0,0],ROUTE_NORMALS[target.side],[]))chosen=path;
      }
    }
    const edge=[to.edge[0],JSON.parse(targetKey)], record={trunk:to.edge,path:chosen,taps:[0],relaxed:true};
    rows.push({op:"route_wire",edge,junction:{trunk:to.edge,anchor:visual.junction},
      wire_layout:savedLayout(sceneIndex,JSON.stringify(edge),{edge,record})});
  }
  rows.unshift(...removeStubs);
  if((a.fixed?.length>1 || p.fixed?.length>1) && source.kind!=="wire"){
    const sk=source===a?a.key:key;
    const edge=[JSON.parse(sk),JSON.parse(targetKey)];
    const authored=cleanStub?completedStubAutoRoute(edge,source.width??target.width??1):finalDraftRoute(a,p,edge,a!==source);
    if(authored)rows.push(authored);
  }
  wireStartGesture=null;
  if(rows.length && !(await ops(rows))){draft=original;refreshWireDraft();return;}
  draft=null; refreshWireDraft();
  if(rows.length) status("已连接 " + n, false, { tone: "success", timeout: 2000 });
}

function setMode(m) {
  closeWireSlice();
  selectedOpenWire="";
  clearTagPlacement();
  cancelJunctionDrag();
  cancelRouteDrag();
  cancelWireEndpoint();
  const hadFigure = Boolean(figureTool);
  if (m !== "pointer") arrangedKeys.clear();
  mode = m; draft = null; movingJunction = null; figureTool = ""; canvas.dataset.figureTool = ""; $("figureTool").value = ""; $("figureTools").dataset.active = "false";
  if (s) $("empty").hidden = Boolean(s.cells.length || s.ports.length || Object.keys(s.figures).length);
  for (const [id, key] of [["pointer", "pointer"], ["panTool", "pan"], ["wire", "wire"]]) {
    const el = $(id); if (!el) continue;
    el.classList.toggle("active", key === m);
    el.setAttribute("aria-pressed", String(key === m));
  }
  updatePanCursor();
  if (hadFigure && m === "pointer") status("已切回选择模式");
  refreshWireDraft();
  refreshVisualStates();
}
$("pointer").onclick = () => setMode("pointer");
$("panTool").onclick = () => setMode("pan");
$("wire").onclick = () => setMode("wire");
$("fit").onclick = () => fit(true);

// Component Placement (Click OR Drag-and-Drop from Library!)
// Convert visible viewport centre to drawing/world space; never fit after a placement.
function editorViewportPlacement(width=0, height=0) {
  const {x,y} = center();
  return [x-width/2,y-height/2].map(locate);
}
async function newCell(type, dropXY = null) {
  if (!s || !type || liveKdbMode || s.verdi_snapshot) return;
  arrangedKeys.clear(); selectedPort = "";
  const base = type.replace(/^DCV_/, "").replace(/[^a-z0-9_]/gi, "_").toLowerCase();
  let i = 1; while (s.cells.some(c => c.name === "u_" + base + i)) i++;
  selected = "u_" + base + i;
  selectedFigure = ""; selectedRoute = null; draft = null;
  const point = dropXY ? {x:locate(dropXY[0]), y:locate(dropXY[1])} : {center:editorViewportPlacement()};
  const saved = await ops([{ op: "cell", name: selected, type, ...point }]);
  if (saved) {
    if (compact.matches) resetPanels();

    showToast(`已放置 ${selected} (${type.replace(/^DCV_/, "")})`, { tone: "success", timeout: 1800 });
  }
  return saved;
}

// Build Gate Buttons with Drag-to-Canvas support
const gateCategory = g => g.startsWith("DFF") ? "seq" : g === "NOT" || g === "BUF" ? "unary" : g === "MUX" ? "mux" : "comb";
function renderGateButtons(query = "") {
  const q = query.trim().toLowerCase();
  $("gates").replaceChildren();
  for (const g of GATES) {
    if (q && !g.toLowerCase().includes(q)) continue;
    const button = btn(g, () => newCell("DCV_" + g));
    button.dataset.gateCat = gateCategory(g);
    button.draggable = true;
    button.prepend(gateIcon(g, previewStroke));
    button.title = `点击或拖入画布放置 ${g}`;
    button.addEventListener("dragstart", e => {
      e.dataTransfer.setData("text/x-dc-cell-type", "DCV_" + g);
      e.dataTransfer.effectAllowed = "copy";
    });
    if (s?.verdi_snapshot) button.disabled = true;
    $("gates").append(button);
  }
}
renderGateButtons();

// Drag-and-drop ghost onto Viewport
const viewportEl = $("viewport"), dropGhost = $("dropGhost");
viewportEl.addEventListener("dragover", e => {
  if (liveKdbMode || s?.verdi_snapshot) return;
  if (!e.dataTransfer.types.includes("text/x-dc-cell-type")) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "copy";
  const r = viewportEl.getBoundingClientRect();
  const px = e.clientX - r.left, py = e.clientY - r.top;
  dropGhost.hidden = false;
  dropGhost.style.left = (px - 60) + "px";
  dropGhost.style.top = (py - 32) + "px";
  dropGhost.style.width = "120px";
  dropGhost.style.height = "64px";
  dropGhost.textContent = "松手放置元件";
});
viewportEl.addEventListener("dragleave", e => {
  if (!viewportEl.contains(e.relatedTarget)) dropGhost.hidden = true;
});
viewportEl.addEventListener("drop", e => {
  dropGhost.hidden = true;
  const cellType = e.dataTransfer.getData("text/x-dc-cell-type");
  if (!cellType || liveKdbMode || s?.verdi_snapshot) return;
  e.preventDefault();
  const p = pt(e);
  newCell(cellType, [p.x - 85, p.y - 44]);
});

$("libraryFilter").oninput = () => {
  const q = $("libraryFilter").value;
  renderGateButtons(q);
  if (s) setupStdChoices(q);
};
$("addType").onclick = () => newCell($("types").value);
function updateOpenModule() {
  const b = $("openModule"), direct = s?.child_module_types ?? [];
  b.disabled = !direct.includes($("types").value);
}
$("types").onchange = updateOpenModule;
$("openModule").onclick = () => { const type = $("types").value; if (s?.child_module_types.includes(type)) navigate(type, null); };
$("placeStd").onclick = () => newCell($("stdTypes").value);
$("stdTypes").onchange = updateStdChoice;

function setupStdChoices(query = "") {
  const select = $("stdTypes"), previous = select.value, q = query.trim().toLowerCase();
  const keep = t => !q || t.toLowerCase().includes(q);
  const catalog = [
    ["通用库 · 多路选择", s.generic_cell_types.filter(t => t.startsWith("DCV_MUX") && keep(t)).sort((a, b) => (Number(a.slice(7)) || 2) - (Number(b.slice(7)) || 2))],
    ["通用库 · 组合逻辑", s.generic_cell_types.filter(t => !/^DCV_(MUX|DFF)/.test(t) && keep(t))],
    ["通用库 · 时序逻辑", s.generic_cell_types.filter(t => t.startsWith("DCV_DFF") && keep(t))]
  ];
  const processGroups = new Map();
  for (const t of s.standard_cell_types) {
    if (!keep(t)) continue;
    const group = s.cell_groups[t] ?? (s.standard_cell_origins[t] === "自建" ? "自建" : "Liberty");
    if (!processGroups.has(group)) processGroups.set(group, []);
    processGroups.get(group).push(t);
  }
  catalog.push(...processGroups);
  select.replaceChildren(...catalog.filter(([, values]) => values.length).map(([title, values]) => {
    const group = document.createElement("optgroup"); group.label = title;
    group.append(...values.map(t => new Option(t.startsWith("DCV_") ? t.slice(4) : t, t)));
    return group;
  }));
  if ([...select.options].some(o => o.value === previous)) select.value = previous;
  else if (select.options.length) select.value = select.options[0].value;
  updateStdChoice();
}

const symbolEditor = createSymbolEditor({
  getScene: () => s, themePaint, getStrokeWidths: () => strokeWidths, defaultStrokes: DEFAULT_STROKES,
  ops, opt, btn, field, txtHtml, status
});

function updateStdChoice() {
  const type = $("stdTypes").value;
  const generic = s.generic_cell_types.includes(type);
  $("viewStdCode").disabled = !type;
  $("deleteStd").disabled = s.verdi_snapshot || s.standard_cell_origins[type] !== "自建";
  $("renameCellGroup").disabled = !s.cell_groups[type] || s.verdi_snapshot;
  $("openModelLibrary").disabled = s.verdi_snapshot;
  $("stdOrigin").textContent = generic ? "通用 · 内置" : (s.standard_cell_origins[type] ?? "可导入 Liberty");
  const preview = $("stdPreview"), kind = generic ? type.slice(4) : s.symbols[type]?.kind;
  preview.replaceChildren(); preview.hidden = !type;
  if (type) {
    if (kind && kind !== "custom") preview.append(gateIcon(kind, previewStroke, generic ? "gate" : "standard"));
    if (kind === "custom") {
      const fig = sv("svg", { viewBox: "-4 -5 108 110", class: "custom-mini", "aria-hidden": "true" });
      const def = s.symbols[type];
      symbolEditor.renderSymbolPreview(fig, def.paths, def.placement === "exact" ? Object.fromEntries(Object.entries(def.anchors).filter(([, v]) => typeof v === "object")) : {});
      preview.append(fig);
    }
    const caption = document.createElement("span");
    caption.textContent = generic ? (DFF_VARIANTS[kind]?.description ?? "功能模型，无工艺时序") : kind ? "已绑定符号" : "未绑定符号";
    preview.append(caption);
  }
  $("placeStd").disabled = !type || s.verdi_snapshot;
  $("symbolLibrary").disabled = !type || !s.symbol_types[type];
}

$("deleteStd").onclick = async () => {
  const type = $("stdTypes").value; if (s.verdi_snapshot || s.standard_cell_origins[type] !== "自建") return;
  if (await uiConfirm(`删除自建标准单元 ${type}？内置和外部库不受影响。`, { title: "删除自建单元", okText: "删除", danger: true }))
    await ops([{ op: "remove_standard_cell", type }]);
};
$("layout").onclick = async () => {
  if (!s || busy) return;
  const count = Object.keys(s.wire_routes).length + Object.keys(s.wire_junctions ?? {}).length, reset = autoReroute && Boolean(count);
  if (reset && !(await uiConfirm(`重新自动走线？当前模块的 ${count} 条手动走线会恢复自动，电气连接不变。`, { title: "自动布局", okText: "确认重排" }))) return;
  if (await ops([{ op: "layout", reset_routes: reset }])) {
    if (mode !== "pointer" || figureTool) setMode("pointer");
    fit(true);
    status(reset ? "已布局并重新自动走线 · rev " + rev : count ? "已布局 · 手动走线保留 · rev " + rev : "已布局 · rev " + rev, false, { tone: "success", actionLabel: "撤销", onAction: undoCanvas });
  }
};
import {mountShellUI} from "/ui/editable-shell.js?v=0.5.0-canvas1";
mountShellUI({ops, context:()=>({mod,rev,editable:!!s&&!busy&&!liveKdbMode&&!s.verdi_snapshot&&!largeEditorOverview(),center:editorViewportPlacement()}),notify:(t)=>status(t,true)});
$("addModule").onclick = async () => {
  const name = await uiPrompt("输入新建子模块的 Verilog 标识符名称：", "", { title: "新建子模块", placeholder: "例如 alu_core" });
  if (name?.trim() && await ops([{ op: "module", name: name.trim() }])) doLoad(name.trim(), true);
};
$("renameModuleDef").onclick = async () => {
  if (!s || busy || s.verdi_snapshot || liveKdbMode || largeEditorOverview()) return;
  const old=mod, expected=rev;
  const value=(await uiPrompt("引用此定义的所有实例都会更新，实例名不变。关联的源码保留原文，导出的 Verilog 使用新模块名。",old,
    {title:"重命名模块定义",placeholder:"例如 filter_stage",okText:"重命名"}))?.trim();
  if (!value || value===old || busy) return;
  if (mod!==old || expected!==rev) {status("当前层已改变，请重新选择后再改名。",true);return;}
  busy=true;
  try {
    await api("ops",{module:old,ops:[{op:"rename_module",name:value}],revision:expected});
    for (const map of [hiddenSignalsByModule,wireMarksByModule]) if (map.has(old)) {
      map.set(value,map.get(old));map.delete(old);
    }
    if (topName===old) topName=value;
    if (sourceOverride===old) sourceOverride=value;
    definitionTrail=definitionTrail.map(n=>n===old?value:n);
    canvasClipboard=null;
    await doLoad(value,false,activeInstance);
    status("模块定义已改名为 "+value+" · 实例名不变",false,{tone:"success",actionLabel:"撤销",onAction:undoCanvas});
  } catch(e) {await doLoad(mod);status(e.message,true);}
  finally {busy=false;}
};
$("renameCellGroup").onclick = async () => {
  const old = s?.cell_groups[$("stdTypes").value]; if (!old) return;
  const name = (await uiPrompt("输入新的标准单元库组名称：", old, { title: "重命名库组" }))?.trim();
  if (name && name !== old) await ops([{ op: "rename_cell_group", old, new: name }]);
};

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
  return true;
}
function tagWireAt(e) {
  const keys=wireHitKeys(e);
  const r=renderedEdges.get(keys[0]);
  if (!r?.netMeta?.id || !r.netMeta.whole || r.blocked) return null;
  if (keys.some(k=>{
    const other=renderedEdges.get(k);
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
  if (!s||liveKdbMode||s.verdi_snapshot||editorParked()||shownView==="source"||largeEditorOverview()||busy||drag) return;
  if (pinfo && (!pinfo.tag_unbound || !pinfo.xy)) return;
  setMode("pointer");
  tagPlacement={module:mod,revision:rev,xy:pinfo?.xy?.slice()??null,marker:pinfo?.name??null,view:null};
  canvas.dataset.tagPlacement=pinfo?"wire":"position";
  $("placeTag").classList.add("active");
  $("placeTag").setAttribute("aria-pressed","true");
  canvas.focus({preventScroll:true});
  if (pinfo) drawTagPlacement(tagPlacement.xy);
  status(pinfo ? "TAG：点要绑定的完整线网，按 Esc 取消。" :
    "TAG：单击放置后选线绑定，或双击空白先放置，按 Esc 取消。");
}
$("placeTag").onclick=()=>{
  if (clearTagPlacement()) {status("已取消放置 TAG");return;}
  startTagPlacement();
};
canvas.addEventListener("dc-annotation-mode",clearTagPlacement);
new MutationObserver(()=>{if(editorParked()) clearTagPlacement();}).observe(document.body,{attributes:true,attributeFilter:["data-workspace"]});
canvas.addEventListener("pointermove",e=>{
  if (!tagPlacement||busy||spacePan) return;
  const p=pt(e);
  drawTagPlacement(tagPlacement.xy??[locate(p.x),locate(p.y)],tagPlacement.xy?tagWireAt(e):null);
},true);
canvas.addEventListener("pointerleave",()=>{
  if (!tagPlacement) return;
  if (tagPlacement.xy) drawTagPlacement(tagPlacement.xy);
  else {tagPlacement.view?.remove();tagPlacement.view=null;}
});
canvas.addEventListener("pointerdown",e=>{
  if (!tagPlacement || e.button!==0 || spacePan) return;
  e.preventDefault(); e.stopImmediatePropagation();
},true);
canvas.addEventListener("click",async e=>{
  const session=tagPlacement;
  if (!session || e.button!==0 || spacePan) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (busy || session.module!==mod || session.revision!==rev || editorParked()) {clearTagPlacement();return;}
  const blank=e.target===canvas || e.target.hasAttribute("data-blank");
  if (!session.xy) {
    const p=pt(e);
    session.xy=[locate(p.x),locate(p.y)];
    canvas.dataset.tagPlacement="wire";
    drawTagPlacement(session.xy);
    status("TAG：点一根完整线网绑定，或双击空白先放置。");
    return;
  }
  const savePending=!session.marker && blank && e.detail===2;
  const r=savePending?null:tagWireAt(e);
  if (!savePending && !r) {status("请点一根明确的完整线网。常量、位选或不同网络的重叠处不绑定。",true);return;}
  const old=new Set(s.ports.filter(p=>p.marker).map(p=>p.name));
  const q=savePending ? pt(e) : null;
  const write=savePending ? {op:"add_net_marker",kind:"tag",xy:[locate(q.x),locate(q.y)],unbound:true} :
    session.marker ? {op:"bind_net_tag_wire",marker:session.marker,edge:[r.a,r.b],label:r.netMeta.name} :
    {op:"add_net_marker",kind:"tag",edge:[r.a,r.b],label:r.netMeta.name,xy:session.xy};
  clearTagPlacement();
  if (await ops([write])) {
    const tag=s.ports.find(p=>p.marker&&(session.marker ? p.name===session.marker : !old.has(p.name)));
    if(tag) {
      arrangedKeys.clear();selected=selectedFigure="";selectedRoute=null;selectedPort=tag.name;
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

// Port & Net Creation Dialogs
// A batch is one revision. Build port definitions before TAGs, but keep visual positions
// in input order: a TAG may refer to a port declared farther down the same dialog.
const portRows=$("createPortRows"), portTemplate=portRows.firstElementChild.cloneNode(true), maxPortRows=64;
const portField=(row,key)=>row.querySelector('[data-port-field="'+key+'"]');
const isNetMarker=kind=>["tag","const0","const1"].includes(kind);
function syncPortRows() {
  Array.from(portRows.children).forEach((row,i)=>{
    row.querySelector("legend").textContent="第 "+(i+1)+" 行";
    for (const [field,id] of [["name","Name"],["kind","Direction"],["width","Width"]]) {
      portField(row,field).id="createPort"+id+(i?"_"+(i+1):"");
    }
    const remove=row.querySelector("[data-port-remove]");remove.disabled=portRows.children.length===1;
    remove.setAttribute("aria-label","移除第 "+(i+1)+" 行");
  });
  $("addPortRow").disabled=portRows.children.length>=maxPortRows;
}
function syncPortKind(row) {
  const kind=portField(row,"kind").value, field=portField(row,"name"), constant=kind==="const0"||kind==="const1";
  field.disabled=constant;field.required=!constant;
  field.placeholder=kind==="tag"?"网络名，例如 enable":constant?"无需命名":"例如 data_i";
}
function clearPortErrors() {
  $("createPortError").textContent="";
  portRows.querySelectorAll("[aria-invalid]").forEach(el=>el.removeAttribute("aria-invalid"));
}
function focusPortRow(row) { const n=portField(row,"name");(n.disabled?portField(row,"kind"):n).focus(); }
portRows.addEventListener("change",e=>{if (e.target.dataset.portField==="kind") syncPortKind(e.target.closest(".port-entry"));clearPortErrors();});
portRows.addEventListener("input",clearPortErrors);
portRows.addEventListener("click",e=>{
  const remove=e.target.closest("[data-port-remove]");if(!remove||portRows.children.length===1)return;
  const row=remove.closest(".port-entry"),next=row.nextElementSibling||row.previousElementSibling;
  row.remove();syncPortRows();clearPortErrors();focusPortRow(next);
});
$("addPortRow").onclick=()=>{
  if(portRows.children.length>=maxPortRows)return;
  const row=portTemplate.cloneNode(true);portRows.append(row);syncPortRows();clearPortErrors();focusPortRow(row);
};
function openPortDialog() {
  if (!s || s.verdi_snapshot || busy || liveKdbMode) return;
  portRows.replaceChildren(portTemplate.cloneNode(true));syncPortRows();clearPortErrors();$("createPortScope").textContent=mod;
  $("createPortDialog").showModal();focusPortRow(portRows.firstElementChild);
}
$("addPort").onclick = $("addPortToolbar").onclick = openPortDialog;
$("cancelCreatePort").onclick = () => $("createPortDialog").close();
$("createPortForm").onsubmit = async e=>{
  e.preventDefault();if(!s||s.verdi_snapshot||busy)return;
  clearPortErrors();
  const form=e.currentTarget, rows=Array.from(portRows.children), widths=new Map(s.nets.map(n=>[n.name,n.width]));
  for (const p of s.ports) if(!p.marker) widths.set(p.name,p.width);
  const specs=[],defs=[],marks=[];
  const fail=(row,i,key,message)=>{
    const field=portField(row,key);field.setAttribute("aria-invalid","true");field.focus();
    $("createPortError").textContent="第 "+(i+1)+" 行："+message;
  };
  for(const [i,row] of rows.entries()){
    const kind=portField(row,"kind").value,n=portField(row,"name").value.trim(),w=portField(row,"width").valueAsNumber;
    if(!["const0","const1"].includes(kind)&&!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(n))return fail(row,i,"name","请输入合法的 Verilog 标识符。");
    if(!Number.isInteger(w)||w<1||w>4096)return fail(row,i,"width","位宽应为 1–4096 之间的整数。");
    if(!isNetMarker(kind)){
      if(widths.has(n))return fail(row,i,"name","已有同名端口或网络，或与本批其他端口重名。");
      widths.set(n,w);
    }
    specs.push({row,i,kind,n,w});
  }
  const [x,y]=editorViewportPlacement(),step=snapGrid?Math.ceil(48/gridStep)*gridStep:48;
  const firstY=clamp(y-Math.floor(rows.length/2)*step,-99999,999999-(rows.length-1)*step);
  for(const {row,i,kind,n,w} of specs){
    const xy=[x,firstY+i*step];
    if(isNetMarker(kind)){
      if(kind==="tag"){
        if(widths.has(n)&&widths.get(n)!==w)return fail(row,i,"width","TAG 位宽与同名网络不一致。");
        widths.set(n,w);
      }
      marks.push({op:"add_net_marker",kind,label:n,width:w,xy});
    }else defs.push({op:"port",name:n,width:w,direction:kind},{op:"move_port",port:n,x,y:xy[1]});
  }
  const oldMarks=new Set(s.ports.filter(p=>p.marker).map(p=>p.name)),submit=form.querySelector('[type="submit"]');
  submit.disabled=true;portRows.inert=true;$("addPortRow").disabled=true;
  try{
    if(!await ops([...defs,...marks])){$("createPortError").textContent=$("status").textContent;return;}
    const last=specs[specs.length-1],newMarks=s.ports.filter(p=>p.marker&&!oldMarks.has(p.name));
    selectedPort=isNetMarker(last.kind)?(newMarks[newMarks.length-1]?.name||""):last.n;
    arrangedKeys.clear();selected=selectedFigure="";selectedRoute=null;
    inspector();refreshVisualStates();$("createPortDialog").close();
    showToast(specs.length===1?"已添加 "+(last.n||portField(last.row,"kind").selectedOptions[0].textContent):"已添加 "+specs.length+" 个端口 / 标记，可一次撤销。",{tone:"success"});
  }finally{submit.disabled=false;portRows.inert=false;syncPortRows();}
};

let preferredSignalNet = "";
function renderSignalNets() {
  const sigQuery = ($("signalFilter")?.value || "").trim().toLowerCase();
  const ports = new Set(s.ports.map(p => p.name));
  const hidden = hiddenSignalsByModule.get(mod);
  const nets = s.nets.filter(n => !ports.has(n.name) && (!sigQuery || n.name.toLowerCase().includes(sigQuery)));
  const preferred = nets.find(n => n.name === preferredSignalNet);
  const visible = (preferred ? [preferred, ...nets.filter(n => n !== preferred)] : nets).slice(0, 140);
  $("signalNetCount").textContent = "内部网络（" + nets.length + "）";
  const rows = visible.map(net => {
    const {name, width} = net;
    const wrap = document.createElement("div"); wrap.className = "port-item";
    const b = btn("", () => {
      arrangedKeys.clear(); selected = ""; selectedPort = ""; selectedFigure = ""; selectedRoute = null;
      signalVisibilitySelection = { module: mod, name };
      $("netQuery").value = filter === name.toLowerCase() ? "" : name;
      applyFilter(); inspector(net);
      status(name + " · " + width + " bit。");
    });
    b.dataset.signalNet = name; b.dataset.signalName = name; b.className = "port-row"; b.title = name;
    const marker = document.createElement("span"), size = document.createElement("small");
    marker.textContent = "NET"; size.textContent = width + "b"; size.dataset.signalWidth = size.textContent;
    b.append(marker, name, size);
    const isHid = Boolean(hidden?.has(name));
    const eye = btn("", () => toggleSignalHiddenByName(name));
    eye.className = "icon-only eye-btn"; eye.dataset.hidden = String(isHid);
    iconButton(eye, isHid ? "eyeOff" : "eye", isHid ? "显示 " + name : "隐藏 " + name);
    wrap.append(b, eye);
    return wrap;
  });
  if (nets.length > visible.length) rows.push(txtHtml("small", "仅显示前 140 条；请用上方搜索框筛选。"));
  $("signalNetRows").replaceChildren(...rows);
  return nets.length;
}
$("addNet").onclick = () => {
  if (!s || s.verdi_snapshot || busy) return;
  $("createNetForm").reset(); $("createNetScope").textContent = mod; $("createNetError").textContent = "";
  $("createNetDialog").showModal(); $("createNetName").focus();
};
$("cancelCreateNet").onclick = () => $("createNetDialog").close();
$("createNetForm").onsubmit = async e => {
  e.preventDefault(); if (!s || busy || s.verdi_snapshot) return;
  const name = $("createNetName").value.trim(), width = $("createNetWidth").valueAsNumber, error = $("createNetError");
  if (!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(name)) { error.textContent = "请输入合法的 Verilog 网络名。"; return; }
  if (s.ports.some(p => p.name === name) || s.nets.some(n => n.name === name)) { error.textContent = "已有同名端口或网络。"; return; }
  if (!Number.isInteger(width) || width < 1 || width > 4096) { error.textContent = "位宽应为 1–4096。"; return; }
  const submit = e.currentTarget.querySelector('[type="submit"]'); submit.disabled = true;
  try {
    const previous = preferredSignalNet; preferredSignalNet = name;
    if (!await ops([{ op: "net", name, width }])) { preferredSignalNet = previous; error.textContent = $("status").textContent; return; }
    if (s?.focus && !s.nets.some(n => n.name === name)) { s.nets.push({ name, width }); $("nets").append(new Option(name + " (" + width + " bit)", name)); }
    $("createNetDialog").close(); $("signalNets").open = true; renderPortAndNetLists();
    status("已添加网络 " + name + " · " + width + " bit", false, { tone: "success" });
  } finally { submit.disabled = false; }
};

// Signal Visibility & Fast Filter
function hiddenSignalMatches(hidden, expression) {
  if (!expression) return false;
  if (hidden.has(expression)) return true;
  const terms = expression.startsWith("{") && expression.endsWith("}") ? expression.slice(1, -1).split(",") : [expression];
  return terms.some(part => { const n = part.trim(); return hidden.has(n) || hidden.has(n.replace(/\[-?\d+(?::-?\d+)?\]$/, "")); });
}
function syncSignalVisibility() {
  const hidden = hiddenSignalsByModule.get(mod), count = hidden?.size ?? 0;
  const selectedName = signalVisibilitySelection?.module === mod ? signalVisibilitySelection.name : null;
  const selectedExists = !!selectedName && !!s && (s.ports.some(p => p.name === selectedName) || s.nets.some(n => n.name === selectedName));
  $("toggleSignalVisibility").disabled = !selectedExists;
  const selHidden = Boolean(hidden?.has(selectedName));
  iconButton($("toggleSignalVisibility"), selHidden ? "eye" : "eyeOff", selHidden ? "显示所选信号" : "隐藏所选信号");
  $("restoreSignalVisibility").disabled = !count;
  const hint = $("signalVisibilityInfo");
  hint.hidden = !count;
  hint.textContent = count ? `已隐藏 ${count} 个信号 · 仅影响当前模块显示` : "";
  for (const row of document.querySelectorAll("[data-signal-name]")) {
    const name = row.dataset.signalName, hide = !!hidden?.has(name);
    row.dataset.signalHidden = String(hide);
    row.setAttribute("aria-pressed", String(Boolean(name === selectedName || filter && filter === name.toLowerCase() && !hide)));
    const eye = row.parentElement?.querySelector(".eye-btn");
    if (eye) { eye.dataset.hidden = String(hide); iconButton(eye, hide ? "eyeOff" : "eye", hide ? "显示 " + name : "隐藏 " + name); }
  }
}
$("toggleSignalVisibility").onclick = () => {
  if (signalVisibilitySelection?.module === mod) toggleSignalHiddenByName(signalVisibilitySelection.name);
};
$("restoreSignalVisibility").onclick = () => {
  if (!s || busy || !hiddenSignalsByModule.delete(mod)) return;
  renderPortAndNetLists(); sketch(); status("已恢复当前模块的信号显示", false, { tone: "info" });
};
function applyFilter() {
  filter = $("netQuery").value.trim().toLowerCase();
  syncSignalVisibility();
  refreshVisualStates();
}
$("netQuery").oninput = applyFilter;
$("focus").onclick = () => { const val = $("netQuery").value.trim(); if (!val) return; focus = val; doLoad(mod, true); };
$("unfocus").onclick = () => { focus = ""; $("netQuery").value = ""; filter = ""; doLoad(mod, true); };

// Canvas Pointer Interactions (Marquee Box Select, Space/Middle-Click Pan, 60fps Drag!)
canvas.addEventListener("pointerdown", e => {
  closeContextMenu();
  // Middle mouse button ALWAYS pans smoothly!
  if (e.button === 1 && s) {
    e.preventDefault(); e.stopImmediatePropagation();
    stopCamera(); fitted = false;
    canvas.setPointerCapture(e.pointerId);
    drag = { pan: true, x: e.clientX, y: e.clientY, box: [...box] };
    updatePanCursor();
    return;
  }
  if (e.button !== 0) return;
  canvas.focus({ preventScroll: true });
  // Space + drag or Pan Tool ALWAYS pans
  if ((spacePan || mode === "pan") && s) {
    e.preventDefault(); e.stopImmediatePropagation();
    stopCamera(); fitted = false;
    canvas.setPointerCapture(e.pointerId);
    drag = { pan: true, x: e.clientX, y: e.clientY, box: [...box] };
    updatePanCursor();
    return;
  }
  if (figureTool && (!liveKdbMode || canArrangeOffline()) && !largeEditorOverview() && !busy && s) {
    e.preventDefault(); e.stopImmediatePropagation(); stopCamera(); fitted = false;
    const q = pt(e), x = locate(q.x), y = locate(q.y);
    selected = ""; selectedPort = ""; selectedFigure = ""; selectedRoute = null; arrangedKeys.clear();
    draftFigure = {kind:figureTool, x,y,width:0,height:0,stroke:2,style:"solid",text:"",...(figureTool==="text"?{fontSize:14,showFrame:false}:{})};
    beginVisualDrag(e,{kind:"createFigure",start:[x,y]});
    try { canvas.setPointerCapture(e.pointerId); drag.captured = true; } catch {}
    refreshFigureLayer(); rebuildOverlay(); return;
  }
  if (pickSelectedWireEnd(e)) return;
  if (!liveKdbMode && !busy && mode === "pointer" && !figureTool && (e.shiftKey || e.ctrlKey || e.metaKey) && addToArrangement(e.target)) {
    e.preventDefault(); e.stopImmediatePropagation(); return;
  }
}, true);

canvas.addEventListener("pointerdown", e => {
  if (e.button !== 0 || !s || busy || spacePan || mode === "pan") return;
  if (!e.target.hasAttribute("data-blank")) return;
  if(mode==="wire" && draft && !liveKdbMode)return;
  if (selected || selectedPort || selectedFigure || selectedRoute || endpointNav || draft || arrangedKeys.size) {
    selected = ""; selectedPort = ""; draft = null; selectedFigure = ""; selectedRoute = null; arrangedKeys.clear();
    inspector(); refreshVisualStates();
  }
  if (blankPan && mode === "pointer" && !drag && !figureTool && !movingJunction && !canvas.dataset.pictureTool && !(e.shiftKey || e.ctrlKey || e.metaKey)) {
    e.preventDefault(); stopCamera(); fitted = false;
    canvas.setPointerCapture(e.pointerId);
    drag = { pan: true, x: e.clientX, y: e.clientY, box: [...box] };
    updatePanCursor(); return;
  }
  // Left-drag on blank canvas in Select mode = Marquee Box Selection!
  if (mode === "pointer" && !liveKdbMode && !largeEditorOverview()) {
    const q = pt(e);
    canvas.setPointerCapture(e.pointerId);
    drag = { kind: "marquee", startX: q.x, startY: q.y, clientX: e.clientX, clientY: e.clientY, rect: null, moved: false };
  }
});

function processPointerMove(e) {
  if (mode === "wire" && draft && !drag) { const q = pt(e); wireCursor = [q.x, q.y]; updateWirePreview(); }
  if (!drag) return;
  if (drag.visual) { updateVisualDrag(e); return; }
  if (drag.pan) {
    const m = canvas.getScreenCTM();
    if (!m) return;
    box[0] = drag.box[0] - (e.clientX - drag.x) / m.a;
    box[1] = drag.box[1] - (e.clientY - drag.y) / m.d;
    setView();
    return;
  }
  if (drag.kind === "marquee") {
    drag.moved ||= Math.hypot(e.clientX - drag.clientX, e.clientY - drag.clientY) > 4;
    if (!drag.moved) return;
    const p = pt(e);
    drag.rect = { x: Math.min(drag.startX, p.x), y: Math.min(drag.startY, p.y), w: Math.abs(p.x - drag.startX), h: Math.abs(p.y - drag.startY) };
    rebuildOverlay();
    return;
  }
  if (drag.kind === "groupMove") {
    if (drag.scene && drag.scene !== sceneIndex) return;
    drag.moved ||= Math.hypot(e.clientX - drag.clientX, e.clientY - drag.clientY) > 3;
    if (!drag.moved) return;
    if (!drag.captured && drag.pointerId != null) { drag.captured = true; try { canvas.setPointerCapture(drag.pointerId); } catch {} }
    const p = pt(e);
    let dx = p.x - drag.x, dy = p.y - drag.y;
    const step = snapGrid ? gridStep : 1;
    dx = Math.round(dx / step) * step; dy = Math.round(dy / step) * step;
    // Clamp the shared delta at the actual canvas limits, rather than pinning
    // individual objects to the origin and squashing the selection.
    const [minX,minY,maxX,maxY] = drag.coordBounds ??= drag.items.reduce(
      ([ax,ay,bx,by], {anchorX:x,anchorY:y}) => [Math.min(ax,x),Math.min(ay,y),Math.max(bx,x),Math.max(by,y)],
      [Infinity,Infinity,-Infinity,-Infinity]);
    dx = clamp(dx, MIN_CANVAS_COORD-minX, MAX_CANVAS_COORD-maxX);
    dy = clamp(dy, MIN_CANVAS_COORD-minY, MAX_CANVAS_COORD-maxY);
    if (drag.preview && drag.dx === dx && drag.dy === dy) return;
    drag.dx = dx; drag.dy = dy;
    applyDragPreview(drag, dx, dy);
    return;
  }
  const d = drag;
  if ((!d.cell && !d.port) || (d.scene && d.scene !== sceneIndex)) return;
  const c = d.object ?? (d.port ? s.ports.find(x => x.name === d.port) : s.cells.find(x => x.name === d.cell));
  if (!c) return;
  const p = pt(e), dx = p.x - d.x, dy = p.y - d.y;
  d.moved ||= Math.hypot(e.clientX - d.clientX, e.clientY - d.clientY) > 3;
  if (!d.moved) return;
  if (!d.captured && d.pointerId != null) { d.captured = true; try { canvas.setPointerCapture(d.pointerId); } catch {} }
  const before = d.end;
  d.end = pointWithGuides(d, d.port ? "port" : "cell", d.port ?? d.cell, d.start[0] + dx, d.start[1] + dy, guideBox(0, 0, ...(d.port ? [0, 0] : c.dim)));
  if (!before || before[0] !== d.end[0] || before[1] !== d.end[1] || guideLines.length || d.guideNodes?.length) {
    applyDragPreview(d, d.end[0] - d.start[0], d.end[1] - d.start[1]);
  }
}

canvas.addEventListener("pointermove", e => {
  if (!drag) {
    if (mode === "wire" && draft) { const q = pt(e); wireCursor = [q.x, q.y]; updateWirePreview(); }
    return;
  }
  pendingDragEvent = e;
  if (!dragRaf) {
    dragRaf = requestAnimationFrame(() => {
      dragRaf = 0;
      if (pendingDragEvent) { const ev = pendingDragEvent; pendingDragEvent = null; processPointerMove(ev); }
    });
  }
});

canvas.addEventListener("pointerup", async e => {
  if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; pendingDragEvent = null; }
  // Flush final pointerup coordinates synchronously so ultra-fast drags (<16ms) never miss their drop point.
  if (drag && !drag.pan && (drag.cell || drag.port || drag.kind === "groupMove" || drag.kind === "marquee" || drag.visual)) {
    processPointerMove(e);
  }
  const gesture = wireStartGesture; wireStartGesture = null;
  if (mode === "wire" && gesture && draft?.key === gesture.key && !drag && Math.hypot(e.clientX - gesture.clientX, e.clientY - gesture.clientY) > 5) {
    const hit = document.elementFromPoint(e.clientX,e.clientY);
    const end = hit?.closest("[data-open-end]")?.dataset.openEnd;
    const pin = hit?.closest("[data-wire-pin-key]")?.dataset.wirePinKey;
    const tap = hit?.closest("[data-wire-tap]")?.dataset.wireTap;
    if (end && end!==draft.stubId) {
      const info=openWireEndpoint(end);
      if(info?.anchor)wireClick(info.key,{...info.anchor,key:info.key,stubId:end,fixed:info.fixed},e.shiftKey);
    }
    else if (pin && pin !== gesture.key) wireClick(pin, drawableWirePins.get(pin),e.shiftKey);
    else if (tap) {const q=tapPoint(tap,pt(e),e);if(q)wireClick(q.key,q,e.shiftKey);}
  }
  const done = drag; drag = null; clearGuides(); updatePanCursor();
  if (!done) return;
  if (done.pan) return;
  if (done.visual) { finishVisualDrag(done); return; }
  if (done.kind === "marquee") {
    if (done.moved && done.rect) {
      const { x, y, w, h } = done.rect;
      const intersects = (bx, by, bw, bh) => bx < x + w && bx + bw > x && by < y + h && by + bh > y;
      arrangedKeys.clear();
      for (const c of s.cells) if (c.dim && intersects(c.xy[0], c.xy[1], c.dim[0], c.dim[1])) arrangedKeys.set(arrangementKey("cell", c.name), ["cell", c.name]);
      for (const p of s.ports) if (p.drawXY && intersects(p.drawXY[0] - 8, p.drawXY[1] - 8, 16, 16)) arrangedKeys.set(arrangementKey("port", p.name), ["port", p.name]);
      for (const [fk, f] of Object.entries(s.figures)) {
        const fx = Math.min(f.x, f.x + f.width), fy = Math.min(f.y, f.y + f.height);
        if (intersects(fx, fy, Math.abs(f.width) || 4, Math.abs(f.height) || 4)) arrangedKeys.set(arrangementKey("figure", fk), ["figure", fk]);
      }
      if (arrangedKeys.size === 1) {
        const [[kind, name]] = arrangedKeys.values();
        arrangedKeys.clear();
        if (kind === "cell") selected = name;
        else if (kind === "port") selectedPort = name;
        else selectedFigure = name;
      }
      inspector(); refreshVisualStates();
    } else rebuildOverlay();
    return;
  }
  if (done.kind === "groupMove") {
    if (!done.moved || (!done.dx && !done.dy) || (done.scene && done.scene !== sceneIndex)) { retireDragPreview(done); return; }
    const rows = [];
    for (const o of done.items) {
      const nx = o.anchorX + done.dx, ny = o.anchorY + done.dy;
      if (o.kind === "cell") rows.push({ op: "move", cell: o.name, x: nx, y: ny });
      else if (o.kind === "port") rows.push({ op: "move_port", port: o.name, x: nx, y: ny });
      else if (o.kind === "figure") rows.push({ op: "annotation", id: o.name, value: { ...o.figure, x: nx, y: ny } });
    }
    if (rows.length) ops(rows).finally(() => retireDragPreview(done));
    else retireDragPreview(done);
    return;
  }
  if (!done.moved || !(done.port || done.cell)) return;
  if ((done.scene && done.scene !== sceneIndex) || !done.end) { retireDragPreview(done); return; }
  const end = done.end;
  const x = done.smart?.[0] ? end[0] : Math.round(end[0]), y = done.smart?.[1] ? end[1] : Math.round(end[1]);
  if (liveKdbMode) {
    retireDragPreview(done);
    if (canArrangeOffline() && (x !== done.start[0] || y !== done.start[1])) {
      const field = done.port ? "ports" : "cells", items = new Map(liveGeometry[field] ?? []);
      const name=done.port ?? done.cell;
      items.set(name,[x,y]);
      const routes=projectedMoveRoutes(sceneIndex,done.port?"p":"c",name,x,y);
      applyOfflineGeometry({ ...liveGeometry, [field]:items }, "已移动对象 · 只改显示", routes);
    }
    return;
  }
  if (x !== done.start[0] || y !== done.start[1]) {
    ops([done.port ? { op: "move_port", port: done.port, x, y } : { op: "move", cell: done.cell, x, y }]).finally(() => retireDragPreview(done));
  } else retireDragPreview(done);
});
canvas.addEventListener("pointercancel", () => {
  if (cancelJunctionDrag() || cancelRouteDrag() || cancelWireEndpoint()) return;
  if (liveKdbMode && cancelOfflineDrag()) return;
  if (drag && (drag.cell || drag.port || drag.kind === "groupMove")) {
    retireDragPreview(drag); drag = null; clearGuides(); updatePanCursor();
    return;
  }
  if (drag?.moved) doLoad(mod);
  drag = null; draftFigure = null; clearGuides(); updatePanCursor(); sketch();
});
canvas.addEventListener("wheel", e => {
  e.preventDefault();
  if (e.ctrlKey || !Math.abs(e.deltaX)) {
    if (e.deltaY) zoomAt(pt(e), e.deltaY > 0 ? 1.13 : 1 / 1.13, true);
  } else {
    // Trackpad 2-finger pan
    const m = canvas.getScreenCTM();
    if (!m) return;
    if (!drag && denseOfflineView()) {
      const base = wheelTarget?.box || box;
      queueWheelView([base[0] + e.deltaX / m.a * base[2] / box[2], base[1] + e.deltaY / m.d * base[3] / box[3], base[2], base[3]]);
      return;
    }
    stopCamera(); fitted = false;
    box[0] += e.deltaX / m.a;
    box[1] += e.deltaY / m.d;
    setView();
  }
}, { passive: false });

// Spacebar Temporary Hand Pan
window.addEventListener("keydown", e => {
  if (e.code === "Space" && !e.repeat && !document.querySelector("dialog[open]") && !e.target.closest?.("input,textarea,select,[contenteditable]")) {
    e.preventDefault();
    spacePan = true;
    updatePanCursor();
  }
});
window.addEventListener("keyup", e => {
  if (e.code === "Space" && spacePan) { spacePan = false; updatePanCursor(); }
});
window.addEventListener("blur", () => { if (spacePan) { spacePan = false; updatePanCursor(); } });

// Single Unified Keyboard Dispatcher (customizable via shortcuts.js!)
const panActionVectors = { panLeft: [-1, 0], panRight: [1, 0], panUp: [0, -1], panDown: [0, 1] };
let keyNavPending = false;
function handleViewKey(e, mapped) {
  if (e.isComposing || e.defaultPrevented || !s || shownView === "source" || drag || busy ||
    !canvas.contains(document.activeElement) || !canvas.contains(e.target) ||
    e.target.closest?.('button,a,summary,[role="button"],[role="textbox"],input,select,textarea,[contenteditable]')) return false;
  const v = Object.hasOwn(panActionVectors, mapped) ? panActionVectors[mapped] : null;
  if (v) {
    const m = canvas.getScreenCTM(); if (!m || !(m.a > 0 && m.d > 0)) return false;
    e.preventDefault(); stopCamera(); fitted = false;
    box[0] += v[0] * 48 / m.a; box[1] += v[1] * 48 / m.d; setView(); return true;
  }
  const down = mapped === "enter", up = mapped === "parent";
  if (!down && !up) return false;
  if (liveKdbMode) {
    const target = down ? canvasChildTarget(s.cells.find(c => c.name === selected)) : liveParent.get(liveActive);
    if (!target) return false;
    e.preventDefault(); if (!e.repeat) loadLiveScope(target); return true;
  }
  const c = down && !arrangedKeys.size && mode === "pointer" && !figureTool && s.cells.find(c => c.name === selected && c.child);
  if (down && !c || up && !canGoUpScope()) return false;
  e.preventDefault();
  if (e.repeat || keyNavPending) return true;
  const seq = navSeq, path = activeInstance;
  keyNavPending = true;
  (async () => {
    if (path === null) {
      if (down) { if (definitionTrail.length >= 32 || c.type === mod || definitionTrail.includes(c.type)) return; await drill(c); }
      else await navigate(definitionTrail.at(-1), null, definitionTrail.slice(0, -1));
    } else {
      const next = down ? [...path, c.name] : path.slice(0, -1);
      if (next.length > 32) return;
      const branch = await fetchBranch(next, 0);
      if (seq !== navSeq) return;
      await navigate(branch.module, next);
    }
  })().catch(err => { if (seq === navSeq) status(err.message, true); }).finally(() => { keyNavPending = false; });
  return true;
}

document.addEventListener("keydown", e => {
  const key = e.key.toLowerCase();
  const mapped = shortcuts.actionFor(e);
  // Command Palette shortcut works everywhere (except inside other open dialogs)
  if (mapped === "commandPalette" && !document.querySelector("dialog[open]:not(#commandPalette)")) {
    e.preventDefault();
    if (commandPalette.isOpen()) commandPalette.close(); else commandPalette.open();
    return;
  }
  if (e.defaultPrevented || document.querySelector("dialog[open]") || !$("inlineTextEditor").hidden) return;
  if (key === "escape" && !$("contextMenu").hidden) { e.preventDefault(); closeContextMenu(); return; }
  if (key === "escape" && !$("scrim").hidden) { e.preventDefault(); resetPanels(); return; }
  if (e.target.closest?.("input,textarea,select,[contenteditable]")) return;

  // Left Rail Alt+1 / Alt+2
  if (e.altKey && !e.ctrlKey && !e.metaKey && ["1", "2"].includes(key)) {
    e.preventDefault();
    const map = { "1": "hierarchy", "2": "library" };
    if (shell.classList.contains("hide-left")) togglePanel("left", true);
    setRailTab(map[key]);
    return;
  }

  if (handleViewKey(e, mapped)) return;
  if (liveKdbMode) {
    if (canArrangeOffline() && s && !busy && !drag) {
      const kind = {line:"line", rectangle:"rect", ellipse:"ellipse", text:"text"}[mapped];
      if (kind) { e.preventDefault(); chooseFigure(kind); return; }
      if (mapped==="copy" && selectedFigure) { e.preventDefault(); copyCanvasSelection(); return; }
      if (mapped==="paste" && canvasClipboard?.kind==="figure") { e.preventDefault(); if(!e.repeat) pasteCanvasSelection(); return; }
      if (mapped==="remove" && selectedFigure) { e.preventDefault(); if(!e.repeat) removeSelection(); return; }
    }
    if (mapped === "undo" || mapped === "redo" || ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && key === "z")) {
      e.preventDefault(); if (!e.repeat) stepOfflineGeometry(mapped !== "undo"); return;
    }
    if (["save", "paste"].includes(mapped)) { e.preventDefault(); return; }
    if (mapped === "fit") { e.preventDefault(); fit(true); return; }
    if (mapped === "mark" || mapped === "unmark") { if (mode === "pointer" && selectedRoute && !e.repeat && changeWireMark(mapped === "mark")) e.preventDefault(); return; }
    if (key === "escape") {
      if (cancelOfflineDrag()) { e.preventDefault(); return; }
      if (figureTool || selectedFigure) { e.preventDefault(); selectedFigure=""; setMode("pointer"); inspector(); return; }
      selected = ""; selectedPort = ""; selectedRoute = null; hideWireTooltip(); inspector(); refreshVisualStates(); return;
    }
    if (!s || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!mapped && key === "m") { e.preventDefault(); $("toggleMinimap").click(); }
    if (!mapped && key === "h") { e.preventDefault(); setMode("pan"); }
    if (mapped === "pointer") { e.preventDefault(); setMode("pointer"); }
    return;
  }

  // Fixed Escape cancellation
  if (key === "escape") {
    e.preventDefault();
    if (clearTagPlacement()) {status("已取消放置 TAG");return;}
    if (cancelJunctionDrag()) {status("已取消移动分支接点");return;}
    if (cancelWireEndpoint()) {status("已取消移动连线端点");return;}
    if (cancelRouteDrag()) {status("已取消移动线段");return;}
    if (drag) {
      if (drag.cell || drag.port || drag.kind === "groupMove") {
        retireDragPreview(drag); drag = null; clearGuides(); updatePanCursor();
        return;
      }
      drag = null; draftFigure = null; clearGuides(); updatePanCursor();
      setMode("pointer"); doLoad(mod);
      return;
    }
    if (movingJunction) { movingJunction = null; status("已取消移动分支接点"); }
    arrangedKeys.clear(); selected = ""; selectedPort = ""; selectedFigure = ""; selectedRoute = null;
    setMode("pointer"); inspector(); refreshVisualStates();
    return;
  }

  if (mapped === "save") { e.preventDefault(); openProjectSaveDialog(); return; }
  if (!s || shownView === "source" || drag || busy) return;

  // Ctrl+Shift+Z extra alias for redo
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && key === "z") {
    e.preventDefault(); if (!e.repeat) redoCanvas(); return;
  }

  const actions = {
    undo: () => { if (!e.repeat) undoCanvas(); },
    redo: () => { if (!e.repeat) redoCanvas(); },
    copy: () => { if (!e.repeat && document.getSelection()?.isCollapsed !== false) copyCanvasSelection(); },
    paste: () => { if (!e.repeat && canvasClipboard) pasteCanvasSelection(); },
    mark: () => { if (mode === "pointer" && (selectedRoute || selectedOpenWire) && !e.repeat) changeWireMark(true); },
    unmark: () => { if (mode === "pointer" && (selectedRoute || selectedOpenWire) && !e.repeat) changeWireMark(false); },
    pointer: () => setMode("pointer"),
    wire: () => setMode("wire"),
    fit: () => fit(true),
    line: () => chooseFigure("line"),
    rectangle: () => chooseFigure("rect"),
    ellipse: () => chooseFigure("ellipse"),
    text: () => chooseFigure("text"),
    remove: () => { if (!e.repeat) removeSelection(); },
    rename: () => focusRenameInput()
  };
  if (mapped && Object.hasOwn(actions, mapped)) {
    if (mapped === "copy" && document.getSelection()?.isCollapsed === false) return;
    if ((mapped === "mark" || mapped === "unmark") && !(mode === "pointer" && (selectedRoute || selectedOpenWire))) return;
    e.preventDefault();
    actions[mapped]();
    return;
  }

  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // Supplemental 0.4.0 shortcuts (only fire if user hasn't bound that key to another action)
  const extra = {
    h: () => setMode("pan"),
    p: () => openPortDialog(),
    m: () => $("toggleMinimap").click(),
    "?": () => shortcuts.open()
  }[key];
  if (extra) { e.preventDefault(); extra(); }
});

// Downloads (with v0.3.8 optional source inclusion!) & Replace
function download(file, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a"); a.href = url; a.download = file; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function openProjectSaveDialog() {
  if (liveKdbMode || !s) return;
  $("includeProjectSource").checked = false;
  $("projectSaveError").hidden = true;
  $("projectSaveError").textContent = "";
  if (!$("projectSaveDialog").open) $("projectSaveDialog").showModal();
  $("downloadProject").focus();
}
$("save").onclick = openProjectSaveDialog;
$("cancelProjectSave").onclick = () => $("projectSaveDialog").close();
$("projectSaveForm").onsubmit = async e => {
  e.preventDefault();
  const btnEl = $("downloadProject"), errEl = $("projectSaveError");
  if (btnEl.disabled) return;
  const include = $("includeProjectSource").checked;
  btnEl.disabled = true; errEl.hidden = true;
  try {
    const data = await api("project-export" + (include ? "?include_source=1" : ""));
    download((s?.top || mod) + ".canvas.json", JSON.stringify(data, null, 2), "application/json");
    $("projectSaveDialog").close();
    showToast(include ? "工程副本已下载（含关联源码）" : "工程副本已下载（仅含结构与布局）", { tone: "success", timeout: 2400 });
  } catch (err) {
    errEl.textContent = err.message; errEl.hidden = false;
    status(err.message, true);
  } finally { btnEl.disabled = false; }
};
// Client-side cancellation discards the download; an already running local tool may finish.
let pendingVerilogExport = null;
function syncVerilogExportButton() {
  $("exportGates").disabled = $("exportV").disabled = !!pendingVerilogExport || !!s?.verdi_snapshot || liveKdbMode;
}
$("cancelVerilogExport").onclick = () => pendingVerilogExport?.abort();
const exportMenuDialog=$("exportMenuDialog"),exportAnchor=$("exportMenu");
const gatePartsDialog=$("gatePartsDialog"), exportImagePanel=$("exportImagePanel");
const modeButtons=[$("exportV"),$("exportGates"),$("exportImageMode")];
const gatePartInputs=[...gatePartsDialog.querySelectorAll('input[name="gatePart"]')];
function positionExportMenu(){
  const r=exportAnchor.getBoundingClientRect();
  exportMenuDialog.style.top=Math.min(r.bottom+6,window.innerHeight-80)+"px";
  exportMenuDialog.style.maxHeight=Math.max(60,window.innerHeight-Math.min(r.bottom+6,window.innerHeight-80)-8)+"px";
  exportMenuDialog.style.left=Math.max(8,Math.min(r.left,window.innerWidth-exportMenuDialog.offsetWidth-8))+"px";
}
function expandExport(panel,source){
  gatePartsDialog.hidden=panel!==gatePartsDialog;exportImagePanel.hidden=panel!==exportImagePanel;
  modeButtons.forEach(b=>b.setAttribute("aria-expanded",String(b===source)));
  positionExportMenu();
}
function openExportMenu(){
  syncVerilogExportButton();
  $("exportImageMode").hidden=$("exportSVG").hidden;
  $("exportV").hidden=$("exportGates").hidden=!!s?.verdi_snapshot || liveKdbMode;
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
  if(pendingVerilogExport || liveKdbMode || s?.verdi_snapshot)return;
  gatePartsMode=gates;
  $("partsHeading").textContent=gates ? "导出门级网表" : "导出 Verilog";
  $("partsHelp").textContent=gates ? "映射到通用逻辑门并保留工程层级，不做工艺库映射。" : "按画布当前连线生成 Verilog，不做门级映射。";
  gateExportCapture={top:topName, module:mod, path:$("scopePath").textContent || mod};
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
  if (pendingVerilogExport || liveKdbMode || s?.verdi_snapshot) return;
  const ctl = pendingVerilogExport = new AbortController();
  const file = (s?.top || mod) + (gates ? ".gates.v" : ".v");
  const trigger = $("exportMenu");
  $("verilogExportProgress").hidden = false;
  if (document.activeElement === trigger) $("cancelVerilogExport").focus({ preventScroll: true });
  syncVerilogExportButton();
  try {
    const x = await api(parts ? "verilog?mode="+(gates ? "gates" : "rtl")+"&parts="+encodeURIComponent(parts.join(","))+(root ? "&root="+encodeURIComponent(root) : "") : "verilog", undefined, ctl.signal);
    if (ctl.signal.aborted) return;
    if (parts) {
      if (x.zip_b64) download(x.filename, Uint8Array.from(atob(x.zip_b64), c=>c.charCodeAt(0)), "application/zip");
      else download(x.filename, x.verilog, "text/plain");
      const partial = parts.length!==3 && x.dependencies.length;
      status("已导出："+x.files.join("、")+(partial ? "；仿真需另带未导出的定义" : "")+(x.ignored_init_count ? "；已忽略上电初值" : ""), false, {tone:partial || x.ignored_init_count ? "warn" : "success"});
      return;
    }
    download(file, x.verilog, "text/plain");
    status(x.unresolved.length ? "导出完成；未解析：" + x.unresolved.join(", ") : x.external_cells.length ? "导出完成；仿真需另带单元模型：" + x.external_cells.join(", ") : "已导出 Verilog", x.unresolved.length > 0, { tone: x.unresolved.length ? "warn" : "success" });
  } catch (e) {
    if (!ctl.signal.aborted) status("Verilog 导出失败：" + e.message, true);
  } finally {
    if (ctl.signal.aborted) status("已取消等待，不会下载；后台导出可能仍在运行。");
    const returnFocus = document.activeElement === $("cancelVerilogExport");
    pendingVerilogExport = null;
    syncVerilogExportButton();
    $("verilogExportProgress").hidden = true;
    if (returnFocus && !trigger.disabled) trigger.focus({ preventScroll: true });
  }
};
$("exportSVG").onclick = evt => {
  evt.preventDefault();closeExportMenu(true);
  if (!s || (canArrangeOffline() && drag)) return;
  const pic = canvas.cloneNode(true);
  pic.style.removeProperty("background-color");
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
  if (monochrome) for (const node of pic.querySelectorAll("[data-marked-wire]")) node.setAttribute(node.tagName.toLowerCase() === "circle" ? "fill" : "stroke", paint("wire"));
  const bg = pic.querySelector("[data-blank]");
  if (bg) { bg.setAttribute("fill", paint("background")); for (const [k, v] of Object.entries({ x: imageBox[0], y: imageBox[1], width: imageBox[2], height: imageBox[3] })) bg.setAttribute(k, v); }
  download(mod + ".svg", new XMLSerializer().serializeToString(pic), "image/svg+xml");
  showToast(`已导出 ${mod}.svg`, { tone: "success", timeout: 2200 });
};

async function replace(which, p = {}, onError = null) {
  if (liveKdbMode || busy) return; busy = true; status("处理中…");
  try {
    const a = await api(which, { ...p, revision: rev });
    fullEditorScope = null; resetFullEditorPrompt(); canvasClipboard = null; sourceOverride = null;
    hiddenSignalsByModule.clear(); wireMarksByModule.clear(); hideWireTooltip(); signalVisibilitySelection = null;
    focus = ""; filter = ""; $("netQuery").value = "";
    if ($("importDialog").open) $("importDialog").close();
    if ($("verdiDialog").open) $("verdiDialog").close();
    treeCache.clear(); openBranches.clear(); openBranches.add("[]"); showCounts.clear();
    await doLoad(a.top, true, []);
    if (s) status("已打开 " + a.top + " · rev " + rev, false, { tone: "success" });
  } catch (e) {
    if (onError) onError(e);
    else { status(e.message, true); if ($("importDialog").open || $("verdiDialog").open) uiAlert(e.message, { title: "导入失败" }); }
  } finally { busy = false; }
}
async function okReplace() {
  if (!s?.cells.length && !s?.ports.length && rev === 0) return true;
  return uiConfirm("替换当前工程？如需保留，请先保存工程副本。", { title: "替换当前工程", okText: "继续替换", danger: true });
}
$("demo").onclick = async () => { if (await okReplace()) replace("example"); };
$("startDemo").onclick = $("demo").onclick;
$("startImport").onclick = () => $("import").click();
$("new").onclick = async () => { if (await okReplace()) replace("new"); };

// 3-Mode View Switcher + Syntax-Highlighted Verilog + Cross-Probing!
let shownView = "schematic", sourceOverride = null, shownSource = null, sourceRequest = 0, sourceAttachTarget = null;
const sourceType = () => sourceOverride ?? mod;
const sourceText = $("sourceText"), sourceHighlight = $("sourceHighlight"), lineNumbers = $("lineNumbers");
let firstLine = 1, currentSourceCode = "";

function activeProbeTokens() {
  const names = [];
  if (selected) names.push(selected);
  if (selectedPort) names.push(selectedPort);
  const meta = selectedWireMeta();
  if (meta?.name) names.push(meta.name);
  if (filter) names.push(filter);
  return names;
}

function renderSourceHighlighted(scrollToProbe = false) {
  const searchTerm = ($("sourceSearch")?.value || "").trim();
  const probes = activeProbeTokens();
  if (!currentSourceCode) {
    sourceHighlight.innerHTML = `<div class="sv-placeholder">尚未关联代码。导入 RTL 会自动定位，旧工程可点右上角「关联代码」。</div>`;
    lineNumbers.textContent = "";
    $("sourceSearchCount").textContent = "";
    return;
  }
  const { html, lines, matches } = renderVerilogHtml(currentSourceCode, { searchTerm, probeNames: probes });
  sourceHighlight.innerHTML = html;
  lineNumbers.textContent = Array.from({ length: lines }, (_, i) => firstLine + i).join("\n");
  lineNumbers.style.minWidth = Math.max(4, String(firstLine + lines).length + 1) + "ch";
  $("sourceSearchCount").textContent = searchTerm ? `${matches} 处` : "";
  if (scrollToProbe && probes.length) {
    const hit = sourceHighlight.querySelector(".probe-token, .probe-hit");
    hit?.scrollIntoView({ block: "center", behavior: duration ? "smooth" : "auto" });
  }
}

function syncSourceCrossProbe() {
  if (shownView === "split" && currentSourceCode) renderSourceHighlighted(true);
}

sourceHighlight.addEventListener("scroll", () => { lineNumbers.scrollTop = sourceHighlight.scrollTop; });
sourceHighlight.addEventListener("click", e => {
  const tok = e.target.closest("[data-sv-ident]")?.dataset.svIdent;
  if (!tok || !s) return;
  const cell = s.cells.find(c => c.name === tok);
  if (cell) {
    selected = cell.name; selectedPort = ""; selectedRoute = null; arrangedKeys.clear();
    inspector(); refreshVisualStates();
    if (cell.xy && cell.dim) focusOnWorldPoint(cell.xy[0] + cell.dim[0] / 2, cell.xy[1] + cell.dim[1] / 2);
    showToast(`已定位实例 ${cell.name}`, { tone: "info", timeout: 1600 });
    return;
  }
  const port = s.ports.find(p => p.name === tok);
  if (port) {
    selected = ""; selectedPort = port.name; selectedRoute = null; arrangedKeys.clear();
    $("netQuery").value = port.name; applyFilter(); inspector();
    if (port.drawXY) focusOnWorldPoint(port.drawXY[0], port.drawXY[1]);
    return;
  }
  if (s.nets.some(n => n.name === tok)) {
    $("netQuery").value = tok; applyFilter();
    showToast(`已高亮网络 ${tok}`, { tone: "info", timeout: 1600 });
  }
});
$("sourceSearch").oninput = () => renderSourceHighlighted(false);
$("copySource").onclick = async () => {
  if (!currentSourceCode) return;
  try { await navigator.clipboard.writeText(currentSourceCode); showToast("已复制 Verilog 源码", { tone: "success", timeout: 1800 }); }
  catch { showToast("复制失败，请手动选中复制", { tone: "warn" }); }
};

function showView(view) {
  if (view === "source") clearTagPlacement();
  shownView = view;
  document.querySelector("main").dataset.view = view;
  $("sourcePanel").hidden = view === "schematic";
  $("splitDivider").hidden = view !== "split";
  $("empty").inert = view === "source";
  for (const [id, v] of [["showSchematic", "schematic"], ["showSplit", "split"], ["showSource", "source"]]) {
    const on = view === v;
    $(id).classList.toggle("active", on);
    $(id).setAttribute("aria-pressed", String(on));
  }
  if (view === "source" || view === "split") loadCode();
  else { sourceOverride = null; sourceRequest++; }
  updateSelectionPill();
}
async function loadCode() {
  const type = sourceType(), seq = ++sourceRequest;
  if ((shownView !== "source" && shownView !== "split") || !type) return;
  shownSource = null; $("sourceTitle").textContent = type; $("sourceOrigin").textContent = "读取中…";
  currentSourceCode = ""; sourceText.value = ""; renderSourceHighlighted(false);
  $("attachSource").disabled = true; $("sourceNote").textContent = "";
  try {
    const data = await api("source?" + new URLSearchParams({ module: type }));
    if (seq !== sourceRequest || (shownView !== "source" && shownView !== "split")) return;
    shownSource = data;
    const record = data.source, labels = { rtl: "导入时的 RTL", manual: "手动关联", model: "Verilog 仿真模型", generic: "内置通用功能模型" };
    $("sourceTitle").textContent = type; $("sourceTitle").title = type;
    $("sourceOrigin").textContent = record ? [labels[record.origin], record.file ? record.file + ":" + record.line : ""].filter(Boolean).join(" · ") : "还没有关联代码";
    firstLine = Number(record?.line) || 1;
    currentSourceCode = record?.text ?? "";
    sourceText.value = currentSourceCode;
    renderSourceHighlighted(shownView === "split");
    $("attachSource").disabled = data.target_kind === "generic";
    $("sourceNote").textContent = data.target_kind === "generic" ? "内置功能模型只读，不含工艺时序。" : "点击代码中的实例/信号名可在电路图联动定位（Cross-Probing）。";
  } catch (e) { if (seq === sourceRequest) $("sourceOrigin").textContent = e.message; }
}
$("showSchematic").onclick = () => showView("schematic");
$("showSplit").onclick = () => { sourceOverride = null; showView("split"); };
$("showSource").onclick = () => { sourceOverride = null; showView("source"); };
$("viewStdCode").onclick = () => {
  const type = $("stdTypes").value; if (!type) return;
  if (compact.matches) resetPanels();
  sourceOverride = type; showView("source");
};
$("attachSource").onclick = () => {
  const data = shownSource; if (!data || data.target_kind === "generic") return;
  sourceAttachTarget = data.module;
  $("sourceForm").reset(); $("sourceEditor").value = data.source?.text ?? "";
  $("sourceEditTitle").textContent = "关联 Verilog · " + sourceAttachTarget;
  $("sourceDialog").showModal();
};
$("closeSourceEdit").onclick = () => $("sourceDialog").close();
$("sourceFile").onchange = async () => {
  const f = $("sourceFile").files[0]; if (!f) return;
  if (f.size > 2 * 1024 * 1024) { uiAlert("每个代码视图最大 2 MiB"); $("sourceFile").value = ""; return; }
  try { const text = await f.text(); if ($("sourceDialog").open && $("sourceFile").files[0] === f) $("sourceEditor").value = text; }
  catch (e) { uiAlert(e.message); }
};
$("sourceForm").onsubmit = async e => {
  e.preventDefault();
  const file = $("sourceFile").files[0], button = $("submitSource"); if (button.disabled) return;
  button.disabled = true;
  try {
    if (await ops([{ op: "source_view", target: sourceAttachTarget, value: { text: $("sourceEditor").value, origin: "manual", file: file?.name ?? "" } }]))
      $("sourceDialog").close();
  } finally { button.disabled = false; }
};

// Model Library, Import & Verdi Snapshot Dialogs
$("openModelLibrary").onclick = () => { $("modelLibraryForm").reset(); $("modelLibraryDialog").showModal(); };
$("closeModelLibrary").onclick = () => $("modelLibraryDialog").close();
$("modelLibraryForm").onsubmit = async e => {
  e.preventDefault(); if (busy) return;
  const files = [...$("stdModelFiles").files], group = $("modelGroup").value.trim();
  if (files.reduce((sum, f) => sum + f.size, 0) > 40 * 1024 * 1024) { uiAlert("模型文件总量上限 40 MiB，请分批导入。"); return; }
  busy = true; $("submitModelLibrary").disabled = true;
  try {
    const packed = await Promise.all(files.map(async f => ({ file: f.name, text: await f.text() })));
    if (!$("modelLibraryDialog").open) return;
    const result = await api("source-models", { group, files: packed, revision: rev });
    $("modelLibraryDialog").close();
    await doLoad(mod);
    if (result.matched.length) { $("stdTypes").value = result.matched[0]; updateStdChoice(); }
    status("已导入 " + result.matched.length + " 个标准单元 Verilog 模型", false, { tone: "success" });
  } catch (x) { status(x.message, true); }
  finally { busy = false; $("submitModelLibrary").disabled = false; }
};

const importPicks = { hdl: [], lib: [] };
let importSession = 0;
const importError = document.createElement("section"), importErrorMessage = txtHtml("p", "");
importError.id = "importError"; importError.className = "warn"; importError.hidden = true; importError.setAttribute("role", "alert");
const importErrorDetails = document.createElement("details"), importErrorLog = txtHtml("pre", "");
importErrorLog.style.cssText = "white-space:pre-wrap;overflow-wrap:anywhere;max-height:11rem;overflow:auto";
importErrorDetails.append(txtHtml("summary", "查看原始诊断"), importErrorLog);
importError.append(importErrorMessage, importErrorDetails);
$("submitImport").closest(".buttons").before(importError);
function clearImportError() {
  importError.hidden = true; importErrorDetails.open = false;
  for (const el of $("importForm").querySelectorAll("[data-import-error-row]")) { delete el.dataset.importErrorRow; el.classList.remove("warn"); }
}
function showImportError(error, hdls = [], libs = []) {
  clearImportError();
  const message = String(error?.message || error || "无法导入。");
  const details = String(error?.details || message);
  portManager?.record(message);
  const locations = Array.isArray(error?.locations) ? error.locations : [];
  const first = locations[0];
  importError.hidden = false;
  importErrorMessage.textContent = message;
  importErrorLog.textContent = details.slice(0, 12000);
  importErrorDetails.hidden = details.trim() === message.trim();
  for (const loc of locations) {
    const list = loc.kind === "hdl" ? hdls : loc.kind === "lib" ? libs : [];
    const file = list[loc.index];
    if (!file) continue;
    const at = importPicks[loc.kind].indexOf(file), item = $(loc.kind + "List").children[at];
    if (item) { item.dataset.importErrorRow = "true"; item.classList.add("warn"); }
  }
  status("导入失败 · " + (first?.file ?? "见导入窗口诊断"), true);
  importError.scrollIntoView({ block: "nearest" });
}
function renderImportPicks(kind) {
  const files = importPicks[kind];
  $(kind + "Picks").hidden = files.length === 0;
  $(kind + "Count").textContent = "已选 " + files.length + " 个文件";
  $(kind + "List").replaceChildren(...files.map((file, index) => {
    const li = document.createElement("li"), label = document.createElement("span");
    label.textContent = file.webkitRelativePath || file.name; label.title = label.textContent;
    const remove = btn("移除", () => { clearImportError(); importPicks[kind].splice(index, 1); renderImportPicks(kind); });
    li.append(label, remove); return li;
  }));
}
for (const [kind, clear] of [["hdl", "clearHdl"], ["lib", "clearLib"]]) {
  const picker = $(kind + "Files");
  picker.onchange = () => { clearImportError(); importPicks[kind].push(...picker.files); picker.value = ""; renderImportPicks(kind); };
  $(clear).onclick = () => { clearImportError(); importPicks[kind] = []; renderImportPicks(kind); };
}
function resetImportPicks() {
  importSession++; clearImportError(); $("importForm").reset(); $("submitImport").disabled = false;
  for (const kind of ["hdl", "lib"]) { importPicks[kind] = []; renderImportPicks(kind); }
}
$("import").onclick = () => { resetImportPicks(); $("importDialog").showModal(); };
$("closeImport").onclick = () => $("importDialog").close();
$("importDialog").addEventListener("close", () => { if (!$("importDialog").open) resetImportPicks(); });
$("importForm").onsubmit = async e => {
  e.preventDefault();
  const submit = $("submitImport"); if (submit.disabled || busy) return;
  const session = importSession, current = () => session === importSession && $("importDialog").open;
  clearImportError(); submit.disabled = true;
  try {
    const j = $("jsonFile").files[0], top = $("topName").value.trim();
    const hdls = importPicks.hdl.slice(), libs = importPicks.lib.slice();
    if (j) {
      if (hdls.length || libs.length) throw Error("请选择 JSON 或 Verilog/Liberty，不要同时选择。");
      const project = JSON.parse(await j.text());
      if (current()) await replace("project", { project, top }, x => { if (current()) showImportError(x); });
      return;
    }
    if (!hdls.length) throw Error("请至少添加一个 Verilog / SystemVerilog 文件。");
    const files = [...hdls, ...libs];
    if (files.reduce((a, f) => a + f.size, 0) > 60 * 1024 * 1024) throw Error("输入文件总量上限约 60 MiB");
    const texts = await Promise.all(files.map(f => f.text()));
    if (current()) await replace("import", { sources: texts.slice(0, hdls.length), libs: texts.slice(hdls.length), source_names: hdls.map(f => f.webkitRelativePath || f.name), lib_info: libs.map(f => ({file: f.webkitRelativePath || f.name})), top }, x => { if (current()) showImportError(x, hdls, libs); });
  } catch (x) { if (current()) showImportError(x); }
  finally { if (session === importSession) submit.disabled = false; }
};

$("openVerdi").onclick = () => {
  $("importDialog").close(); $("nativeKdb").hidden = !nativeKdb;
  $("verdiHelp").textContent = nativeKdb ? "直接读配置目录内的 KDB，或者导入连接快照。不读取波形。" : "本机未配置 Verdi 运行环境。可用有 Verdi 的 Linux/WSL 导出 .npi.tsv，再在这里导入。";
  $("verdiDialog").showModal();
};
$("closeVerdi").onclick = () => $("verdiDialog").close();
$("verdiForm").onsubmit = async e => {
  e.preventDefault();
  try {
    const snap = $("kdbSnapshot").files[0]; let route, args;
    if (snap) { if (snap.size > 8 * 1024 * 1024) throw Error("Verdi 快照上限 8 MiB"); route = "verdi-snapshot"; args = { snapshot: await snap.text() }; }
    else if (nativeKdb) { route = "verdi-kdb"; args = { dbdir: $("kdbDir").value.trim(), root: $("kdbRoot").value.trim(), net: $("kdbNet").value.trim(), depth: Number($("kdbDepth").value) }; }
    else throw Error("请先选择 .npi.tsv 文件");
    if (await okReplace()) await replace(route, args);
  } catch (err) { status(err.message, true); }
};

// Hierarchy Tree (with live text filter!)
function navigate(type, path, trail = []) {
  definitionTrail = trail; sourceOverride = null;
  if (compact.matches) resetPanels();
  focus = ""; filter = ""; $("netQuery").value = "";
  if (path !== null) for (let i = 0; i < path.length; i++) openBranches.add(branchKey(path.slice(0, i)));
  return doLoad(type, true, path);
}
// In Verdi workspaces live_scope (verified against this layer's hierarchy)
// is authoritative. Older snapshots may omit the rendering-only child hint.
function canvasChildTarget(cell) {
  if (!cell) return null;
  if (!liveKdbMode) return cell.child ? cell.type : null;
  if (cell.verdi_kind && cell.verdi_kind !== "npiNlHierInst") return null;
  const scope = cell.live_scope;
  return scope && (liveKnown.get(liveActive) ?? []).some(entry=>entry.scope===scope) ? scope : null;
}
canvas.addEventListener("dblclick", e => {
  if (e.defaultPrevented || e.button !== 0 || busy || drag || mode !== "pointer" || figureTool ||
      spacePan || movingJunction || canvas.dataset.pictureTool || (liveKdbMode && livePending)) return;
  const shape = e.target.closest?.("[data-cell]");
  const drawn = shape && renderedCells.get(shape.dataset.cell);
  if (!drawn || drawn.groupEl !== shape || !canvasChildTarget(drawn.c)) return;
  e.preventDefault(); e.stopPropagation();
  drill(drawn.c);
});
function drill(cell) {
  if (liveKdbMode) {
    const target = canvasChildTarget(cell);
    return target ? loadLiveScope(target) : undefined;
  }
  if (activeInstance !== null && activeInstance.length >= 32) { status("显示层级最多 32 层，可以打开模块定义。", true); return; }
  return navigate(cell.type, activeInstance === null ? null : [...activeInstance, cell.name], activeInstance === null ? [...definitionTrail, mod] : []);
}
function fetchBranch(path, offset) {
  const k = JSON.stringify([path, offset]); let req = treeCache.get(k);
  if (!req) {
    const q = new URLSearchParams({ offset });
    path.forEach(part => q.append("instance", part));
    req = api("hierarchy?" + q).catch(err => { treeCache.delete(k); throw err; });
    treeCache.set(k, req);
  }
  return req;
}
function hierarchicalNode(item, path, depth) {
  const key = branchKey(path), node = document.createElement("li");
  node.dataset.instancePath = key;
  const row = document.createElement("div"); row.className = "hierarchy-row";
  const isRoot = depth === 0;
  if (item.expandable || isRoot) {
    const expanded = openBranches.has(key);
    const toggle = btn("", () => { if (openBranches.has(key)) openBranches.delete(key); else openBranches.add(key); paintHierarchy(key); });
    toggle.className = "hierarchy-disclosure"; toggle.replaceChildren(icon("chevron"));
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.setAttribute("aria-label", (expanded ? "折叠 " : "展开 ") + item.name);
    row.append(toggle);
  } else {
    const placeholder = document.createElement("span"); placeholder.className = "hierarchy-placeholder"; row.append(placeholder);
  }
  const label = btn(item.name, () => { if (!item.recursive) navigate(item.module, path); });
  label.className = "hierarchy-label"; label.prepend(icon("cube"));
  if (activeInstance !== null && branchKey(activeInstance) === key) label.setAttribute("aria-current", "location");
  label.title = [topName, ...path].join(".") + " : " + item.module;
  if (item.recursive) { label.disabled = true; label.title += "（递归例化）"; }
  if (!isRoot) { const tag = document.createElement("small"); tag.className = "hierarchy-def"; tag.textContent = item.module; label.append(tag); }
  row.append(label); node.append(row); return node;
}
function paintHierarchy(remember) {
  const host = $("hierarchy"); if (!topName) return;
  const hq = ($("hierarchyFilter")?.value || "").trim().toLowerCase();
  const gen = ++treeSeq, scroll = host.scrollTop;
  const list = document.createElement("ul"); list.className = "hierarchy-list";
  host.replaceChildren(list); let remaining = 1000;
  async function fill(container, path, depth) {
    let data;
    try { data = await fetchBranch(path, 0); } catch (err) {
      if (gen === treeSeq) { const m = document.createElement("li"); m.className = "hierarchy-msg"; m.textContent = err.message; container.append(m); }
      return;
    }
    if (gen !== treeSeq) return;
    const cap = showCounts.get(branchKey(path)) ?? 100;
    let offset = 0;
    while (gen === treeSeq && data) {
      for (const item of data.children) {
        if (remaining-- <= 0) return;
        const it = [...path, item.name];
        const matchSelf = !hq || item.name.toLowerCase().includes(hq) || item.module.toLowerCase().includes(hq);
        const expandChild = item.expandable && openBranches.has(branchKey(it));
        if (!matchSelf && !expandChild) continue;
        const n = hierarchicalNode(item, it, depth + 1);
        container.append(n);
        if (remember === branchKey(it)) n.querySelector(".hierarchy-disclosure")?.focus({ preventScroll: true });
        if (expandChild) { const ul = document.createElement("ul"); ul.className = "hierarchy-list"; n.append(ul); fill(ul, it, depth + 1); }
      }
      offset = data.next_offset;
      if (offset === null) break;
      if (offset >= cap) {
        const li = document.createElement("li"), more = btn("再显示 " + Math.min(100, data.total - offset) + " 项", () => { showCounts.set(branchKey(path), cap + 100); paintHierarchy(); });
        more.className = "hierarchy-more"; li.append(more); container.append(li); break;
      }
      try { data = await fetchBranch(path, offset); } catch { break; }
      if (gen !== treeSeq) break;
    }
    if (gen === treeSeq) host.scrollTop = scroll;
  }
  const head = hierarchicalNode({ name: topName, module: topName }, [], 0); list.append(head);
  if (openBranches.has("[]")) { const ul = document.createElement("ul"); ul.className = "hierarchy-list"; head.append(ul); fill(ul, [], 0); }
}
$("hierarchyFilter").oninput = () => { if (liveKdbMode) drawLiveTree(); else paintHierarchy(); };

// New Standard Cell Dialog
function addStdPin(initial = "", dir = "input", w = 1) {
  const list = $("stdPorts"); if (list.children.length >= 48) return;
  const row = document.createElement("div"); row.className = "std-pin";
  const n = document.createElement("input"); n.required = true; n.maxLength = 100; n.pattern = "[A-Za-z_][A-Za-z0-9_$]*"; n.value = initial; n.setAttribute("aria-label", "引脚名");
  const d = document.createElement("select"); d.setAttribute("aria-label", "方向");
  for (const [k, v] of [["input", "输入"], ["output", "输出"], ["inout", "双向"]]) d.append(new Option(v, k, false, k === dir));
  const b = document.createElement("input"); b.type = "number"; b.min = 1; b.max = 4096; b.step = 1; b.required = true; b.value = w; b.setAttribute("aria-label", "位宽");
  const rm = btn("×", () => row.remove()); rm.setAttribute("aria-label", "删除引脚");
  row.append(n, d, b, rm); list.append(row);
}
$("newStd").onclick = () => { $("stdForm").reset(); $("stdError").hidden = true; $("stdPorts").replaceChildren(); addStdPin("A", "input"); addStdPin("Y", "output"); $("stdDialog").showModal(); };
$("addStdPin").onclick = () => addStdPin();
$("closeStd").onclick = () => $("stdDialog").close();
$("stdForm").onsubmit = async e => {
  e.preventDefault(); $("stdError").hidden = true;
  const name = $("stdName").value.trim(), ports = [...$("stdPorts").children].map(row => { const [a, b, c] = row.children; return { name: a.value.trim(), direction: b.value, width: Number(c.value) }; });
  if (!ports.length) { $("stdError").textContent = "请至少添加一个引脚"; $("stdError").hidden = false; return; }
  $("saveStd").disabled = true;
  try {
    if (await ops([{ op: "standard_cell", name, ports }])) { $("stdTypes").value = name; updateStdChoice(); $("stdDialog").close(); symbolEditor.openSymbol(name); $("symbolKind").value = "custom"; symbolEditor.showDraw(); }
    else { $("stdError").textContent = $("status").textContent; $("stdError").hidden = false; }
  } finally { $("saveStd").disabled = false; }
};

// Command Palette (Ctrl+K)
const commandPalette = createCommandPalette({
  *getEntries() {
    const scope = s;
    const portNames = new Set();
    if (scope) {
      for (const c of (scope.cells || [])) {
        yield {
          category: c.child ? "子模块" : "实例",
          label: c.name,
          sub: c.type,
          run: () => {
            arrangedKeys.clear(); selected = c.name; selectedPort = ""; selectedFigure = ""; selectedRoute = null;
            inspector(); refreshVisualStates();
            if (c.xy && c.dim) focusOnWorldPoint(c.xy[0] + c.dim[0] / 2, c.xy[1] + c.dim[1] / 2);
          }
        };
      }
      for (const p of (scope.ports || [])) {
        portNames.add(p.name);
        yield {
          category: "端口",
          label: p.name,
          sub: `${p.direction} · ${p.width}b`,
          run: () => {
            arrangedKeys.clear(); selected = ""; selectedPort = p.name; selectedRoute = null;
            $("netQuery").value = p.name; applyFilter(); inspector();
            if (p.drawXY) focusOnWorldPoint(p.drawXY[0], p.drawXY[1]);
          }
        };
      }
      for (const n of (scope.nets || [])) {
        if (portNames.has(n.name)) continue;
        yield {
          category: "网络",
          label: n.name,
          sub: `${n.width} bit`,
          run: () => { $("netQuery").value = n.name; applyFilter(); }
        };
      }
    }
    const cmds = [
      { label: "适应画布 (Fit View)", sub: "F", run: () => fit(true) },
      { label: "切换浅色 / 深色主题", sub: "Theme", run: () => $("theme").click() },
      { label: "切换黑白线稿模式", sub: "Monochrome", run: () => $("quickMono").click() },
      { label: "切换缩略图小地图", sub: "M", run: () => $("toggleMinimap").click() },
      { label: "导出当前电路图为 SVG", sub: ".svg", run: () => $("exportSVG").click() },
      { label: "打开画布设置", sub: "Settings", run: () => $("settings").click() },
      { label: "自定义键盘快捷键", sub: "Shortcuts", run: () => shortcuts.open() }
    ];
    if (!liveKdbMode) {
      cmds.unshift(
        { label: "原理图 + Verilog 分屏联动", sub: "Split", run: () => showView("split") },
        { label: "自动布局当前模块", sub: "Layout", run: () => $("layout").click() },
        { label: "添加模块端口", sub: "P", run: () => openPortDialog() },
        { label: "放置 TAG 并绑定线网", sub: "TAG", run: () => $("placeTag").click() },
        { label: "添加内部网络", sub: "Net", run: () => $("addNet").click() },
        { label: "撤销上一步", sub: "Ctrl+Z", run: () => undoCanvas() },
        { label: "重做", sub: "Ctrl+Y", run: () => redoCanvas() },
        { label: "保存工程 JSON 副本", sub: "Ctrl+S", run: () => $("save").click() },
        { label: "导出通用门级网表 (.gates.v)", sub: "Export", run: () => $("exportGates").click() },
        { label: "导出 Verilog (.v)", sub: "Export", run: () => $("exportV").click() },
        { label: "导入 Verilog / Liberty / JSON", sub: "Import", run: () => $("import").click() },
        { label: "打开内置演示示例", sub: "Demo", run: () => $("demo").click() }
      );
      if (canGoUpScope()) cmds.unshift({ label: "返回上一级模块", sub: "Ctrl+E", run: () => goUpScope() });
    }
    for (const cmd of cmds) yield { category: "命令", ...cmd };
  }
});
// A native modal in a parked (visibility:hidden/inert) editor locks the shell.
function toggleWorkspacePalette() {
  if (editorParked()) {
    const doc = $("verdiWorkspace").querySelector("iframe")?.contentDocument;
    doc?.dispatchEvent(new Event("dc-toggle-workspace-palette"));
    return; // Never fall back to the hidden editor, including during iframe boot.
  }
  if (document.querySelector("dialog[open]:not(#commandPalette)")) return;
  if (commandPalette.isOpen()) commandPalette.close(); else commandPalette.open();
}
if (liveKdbMode) document.addEventListener("dc-toggle-workspace-palette", toggleWorkspacePalette);
$("openCommandPalette").onclick = toggleWorkspacePalette;

// ============ Verdi Read-Only Live Workspace ============
const liveKnown = new Map(), liveExpanded = new Set(), liveParent = new Map();
let liveContext = null, liveActive = "", livePending = "", liveSeq = 0;
let liveFocusSeq = 0, liveFocusBusy = false, liveFocusOpening = false;
function updateLiveFocusControls() {
  if (!liveKdbMode) return;
  const ready = Boolean(liveContext && !liveContext.offline && liveActive && !livePending && !liveFocusOpening);
  $("liveFocusFromFallback").hidden = Boolean(liveContext?.offline);
  $("liveFocusPanel").hidden = !ready;
  $("liveFocusNet").disabled = !ready;
  $("liveFocusSubmit").disabled = !ready || liveFocusBusy;
  $("liveFocusFromFallback").disabled = !ready;
}
function clearLiveFocus() {
  ++liveFocusSeq; liveFocusBusy = false;
  $("liveFocusForm").setAttribute("aria-busy", "false");
  $("liveFocusNet").value = "";
  $("liveFocusResult").replaceChildren(); $("liveFocusResult").hidden = true;
  $("liveFocusStatus").textContent = ""; $("liveFocusStatus").classList.remove("warn");
}
function liveFocusMessage(message, error = false) {
  $("liveFocusStatus").textContent = message; $("liveFocusStatus").classList.toggle("warn", error);
}
const liveFocusDirection = { input: "输入", output: "输出", inout: "双向", npiNlInput: "输入", npiNlOutput: "输出", npiNlInout: "双向" };
const liveFocusReasons = {
  outside_scope: "端点不在当前层和直属子模块", unsupported_endpoint: "不支持该端点类型",
  wrong_direction: "端点方向与驱动/负载角色不一致", range_mismatch: "端点位宽或声明范围不一致",
  unverified_net: "无法核实端点属于此完整网络", duplicate: "重复端点",
  endpoint_limit: "端点超过本次处理上限", conflicting_roles: "同一端点同时报告为驱动和负载"
};
function liveFocusRange(x) {
  const range = x?.range;
  return Number.isInteger(x?.width) && x.width > 0
    ? (Array.isArray(range) && range.length === 2 && range.every(Number.isInteger) ? "[" + range.join(":") + "] · " : "") + x.width + " 位"
    : "位宽未核实";
}
function paintLiveFocusResult(data) {
  const host = $("liveFocusResult"); host.replaceChildren();
  const name = txtHtml("h3", data.net.path); name.title = data.net.path;
  host.append(name, txtHtml("p", liveFocusRange(data.net) + " · 只读端点报告"));
  const omissions = Array.isArray(data.omissions) ? data.omissions : [];
  const omitted = omissions.some(x => !x || !Number.isInteger(x.count) || x.count > 0);
  for (const [ids, role, title] of [["drivers", "driver", "驱动端"], ["loads", "load", "负载端"]]) {
    const rows = data[ids], observed = data.observed?.[role], hasCount = Number.isInteger(observed) && observed >= rows.length;
    const section = txtHtml("section", "");
    section.append(txtHtml("h4", title + " · 已核实 " + rows.length + (hasCount ? " / NPI 观察 " + observed : "")));
    if (!rows.length) {
      section.append(txtHtml("p", hasCount && observed === 0 && !omitted ? "本次查询未观察到" + title + "。" : "本次没有可核实的" + title + "。"));
    } else {
      const list = txtHtml("ul", "");
      for (const row of rows) {
        const item = txtHtml("li", ""), path = txtHtml("code", row.path || "端点路径未提供");
        const info = [row.owner ? "所属：" + row.owner : "", row.pin ? "引脚：" + row.pin : "", row.direction ? (Object.hasOwn(liveFocusDirection, row.direction) ? liveFocusDirection[row.direction] : row.direction) : "", liveFocusRange(row)].filter(Boolean).join(" · ");
        item.append(path, txtHtml("small", info)); list.append(item);
      }
      section.append(list);
    }
    host.append(section);
  }
  if (omitted) {
    const list = txtHtml("ul", "");
    for (const item of omissions) if (item && item.count !== 0) list.append(txtHtml("li", (Object.hasOwn(liveFocusReasons, item.reason) ? liveFocusReasons[item.reason] : String(item.reason ?? "未说明原因")) + "：" + String(item.count ?? "未核实")));
    const details = txtHtml("details", ""); details.open = true;
    details.append(txtHtml("summary", "未核实 / 省略的端点"), list);
    host.append(details, txtHtml("p", "省略不表示电路断开；只列出本次已核实的端点。"));
  }
  host.hidden = false;
}
$("liveFocusFromFallback").onclick = () => {
  if ($("liveFocusFromFallback").disabled) return;
  if (shell.classList.contains("hide-right")) togglePanel("right", true);
  $("liveFocusNet").focus(); $("liveFocusPanel").scrollIntoView({ block: "nearest" });
};
$("liveFocusForm").onsubmit = async event => {
  event.preventDefault();
  if (!liveKdbMode || $("liveFocusSubmit").disabled) return;
  const context = liveContext, scope = liveActive, entered = $("liveFocusNet").value.trim();
  const prefix = scope + ".", leaf = entered.startsWith(prefix) ? entered.slice(prefix.length) : entered;
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*(?:\[-?\d{1,9}:-?\d{1,9}\])?$/.test(leaf)) {
    $("liveFocusResult").replaceChildren(); $("liveFocusResult").hidden = true;
    liveFocusMessage("请输入当前层声明的完整网络名。", true); return;
  }
  const net = prefix + leaf;
  if (net.length > 1024) { liveFocusMessage("网络路径太长。", true); return; }
  const generation = ++liveFocusSeq;
  const current = () => generation === liveFocusSeq && context === liveContext && scope === liveActive && !livePending && !liveFocusOpening;
  liveFocusBusy = true; updateLiveFocusControls(); $("liveFocusForm").setAttribute("aria-busy", "true");
  $("liveFocusResult").replaceChildren(); $("liveFocusResult").hidden = true;
  liveFocusMessage("正在从 KDB 读取此网络的端点…");
  try {
    const data = await api("verdi-live/focus", { session: context.session, revision: context.revision, scope, net });
    if (!current()) return;
    if (data.session !== context.session || data.revision !== context.revision || data.root !== context.root || data.scope !== scope || data.net?.path !== net || data.read_only !== true || !Array.isArray(data.drivers) || !Array.isArray(data.loads))
      throw Error("结果不属于当前只读作用域。请重新查询。");
    paintLiveFocusResult(data); liveFocusMessage("查询完成。");
  } catch (err) { if (current()) liveFocusMessage(err.message, true); }
  finally { if (current()) { liveFocusBusy = false; updateLiveFocusControls(); $("liveFocusForm").setAttribute("aria-busy", "false"); } }
};

const liveDialog = $("liveKdbDialog");
let livePickerSeq = 0, pickerOpenSeq = 0, pickerBusy = false, pickerCanSubmit = false;
function syncPickerButtons() {
  $("openOfflineKdb").disabled = pickerBusy;
  $("submitLiveKdb").disabled = pickerBusy || !pickerCanSubmit;
}
liveDialog.addEventListener("close", () => {
  // A close event from the previous presentation can queue behind a reopen.
  if (liveDialog.open) return;
  ++livePickerSeq; ++pickerOpenSeq; pickerBusy = false; liveFocusOpening = false;
  syncPickerButtons(); updateLiveFocusControls(); syncOfflineArrange();
});
// Replacement opens supersede navigation, not the currently displayed project.
// Stop the pending indicator now: an invalid/canceled replacement must allow
// that very same child to be requested again. No geometry/cache reset here.
function startPickerOpen() {
  const stamp = ++pickerOpenSeq, picker = livePickerSeq;
  if (livePending) {
    ++liveSeq; livePending = ""; drawLiveTree(); syncOfflineArrange(); pictureWires.sync();
    if (liveActive) status(liveLabel() + " · " + liveActive);
  }
  pickerBusy = true; liveFocusOpening = true; clearLiveFocus(); updateLiveFocusControls();
  syncPickerButtons(); liveError();
  return () => stamp === pickerOpenSeq && picker === livePickerSeq && liveDialog.open;
}
function finishPickerOpen() {
  pickerBusy = false; liveFocusOpening = false; syncPickerButtons(); updateLiveFocusControls(); syncOfflineArrange();
}
function liveError(message = "") { $("liveKdbError").textContent = message; $("liveKdbError").hidden = !message; }

function drawLiveTree(focusPath, focusKind) {
  const host = $("hierarchy"), scroll = host.scrollTop; if (!liveContext) return;
  const hq = ($("hierarchyFilter")?.value || "").trim().toLowerCase();
  const list = document.createElement("ul"); list.className = "hierarchy-list";
  let restore = null, remaining = 1200;
  function build(entry, at) {
    if (--remaining < 0) return;
    const children = liveKnown.get(entry.scope), expanded = liveExpanded.has(entry.scope);
    const matches = !hq || entry.name.toLowerCase().includes(hq) || (entry.definition || "").toLowerCase().includes(hq);
    if (!matches && !expanded) return;
    const node = document.createElement("li"); node.dataset.liveScope = entry.scope;
    const row = document.createElement("div"); row.className = "hierarchy-row";
    if (!children || children.length) {
      const toggle = btn("", () => {
        if (!children) { loadLiveScope(entry.scope, true, "toggle"); return; }
        if (expanded) liveExpanded.delete(entry.scope); else liveExpanded.add(entry.scope);
        drawLiveTree(entry.scope, "toggle");
      });
      toggle.className = "hierarchy-disclosure"; toggle.append(icon("chevron"));
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.setAttribute("aria-label", (expanded ? "折叠 " : "展开 ") + entry.name);
      if (focusPath === entry.scope && focusKind === "toggle") restore = toggle;
      row.append(toggle);
    } else { const spacer = document.createElement("span"); spacer.className = "hierarchy-placeholder"; row.append(spacer); }
    const label = btn(entry.name, () => loadLiveScope(entry.scope, true, "label"));
    label.className = "hierarchy-label"; label.prepend(icon("cube"));
    label.title = entry.scope + (entry.definition ? " : " + entry.definition : "");
    if (liveActive === entry.scope) label.setAttribute("aria-current", "location");
    if (livePending === entry.scope) label.setAttribute("aria-busy", "true");
    if (entry.definition && entry.name !== entry.definition) { const tag = txtHtml("small", entry.definition); tag.className = "hierarchy-def"; label.append(tag); }
    row.addEventListener("keydown", e => {
      const button = e.target.closest("button"); if (!button || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (!e.repeat) button.click(); return; }
      const find = (scope, part = ".hierarchy-label") => [...host.querySelectorAll("[data-live-scope]")].find(n => n.dataset.liveScope === scope)?.firstElementChild.querySelector(part);
      if (e.key === "ArrowRight") { e.preventDefault(); if (!expanded) row.querySelector(".hierarchy-disclosure")?.click(); else if (children?.[0]) find(children[0].scope)?.focus(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); if (expanded && children?.length) row.querySelector(".hierarchy-disclosure")?.click(); else find(liveParent.get(entry.scope))?.focus(); }
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); const labels = [...host.querySelectorAll(".hierarchy-label")], i = labels.indexOf(label); labels[i + (e.key === "ArrowUp" ? -1 : 1)]?.focus(); }
    });
    if (focusPath === entry.scope && (focusKind === "label" || !restore)) restore = label;
    row.append(label); node.append(row); at.append(node);
    if (expanded && children?.length) {
      const more = document.createElement("ul"); more.className = "hierarchy-list"; node.append(more);
      for (const child of children) build(child, more);
    }
  }
  build(liveContext.head, list);
  if (remaining < 0) list.append(txtHtml("li", "树显示已达上限；请折叠其他分支。"));
  host.replaceChildren(list); host.scrollTop = scroll;
  restore?.focus({ preventScroll: true });
}

const liveFallbackReasons = { child_limit: "实例数超过单层绘制上限", pin_limit: "引脚数超过单层绘制上限", bit_limit: "总线位元数量超过单层绘制上限", metadata_limit: "元数据超过读取预算", byte_limit: "原始数据超过读取大小上限", view_byte_limit: "生成的视图超过大小上限" };
const livePrimitiveNames = { npiNlMuxCell: "多路选择器 (MUX)", npiNlFlipFlopCell: "触发器 (FF)", npiNlLatchCell: "锁存器", npiNlAdderCell: "加法器", npiNlMinusCell: "减法器", npiNlSubCell: "减法器", npiNlMulCell: "乘法器", npiNlSraCell: "算术右移", npiNlSlaCell: "算术左移", npiNlAndCell: "与逻辑", npiNlLogOrCell: "逻辑或", npiNlEqCompCell: "等于比较", npiNlGreateCompCell: "大于比较", npiNlLessCompCell: "小于比较", npiNlUnsignedCell: "无符号转换", npiNlAssignCell: "赋值" };
const liveGeometryBySession = new WeakMap();
// Only explicitly edited layers survive the renderer LRU. Format excludes
// transient routes/objects, undo stacks, and actual electrical connectivity.
const offlineDrawingStates = new WeakMap();
let offlineDrawingReading = false;
const OFFLINE_DRAWING_MAX_BYTES = 16 * 1024 * 1024;
function offlineDrawingReady() {
  return !!(liveKdbMode && liveContext?.offline && liveContext.fingerprint && !livePending && !pickerBusy && !drag && !offlineDrawingReading);
}
function saveEditedDrawingLayer(freezeRoutes=false) {
  if (!liveContext?.offline || !liveGeometry || !liveActive) return;
  let states=offlineDrawingStates.get(liveContext);
  if (!states) offlineDrawingStates.set(liveContext,states=new Map());
  // A move can preserve route bends using replay data, not wireLayout. Keep
  // that display-only result, without duplicating it for figure-only edits.
  const cached=freezeRoutes ? replayedOfflineRoutes() : null;
  states.set(liveActive,cached ? {...liveGeometry,wireLayout:cached} : liveGeometry);
}
function drawingWireState(visual) {
  const out={};
  for (const k of ["reroute","clearRoutes","routes","junctions","figures","wireLayout"]) {
    if (visual[k] != null) out[k]=visual[k];
  }
  for (const k of ["cells","ports"]) if (visual[k]) out[k]=[...visual[k]];
  return out;
}
function restoreDrawingState(geometry) {
  const state={reroute:false,...geometry};
  for (const k of ["cells","ports"]) if (state[k]) state[k]=new Map(state[k]);
  return state;
}
$("offlineSaveDrawing").onclick=() => {
  if (!offlineDrawingReady()) return;
  try {
    const scopes=Object.create(null);
    for (const [key,visual] of offlineDrawingStates.get(liveContext) ?? []) scopes[key]={geometry:drawingWireState(visual)};
    for (const [key,picture] of pictureWires.exportDrawing(liveContext)) (scopes[key] ??= {}).picture=picture;
    const text=encodeDrawing(liveContext.fingerprint, scopes, bookmarks.exportDrawing());
    if (new Blob([text]).size > OFFLINE_DRAWING_MAX_BYTES) throw Error("图稿超过 16 MiB，未导出。");
    download("Digital-Canvas.canvas-drawing.json",text,"application/json");
    status("图稿已保存 · 不包含 RTL 或 KDB 文件");
  } catch (error) { status("无法保存图稿：" + error.message,true); }
};
$("offlineLoadDrawing").onclick=() => {
  if (!offlineDrawingReady()) return;
  const input=$("offlineDrawingFile"); input.value=""; input.click();
};
$("offlineDrawingFile").onchange=async () => {
  const file=$("offlineDrawingFile").files[0], context=liveContext, scopeAtStart=liveActive;
  if (!file || !offlineDrawingReady()) return;
  offlineDrawingReading=true; syncOfflineArrange();
  try {
    if (!file.size || file.size>OFFLINE_DRAWING_MAX_BYTES) throw Error("图稿为空或超过 16 MiB。");
    const text=await file.text();
    if (context!==liveContext || scopeAtStart!==liveActive || livePending || pickerBusy || drag)
      throw Error("快照或层级已切换，请重新载入图稿。");
    const incoming=decodeDrawing(text,context.fingerprint);
    const scopes=Object.entries(incoming.scopes);
    if (scopes.some(([key])=>!context.drawingScopes.has(key)) ||
        incoming.bookmarks.some(mark=>!context.drawingScopes.has(mark.scope)))
      throw Error("图稿引用了此快照中不存在的层级。");
    const states=new Map(), picture=[];
    for (const [key,row] of scopes) {
      if (row.geometry) states.set(key,restoreDrawingState(row.geometry));
      if (row.picture) picture.push([key,row.picture]);
    }
    if ((offlineDrawingStates.get(context)?.size || pictureWires.exportDrawing(context).length || bookmarks.exportDrawing().length) &&
        !window.confirm("载入图稿会替换当前快照会话的整理、标注和书签，不会改动原始快照。继续吗？")) return;
    cancelOfflineDrag(); cancelRouteDrag(); setMode("pointer");
    offlineDrawingStates.set(context,states);
    liveGeometryBySession.delete(context); offlineFigureDrafts.delete(context); offlinePaintRoutes.clear();
    pictureWires.importDrawing(context,picture); bookmarks.importDrawing(incoming.bookmarks);
    if (liveGeometryBase) {
      liveGeometry=states.get(liveActive) ?? {reroute:false};
      liveGeometryHistory={past:[],future:[]};
      selectedFigure=""; paintLiveGeometry(); rememberLiveGeometry(); sketch(); inspector();
    }
    status("已载入图稿 · 原始 KDB 和网表未改动");
  } catch (error) { status("未载入图稿：" + error.message,true); }
  finally { offlineDrawingReading=false; syncOfflineArrange(); }
};
// Separate lightweight user-authored figures from the bounded view cache. An
// evicted scope must not retain cell positions, routes, SVG nodes or scenes.
const offlineFigureDrafts = new WeakMap();
function shelveOfflineFigures(session, scope, entry) {
  const current = entry.state.figures;
  const compact = stack => {
    let last=current;
    const out=[];
    for (let i=stack.length-1; i>=0; --i) {
      const figures=stack[i].figures;
      if (figures!==last) { out.push({reroute:false,figures}); last=figures; }
    }
    return out.reverse();
  };
  const past=compact(entry.history.past), future=compact(entry.history.future);
  if (!current && !past.length && !future.length) return;
  let drafts=offlineFigureDrafts.get(session);
  if (!drafts) { drafts=new Map(); offlineFigureDrafts.set(session,drafts); }
  drafts.set(scope,{state:{reroute:false,figures:current},history:{past,future}});
}
let liveGeometry = null, liveGeometryBase = null, liveGeometryHistory = null, offlineArrange = false;
function canArrangeOffline() {
  return Boolean(liveKdbMode && liveContext?.offline && offlineArrange && liveGeometry && !livePending);
}
const bookmarks = mountViewBookmarks({
  context: () => liveContext, scope: () => liveActive,
  ready: () => !!(liveKdbMode && liveContext?.offline && !livePending && !pickerBusy && !drag),
  hasDiagram: () => !!liveGeometry,
  capture: () => {
    if (wheelFrame) flushWheelView();
    stopCamera();
    return {x: box[0] + box[2]/2, y: box[1] + box[3]/2, scale: prevScale};
  },
  jump: mark => {
    if (mark.scope !== liveActive) return loadLiveScope(mark.scope, true, null, mark);
    if (!liveGeometry) return status("本层没有可恢复的电路图。", true);
    fitted = false; centerView(mark.scale, mark.x, mark.y);
  }
});
function syncOfflineArrange() {
  bookmarks.sync();
  for (const id of ["offlineSaveDrawing","offlineLoadDrawing"]) {
    const el=$(id); el.hidden=!(liveKdbMode && liveContext?.offline && liveContext.fingerprint);
    el.disabled=!offlineDrawingReady();
  }
  const visible = Boolean(liveContext?.offline), button = $("offlineArrange");
  canvas.classList.toggle("offline-arrange", canArrangeOffline());
  button.hidden = !visible; button.disabled = !liveGeometry || !!livePending;
  button.setAttribute("aria-pressed", String(canArrangeOffline()));
  const tools = $("figureTools");
  if (liveKdbMode) {
    tools.classList.remove("editor-only");
    tools.hidden = !canArrangeOffline();
    if (!canArrangeOffline()) {
      figureTool = ""; canvas.dataset.figureTool = ""; $("figureTool").value = ""; tools.dataset.active = "false";
      selectedFigure = ""; draftFigure = null;
    }
  }
  $("offlineUndo").hidden = $("offlineRedo").hidden = !visible;
  $("offlineUndo").disabled = !liveGeometryHistory?.past.length || !!livePending;
  $("offlineRedo").disabled = !liveGeometryHistory?.future.length || !!livePending;
}
function rememberLiveGeometry() {
  if (!liveContext || !liveGeometry) return;
  let cache = liveGeometryBySession.get(liveContext);
  if (!cache) { cache = new Map(); liveGeometryBySession.set(liveContext, cache); }
  cache.delete(liveActive); cache.set(liveActive, { state: liveGeometry, history: liveGeometryHistory });
  // Bound cached view state. Only the active session can access any entries.
  if (cache.size > (liveContext.offline ? 64 : 16)) {
    const oldest=cache.keys().next().value;
    if (liveContext.offline) shelveOfflineFigures(liveContext,oldest,cache.get(oldest));
    cache.delete(oldest);
  }
}
function paintLiveGeometry() {
  if (!liveGeometry || !liveGeometryBase) return;
  s.figures = {...(liveGeometry.figures ?? liveGeometryBase.figures)};
  for (const c of s.cells) c.xy = (liveGeometry.cells?.get(c.name) ?? liveGeometryBase.cells.get(c.name))?.slice();
  for (const p of s.ports) p.xy = (liveGeometry.ports?.get(p.name) ?? liveGeometryBase.ports.get(p.name))?.slice();
  s.wire_routes = { ...(liveGeometry.clearRoutes ? {} : liveGeometryBase.routes), ...liveGeometry.routes };
  s.wire_junctions = { ...(liveGeometry.clearRoutes ? {} : liveGeometryBase.junctions), ...liveGeometry.junctions };
  for (const k of Object.keys(s.wire_routes)) if (!s.wire_routes[k]) delete s.wire_routes[k];
  for (const k of Object.keys(s.wire_junctions)) if (!s.wire_junctions[k]) delete s.wire_junctions[k];
}
function restoreLiveGeometry(report) {
  const full = report.hierarchy_only !== true && s.cells.length <= 600;
  s.cells = s.cells.map(c => ({ ...c })); s.ports = s.ports.map(p => ({ ...p }));
  const drafts=full && liveContext?.offline ? offlineFigureDrafts.get(liveContext) : null;
  const cached = liveGeometryBySession.get(liveContext)?.get(liveActive) ?? drafts?.get(liveActive);
  drafts?.delete(liveActive);
  const authored=liveContext?.offline && offlineDrawingStates.get(liveContext)?.get(liveActive);
  liveGeometry = full ? (liveGeometryBySession.get(liveContext)?.get(liveActive)?.state ?? authored ?? cached?.state ?? { reroute: false }) : null;
  liveGeometryHistory = full && liveContext?.offline ? (cached?.history ?? { past: [], future: [] }) : null;
  liveGeometryBase = full ? { figures: {...s.figures}, cells: new Map(s.cells.map(c => [c.name,c.xy])),
    ports: new Map(s.ports.map(p => [p.name,p.xy])), routes: s.wire_routes, junctions: s.wire_junctions } : null;
  if (liveContext?.offline) paintLiveGeometry();
  else if (liveGeometry?.cells) {
    for (const c of s.cells) if (liveGeometry.cells.has(c.name)) c.xy=liveGeometry.cells.get(c.name).slice();
    for (const p of s.ports) if (liveGeometry.ports.has(p.name)) p.xy=liveGeometry.ports.get(p.name).slice();
  }
  syncOfflineArrange();
  for (const [key, eligible] of [["liveAutoLayout", s.cells.length || s.ports.length], ["liveReroute", s.edges.length]]) {
    const b = $(key); b.hidden = false; b.disabled = !full || !eligible;
  }
}
// Rebuild from the first painted polyline, never from an earlier drag's leads.
// Only frozen cache entries carry this reference. A fresh layout, route edit or
// change of terminal geometry starts a new baseline.
function projectOfflinePath(record, A, B, S, T, contacts, rects, index) {
  const base=record.base ?? {path:record.path,taps:record.taps,relaxed:record.relaxed};
  const {path,taps}=base, p=path[0], q=path.at(-1);
  const same=(a,b)=>a[0]===b[0] && a[1]===b[1];
  const direction=(a,b)=>[Math.sign(b[0]-a[0]),Math.sign(b[1]-a[1])];
  if (record.trunk) { A=p; S=direction(p,path[1]); }
  if (same(p,A) && same(q,B)) return {...record,...base,base};

  // The branch budget stops before the grid search. Escape along both
  // normals, even if no clear channel exists in this local window.
  const connect=(a,b,s,t,previous,spread=0)=>{
    // Preserve clear lanes, particularly between parallel gate inputs.
    if (previous.length===4) {
      const lane=compactOrthogonal(routeBody(...a,...b,simpleRouteSpec(previous)));
      const clear=(u,v,n)=>(v[0]-u[0])*n[0]+(v[1]-u[1])*n[1]>=12;
      if (validManualConnector(lane,s,t,rects) && clear(a,lane[1],s) && clear(b,lane.at(-2),t))
        return lane;
    }
    if (same(direction(a,b),s) && same(direction(b,a),t) && validManualConnector([a,b],s,t,rects)) return [a,b];
    const gap=(b[0]-a[0])*s[0]+(b[1]-a[1])*s[1];
    const short=gap>=6 && gap<30 && s[0]===-t[0] && s[1]===-t[1];
    const offset=(z,n)=>short ? [z[0]+gap*n[0]/2,z[1]+gap*n[1]/2] :
      exteriorLead(z,n,rects) ?? [z[0]+15*n[0],z[1]+15*n[1]];
    const start=offset(a,s), end=offset(b,t);
    const search=boxes=>obstacleRoute(start,end,s,t,boxes,[],null,{branch:true},spread);
    const body=search(rects) ?? search([]);
    const route=compactOrthogonal([a,...body,b]);
    return route.length>1 ? route : [a,start,b];
  };

  // A child can land inside a segment without creating a parent vertex.
  // Hold the span between the outermost contacts, including both T rays.
  let first,last;
  const hold=(point,before,after)=>{
    const order=before+drawnLength([path[before],point])/drawnLength([path[before],path[before+1]]);
    if (!first || order<first.order) first={point,before,order};
    if (!last || order>last.order) last={point,after,order};
  };
  const vertex=i=>{if (i>0 && i<path.length-1) hold(path[i],i-1,i+1);};
  if (record.manual || record.free) { vertex(1); vertex(path.length-2); }
  for (const i of taps) vertex(i);
  for (const z of contacts ?? []) {
    const i=spanning(path,z);
    if (i) hold(z,i-1,i);
    else vertex(path.findIndex(v=>same(v,z)));
  }
  if (!first) return {...record,base,path:connect(A,B,S,T,path,index),taps,relaxed:true};

  // Splice only the private ends that moved. Omit temporary cuts inside
  // straight runs so a mid-segment child is still replayable by spanning().
  const from=same(p,A) ? 1 : first.before+1, to=same(q,B) ? path.length-1 : last.after;
  const head=same(p,A) ? [p] : connect(A,first.point,S,direction(first.point,path[first.before]),
    [...path.slice(0,from),first.point]).slice(0,-1);
  const tail=same(q,B) ? [q] : connect(last.point,B,direction(last.point,path[last.after]),T,
    [last.point,...path.slice(to)]).slice(1);
  return {...record,base,path:[...head,...path.slice(from,to),...tail],
    taps:taps.map(i=>i===0?0:i+head.length-from),relaxed:true};
}
function projectedMoveRoutes(scene, kind, name, x, y) {
  const layout=captureOfflineRoutes(scene), keys=[], points=new Map(), contacts=new Map();
  const cell=kind==="c" ? renderedCells.get(name) : null;
  const rects=scene.tightObstacles.slice();
  // Use the same absolute pin coordinates as sketch(), including fractional
  // symbol offsets. This also makes the frozen replay's endpoint check exact.
  if (cell) {
    const [w,h]=cell.c.dim;
    rects[scene.data.cells.indexOf(cell.c)]=[x-3,y-3,x+w+3,y+h+3];
    for (const {p,x:px,y:py} of cellPins(cell.c,cell.rows))
      points.set(idKey("c",name,p.name),[x+px,Number((y+py).toFixed(6))]);
  } else points.set(idKey("p",name,name),[x,Number(y.toFixed(6))]);
  const tip=(pin,key)=>{
    const pos=points.get(key);
    if (!pos) return pin.tip;
    const g=terminalGeometry(...pos,renderedPoints.get(key)[2],monochrome);
    return [g.wireX,g.wireY];
  };
  const addContact=(owner,z)=>{
    if (!contacts.has(owner)) contacts.set(owner,new Set());
    contacts.get(owner).add(z);
  };
  for (const {owner,point} of scene.dots) addContact(owner,point);
  for (const [k,r] of scene.routes) {
    if (r.supportKey) addContact(r.owner,r.path[0]);
    if (r.edge.some(ep=>ep[0]===kind && ep[1]===name)) keys.push(k);
  }
  for (const key of keys) {
    const r=scene.routes.get(key), record=layout[key];
    if (!record) continue;
    const [a,b]=r.edge.map(ep=>idKey(...ep)), source=scene.pins.get(a), target=scene.pins.get(b);
    if (!source || !target) {delete layout[key];continue;}
    const A=tip(source,a), B=tip(target,b);
    if (record.stubs) {
      const base=record.base ?? {stubs:record.stubs}, [p,q,u,v]=base.stubs;
      const offset=(tip,stub,ep)=>[stub[0]+(tip[0]-ep[0]),stub[1]+(tip[1]-ep[1])];
      layout[key]={...record,base,stubs:[A,offset(A,q,p),B,offset(B,v,u)]};
    } else if (!record.trunk || points.has(b)) {
      layout[key]=projectOfflinePath(record,A,B,source.normal,target.normal,contacts.get(r.owner),rects,r.index);
    }
  }
  return {layout,keys,kind,name,points};
}
// Repaint only moved components and their incident conductors. The RTL
// graph, unchanged SVG nodes, and existing T locations are untouched.
function patchOfflineMove(scene, move) {
  if (!scene || scene.data!==s || !svgLayers.wires?.isConnected) return false;
  const { layout,keys,kind,name,points }=move;
  const owner=ownerKey(kind,name), cell=kind==="c"?renderedCells.get(name):null;
  const port=kind==="p"?s.ports.find(p=>p.name===name):null;
  if ((!cell && !port) || keys.some(k=>!layout[k])) return false;
  const translate=(el,dx,dy)=>{
    if (dx || dy) el.setAttribute("transform",`translate(${dx} ${dy})`);
    else el.removeAttribute("transform");
  };
  if (cell) {
    const i=s.cells.indexOf(cell.c), [x,y]=cell.c.xy, [w,h]=cell.c.dim;
    translate(cell.groupEl,x-cell.domX,y-cell.domY);
    scene.obstacles[i]=[x-8,y-8,x+w+8,y+h+8]; scene.tightObstacles[i]=[x-3,y-3,x+w+3,y+h+3];
  }
  if (port) port.drawXY=port.xy.slice();
  for (const el of scene.pinsByOwner.get(owner) ?? []) {
    const key=el.dataset.endpointKey, r=renderedPinEls.get(key), p=renderedPoints.get(key);
    [p[0],p[1]]=points.get(key);
    r.x=p[0]; r.y=p[1];
    translate(el,r.x-r.domX,r.y-r.domY);
    const g=terminalGeometry(...p,monochrome), pin=scene.pins.get(key);
    if (pin) pin.tip=[g.wireX,g.wireY];
  }
  const previousLayers=svgLayers.wires;
  const appendHit=(key,i,hit)=>{
    const node=sv("path",{d:pathPoints([hit.p,hit.q]),fill:"none",stroke:"transparent","stroke-width":12,
      "pointer-events":"stroke","data-editor-only":"yes","data-route-hit":key,"data-route-segment":i,
      "data-route-axis":hit.move?.axis??"",style:"cursor:"+routeCursor(hit)});
    node.addEventListener("pointerdown",e=>{if(mode==="pointer"&&!figureTool)selectRouteLeg(e,key,hit)});
    previousLayers.append(node);
  };
  const fullPrefix=r=>{
    const parts=[], visited=new Set([r.key]);
    for (let z=r; z?.supportKey;) {
      const lead=scene.routes.get(z.supportKey), at=z.path[0];
      if (!lead || visited.has(lead.key)) return [];
      const hook=spanning(lead.path,at) || wireCorner(lead.path,at)?.segment;
      if (!hook) return [];
      parts.unshift(...lead.path.slice(0,hook)); visited.add(lead.key); z=lead;
    }
    return parts;
  };
  for (const k of keys) {
    const r=scene.routes.get(k), stored=layout[k];
    r.base=stored.base;
    if (stored.stubs) r.stubs=stored.stubs;
    else { r.path=stored.path; r.taps=stored.taps; r.relaxed=stored.relaxed; }
    const target=junctionTargets.get(k), edge=renderedEdges.get(k);
    if (!edge) continue;
    const A=scene.pins.get(idKey(...edge.a)), B=scene.pins.get(idKey(...edge.b));
    const a=A.tip, b=B.tip, S=A.normal, T=B.normal;
    const start=a.map((x,i)=>x+A.extension*S[i]), end=b.map((x,i)=>x+B.extension*T[i]);
    Object.assign(edge,{ax:a[0],ay:a[1],bx:b[0],by:b[1],full:r.path,
      geometry:{anchors:[a,start,end,b],S,T,tightObstacles:scene.tightObstacles}});
    for (const [ep,n,side] of [[edge.a,a,edge.ss],[edge.b,b,edge.ts]])
      scene.endsByOwner.get(ownerKey(ep[0],ep[1]))?.set(idKey(...ep),[n[0],n[1],side]);
    if (r.stubs) edge.blocked=[r.stubs[1],r.stubs[3]];
    if (target) { target.path=r.path; target.end=b; }
    if (edge.branch) {
      const prefix=fullPrefix(r);
      const full=compactOrthogonal([start,...prefix.slice(1),...r.path.slice(0,-1),end]);
      if (prefix.length && full.length>=2 && full.length<=MAX_TRACKS+3) {
        const bend=simpleRouteSpec(full);
        if (!bend.tracks.length) bend.tracks.push(full[1][bend.first==="h"?0:1]);
        editableBranches.set(k,bend);
      } else editableBranches.delete(k);
      edge.branch={...edge.branch,body:r.path};
    }
    const edited=editableBranches.get(k), body=edge.branch ? edited && compactOrthogonal(routeBody(...start,...end,edited)) :
      compactOrthogonal([start,...r.path.slice(1,-1),end]);
    edge.legs=r.stubs ? [{p:r.stubs[0],q:r.stubs[1]},{p:r.stubs[2],q:r.stubs[3]}] :
      body?.length>=2 ? routeLegs(body,edge.branch?r.path:body) : r.path.slice(1).map((q,i)=>({p:r.path[i],q}));
    edge.pathEl.setAttribute("d",r.stubs ?
      `M ${r.stubs[0].join(" ")} L ${r.stubs[1].join(" ")} M ${r.stubs[2].join(" ")} L ${r.stubs[3].join(" ")}` : pathPoints(r.path));
    for (const el of previousLayers.querySelectorAll(`[data-route-hit="${CSS.escape(k)}"]`)) el.remove();
    edge.legs.forEach((leg,i)=>appendHit(k,i,leg));
  }
  // Coalesce moves until an explicit T edit actually needs wire occupancy.
  scene.junctionOccupancyDirty=true;
  if (cell || port) {
    const [x,y]=cell?cell.c.xy:port.xy, [w,h]=cell?cell.c.dim:[50,20];
    const R=Math.max(bounds[0]+bounds[2],x+w+56), B=Math.max(bounds[1]+bounds[3],y+h+56);
    const L=Math.min(bounds[0],x-56), H=Math.min(bounds[1],y-56);
    bounds=[L,H,R-L,B-H];
    scene.visualBoundsDirty=true;
  }
  rebuildOverlay(); pictureWires.sync(); layoutSelectedWireEnds(); scheduleMinimapRender();
  return true;
}
function applyOfflineGeometry(next, message, retained = null) {
  if (!liveContext?.offline || !liveGeometryHistory || livePending) return;
  const h=liveGeometryHistory;
  if (retained) cacheOfflineRoutes(next,retained.layout);
  else if (sceneIndex && next.figures!==liveGeometry.figures && next.wireLayout===liveGeometry.wireLayout &&
      next.cells===liveGeometry.cells && next.ports===liveGeometry.ports) cacheOfflineRoutes(next,captureOfflineRoutes(sceneIndex));
  h.past.push(liveGeometry); if (h.past.length > 20) h.past.shift(); h.future.length=0;
  liveGeometry=next; paintLiveGeometry(); rememberLiveGeometry(); syncOfflineArrange();
  if (!retained || !patchOfflineMove(sceneIndex,retained)) sketch();
  saveEditedDrawingLayer(!!(retained || liveGeometry.cells || liveGeometry.ports || liveGeometry.reroute));
  inspector(); status(message);
}
function stepOfflineGeometry(redo) {
  if (!liveContext?.offline || livePending || drag || !liveGeometryHistory) return;
  const {past,future}=liveGeometryHistory, from=redo?future:past, to=redo?past:future;
  if (!from.length) return;
  to.push(liveGeometry); liveGeometry=from.pop();
  paintLiveGeometry(); rememberLiveGeometry(); syncOfflineArrange(); sketch(); inspector();
  saveEditedDrawingLayer(!!(liveGeometry.cells || liveGeometry.ports));
  status((redo ? "已重做" : "已撤销") + "本层整理 · 只改显示");
}
function cancelOfflineDrag() {
  const d=drag;
  if (!liveKdbMode || !liveContext?.offline) return false;
  if (d?.visual && ["createFigure","moveFigure","resizeFigure","resizeStart"].includes(d.kind)) {
    if (d.key && s?.figures) s.figures[d.key] = d.start;
    drag=null; draftFigure=null; pendingDragEvent=null;
    if (d.pointerId!=null && canvas.hasPointerCapture(d.pointerId)) canvas.releasePointerCapture(d.pointerId);
    clearGuides(); refreshFigureLayer(); rebuildOverlay(); return true;
  }
  if (cancelJunctionDrag() || (d?.offlineEnd && cancelWireEndpoint())) return true;
  if (cancelRouteDrag()) return true;
  const cancelledJunction=Boolean(movingJunction);
  if (cancelledJunction) movingJunction=null;
  if (!d || !(d.cell || d.port || d.junctionDrag)) {
    if (cancelledJunction) { inspector(); refreshVisualStates(); }
    return cancelledJunction;
  }
  retireDragPreview(d); drag=null;
  if (cancelledJunction) { inspector(); refreshVisualStates(); }
  pendingDragEvent=null;
  clearGuides(); updatePanCursor();
  if (d.pointerId!=null && canvas.hasPointerCapture(d.pointerId)) canvas.releasePointerCapture(d.pointerId);
  return true;
}
function routeGestureCurrent(d) {
  return canMoveRoute() && !busy && selectedRoute?.key === d.key && sceneIndex === d.scene &&
    mod === d.module && rev === d.revision && (!d.offlineRoute || liveActive === d.scope);
}
function previewRoute(d, spec) {
  if (!routeGestureCurrent(d)) return;
  const { anchors: [a,[x,y],[u,v],b] } = d.geometry;
  let path = compactOrthogonal([a, ...routeBody(x,y,u,v,spec), b]);
  const value=spec.tracks[d.index];
  d.nextValue=value;
  d.plan ??= fixedOccupancy(sceneIndex,d.key);
  d.error = sharedConflict(d.plan,path,true);
  d.follow = null;
  if (d.error) {
    const body=compactOrthogonal(routeBody(x,y,u,v,d.spec));
    const local=privateTail(d.plan,body,d.leg,d.axis===0 ? d.y : d.x,value);
    if (local) {
      spec=local;
      path=compactOrthogonal([a,...routeBody(x,y,u,v,spec),b]);
      d.error=sharedConflict(d.plan,path,true);
    }
  }
  if (d.error) {
    d.follow = followTrunkTaps(d.plan,path,d.leg,value);
  }
  d.nextSpec = spec;
  d.valid = true;
  if (!d.preview) {
    d.preview = sv("path", { fill:"none", "stroke-width":2.5, "vector-effect":"non-scaling-stroke",
      "stroke-dasharray":"6 3", "pointer-events":"none", "data-editor-only":"yes", "data-route-preview":"yes" });
    if (d.offlineRoute) d.preview.dataset.offlineRoutePreview = "yes";
    svgLayers.overlay.append(d.preview);
  }
  const parent = !liveKdbMode && sceneIndex.routes.get(d.plan.prior.supportKey);
  const visiblePath = parent ? cutBranch(path,parent.path,d.plan.prior.path[0]) : null;
  const previewPaths = [pathPoints(visiblePath||path), ...[...(d.follow?.values() ?? [])].map(r=>pathPoints(r.path))];
  d.preview.setAttribute("d", previewPaths.join(" "));
  d.preview.setAttribute("stroke", d.valid ? paint("accent") : "#e9434e");
  d.preview.dataset.valid = String(d.valid);
}
function finishRoute(d) {
  d.preview?.remove();
  if (!d.moved || !d.nextSpec || !routeGestureCurrent(d)) return;
  if (Math.abs(d.nextValue - d.base) < WIRE_EPS) return;
  saveRoute(d.key, d.edge, d.nextSpec, d.plan, d.follow ? {leg:d.leg,value:d.nextValue} : null);
}
function saveRoute(key, edge, bend, plan = null, follow = null) {
  if (!canMoveRoute() || busy || selectedRoute?.key !== key) return;
  const planFromDrag=!!plan; plan ??= fixedOccupancy(sceneIndex,key);
  let followed = null, materialized = new Map(), attachedEdit=null;
  if (bend) {
    const [a,start,end,b]=renderedEdges.get(key).geometry.anchors;
    const path=compactOrthogonal([a,...routeBody(...start,...end,bend),b]);
    const error=sharedConflict(plan,path,true);
    if (error) followed = follow && followTrunkTaps(plan,path,follow.leg,follow.value);
    if(!liveKdbMode){
      const r=sceneIndex.routes.get(key), parent=sceneIndex.routes.get(r?.supportKey);
      if(parent && r.whole && planFromDrag){
        const tail=cutBranch(path,parent.path,r.path[0]);
        if(tail?.length>=2)attachedEdit={path:tail,trunk:parent.edge,taps:[0],relaxed:true};
      }
      // Old implicit fan-out is just as real visually as an explicitly saved tee.
      if(error && !followed){
        followed=new Map();
        for(const child of sceneIndex.routes.values()) if(child.supportKey===key && child.path.length>=2){
          if(spanning(path,child.path[0])||wireCorner(path,child.path[0])?.distance===0)continue;
          const rebased=rebaseBranch(child.path,path,child.path.at(-1));
          if(rebased?.length>=2)followed.set(child.key,{path:rebased,trunk:r.edge,taps:[0],relaxed:true});
        }
      }
    }else if (error && !followed) materialized=materializeJunctionChildren(sceneIndex,key);
    bend={...bend,free:true,taps:manualTaps(plan,path)};
  }
  const record = !bend && singleAutoRoute(plan);
  if (!bend && !record) { status("没有可用的自动通道，原走线未改。",true); return; }
  const wireLayout = savedLayout(sceneIndex,key,record ? {edge,record} : null);
  const junctionMoves = {};
  for (const [child,row] of followed ?? []) {
    wireLayout[child]=row;
    if (s.wire_junctions?.[child]) junctionMoves[child]=row.path[0];
  }
  for (const [child,row] of materialized) wireLayout[child]=row;
  if(attachedEdit){
    wireLayout[key]=attachedEdit;
    return ops([{op:"route_wire",edge,junction:{trunk:attachedEdit.trunk,anchor:attachedEdit.path[0]},wire_layout:wireLayout}]);
  }
  const drops=[...materialized.keys()];
  if (!liveKdbMode) return ops([{ op: "route_wire", edge, bend, wire_layout:wireLayout, junction_moves:junctionMoves, junction_drops:drops }]);
  if (canArrangeOffline()) {
    applyOfflineGeometry({ ...liveGeometry, wireLayout, routes:{ ...liveGeometry.routes, [key]:bend },
      junctions:{ ...liveGeometry.junctions, [key]:null, ...Object.fromEntries(drops.map(child=>[child,null])),
        ...Object.fromEntries(Object.entries(junctionMoves).map(([child,anchor])=>[child,{trunk:edge,anchor}])) } }, "已调整线段 · 只改显示");
  }
}
function cancelRouteDrag() {
  if (drag?.kind !== "route") return false;
  const d = drag;
  d.preview?.remove();
  drag = null; pendingDragEvent = null;
  if (canvas.hasPointerCapture(d.pointerId)) canvas.releasePointerCapture(d.pointerId);
  clearGuides(); updatePanCursor();
  return true;
}
async function saveJunction(key,trunk,built) {
  if (busy || selectedRoute?.key !== key || (liveKdbMode && !canArrangeOffline())) return false;
  const plan = fixedOccupancy(sceneIndex,key), trunkKey=JSON.stringify(trunk);
  let parent=sceneIndex.routes.get(trunkKey);
  const seen=new Set();
  while (parent?.supportKey && parent.supportKey!==key && !seen.has(parent.key)) {
    seen.add(parent.key); parent=sceneIndex.routes.get(parent.supportKey);
  }
  const dependent=parent?.supportKey===key;
  const repair=dependent ? null : reassignJunctionChildren(plan,built.body,trunkKey);
  const detached=dependent || !repair ? materializeJunctionChildren(sceneIndex,key) : new Map();
  const edge = plan.prior.edge, junction = {trunk,anchor:built.junction};
  const wireLayout = savedLayout(sceneIndex,key,{edge,record:{trunk,path:built.body,taps:[0],relaxed:built.relaxed}});
  const junctions = {...(liveKdbMode ? liveGeometry.junctions : s.wire_junctions),[key]:junction};
  for (const [child,row] of detached) {
    wireLayout[child]=liveKdbMode ? {...row,frozen:true,manual:false,free:false} : row;
    junctions[child]=null;
  }
  for (const [child,row] of repair?.replacements ?? []) {
    wireLayout[child]=row;
    // layout.trunk also carries this visual reparenting in editor mode.
    junctions[child]={trunk:row.trunk,anchor:row.path[0]};
  }
  if (!liveKdbMode) return ops([{op:"route_wire",edge,junction,wire_layout:wireLayout,
    junction_drops:[...detached.keys(),...(repair?.replacements.keys() ?? [])]}]);
  applyOfflineGeometry({...liveGeometry,wireLayout,routes:{...liveGeometry.routes,[key]:null,...Object.fromEntries([...detached.keys()].map(k=>[k,null]))},junctions},
    "已移动 T 形接点 · 原网络和端点不变");
  return true;
}
function cancelJunctionDrag() {
  if (!drag?.junctionDrag) return false;
  const {pointerId}=drag;
  drag=null; movingJunction=null; pendingDragEvent=null;
  if (pointerId!=null && canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
  clearGuides(); updatePanCursor(); inspector(); refreshVisualStates();
  return true;
}
function finishJunctionDrag(d) {
  const action=movingJunction;
  movingJunction=null;
  if (d.scene===sceneIndex && d.module===mod && d.revision===rev && !busy &&
      (liveKdbMode ? canArrangeOffline() && d.scope===liveActive : !s?.verdi_snapshot && !largeEditorOverview()) &&
      d.moved && d.junctionChoice && action && action.key===selectedRoute?.key) {
    const {from,to,pos}=d.junctionChoice;
    if (Math.hypot(pos.point[0]-d.initial[0],pos.point[1]-d.initial[1])>0.5) {
      const built=manualJunction(from,to,pos.point,d.junctionChoice.explicit?pos:null);
      if (built) {
        saveJunction(action.key,to.edge,built).then(ok => {
          if (!ok) { inspector(); refreshVisualStates(); }
        });
        return;
      }
    }
  }
  inspector(); refreshVisualStates();
  if (d.moved) status("接点未移动：需放在同一网络、同一驱动的可布线主线上。");
}
$("offlineArrange").onclick = () => {
  if (!liveContext?.offline || livePending || !liveGeometry) return;
  cancelOfflineDrag();offlineArrange=!offlineArrange;
  syncOfflineArrange();
  if (mode!=="pointer" && offlineArrange) setMode("pointer");
  else { rebuildOverlay(); refreshVisualStates(); }
  pictureWires.sync();
  inspector(); status(offlineArrange ? "整理视图：拖动模块、端口、线段和 T 形接点；仅保留在当前打开的快照会话，SVG 可导出当前外观。" : "已关闭拖动；仍显示本次整理结果。");
};
$("offlineUndo").onclick = () => stepOfflineGeometry(false);
$("offlineRedo").onclick = () => stepOfflineGeometry(true);
function layoutLiveGeometry(view) {
  const cs = view.cells, by = new Map(cs.map(c => [c.name, c])), idx = new Map(cs.map((c, i) => [c.name, i]));
  const adj = cs.map(() => new Set()), links = cs.map(() => []), touched = new Set(), portHits = new Map(), rel = new Map();
  for (const c of cs) { const rows = pinRows(c); rows.op = inferredOperator(c, view.types); rel.set(c.name, new Map(cellPins(c, rows).map(p => [p.p.name, p]))); }
  for (const [a, b] of view.edges) {
    if (a[0] === "c") touched.add(a[1]); if (b[0] === "c") touched.add(b[1]);
    if (a[0] === "c" && b[0] === "c" && by.has(a[1]) && by.has(b[1]) && a[1] !== b[1]) {
      const i = idx.get(a[1]), j = idx.get(b[1]); links[j].push([i, a[2], b[2]]);
      if (by.get(b[1]).rtl_symbol?.group !== "seq") adj[i].add(j);
    } else for (const [p, c] of [[a, b], [b, a]]) if (p[0] === "p" && c[0] === "c" && by.has(c[1])) {
      if (!portHits.has(p[1])) portHits.set(p[1], []); portHits.get(p[1]).push([c[1], c[2]]);
    }
  }
  const seen = new Map(), low = new Map(), stack = [], open = new Set(), parts = [], owner = [];
  function visit(i) {
    const order = seen.size; seen.set(i, order); low.set(i, order); stack.push(i); open.add(i);
    for (const j of adj[i]) { if (!seen.has(j)) { visit(j); low.set(i, Math.min(low.get(i), low.get(j))); } else if (open.has(j)) low.set(i, Math.min(low.get(i), seen.get(j))); }
    if (low.get(i) === order) { let k; const members = []; do { k = stack.pop(); open.delete(k); owner[k] = parts.length; members.push(k); } while (k !== i); parts.push(members); }
  }
  cs.forEach((_, i) => { if (!seen.has(i)) visit(i); });
  const dag = parts.map(() => new Set()), degree = parts.map(() => 0), rank = parts.map(() => 0);
  adj.forEach((to, i) => { for (const j of to) { const x = owner[i], y = owner[j]; if (x !== y && !dag[x].has(y)) { dag[x].add(y); degree[y]++; } } });
  const queue = degree.flatMap((x, i) => x ? [] : [i]);
  for (let q = 0; q < queue.length; q++) { const x = queue[q]; for (const y of dag[x]) { rank[y] = Math.max(rank[y], rank[x] + 1); if (!--degree[y]) queue.push(y); } }
  const cols = [], slot = [], coord = new Map(), ports = new Map();
  for (let i = 0; i < cs.length; i++) if (touched.has(cs[i].name)) { const r = rank[owner[i]]; (cols[r] ??= []).push(i); }
  const incoming = adj.map(() => []); adj.forEach((to, i) => { for (const j of to) incoming[j].push(i); });
  const mid = values => { const a = values.sort((x, y) => x - y); return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2; };
  const lex = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  for (const col of cols) if (col) col.sort((i, j) => lex(cs[i].name, cs[j].name)).forEach((i, p) => { slot[i] = p; });
  for (const forward of [true, false, true, false]) {
    for (const col of (forward ? cols : [...cols].reverse())) {
      if (!col) continue;
      const scores = new Map(col.map(i => { const n = [...(forward ? incoming[i] : adj[i])].filter(j => rank[owner[j]] !== rank[owner[i]]); return [i, n.length ? mid(n.map(j => slot[j])) : slot[i]]; }));
      col.sort((i, j) => scores.get(i) - scores.get(j) || slot[i] - slot[j]).forEach((i, p) => { slot[i] = p; });
    }
  }
  let x = 248, bottom = 0, right = 230;
  for (const col of cols) {
    if (!col) continue; let y = 58, maxW = 0;
    for (const i of col) {
      const c = cs[i], [w, h] = c.dim;
      const ys = links[i].flatMap(([j, out, pin]) => { const prev = cs[j], p = coord.get(prev.name), src = rel.get(prev.name).get(out), dst = rel.get(c.name).get(pin); return p && p[0] < x && src?.edge === "right" && dst?.edge === "left" ? [p[1] + src.y - dst.y] : []; });
      if (ys.length) y = Math.max(y, Math.min(y + 128, mid(ys)));
      coord.set(c.name, [x, y]); bottom = Math.max(bottom, y + h); right = Math.max(right, x + w); y += h + 56; maxW = Math.max(maxW, w);
    }
    x += maxW + 146;
  }
  let sx = 248, sy = bottom ? bottom + 100 : 58, line = 0; const end = 248 + Math.max(780, Math.min(1600, right - 248));
  for (const c of cs.filter(c => !touched.has(c.name)).sort((a, b) => lex(a.name, b.name))) {
    const [w, h] = c.dim; if (sx > 248 && sx + w > end) { sx = 248; sy += line + 50; line = 0; }
    coord.set(c.name, [sx, sy]); right = Math.max(right, sx + w); sx += w + 86; line = Math.max(line, h);
  }
  for (const output of [false, true]) {
    const names = view.ports.filter(p => (p.direction === "output") === output);
    const rows = names.map(p => {
      const hits = (portHits.get(p.name) ?? []).flatMap(([n, pin]) => { const at = coord.get(n), pt = rel.get(n)?.get(pin); return at && pt ? [[at[0] + pt.x, at[1] + pt.y]] : []; });
      const nearest = hits.sort((a, b) => (output ? b[0] - a[0] : a[0] - b[0]) || a[1] - b[1])[0];
      return [p.name, nearest?.[1] ?? Infinity];
    }).sort((a, b) => a[1] - b[1] || lex(a[0], b[0]));
    let prev = 22; for (const [n, wish] of rows) { const y = Number.isFinite(wish) ? Math.max(prev + 20, wish) : prev + 29; ports.set(n, [output ? right + 90 : 145, y]); prev = y; }
  }
  return { cells: coord, ports, reroute: true };
}
function liveRouteOrder(entries, joins, get) {
  if (!liveKdbMode || !liveGeometry?.reroute || Object.keys(joins).length) return entries;
  const families = new Map();
  for (const row of entries) {
    const [index, [a, b]] = row, A = get(a), B = get(b), w = row[1][2];
    const meta = s.wire_signals?.[index], whole = A && B && isWholeEdge(meta, w, A[2], B[2]);
    const key = whole ? JSON.stringify([a, meta?.id ?? A[2].net, w]) : "edge:" + index;
    if (!families.has(key)) families.set(key, []);
    families.get(key).push({ row, d: A && B ? Math.abs(A[0] - B[0]) + Math.abs(A[1] - B[1]) : Infinity });
  }
  const ordered = [...families.values()];
  for (const f of ordered) f.sort((a, b) => b.d - a.d || a.row[0] - b.row[0]);
  return ordered.sort((a, b) => a[0].d - b[0].d || a[0].row[0] - b[0].row[0]).flatMap(f => f.map(x => x.row));
}
function liveVisualCommand(arrange) {
  if (!liveKdbMode || !s || !liveGeometry || livePending) return;
  if (liveContext?.offline) {
    cancelOfflineDrag();
    const next=arrange ? {...liveGeometry,...layoutLiveGeometry(s)} : { ...liveGeometry, reroute: true };
    applyOfflineGeometry({ ...next, wireLayout:null, clearRoutes:true, routes:{}, junctions:{} },
      (arrange ? "已自动布局并布线" : "已按当前位置重新布线") + " · " + liveActive + " · 仅更改显示");
    if (arrange) fit();
    return;
  }
  if (arrange) {
    liveGeometry = layoutLiveGeometry(s);
    for (const c of s.cells) c.xy = liveGeometry.cells.get(c.name).slice();
    for (const p of s.ports) p.xy = liveGeometry.ports.get(p.name).slice();
  } else liveGeometry.reroute = true;
  rememberLiveGeometry(); sketch(); if (arrange) fit();
  const blocked = canvas.querySelectorAll("[data-route-blocked]").length;
  status((arrange ? "已自动布局并布线" : "已按当前位置重新布线") + " · " + liveActive + " · 仅更改显示" + (blocked ? " · " + blocked + " 条受阻，见诊断" : ""));
}
$("liveAutoLayout").onclick = () => liveVisualCommand(true);
$("liveReroute").onclick = () => liveVisualCommand(false);

function renderLiveFallback(report, view, entries) {
  const isFallback = report.hierarchy_only === true, panel = $("liveHierarchyFallback");
  panel.hidden = !isFallback;
  $("viewport").classList.toggle("live-hierarchy-only", isFallback);
  $("viewport").classList.toggle("live-hierarchy-leaf", isFallback && !view.cells.length);
  $("exportSVG").hidden = isFallback;
  $("exportMenu").hidden = isFallback;
  if (!isFallback) return;
  const counts = report.scope_summary ?? {}, hasChildren = entries.length > 0;
  const exact = counts.hierarchy_exact === true, shown = counts.shown_hierarchy ?? entries.length;
  $("liveHierarchyScopeNote").textContent = exact && counts.hierarchical_children === 0 ? "这一层没有下一级模块，可查看原语统计。" : hasChildren ? "可继续打开左侧层级中的模块。画布上的模块框不表示连线。" : "本次未读取到可显示的下一级模块。";
  $("liveHierarchyLimit").textContent = (liveFallbackReasons[report.fallback_reason] ?? "本层超过显示预算") + "。本次未生成连线图，这是显示限制，不代表电路断开。";
  const stats = $("liveHierarchyStats"); stats.replaceChildren();
  const addField = (title, val) => { const div = txtHtml("div", ""); div.append(txtHtml("dt", title), txtHtml("dd", String(val))); stats.append(div); };
  const count = (n, isExact) => Number.isInteger(n) && n >= 0 ? (isExact ? String(n) : "至少 " + n) : "未统计";
  addField("直属对象", count(counts.objects, counts.objects_exact === true));
  addField("下一级模块", count(counts.hierarchical_children, exact));
  addField("已列出模块", count(shown, true));
  addField("边界端口", count(counts.port_count, true));
  addField(counts.objects_exact === true && counts.scanned_objects === counts.objects ? "RTL 原语" : "已扫描 RTL 原语", count(counts.rtl_objects, true));
  if (counts.objects_exact !== true || counts.scanned_objects !== counts.objects) addField("已扫描对象", count(counts.scanned_objects, true));
  const kinds = Array.isArray(counts.cell_types) ? counts.cell_types : [];
  $("liveHierarchyPrimitives").hidden = kinds.length === 0; $("liveHierarchyPrimitives").open = false;
  $("liveHierarchyKinds").replaceChildren(...kinds.map(item => txtHtml("li", (Object.hasOwn(livePrimitiveNames, item.kind) ? livePrimitiveNames[item.kind] : item.kind) + "：" + item.count)));
}
let snapshotDownloading = false;
$("downloadKdbSnapshot").onclick = async () => {
  const context = liveContext, scope = liveActive, button = $("downloadKdbSnapshot");
  if (!context || context.offline || !scope || livePending || snapshotDownloading) return;
  if (!(await uiConfirm(`导出当前实例及子层为离线 JSON ZIP？最多 128 个实例，约 3 分钟上限。\n${scope}`, { title: "导出离线 KDB 快照", okText: "开始导出" }))) return;
  snapshotDownloading = true; button.disabled = true; status("正在从 Verdi 导出离线快照…");
  try {
    const r = await fetch(windowApiPath("/api/verdi-live/export"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session: context.session, revision: context.revision, scope }) });
    if (!r.ok) { const error = (await r.json().catch(() => ({}))).error; throw Error(error || "快照导出失败"); }
    const url = URL.createObjectURL(await r.blob()), link = document.createElement("a");
    link.href = url; link.download = "canvas-kdb-snapshot.zip"; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
    status("离线快照已下载。", false, { tone: "success" });
  } catch (err) { status(err.message, true); }
  finally { snapshotDownloading = false; button.disabled = false; }
};
const liveLabel = () => (liveContext?.offline ? "离线 KDB 快照" : "Verdi KDB 实时");
function showLiveScope(payload, expand = true, kind = null, mark = null) {
  if (!payload?.view || !Array.isArray(payload.entries)) throw Error("没有收到实时 KDB 作用域。");
  if (payload.entries.some(e => typeof e.scope !== "string" || typeof e.name !== "string")) throw Error("实时 KDB 层级格式不正确。");
  if(liveKdbMode){ figureTool = ""; canvas.dataset.figureTool = ""; $("figureTool").value = ""; }
  liveActive = payload.scope; livePending = ""; clearLiveFocus(); updateLiveFocusControls();
  $("downloadKdbSnapshot").hidden = payload.offline === true;
  liveKnown.set(payload.scope, payload.entries);
  for (const e of payload.entries) liveParent.set(e.scope, payload.scope);
  if (expand) liveExpanded.add(payload.scope);
  for (let parent = liveParent.get(payload.scope), left = 128; parent && left--; parent = liveParent.get(parent)) liveExpanded.add(parent);
  mod = payload.scope; topName = payload.root; rev = payload.revision;
  $("title").textContent = payload.view.module; $("title").title = payload.scope;
  $("scopePath").textContent = payload.scope; $("scopePath").title = payload.scope;
  renderBreadcrumbs();
  selected = ""; selectedPort = ""; selectedFigure = ""; selectedRoute = null; focus = ""; filter = "";
  draft = null; draftFigure = null; drag = null; signalVisibilitySelection = null; arrangedKeys.clear(); hideWireTooltip(); $("netQuery").value = "";
  s = { ...payload.view, verdi_snapshot: true, wire_signals:kdbWireSignals(payload.view) };
  s.wire_routes = { ...s.wire_routes, ...s.wire_tracks };
  const report = payload.report ?? {};
  restoreLiveGeometry(report);
  renderLiveFallback(report, s, payload.entries);
  let camera = report.hierarchy_only !== true && offlineCameras.get(liveContext)?.get(payload.scope);
  if (mark && report.hierarchy_only !== true && canvas.clientWidth && canvas.clientHeight) {
    const w = canvas.clientWidth/mark.scale, h = canvas.clientHeight/mark.scale;
    camera = {box:[mark.x-w/2, mark.y-h/2, w, h], fitted:false};
  }
  paintScopeData(true, report, camera);
  if (report.hierarchy_only === true) $("empty").hidden = true;
  drawLiveTree(kind ? payload.scope : null, kind);
  status(liveLabel() + (report.hierarchy_only === true ? " · 当前层仅显示层级" : " · 当前层只读") + (payload.snapshot_omissions ? " · " + payload.snapshot_omissions + " 个实例未导出" : ""));
}
async function loadLiveScope(scope, expand = true, kind = null, mark = null) {
  const context = liveContext;
  if (!context || livePending === scope) return;
  if (scope === liveActive) {
    ++liveSeq; livePending = ""; updateLiveFocusControls(); syncOfflineArrange();
    if (expand) liveExpanded.add(scope);
    drawLiveTree(scope, kind); status(liveLabel() + " · 当前层只读"); return;
  }
  cancelOfflineDrag();
  rememberOfflineCamera(liveActive);
  const generation = ++liveSeq; livePending = scope; clearLiveFocus(); updateLiveFocusControls(); syncOfflineArrange();
  status(liveContext.offline ? "正在从离线快照读取实例…" : "正在从 KDB 读取所选实例…");
  drawLiveTree(kind ? scope : null, kind);
  try {
    const data = await api("verdi-live/scope", { session: context.session, revision: context.revision, scope });
    if (generation !== liveSeq || context !== liveContext) return;
    if (data.session !== context.session || data.revision !== context.revision || data.root !== context.root || data.scope !== scope)
      throw Error("KDB 会话已变化，请重新打开 KDB。");
    if (mark && (data.report?.hierarchy_only || !canvas.clientWidth || !canvas.clientHeight))
      throw Error("目标实例当前没有可恢复的电路图。");
    showLiveScope(data, expand, kind, mark);
  } catch (err) {
    if (generation !== liveSeq) return;
    livePending = ""; updateLiveFocusControls(); syncOfflineArrange(); drawLiveTree(kind ? scope : null, kind); status(err.message, true);
  }
}
let openingOffline = false;
async function showLiveKdbPicker() {
  const picker = ++livePickerSeq, button = $("submitLiveKdb");
  pickerCanSubmit = pickerBusy = false; syncPickerButtons(); liveError();
  $("liveKdbAvailability").textContent = "正在检查本地 Verdi 服务…";
  if (!liveDialog.open) liveDialog.showModal();
  try {
    const st = await api("verdi-live/status");
    if (picker !== livePickerSeq || !liveDialog.open) return;
    openingOffline = st.offline === true;
    $("liveKdbHeading").textContent = openingOffline ? "打开离线 KDB 快照" : "打开 Verdi KDB 实时视图";
    for (const key of ["liveKdbDir", "liveKdbRoot"]) { $(key).parentElement.hidden = openingOffline; $(key).required = !openingOffline; }
    button.textContent = openingOffline ? "打开快照" : "打开";
    if (openingOffline) {
      document.title = "Digital Canvas 0.4.9 · 离线 KDB 快照";
      document.querySelector(".live-only-brand small")?.replaceChildren("KDB SNAPSHOT · 0.4.9");
      if (!liveContext) $("title").textContent = "离线 KDB 快照";
      if (!pickerBusy) $("liveKdbAvailability").textContent = "从本地选定的 ZIP 读取层级；不使用 Verdi 或远程连接。";
      pickerCanSubmit = true; syncPickerButtons(); return;
    }
    if (!pickerBusy) $("liveKdbAvailability").textContent = st.available ? "已连接本地实时服务，也可以打开本地快照。" : "本机无需 Verdi 即可打开本地快照。";
    pickerCanSubmit = Boolean(st.available); syncPickerButtons();
  } catch (err) { if (picker === livePickerSeq && liveDialog.open && !pickerBusy) { $("liveKdbAvailability").textContent = "无法连接实时 KDB 服务。"; liveError(err.message); } }
}
function adoptLive(data) {
  if (!data?.session || typeof data.root !== "string" || data.scope !== data.root || !data.view || !Array.isArray(data.entries) ||
      data.entries.some(e => !e || typeof e.scope !== "string" || typeof e.name !== "string"))
    throw Error("KDB 服务没有返回有效的根实例。");
  cancelOfflineDrag();
  ++liveSeq; livePending = "";
  offlineArrange = false; canvasClipboard=null;
  liveKnown.clear(); liveParent.clear(); liveExpanded.clear(); hiddenSignalsByModule.clear(); wireMarksByModule.clear();
  liveContext = { session: data.session, revision: data.revision, root: data.root, offline: data.offline === true, head: { scope: data.root, name: data.root, definition: data.view.module } };
  if (liveContext.offline && /^[0-9a-f]{64}$/.test(data.snapshot_fingerprint ?? "") && Array.isArray(data.snapshot_scopes)) {
    liveContext.fingerprint=data.snapshot_fingerprint;
    liveContext.drawingScopes=new Set(data.snapshot_scopes);
  }
  showLiveScope(data);
  $("changeLiveKdb").title = data.offline ? "打开实时 KDB 或更换离线快照" : "打开 KDB 或离线快照";
  $("changeLiveKdb").textContent = "打开 KDB / 快照…";
  $("liveTreeHelp").textContent = data.offline ? "选择实例，按 Enter／空格打开。每一层都只从本地 ZIP 读取。" : "选择实例，按 Enter／空格打开。方向键浏览；首次展开时读取直属层级。";
  document.title = data.offline ? "Digital Canvas 0.4.9 · 离线 KDB 快照" : "Digital Canvas 0.4.9 · Verdi KDB 实时";
  document.querySelector(".live-only-brand small")?.replaceChildren(data.offline ? "KDB SNAPSHOT · 0.4.9" : "KDB LIVE · 0.4.9");
  liveDialog.close();
  $("hierarchy").querySelector(".hierarchy-label")?.focus();
}
$("openOfflineKdb").onclick = async () => {
  const file = $("offlineKdbFile").files[0];
  if (pickerBusy) return;
  if (!file) { liveError("请先选择 .zip 快照文件。"); return; }
  if (file.size <= 0 || file.size > 128 * 1024 * 1024) { liveError("快照文件为空或超过 128 MiB。"); return; }
  const current = startPickerOpen();
  $("liveKdbAvailability").textContent = "正在验证本地快照…";
  try {
    const r = await fetch(windowApiPath("/api/verdi-live/offline-upload"), { method: "POST", headers: { "Content-Type": "application/zip" }, body: file });
    const data = await r.json();
    if (!r.ok) throw Error(data.error || "无法打开本地快照");
    if (!current()) return;
    adoptLive(data); $("offlineKdbFile").value = "";
  } catch (err) { if (current()) { liveError(err.message); $("liveKdbAvailability").textContent = "打开失败，可重新选择文件。"; } }
  finally { if (current()) finishPickerOpen(); }
};
$("changeLiveKdb").onclick = showLiveKdbPicker;
$("cancelLiveKdb").onclick = () => liveDialog.close();
$("liveKdbForm").onsubmit = async e => {
  e.preventDefault();
  const button = $("submitLiveKdb"), dbdir = $("liveKdbDir").value.trim(), root = $("liveKdbRoot").value.trim();
  if (button.disabled || (!openingOffline && (!dbdir || !root))) return;
  const current = startPickerOpen();
  $("liveKdbAvailability").textContent = "正在打开只读 KDB…";
  try {
    const data = await api("verdi-live/open", { dbdir, root });
    if (!current()) return;
    adoptLive(data);
  } catch (err) { if (current()) { liveError(err.message); $("liveKdbAvailability").textContent = "打开失败，可以重试。"; } }
  finally { if (current()) finishPickerOpen(); }
};

// Bootstrap
if (liveKdbMode) {
  document.body.classList.add("verdi-live");
  document.title = "Digital Canvas 0.4.9 · Verdi KDB 实时";
  document.querySelector(".live-only-brand small")?.replaceChildren("KDB LIVE · 0.4.9");
  $("changeLiveKdb").hidden = $("liveTreeHelp").hidden = false;
  $("empty").hidden = true; $("title").textContent = "Verdi KDB 实时"; $("hierarchy").textContent = "尚未打开 KDB。";
  renderBreadcrumbs();
  status("请打开本机 KDB");
  showLiveKdbPicker();
} else {
  let started = false;
  const startEditor = async () => {
    if (started) return;
    started = true;
    await doLoad("", true);
    if (s) status("就绪 · 左键框选，空格/中键平移，滚轮缩放，Ctrl+K 全局搜索");
    if (!s) started = false;
  };
  mountWorkspaceTabs(startEditor, e => {
    if (shortcuts.actionFor(e) !== "commandPalette") return false;
    toggleWorkspacePalette(); return true;
  });

  const pollMeta = async () => {
    if (document.hidden || editorParked() || !started || busy || drag || draft || document.querySelector("dialog[open]") || document.activeElement?.matches("input, select, textarea")) return;
    try {
      const a = await api("meta");
      if (a.revision !== rev) { await doLoad(mod); if (s) status("已同步本地修改 · rev " + rev); }
    } catch {}
  };
  setInterval(pollMeta, 1500);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) pollMeta(); });
}

if (!liveKdbMode) portManager=createPortManager({
 context:()=>s&&!editorParked()&&!s.verdi_snapshot?{module:mod,revision:rev,scope:cellScopeKey()}:null,
 api:path=>api(path.replace(/^\/api\//,'')),ops,
 locate:r=>{
  if(!s||editorParked())return;
  if(shownView==='source')showView('schematic');
  canvas.querySelectorAll('.pm-selected-pin').forEach(el=>el.classList.remove('pm-selected-pin'));
  if(r.cell){
    locateScopeCell(r.cell);
    const el=Array.from(canvas.querySelectorAll('[data-pin]')).find(x=>x.dataset.pin===r.cell+'.'+r.pin);
    if(el){el.classList.add('pm-selected-pin');const g=el.getBBox(),pt=new DOMPoint(g.x+g.width/2,g.y+g.height/2).matrixTransform(el.getScreenCTM()).matrixTransform(canvas.getScreenCTM().inverse());if(isFinite(pt.x)&&isFinite(pt.y))focusOnWorldPoint(pt.x,pt.y,false);}
  }else if(r.kind==='port'||r.port){
    const name=r.port||r.pin,p=s.ports.find(v=>v.name===name);
    if(p){selected='';selectedPort=name;selectedRoute=null;inspector();if(p.drawXY)focusOnWorldPoint(...p.drawXY,false);}
  }
  $('netQuery').value=r.net||'';applyFilter();
 }
});
else $('connectionManager').hidden=true;

canvas.addEventListener('dblclick',e=>{
 if(liveKdbMode||editorParked()||!s||s.verdi_snapshot||mode!=='pointer'||figureTool||largeEditorOverview())return;
 const label=e.target.closest?.('[data-role=module-port-label],[data-role=instance-label]'); if(!label)return;
 const port=label.closest('[data-module-port]')?.dataset.modulePort,cell=label.closest('[data-cell]')?.dataset.cell;
 const old=port||cell;if(!old)return;
 e.preventDefault();e.stopImmediatePropagation();
 if(document.querySelector('dialog[open]'))return;
 const scope=mod,revision=rev,dlg=document.createElement('dialog'),form=document.createElement('form');
 form.innerHTML='<label>名称 <input required aria-label="新名称"></label> <button type="submit">重命名</button> <button type="button" data-cancel>取消</button><output></output>';
 dlg.append(form);document.body.append(dlg);dlg.onclose=()=>dlg.remove();form.querySelector('[data-cancel]').onclick=()=>dlg.close();
 const input=form.querySelector('input');input.value=old;dlg.showModal();input.select();
 form.onsubmit=async ev=>{ev.preventDefault();const name=input.value.trim(),out=form.querySelector('output');if(name===old){dlg.close();return;}if(scope!==mod||revision!==rev){out.textContent='工程已更新，请重新打开。';return;}
  if(!name){out.textContent='请输入名称。';return;}
  if(await ops([port?{op:'rename_port',port:old,name}:{op:'rename_cell',cell:old,name}]))dlg.close();else out.textContent='未重命名，请查看底部报错消息。';
 };
},true);
