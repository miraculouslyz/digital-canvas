import { sv } from "/ui/icons.js";

export const COMPARATOR_GLYPHS = Object.freeze({
  CMP_EQ: "=", CMP_NE: "\u2260", CMP_EQX: "===", CMP_NEX: "!==",
  CMP_LT: "<", CMP_LE: "\u2264", CMP_GT: ">", CMP_GE: "\u2265"
});

export const GATES = ["AND", "OR", "XOR", "NAND", "NOR", "XNOR", "NOT", "BUF", "MUX", "AOI21", "OAI21", "DFF", "DFFR"];

export const DFF_VARIANTS = {
  DFFN: { pins: ["D", "CLK"], tag: "↓", caption: "DFF ↓", description: "下降沿采样" },
  DFFE: { pins: ["D", "CLK", "EN"], tag: "EN", caption: "DFF-EN", description: "上升沿采样 · EN=1 更新" },
  DFFSYNC: { pins: ["D", "CLK", "RST_N"], tag: "SR", caption: "DFF-SYNC", description: "上升沿采样 · RST_N 同步低有效复位" },
  DFFSET: { pins: ["D", "CLK", "SET_N"], tag: "SET", caption: "DFF-SET", description: "上升沿采样 · SET_N 异步低有效置位" },
  DFFRH: { pins: ["D", "CLK", "RST"], tag: "RH", caption: "DFF-RH", description: "上升沿采样 · RST 异步高有效复位" },
  DFFRS: { pins: ["D", "CLK", "RST_N", "SET_N"], tag: "RS", caption: "DFF-RS", description: "上升沿采样 · 异步低有效复位和置位 · 复位优先" },
  DFFSCAN: { pins: ["D", "CLK", "SI", "SE"], tag: "SCAN", caption: "DFF-SCAN", description: "上升沿采样 · SE=1 采 SI，否则采 D" }
};

export const CATALOG_GATES = new Set([
  ...GATES, ...Object.keys(COMPARATOR_GLYPHS), ...Object.keys(DFF_VARIANTS),
  "AND3", "AND4", "NAND3", "NAND4", "OR3", "OR4", "NOR3", "NOR4", "XOR3", "XNOR3", "MUX4", "MUX8", "MUX16"
]);

export const DEFAULT_WIDTH = 170;
export const busHubDimensions=count=>[56,Math.max(36,20+16*(count-1))];
export const MODULE_PORT_WIDTH = 24;
export const MODULE_PORT_LABEL_GAP = 6;
export const MODULE_PORT_BODY_GAP = 6;

export const shortText = (x, n = 20) => (x.length > n ? x.slice(0, n - 1) + "…" : x);
export const strokeNumber = n => Math.round(n * 1000) / 1000;

export function dffPinBubble(kind, pin) {
  if (kind === "DFFN" && /^(CLK|CK|CLOCK|CP)$/i.test(pin)) return "clock-bubble";
  if ((kind === "DFFR" || kind === "DFFSYNC" || kind === "DFFRS") && /^(RST_N|RSTN|RESET_N|RESETN|RN)$/i.test(pin)) return "reset-bubble";
  if ((kind === "DFFSET" || kind === "DFFRS") && /^SET_N$/i.test(pin)) return "set-bubble";
  return "";
}

const pinLabelCtx = document.createElement("canvas").getContext("2d");
const pinLabelWidths = new Map();
export function labelWidth(value) {
  if (pinLabelWidths.has(value)) return pinLabelWidths.get(value);
  if (pinLabelCtx) pinLabelCtx.font = "12px Consolas, Cascadia Mono, monospace";
  const measured = pinLabelCtx?.measureText(value).width ?? value.length * 7.3;
  if (pinLabelWidths.size >= 2048) pinLabelWidths.clear();
  pinLabelWidths.set(value, measured);
  return measured;
}

export function signalLabel(name, p, max = Infinity) {
  const ends = p.range;
  const suffix = Array.isArray(ends) && ends.length === 2 && ends.every(Number.isInteger)
    ? " [" + ends[0] + ":" + ends[1] + "]"
    : p.width > 1 ? " (" + p.width + " bit)" : "";
  return (Number.isFinite(max) ? shortText(name, Math.max(3, max - suffix.length)) : name) + suffix;
}

export function modulePortLabel(name, p) { return signalLabel(name, p, 38); }
export function compactOperatorPin(p) { return p.name + (p.width > 1 ? " " + p.width + "b" : ""); }

export function fitModuleLabel(name, suffix, pixels) {
  if (pixels <= 0) return "";
  const fits = value => labelWidth(value) <= pixels;
  if (fits(name + suffix)) return name + suffix;
  const chars = Array.from(name), ellipsis = "\u2026";
  if (!fits(ellipsis + suffix)) return suffix && fits(suffix.trim()) ? suffix.trim() : "";
  let lo = 0, hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(chars.slice(0, mid).join("") + ellipsis + suffix)) lo = mid;
    else hi = mid - 1;
  }
  return chars.slice(0, lo).join("") + ellipsis + suffix;
}

export function symbolType(cell) {
  const bare = cell.type.startsWith("DCV_") ? cell.type.slice(4) : "";
  if (cell.symbol) return cell.symbol.kind;
  if (!cell.child && CATALOG_GATES.has(bare)) return bare;
  if (cell.rtl_symbol) return cell.rtl_symbol.kind;
  return null;
}

export function pinRows(c) {
  const kind = symbolType(c), left = c.pins.filter(p => p.direction !== "output"), right = c.pins.filter(p => p.direction === "output");
  if(c.bus_hub)left.sort((a,b)=>Number(a.name.slice(1))-Number(b.name.slice(1)));
  const names = c.rtl_symbol?.inputs ?? (kind === "MUX" ? ["A", "B", "S"] : []);
  if (names.slice(0, left.length).length === left.length && left.every(p => names.includes(p.name)))
    left.sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name));
  if (kind?.startsWith("DFF") && !c.rtl_symbol) {
    const role = p => /^(D|DATA)$/i.test(p.name) ? 0 : /^(CK|CLK|CLOCK|CP)$/i.test(p.name) ? 1 : /^(RSTN|RST_N|RESETN|RESET_N|RN)$/i.test(p.name) ? 2 : 3;
    left.sort((a, b) => role(a) - role(b));
  }
  const flip = kind?.startsWith("DFF"), expanded = /^MUX(4|8|16)$|^(AND|NAND|OR|NOR|XOR|XNOR)[34]$/.test(kind ?? "");
  const mid = expanded ? 47 + 10 * (left.length - 1) : 47 + (kind && !flip && left.length > 1 ? 10 : 0);
  return { left, right, ice: flip, kind, mid };
}

const rowsOutputCount=c=>c.pins?.reduce((n,p)=>n+(p.direction==='output'),0)??0;
export function portY(c, p, i, side, { kind, mid, left, right }) {
  if(c.bus_hub)return side?c.dim[1]/2:10+16*i;
  if (kind === "custom") {
    const count = (side ? right : left).length;
    const v = c.symbol.anchors[p.name] ?? 100 * (i + 1) / (count + 1);
    return 38 + v * (c.dim[1] - 49) / 100;
  }
  return kind && side && !(kind === 'NPI_OP' && rowsOutputCount(c)>1) ? mid : 47 + i * 20;
}

export function exactAnchor(c, p, i, side, rows) {
  const record = c.symbol.anchors[p.name], pins = side ? rows.right : rows.left;
  if (record && typeof record === "object") return record;
  const offset = record ?? 100 * (i + 1) / (pins.length + 1);
  return { side: side ? "right" : "left", offset, x: side ? 80 : 20, y: offset };
}

export function edgePin(a, w, h) {
  const off = a.offset / 100;
  return a.side === "left" ? [0, h * off] : a.side === "right" ? [w, h * off] : a.side === "top" ? [w * off, 0] : [w * off, h];
}

export function leadPoints(a, w, h) {
  const [x, y] = edgePin(a, w, h), px = w * a.x / 100, py = h * a.y / 100;
  return a.side === "top" || a.side === "bottom" ? [[x, y], [x, py], [px, py]] : [[x, y], [px, y], [px, py]];
}

export function pinPosition(c, p, i, side, rows) {
  const [w, h] = c.normalDim, [aw, ah] = c.dim;
  const manual = c.pin_layout?.[p.name];
  if (c.child && manual) { const [x,y]=edgePin(manual,aw,ah); return [x,y,manual.side]; }
  if (c.symbol?.placement === "exact") {
    const a = exactAnchor(c, p, i, side, rows), [x, y] = edgePin(a, w, h);
    return [x * aw / w, y * ah / h, a.side];
  }
  return [side * aw, portY({ ...c, dim: c.normalDim }, p, i, side, rows) * ah / h, side ? "right" : "left"];
}

function fitRectangularModulePins(c, groups) {
  const [w, h] = c.dim, inset = 8, gap = 10, rowGap = 13;
  const available = w - 2 * inset, visible = { left: [], right: [] };
  for (const edge of ["left", "right"]) {
    let prev = -Infinity;
    for (const item of groups[edge]) {
      const baseline = item.y + 4;
      if (baseline < 29 || baseline > h - 3 || baseline - prev < rowGap) continue;
      prev = baseline;
      const text = signalLabel(item.p.name, item.p);
      visible[edge].push({ item, baseline, suffix: text.slice(item.p.name.length), length: labelWidth(text), budget: available });
    }
  }
  const right = visible.right;
  let j = 0;
  for (const a of visible.left) {
    while (j < right.length && right[j].baseline <= a.baseline - rowGap) j++;
    for (let k = j; k < right.length && right[k].baseline < a.baseline + rowGap; k++) {
      const b = right[k], span = Math.max(0, available - gap);
      if (a.length + b.length <= span) continue;
      a.budget = Math.min(a.budget, span - Math.min(b.length, span / 2));
      b.budget = Math.min(b.budget, span - Math.min(a.length, span / 2));
    }
  }
  for (const edge of ["left", "right"]) for (const { item, suffix, budget } of visible[edge]) {
    const text = fitModuleLabel(item.p.name, suffix, budget);
    if (!text) continue;
    const x = edge === "left" ? inset : w - inset;
    item.label = { dx: x - item.x, dy: 4, anchor: edge === "left" ? "start" : "end", drift: 0, extent: labelWidth(text), halo: false, text };
  }
}

export function cellPins(c, rows) {
  const placed = [], sideGroups = { left: [], right: [], top: [], bottom: [] };
  for (const [pins, side] of [[rows.left, 0], [rows.right, 1]]) pins.forEach((p, i) => {
    const [x, y, edge] = pinPosition(c, p, i, side, rows);
    const compact = rows.op || Object.hasOwn(COMPARATOR_GLYPHS, rows.kind);
    const value = compact ? compactOperatorPin(p) : signalLabel(p.name, p, 30);
    const item = { p, x, y, edge, w: labelWidth(value), text: compact ? value : null };
    placed.push(item); sideGroups[edge].push(item);
  });
  if(c.bus_hub)return placed; // Pin positions and tooltips remain, but no bulky pin labels.
  if (!rows.kind && !rows.op) {
    // A top/bottom pin gets a readable label outside the module outline.
    for (const edge of ["left","right"]) sideGroups[edge].sort((a,b)=>a.y-b.y);
    fitRectangularModulePins(c, sideGroups);
    for(const edge of ["top","bottom"]) for(const item of sideGroups[edge])
      item.label={dx:0,dy:edge==="top"?-13:22,anchor:"middle",drift:0,extent:item.w,halo:true,text:signalLabel(item.p.name,item.p)};
    return placed;
  }
  const [w] = c.dim, [nw] = c.normalDim, sx = w / nw;
  const bodyLeft = rows.ice ? 28 * sx : 0, bodyRight = rows.ice ? 142 * sx : w;
  const leftByRow = sideGroups.left, rightByRow = sideGroups.right;
  const start = item => rows.ice && /^(CK|CLK|CLOCK|CP)$/i.test(item.p.name) ? 38 * sx + 5 : bodyLeft + 6;
  const end = bodyRight - 7;
  const cannotFit = new Set();
  for (const item of leftByRow) if (start(item) + item.w > end) cannotFit.add(item);
  for (const item of rightByRow) if (end - item.w < bodyLeft + 6) cannotFit.add(item);
  for (const left of leftByRow) for (const right of rightByRow) {
    if (Math.abs(left.y - right.y) < 13 && start(left) + left.w + 5 > end - right.w) {
      if (!cannotFit.has(left) && !cannotFit.has(right)) cannotFit.add(left.w > right.w ? left : right);
    }
  }
  for (const [edge, items] of Object.entries(sideGroups)) {
    const vertical = edge === "top" || edge === "bottom", sign = edge === "left" || edge === "top" ? -1 : 1;
    const axis = vertical ? "x" : "y";
    items.sort((a, b) => a[axis] - b[axis]);
    let crowded = false;
    const positions = items.map((item, i) => {
      if (i === 0) return item[axis];
      const prev = items[i - 1], need = vertical ? (item.w + prev.w) / 2 + 5 : 15;
      if (item[axis] - prev[axis] < need) crowded = true;
      return need;
    });
    if (crowded) {
      for (let i = 1; i < items.length; i++) positions[i] = Math.max(positions[i - 1] + positions[i], items[i][axis]);
      const center = ((positions.at(-1) - items.at(-1)[axis]) + (positions[0] - items[0][axis])) / 2;
      positions.forEach((v, i) => { positions[i] = v - center; });
    } else items.forEach((item, i) => { positions[i] = item[axis]; });
    items.forEach((item, i) => {
      const drift = positions[i] - item[axis], external = vertical || cannotFit.has(item) || crowded || (!rows.kind && item.y < 29);
      if (item.text != null && !vertical) {
        const dx = sign < 0 ? 7 : -7, dy = drift - 5;
        item.label = { dx, dy, anchor: sign < 0 ? "end" : "start", drift, extent: item.w, halo: true, text: item.text };
        return;
      }
      let dx = 0, dy = 0, anchor = "middle";
      if (vertical) { dx = drift; dy = sign < 0 ? -14 : 23; }
      else {
        dx = external ? sign * 14 : (sign < 0 ? start(item) : end) - item.x;
        dy = drift + (external || rows.ice || !rows.kind ? 4 : -6);
        anchor = dx < 0 ? "end" : "start";
      }
      item.label = { dx, dy, anchor, drift, extent: item.w, halo: external || rows.ice };
    });
  }
  return placed;
}

export function inferredOperator(c, sceneTypes) {
  if (c.child || c.symbol || !c.type.startsWith("$") || sceneTypes?.includes(c.type)) return null;
  const t = c.type, widthOf = n => c.pins.find(p => p.name === n)?.width ?? 0;
  const mux = (name, glyph) => [name, glyph, "mux"];
  const table = {
    "$mux": mux("MUX 2:1", "2:1"), "$pmux": mux("Parallel MUX", "1-hot"), "$bmux": mux("Binary MUX", "MUX"), "$demux": mux("DEMUX", "DEMUX"),
    "$eq": ["Equal", "=", "compare"], "$ne": ["Not equal", "≠", "compare"], "$eqx": ["Case equality", "===", "compare"], "$nex": ["Case inequality", "!==", "compare"],
    "$lt": ["Less than", "<", "compare"], "$le": ["Less or equal", "≤", "compare"], "$gt": ["Greater than", ">", "compare"], "$ge": ["Greater or equal", "≥", "compare"],
    "$add": ["Add", "+", "alu"], "$sub": ["Subtract", "−", "alu"], "$mul": ["Multiply", "×", "alu"], "$div": ["Divide", "÷", "alu"],
    "$mod": ["Remainder", "%", "alu"], "$neg": ["Negate", "−", "alu"], "$shl": ["Shift left", "<<", "alu"], "$shr": ["Shift right", ">>", "alu"],
    "$sshr": ["Arithmetic shift", ">>>", "alu"], "$sshl": ["Arithmetic shift", "<<<", "alu"],
    "$logic_and": ["Logical AND", "&&", "and"], "$logic_or": ["Logical OR", "||", "or"], "$logic_not": ["Logical NOT", "!", "not"],
    "$and": ["Bitwise AND", "&", "and"], "$or": ["Bitwise OR", "|", "or"], "$xor": ["Bitwise XOR", "^", "xor"], "$xnor": ["Bitwise XNOR", "~^", "xnor"], "$not": ["Bitwise NOT", "~", "not"],
    "$reduce_and": ["Reduce AND", "&", "reduce"], "$reduce_or": ["Reduce OR", "|", "reduce"], "$reduce_bool": ["Boolean test", "≠0", "reduce"],
    "$reduce_xor": ["Reduce XOR", "^", "reduce"], "$reduce_xnor": ["Reduce XNOR", "~^", "reduce"],
    "$dff": ["D flip-flop", "DFF", "reg"], "$dffe": ["Enabled DFF", "DFFE", "reg"], "$adff": ["Async-reset DFF", "ADFF", "reg"],
    "$adffe": ["Async-reset DFFE", "ADFFE", "reg"], "$sdff": ["Sync-reset DFF", "SDFF", "reg"], "$sdffe": ["Sync-reset DFFE", "SDFFE", "reg"],
    "$sdffce": ["Sync-reset DFF/CE", "SDFFCE", "reg"], "$dffsr": ["Set/reset DFF", "DFFSR", "reg"], "$dlatch": ["D latch", "LATCH", "reg"]
  };
  if (!Object.hasOwn(table, t)) return null;
  const [name, glyph, shape] = table[t];
  const w = widthOf("Y") || widthOf("Q");
  const vectorTruth = t.startsWith("$logic_") && c.pins.some(p => p.direction !== "output" && p.width > 1);
  const heading = shape === "compare" ? (c.rtl_symbol?.signed ? "Comparator / signed" : "Comparator") : c.rtl_symbol?.kind?.startsWith("DFF") ? c.rtl_symbol.kind : name;
  return { name, glyph, shape: vectorTruth ? "bool" : shape, label: heading + (w > 1 ? " · " + w + "b" : ""), width: w };
}

export function gateIcon(gate, previewStroke, category = "gate") {
  const svg = sv("svg", {
    viewBox: "0 0 36 24", class: "gate-icon", fill: "none", stroke: "currentColor",
    "stroke-width": previewStroke(category), "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true"
  });
  if (Object.hasOwn(COMPARATOR_GLYPHS, gate)) {
    svg.append(
      sv("path", { d: "M6 3h19l5 5v8l-5 5H6L3 18V6z M0 8h3m-3 8h3m27-4h6" }),
      sv("text", { x: 16.5, y: 15, fill: "currentColor", stroke: "none", "font-size": 9, "text-anchor": "middle" }, COMPARATOR_GLYPHS[gate])
    );
    return svg;
  }
  const muxExtra = /^MUX(4|8|16)$/.exec(gate);
  if (muxExtra) {
    svg.append(
      sv("path", { d: "M8 2l19 5v10L8 22zM2 6h6m-6 5h6m-6 5h6m19-4h7" }),
      sv("text", { x: 15, y: 14, fill: "currentColor", stroke: "none", "text-anchor": "middle", "font-size": 7 }, muxExtra[1])
    );
    return svg;
  }
  const wider = /^(AND|NAND|OR|NOR|XOR|XNOR)([34])$/.exec(gate);
  if (wider) {
    const miniature = gateIcon(wider[1], previewStroke, category);
    miniature.append(sv("text", { x: 20, y: 14, fill: "currentColor", stroke: "none", "text-anchor": "middle", "font-size": 7 }, wider[2]));
    return miniature;
  }
  const negative = ["NOT", "NOR", "NAND", "XNOR"].includes(gate);
  const unary = gate === "BUF" || gate === "NOT";
  let d;
  if (gate.startsWith("DFF")) {
    const variant = DFF_VARIANTS[gate], pins = variant?.pins ?? (gate === "DFFR" ? ["D", "CLK", "RST_N"] : ["D", "CLK"]);
    const step = pins.length === 4 ? 4.3 : pins.length === 3 ? 5.4 : 7.4;
    d = "M8 2.5H28V21.5H8Z M28 7H34";
    pins.forEach((pin, i) => {
      const y = 6 + i * step, invert = dffPinBubble(gate, pin);
      d += " M1.5 " + y + " H" + (invert ? 3.4 : 8);
      if (invert) svg.append(sv("circle", { cx: 5.7, cy: y, r: 2.1 }));
      if (pin === "CLK") d += " M8 " + (y - 2) + " L11 " + y + " L8 " + (y + 2);
    });
    if (variant) svg.append(sv("text", { x: 20, y: 16, fill: "currentColor", stroke: "none", "text-anchor": "middle", "font-size": 6 }, variant.tag));
  } else if (gate === "AOI21" || gate === "OAI21") {
    const a = gate === "AOI21";
    const and = "M6 2h6a5 5 0 0 1 0 10H6Z";
    const or = "M6 2Q14 2 17 7Q14 12 6 12Q9 7 6 2Z";
    const last = a ? "M19 7Q26 7 29 12Q26 17 19 17Q22 12 19 7Z" : "M19 7h5a5 5 0 0 1 0 10h-5z";
    d = (a ? and : or) + last + "M1 4h6M1 10h6M1 15h19M17 7h3v3M29 12a2 2 0 1 1 4 0 2 2 0 1 1-4 0M33 12H35";
  } else if (gate === "MUX") {
    d = "M8 2l19 5v10L8 22zM2 7h6m-6 10h6m19-5h7M18 20v3";
  } else {
    if (unary) d = "M2 12h7M9 3l17 9-17 9Z";
    else if (gate.endsWith("AND")) d = "M2 7h6m-6 10h6M8 3h9a9 9 0 0 1 0 18H8Z";
    else d = "M2 7h8M2 17h8M8 3Q20 3 26 12Q20 21 8 21Q14 12 8 3Z" + (["XOR", "XNOR"].includes(gate) ? "M4 3q6 9 0 18" : "");
    d += negative ? "M26 12a2.2 2.2 0 1 1 4.4 0 2.2 2.2 0 1 1-4.4 0M30.4 12H35" : "M26 12h8";
  }
  svg.append(sv("path", { d }));
  return svg;
}

export function terminalGeometry(x, y, p, monochrome) {
  const cell = p.kind === "cell";
  const output = cell ? p.source : p.target;
  const side = cell ? (p.side ?? (p.source ? "right" : "left")) : (p.target ? "left" : "right");
  const [dx, dy] = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] }[side];
  const r = monochrome ? (output ? 3.7 : 3.8) : (cell ? 4 : 3.7);
  const stroke = monochrome ? (p.net ? 1.7 : 1.15) : 1.25;
  const half = r + stroke / 2;
  const cx = x + (cell ? half : 0) * dx, cy = y + (cell ? half : 0) * dy;
  return { cx, cy, r, stroke, wireX: cx + half * dx, wireY: cy + half * dy };
}

export function buildLogicSymbol(c, selectedNow, rows, ctx) {
  const { paint, txt, cellStroke, monochrome, light } = ctx;
  const { kind, mid, ice, left, right } = rows;
  if (!kind) return null;
  const native = c.rtl_symbol?.native === true ? c.rtl_symbol : null;
  const accents = { seq: ["#83b9ff", "#23558f"], logic: ["#72e5a7", "#16653e"], arith: ["#eab6ff", "#763a92"], cmp: ["#ffd482", "#8a560b"], helper: ["#a8beca", "#48636f"] };
  const [x, y] = c.xy, [w, h] = c.dim;
  const fill = selectedNow ? paint("gateSelected") : paint("gate");
  const ink = selectedNow ? paint("accent") : native && !monochrome ? (accents[native.group] ?? accents.helper)[light ? 1 : 0] : paint("outline");
  const g = sv("g", { transform: "translate(" + x + " " + y + ")", "data-symbol": kind, ...(native ? { "data-native-kind": native.label } : {}) });
  const baseStroke = cellStroke(c), leadStroke = strokeNumber(baseStroke * 0.81);
  const wire = (d, attrs = {}) => sv("path", { d, stroke: ink, fill: "none", "stroke-width": leadStroke, "stroke-linecap": "round", "stroke-linejoin": "round", ...attrs });
  const bodyStroke = strokeNumber(baseStroke * (selectedNow ? 1.3 : 1));
  const shape = d => wire(d, { "stroke-width": bodyStroke, fill, "data-role": "symbol-body" });
  const bubble = (cx, cy, r, role) => sv("circle", { cx, cy, r, fill: paint("bubble"), stroke: ink, "stroke-width": strokeNumber(baseStroke * 0.86), "data-role": role });
  // A DFF polarity bubble must stay round while still touching the lead and
  // body. Express its horizontal radius locally and undo vertical stretching.
  const [sx,sy]=ctx.symbolScale ?? [1,1], ffRadius=Math.max(2,4*Math.min(sx,sy,1.5))/sx;
  const ffBubble=(edge,cy,role)=>{
    const dot=bubble(edge-ffRadius,cy,ffRadius,role);
    if(Math.abs(sx-sy)>1e-9)dot.setAttribute("transform",`translate(0 ${cy}) scale(1 ${sx/sy}) translate(0 ${-cy})`);
    return dot;
  };

  g.append(sv("rect", { x: 0, y: 0, width: w, height: h, fill: "transparent", "data-hit": "cell" }));
  if (kind === "NPI_OP" && native && right.length === 1 && left.length >= 1 &&
    ["AND","OR","&&","||"].includes(native.mark)) {
    // Same AND/OR silhouette as the stock library, but preserve native bus
    // widths, actual arity and operator label (logical != bitwise).
    const and=["AND","&&"].includes(native.mark), top=28, bot=h-5, cy=(top+bot)/2;
    const L=40, R=w-40, center=(L+R)/2;
    for (const [i,p] of left.entries())
      g.append(wire("M0 "+portY(c,p,i,0,rows)+" H"+(and?L:Math.min(center,L+28)),{"data-pin-lead":p.name}));
    const outY=portY(c,right[0],0,1,rows);
    g.append(wire("M"+(R-10)+" "+cy+" H"+(R+8)+" V"+outY+" H"+w,{"data-pin-lead":right[0].name}));
    g.append(shape(and ? "M"+L+" "+top+" H"+center+" C"+(R+18)+" "+top+" "+(R+18)+" "+bot+" "+center+" "+bot+" H"+L+" Z"
      : "M"+L+" "+top+" Q"+center+" "+top+" "+R+" "+cy+" Q"+center+" "+bot+" "+L+" "+bot+" Q"+(L+37)+" "+cy+" "+L+" "+top+" Z"),
      txt(center,cy+5,native.mark,{"text-anchor":"middle",fill:ink,"font-size":12}));
  } else if (kind === "NPI_FF" && native) {
    const lo = 28, hi = 142, top = 28, bot = h - 6;
    g.append(shape(`M${lo} ${top} H${hi} V${bot} H${lo} Z`));
    for (const [i, p] of left.entries()) {
      const py = portY(c, p, i, 0, rows), neg = (p.name === native.reset && native.reset_low) || (p.name === native.clock && native.clock_falling);
      g.append(wire("M0 " + py + " H" + (neg ? lo - 2*ffRadius : lo), { "data-pin-lead": p.name }));
      if (neg) g.append(ffBubble(lo, py, p.name === native.reset ? "reset-bubble" : "clock-bubble"));
      if (p.name === native.clock) g.append(wire(`M${lo} ${py - 6} L${lo + 8} ${py} L${lo} ${py + 6}`, { "data-role": "clock-edge" }));
    }
    if (right[0]) g.append(wire(`M${hi} ${mid} H${w}`, { "data-pin-lead": right[0].name }));
    g.append(txt((lo + hi) / 2, bot - 6, native.mark, { "text-anchor": "middle", fill: ink, "font-size": 14, "font-weight": "600" }));
  } else if (kind === "NPI_OP" && native) {
    const lo = 27, hi = 141, top = 27, bot = h - 6;
    for (const [side, pins] of [[0, left], [1, right]]) pins.forEach((p, i) => g.append(wire(`M${side ? w : 0} ${portY(c, p, i, side, rows)} H${side ? hi : lo}`, { "data-pin-lead": p.name })));
    g.append(
      shape(`M${lo + 10} ${top} H${hi - 10} L${hi} ${top + 9} V${bot - 10} L${hi - 10} ${bot} H${lo + 10} L${lo} ${bot - 10} V${top + 10} Z`),
      txt((lo + hi) / 2, (top + bot) / 2 + 7, native.mark, { "text-anchor": "middle", fill: ink, "font-size": 22, "font-weight": 650 })
    );
  } else if (kind === "custom") {
    const exact = c.symbol.placement === "exact";
    const f = yy => exact ? h * yy / 100 : 36 + (h - 45) * yy / 100;
    for (const [side, pins] of [[0, left], [1, right]]) pins.forEach((p, i) => {
      if (exact) g.append(sv("polyline", { points: leadPoints(exactAnchor(c, p, i, side, rows), w, h).map(v => v.join(",")).join(" "), stroke: ink, fill: "none", "stroke-width": leadStroke, "stroke-linecap": "round", "data-pin-lead": p.name }));
      else g.append(wire("M" + (side ? w : 0) + " " + portY(c, p, i, side, rows) + " H" + (side ? 143 : 27)));
    });
    for (const pts of c.symbol.paths) g.append(sv("polyline", { "data-role": "symbol-body", points: pts.map(([a, b]) => (exact ? w * a / 100 : 27 + 1.16 * a) + "," + f(b)).join(" "), fill: "none", stroke: ink, "stroke-width": bodyStroke, "stroke-linejoin": "round" }));
  } else if (ice) {
    const clock = left.findIndex(p => /^(CLK|CK|CLOCK|CP)$/i.test(c.rtl_symbol?.pin_roles?.[p.name] ?? p.name));
    for (const [i, p] of left.entries()) {
      const cy = portY(c, p, i, 0, rows), marker = dffPinBubble(kind, c.rtl_symbol?.pin_roles?.[p.name] ?? p.name);
      g.append(wire("M0 " + cy + " H" + (marker ? 28 - 2*ffRadius : 28), { "data-pin-lead": p.name }));
      if (marker) g.append(ffBubble(28, cy, marker));
    }
    if (right[0]) g.append(wire("M" + w + " " + mid + " H142", { "data-pin-lead": right[0].name }));
    g.append(sv("rect", { x: 28, y: 31, width: 114, height: h - 34, rx: 1.5, fill, stroke: ink, "stroke-width": bodyStroke, "data-role": "symbol-body" }));
    if (left.length >= 2) {
      const i = clock < 0 ? 1 : clock, cy = portY(c, left[i], i, 0, rows);
      g.append(wire("M28 " + (cy - 6) + " L38 " + cy + " L28 " + (cy + 6), { "data-role": "clock-edge" }));
    }
  } else if (/^MUX(4|8|16)$/.test(kind)) {
    const top = 28, bottom = 47 + (left.length - 1) * 20 + 17;
    const endX = 125, leftX = 45, rightTop = top + Math.min(20, (bottom - top) / 6), rightBot = bottom - Math.min(20, (bottom - top) / 6);
    left.forEach((p, i) => g.append(wire("M0 " + (47 + 20 * i) + " H" + leftX)));
    g.append(
      wire("M" + endX + " " + mid + " H" + w),
      shape("M" + leftX + " " + top + " L" + endX + " " + rightTop + " V" + rightBot + " L" + leftX + " " + bottom + " Z"),
      txt(84, mid + 5, kind.slice(3) + ":1", { "text-anchor": "middle", "font-size": 16, fill: ink, "font-weight": "bold" })
    );
  } else if (kind === "MUX") {
    const lo = 29, hi = 141, select = 85, selectY = 84 - 14 * (select - lo) / (hi - lo);
    for (const [i, d] of ["M0 47 H" + lo, "M0 67 H" + lo, "M0 87 H" + select + " V" + selectY].entries())
      if (left[i]) g.append(wire(d, { "data-pin-lead": left[i].name }));
    if (right[0]) g.append(wire("M" + w + " 57 H" + hi, { "data-pin-lead": right[0].name }));
    g.append(shape(`M${lo} 30 L${hi} 44 V70 L${lo} 84 Z`), txt((lo + hi) / 2, 62, "MUX", { "text-anchor": "middle", fill: ink, "font-size": 14, "font-weight": 600 }));
  } else if (Object.hasOwn(COMPARATOR_GLYPHS, kind)) {
    const lo = 26, hi = 144, top = 28, bot = 78;
    left.forEach((p, i) => g.append(wire("M0 " + portY(c, p, i, 0, rows) + " H" + lo, { "data-pin-lead": p.name })));
    if (right[0]) g.append(wire("M" + w + " " + mid + " H" + hi, { "data-pin-lead": right[0].name }));
    g.append(
      shape(`M${lo + 10} ${top} H${hi - 10} L${hi} ${top + 10} V${bot - 10} L${hi - 10} ${bot} H${lo + 10} L${lo} ${bot - 10} V${top + 10} Z`),
      txt((lo + hi) / 2, 61, COMPARATOR_GLYPHS[kind], { "text-anchor": "middle", fill: ink, "font-size": 20, "font-weight": 600 })
    );
  } else if (/^(AND|NAND|OR|NOR|XOR|XNOR)[34]$/.test(kind)) {
    const family = kind.slice(0, -1), and = family.endsWith("AND"), xor = family.endsWith("XOR"), neg = ["NAND", "NOR", "XNOR"].includes(family);
    const top = 28, bot = 47 + 20 * (left.length - 1) + 19, half = (bot - top) / 2, tip = and ? 113 : 117;
    left.forEach((p, i) => g.append(wire("M0 " + (47 + i * 20) + " H" + (and ? 44 : 65))));
    g.append(wire("M" + (neg ? tip + 12 : tip) + " " + mid + " H" + w));
    if (and) g.append(shape("M44 " + top + " H80 A33 " + half + " 0 0 1 80 " + bot + " H44 Z"));
    else {
      g.append(shape("M45 " + top + " Q92 " + top + " " + tip + " " + mid + " Q92 " + bot + " 45 " + bot + " Q75 " + mid + " 45 " + top + " Z"));
      if (xor) g.append(wire("M36 " + top + " Q66 " + mid + " 36 " + bot, { "data-role": "xor-arc" }));
    }
    if (neg) g.append(bubble(tip + 6, mid, 6, "inversion-bubble"));
  } else if (kind === "AOI21" || kind === "OAI21") {
    const a = kind === "AOI21";
    g.append(wire("M0 47 H34 M0 67 H34 M0 87 H85 V72 H98 M71 57 H98 M153 57 H170"));
    g.append(shape(a ? "M34 36 H50 A21 21 0 0 1 50 78 H34 Z" : "M30 36 Q58 36 71 57 Q58 78 30 78 Q46 57 30 36 Z"));
    g.append(shape(a ? "M94 31 Q126 31 141 57 Q126 83 94 83 Q109 57 94 31 Z" : "M98 31 H115 A26 26 0 0 1 115 83 H98 Z"));
    g.append(bubble(147, 57, 6, "inversion-bubble"), txt(93, 110, kind, { "text-anchor": "middle", "font-size": 11, fill: ink }));
  } else {
    const neg = ["NOT", "NAND", "NOR", "XNOR"].includes(kind), xor = ["XOR", "XNOR"].includes(kind);
    const unary = ["NOT", "BUF"].includes(kind);
    const tip = unary ? 105 : kind.includes("AND") ? 105 : 114;
    const end = neg ? tip + 12 : tip;
    left.forEach((p, i) => g.append(wire("M0 " + (47 + i * 20) + " H" + (unary ? 47 : kind.includes("AND") ? 43 : 58), { "data-pin-lead": p.name })));
    if (right[0]) g.append(wire("M" + w + " " + mid + " H" + end, { "data-pin-lead": right[0].name }));
    if (unary) g.append(shape("M47 25 L105 47 L47 69 Z"));
    else if (kind.includes("AND")) g.append(shape("M43 32 H80 A25 25 0 0 1 80 82 H43 Z"));
    else {
      g.append(shape("M45 32 Q87 31 114 57 Q87 83 45 82 Q67 57 45 32 Z"));
      if (xor) g.append(wire("M36 32 Q58 57 36 82", { "stroke-width": baseStroke, "data-role": "xor-arc" }));
    }
    if (neg) g.append(bubble(tip + 6, mid, 6, "inversion-bubble"));
  }
  return g;
}

export function buildInferredSymbol(c, on, rows, op, ctx) {
  const { paint, txt, cellStroke } = ctx;
  const [w, h] = c.dim, ink = on ? paint("accent") : paint("outline"), fill = on ? paint("gateSelected") : paint("gate");
  const stroke = strokeNumber(cellStroke(c) * (on ? 1.3 : 1));
  const g = sv("g", { "data-rtl-operator": c.type, "data-rtl-shape": op.shape });
  g.append(sv("rect", { x: 0, y: 0, width: w, height: h, fill: "transparent", "data-hit": "cell" }));
  const line = (d, attrs = {}) => sv("path", { d, stroke: ink, "stroke-width": stroke, "stroke-linejoin": "round", "stroke-linecap": "round", fill: "none", ...attrs });
  const L = w * 0.20, R = w * 0.80, T = 29, B = h - 4, H = B - T, M = (T + B) / 2;
  const or = op.shape === "or" || op.shape === "xor" || op.shape === "xnor";
  const inv = op.shape === "not" || op.shape === "xnor";
  const shell = { "data-role": "symbol-body", fill };
  const ly = py => { const u = Math.max(0, Math.min(1, (py - T) / H)); return or ? L + 24 * u * (1 - u) : L; };
  const edgeR = py => {
    if (op.shape === "mux") return R;
    if (op.shape === "compare") return R - 9 * Math.max(0, (Math.abs(py - M) - (H / 2 - 11)) / 11);
    if (op.shape === "alu") return py < T + 12 ? R - 12 * (1 - (py - T) / 12) : R;
    return R;
  };
  let d;
  if (op.shape === "mux") d = `M${L} ${T} L${R} ${T + 9} V${B - 9} L${L} ${B} Z`;
  else if (op.shape === "compare") d = `M${L + 9} ${T} H${R - 9} L${R} ${T + 11} V${B - 11} L${R - 9} ${B} H${L + 9} L${L} ${B - 11} V${T + 11} Z`;
  else if (op.shape === "alu") d = `M${L} ${T} H${R - 12} L${R} ${T + 12} V${B} H${L} Z`;
  else if (op.shape === "and") d = `M${L} ${T} H${(L + R) / 2} C${R + (R - L) / 6} ${T} ${R + (R - L) / 6} ${B} ${(L + R) / 2} ${B} H${L} Z`;
  else if (or) d = `M${L} ${T} Q${R - 14} ${T} ${R} ${M} Q${R - 14} ${B} ${L} ${B} Q${L + 12} ${M} ${L} ${T} Z`;
  else if (op.shape === "not") d = `M${L} ${T} L${R} ${M} ${L} ${B} Z`;
  else if (op.shape === "reduce") d = `M${L} ${T} H${R - 10} L${R} ${M} ${R - 10} ${B} H${L} Z`;
  else d = `M${L} ${T} H${R} V${B} H${L} Z`;

  for (const [pins, side] of [[rows.left, 0], [rows.right, 1]]) pins.forEach((p, i) => {
    const [, py] = pinPosition(c, p, i, side, rows), central = or || op.shape === "and" || op.shape === "not" || op.shape === "reduce";
    const left = op.shape === "compare" ? L + 9 * Math.max(0, (Math.abs(py - M) - (H / 2 - 11)) / 11) : ly(py);
    const px = side ? (central ? R + (inv ? 7 : 0) : edgeR(py)) : left;
    const lead = side && central ? `M${w} ${py} H${R + 17} V${M} H${px}` : `M${side ? w : 0} ${py} H${px}`;
    g.append(line(lead, { "data-pin-lead": p.name, "stroke-width": strokeNumber(cellStroke(c) * 0.81) }));
  });
  g.append(line(d, shell));
  if (op.shape === "xor" || op.shape === "xnor") g.append(line(`M${L - 4} ${T} Q${L + 8} ${M} ${L - 4} ${B}`));
  if (inv) g.append(sv("circle", { cx: R + 3.5, cy: M, r: 3.5, fill: paint("bubble"), stroke: ink, "stroke-width": stroke }));
  if (op.glyph) g.append(txt((L + R) / 2 - (op.shape === "not" ? 7 : 0), M + 4, op.glyph, { "text-anchor": "middle", "font-size": op.glyph.length > 3 ? 11 : 16, fill: ink, "font-weight": 600 }));
  return g;
}

export function buildModuleBox(c, on, ctx) {
  const { paint, cellStroke } = ctx;
  const [x, y] = c.xy, [w, h] = c.dim;
  return sv("rect", {
    x, y, width: w, height: h, rx: 5,
    fill: on ? paint("cellSelected") : paint("cell"),
    stroke: on ? paint("accent") : paint(c.child ? "moduleEdge" : "libraryEdge"),
    "stroke-width": strokeNumber(cellStroke(c) * (on ? 1.35 : 1)),
    "vector-effect": "non-scaling-stroke", "pointer-events": "all",
    "data-hit": "cell", "data-role": "module-outline", ...(c.missing_definition?{"stroke-dasharray":"6 3","data-missing-definition":"yes"}:{})
  });
}

// Compact bus-entry glyph: independent thin taps into a thick bus, not a box.
// Layout, draggable hit target and real pin coordinates share the same bounds.
export function buildBusHub(c,on,rows,ctx){
  const {paint,cellStroke,txt}=ctx,[x,y]=c.xy,[w,h]=c.dim;
  const cx=x+w*.56, mid=y+h/2,ink=on?paint("accent"):paint("outline");
  const group=sv("g",{"data-role":"bus-hub-body","data-bus-hub":"yes",stroke:ink,fill:"none","stroke-linejoin":"round","stroke-linecap":"round","stroke-width":strokeNumber(cellStroke(c)*(on?1.35:1))});
  group.append(sv("rect",{x,y,width:w,height:h,fill:"transparent",stroke:"none","pointer-events":"all","data-hit":"cell","data-editor-only":"yes"}));
  const pins=cellPins(c,rows);const merges=[];
  for(const {p,x:px,y:py,edge} of pins){
    const xx=x+px,yy=y+py;
    if(p.direction==="output"){
      const d=edge==="right"?"M"+cx+" "+mid+" H"+xx+" V"+yy:"M"+cx+" "+mid+" V"+yy+" H"+xx;
      group.append(sv("path",{d,"data-role":"bus-hub-trunk","stroke-width":3.5,"vector-effect":"non-scaling-stroke"}));
    }else{
      const target=yy===mid?mid:yy+Math.sign(mid-yy)*Math.min(6,Math.abs(mid-yy));
      merges.push(target);
      const bend=edge==="left"?x+w*.28:edge==="right"?x+w*.78:xx;
      const d=edge==="left"||edge==="right"?"M"+xx+" "+yy+" H"+bend+" L"+cx+" "+target:"M"+xx+" "+yy+" V"+target+" H"+cx;
      group.append(sv("path",{d,"data-role":"bus-hub-tap","vector-effect":"non-scaling-stroke"}));
    }
  }
  group.append(sv("path",{d:"M"+cx+" "+Math.min(mid,...merges)+" V"+Math.max(mid,...merges),"data-role":"bus-hub-trunk","stroke-width":3.5,"vector-effect":"non-scaling-stroke"}));
  const total=rows.right[0]?.width;
  if(total&&w>=48&&h>=35)group.append(txt(x+w*.82,mid-5,String(total),{"text-anchor":"middle","font-size":9,fill:ink,stroke:"none","data-role":"bus-hub-width","pointer-events":"none"}));
  return group;
}
