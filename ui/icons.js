export const SVG_NS = "http://www.w3.org/2000/svg";

export function sv(tag, attrs = {}, value) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) el.setAttribute(k, v);
  }
  if (value !== undefined) el.textContent = value;
  return el;
}

export const ICONS = {
  code: "m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16",
  split: "M3 4h18v16H3zM12 4v16",
  link: "M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2",
  plus: "M5 12h14M12 5v14",
  edit: "M4 20l5-1L20 8l-4-4L5 15l-1 5M14 6l4 4",
  bookmark: "M6 3h12v18l-6-5-6 5z",
  minus: "M5 12h14",
  folder: "M3 17V6a2 2 0 0 1 2-2h4l3 3h7a2 2 0 0 1 2 2v1M3 19l2-8h17l-2 8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z",
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3",
  save: "M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 3v6h7V3m1 18v-7H8v7",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  moon: "M21 13A9 9 0 0 1 11 3 9 9 0 1 0 21 13Z",
  contrast: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 0v18m0-13h8m-8 4h9m-9 4h8",
  table: "M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5Zm0 5h18M9 10v11",
  externalWindow: "M14 4h6v6M10 14 20 4M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5",
  settings: "M10 2h4l.8 2.5 2 .9 2.4-1.1 2 3.5-1.9 1.9v4.6l1.9 1.9-2 3.5-2.4-1.1-2 .9L14 22h-4l-.8-2.5-2-.9-2.4 1.1-2-3.5 1.9-1.9V9.7L2.8 7.8l2-3.5 2.4 1.1 2-.9ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
  tree: "M9 3h6v5H9zm3 5v4m-7 4v-4h14v4M2 16h6v5H2zm14 0h6v5h-6z",
  cube: "M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10",
  blocks: "M3 4h7v7H3zm0 11h7v6H3zm11 0h7v6h-7zM17.5 2l5 5-5 5-5-5z",
  cpu: "M5 5h14v14H5zm4 4h6v6H9zm0-7v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3",
  leftPanel: "M3 4h18v16H3zM9 4v16",
  rightPanel: "M3 4h18v16H3zM15 4v16",
  schematic: "M3 4h7v6H3zm11 10h7v6h-7zM10 7h7v7M7 10v7h7",
  cursor: "M4 3 21 11l-7.5 2.5L11 21z",
  hand: "M18 11V6a2 2 0 0 0-4 0v4m0-5a2 2 0 0 0-4 0v5m0-4a2 2 0 0 0-4 0v7a6 6 0 0 0 12 0v-4a2 2 0 0 0-2-2",
  wire: "M2 5h5v5H2zm15 9h5v5h-5zM7 7.5h3a2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h3",
  shapes: "M4 4h7v7H4zm13 1a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM4 19l4-6 4 6H4Zm11-2h6",
  busHub: "M3 5h5l6 7m-11 0h18M3 19h5l6-7m3-3-2 6",
  tag: "M7 7h12v10H7V7Zm-4 5h4m3-2h6m-6 4h4",
  port: "M3 8h9l4 4-4 4H3V8Zm13 4h5",
  align: "M4 4v16M8 7h11v4H8zm0 6h7v4H8z",
  layout: "M3 9h6v6H3zm12-6h6v6h-6zm0 12h6v6h-6zM9 12h3m3-6h-3v12h3",
  undo: "M3 9h10a5 5 0 1 1 0 10H9M7 5 3 9l4 4",
  redo: "M21 9H11a5 5 0 1 0 0 10h4m2-14 4 4-4 4",
  keyboard: "M3 6h18a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm3 4h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10",
  arrowUp: "M12 19V5m-6 6 6-6 6 6",
  lock: "M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zm7 4v3",
  unlock: "M7 10V7a5 5 0 0 1 10-1M5 10h14v11H5zm7 4v3",
  fit: "M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5",
  map: "M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2V6Zm6-2v14m6-12v14",
  sliders: "M3 6h4m4 0h10M7 4h4v4H7zm-4 8h11m4 0h3m-7-2h4v4h-4zM3 18h5m4 0h9M8 16h4v4H8z",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
  focus: "M3 12h5m8 0h5M12 3v5m0 8v5m8-9a8 8 0 1 1-16 0 8 8 0 1 1 16 0",
  back: "M4 4v6h6M4 10a8 8 0 1 1 1 7",
  signal: "M2 13h5l3-9 4 16 3-10 2 3h3",
  bulb: "M9 17c0-3-4-3-4-8a7 7 0 1 1 14 0c0 5-4 5-4 8zm1 4h4",
  check: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6",
  grid: "M4 4h16v16H4zm0 8h16M12 4v16",
  chevron: "M9 6l6 6-6 6",
  close: "M6 6l12 12M6 18 18 6",
  trash: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  eye: "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  eyeOff: "M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-4.2 4.8M6.6 6.6C4 8.3 2 12 2 12s3.5 7 10 7c1.6 0 3-.4 4.3-1",
  copy: "M8 8h12v12H8zM4 16V4h12",
  palette: "M12 3a9 9 0 1 0 0 18h1.5a2.5 2.5 0 0 0 0-5H12a2 2 0 0 1 0-4h4.5A4.5 4.5 0 0 0 12 3Zm-4 7h.01M10 7h.01M15 7h.01",
  eraser: "m7 21-4.3-4.3a2 2 0 0 1 0-2.8L13.6 3a2 2 0 0 1 2.8 0l4.9 4.9a2 2 0 0 1 0 2.8L11 21H7Zm13 0H11",
  reset: "M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5"
};

export function icon(name) {
  const svg = sv("svg", {
    viewBox: "0 0 24 24",
    class: "icon",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": 1.85,
    "stroke-linejoin": "round",
    "stroke-linecap": "round",
    "aria-hidden": "true"
  });
  svg.append(sv("path", { d: ICONS[name] ?? ICONS.cube }));
  return svg;
}

export function iconButton(el, name, label, title = label) {
  el.replaceChildren(icon(name));
  el.title = title;
  el.setAttribute("aria-label", label);
}

export function hydrateIcons(root = document) {
  for (const el of root.querySelectorAll("[data-icon]")) {
    if (el.querySelector(":scope > svg.icon")) continue;
    el.prepend(icon(el.dataset.icon));
  }
}
