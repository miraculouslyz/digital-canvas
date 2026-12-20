import { icon } from "/ui/icons.js";

let menuEl = null;

export function closeContextMenu() {
  if (!menuEl) menuEl = document.getElementById("contextMenu");
  if (!menuEl || menuEl.hidden) return;
  menuEl.hidden = true;
  menuEl.replaceChildren();
}

export function openContextMenu({ x, y, title = "", items = [] }) {
  menuEl = document.getElementById("contextMenu");
  if (!menuEl) return;
  menuEl.replaceChildren();

  if (title) {
    const hdr = document.createElement("div");
    hdr.className = "ctx-header";
    hdr.textContent = title;
    hdr.title = title;
    menuEl.append(hdr);
  }

  for (const item of items) {
    if (!item) continue;
    if (item.sep) {
      const sep = document.createElement("div");
      sep.className = "ctx-sep";
      menuEl.append(sep);
      continue;
    }
    if (item.swatches) {
      const wrap = document.createElement("div");
      wrap.className = "ctx-swatches";
      const lbl = document.createElement("span");
      lbl.textContent = item.label || "网络标色";
      const row = document.createElement("div");
      row.className = "swatch-row";
      for (const color of item.swatches) {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.className = "swatch-dot" + (item.activeColor === color ? " active" : "");
        dot.style.background = color;
        dot.title = "标记颜色";
        dot.onclick = () => { closeContextMenu(); item.onPick(color); };
        row.append(dot);
      }
      if (item.activeColor) {
        const clr = document.createElement("button");
        clr.type = "button";
        clr.className = "swatch-clear";
        clr.textContent = "清除";
        clr.onclick = () => { closeContextMenu(); item.onPick(null); };
        row.append(clr);
      }
      wrap.append(lbl, row);
      menuEl.append(wrap);
      continue;
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ctx-item" + (item.danger ? " danger" : "");
    btn.setAttribute("role", "menuitem");
    btn.disabled = Boolean(item.disabled);
    if (item.icon) btn.append(icon(item.icon));
    const span = document.createElement("span");
    span.textContent = item.label;
    btn.append(span);
    if (item.shortcut) {
      const k = document.createElement("kbd");
      k.textContent = item.shortcut;
      btn.append(k);
    }
    btn.onclick = () => {
      closeContextMenu();
      item.onClick?.();
    };
    menuEl.append(btn);
  }

  menuEl.hidden = false;
  const w = menuEl.offsetWidth || 220;
  const h = menuEl.offsetHeight || 200;
  const left = Math.max(8, Math.min(x, window.innerWidth - w - 8));
  const top = Math.max(8, Math.min(y, window.innerHeight - h - 8));
  menuEl.style.left = left + "px";
  menuEl.style.top = top + "px";
}

window.addEventListener("pointerdown", e => {
  if (menuEl && !menuEl.hidden && !menuEl.contains(e.target)) closeContextMenu();
}, true);
window.addEventListener("blur", closeContextMenu);
window.addEventListener("resize", closeContextMenu);
