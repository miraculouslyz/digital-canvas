// Cursor-anchored Quick Place Popover (A key) — KiCad/Figma-style zero-sidebar-switch placement.
const GATE_KEYWORDS = {
  AND: "与门 and",
  OR: "或门 or",
  NAND: "与非门 nand",
  NOR: "或非门 nor",
  XOR: "异或门 xor",
  XNOR: "同或门 xnor",
  NOT: "非门 反相器 inv not",
  BUF: "缓冲器 buffer buf",
  MUX: "选择器 多路 mux",
  DFF: "触发器 寄存器 dff ff reg",
  DFFR: "复位触发器 寄存器 dffr reset"
};

export function mountQuickPlace({ viewport, getItems, onPlace, onAction }) {
  const host = document.createElement("div");
  host.id = "quickPlacePopover";
  host.className = "quick-place-popover";
  host.setAttribute("role", "dialog");
  host.setAttribute("aria-label", "快速放置元件");
  host.hidden = true;
  host.innerHTML =
    '<div class="qp-head">' +
      '<input id="quickPlaceInput" type="search" placeholder="快速放置门、子模块或标准单元… (回车放置)" autocomplete="off" spellcheck="false" aria-label="搜索要放置的元件">' +
      '<kbd>Esc</kbd>' +
    '</div>' +
    '<ul id="quickPlaceList" class="qp-list" role="listbox"></ul>';
  viewport.append(host);

  const input = host.querySelector("#quickPlaceInput");
  const list = host.querySelector("#quickPlaceList");
  let worldXY = null;
  let results = [];
  let index = 0;

  function close(refocus = false) {
    if (host.hidden) return false;
    host.hidden = true;
    worldXY = null;
    if (refocus) document.getElementById("canvas")?.focus({ preventScroll: true });
    return true;
  }

  function choose(item) {
    if (!item) return;
    const drop = worldXY;
    close(true);
    if (item.action) onAction?.(item.action);
    else onPlace?.(item.type, drop);
  }

  function render() {
    const q = input.value.trim().toLowerCase();
    const all = getItems() || [];
    results = all
      .filter(it => !q || it.search.includes(q))
      .slice(0, 28);
    index = Math.min(index, Math.max(0, results.length - 1));
    list.replaceChildren();
    if (!results.length) {
      const li = document.createElement("li");
      li.className = "qp-empty";
      li.textContent = "没有匹配的元件或模块";
      list.append(li);
      return;
    }
    results.forEach((it, i) => {
      const li = document.createElement("li");
      li.className = "qp-item";
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(i === index));
      const cat = document.createElement("span");
      cat.className = "qp-cat";
      cat.dataset.cat = it.catKey || "gate";
      cat.textContent = it.cat;
      const name = document.createElement("span");
      name.className = "qp-name";
      name.textContent = it.label;
      const sub = document.createElement("span");
      sub.className = "qp-sub";
      sub.textContent = it.sub || "";
      li.append(cat, name, sub);
      li.onmouseenter = () => {
        index = i;
        for (const [j, node] of [...list.children].entries()) {
          node.setAttribute("aria-selected", String(j === index));
        }
      };
      li.onmousedown = e => { e.preventDefault(); choose(it); };
      list.append(li);
    });
  }

  function open({ vpX, vpY, wx, wy }) {
    worldXY = Number.isFinite(wx) && Number.isFinite(wy) ? [wx, wy] : null;
    input.value = "";
    index = 0;
    host.hidden = false;
    render();
    const vw = viewport.clientWidth || 800;
    const vh = viewport.clientHeight || 600;
    const w = host.offsetWidth || 292;
    const h = host.offsetHeight || 280;
    const x = Math.max(10, Math.min((Number.isFinite(vpX) ? vpX : vw / 2 - w / 2), vw - w - 10));
    const y = Math.max(54, Math.min((Number.isFinite(vpY) ? vpY : vh / 3), vh - h - 10));
    host.style.left = Math.round(x) + "px";
    host.style.top = Math.round(y) + "px";
    requestAnimationFrame(() => {
      if (host.hidden) return;
      input.value = "";
      input.focus();
    });
  }

  input.oninput = () => { index = 0; render(); };
  input.onkeydown = e => {
    e.stopPropagation();
    if (e.key === "Escape") { e.preventDefault(); close(true); return; }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (results.length) { index = (index + 1) % results.length; render(); list.children[index]?.scrollIntoView({ block: "nearest" }); }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (results.length) { index = (index - 1 + results.length) % results.length; render(); list.children[index]?.scrollIntoView({ block: "nearest" }); }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      choose(results[index]);
    }
  };

  document.addEventListener("pointerdown", e => {
    if (!host.hidden && !host.contains(e.target)) close(false);
  }, true);

  return { open, close, get isOpen() { return !host.hidden; } };
}

export function buildQuickPlaceItems({ gates, mod, modules, stdTypes }) {
  const items = [];
  for (const g of gates || []) {
    const kw = GATE_KEYWORDS[g] || g.toLowerCase();
    items.push({
      type: "DCV_" + g,
      label: g,
      sub: kw.split(" ")[0],
      cat: "门",
      catKey: "gate",
      search: (g + " dcv_" + g + " " + kw).toLowerCase()
    });
  }
  for (const m of modules || []) {
    if (m === mod) continue;
    items.push({
      type: m,
      label: m,
      sub: "子模块",
      cat: "模块",
      catKey: "module",
      search: (m + " 子模块 module").toLowerCase()
    });
  }
  for (const st of stdTypes || []) {
    items.push({
      type: st,
      label: st,
      sub: "标准单元",
      cat: "库",
      catKey: "std",
      search: (st + " 标准单元 std cell").toLowerCase()
    });
  }
  items.push(
    { action: "newShell", label: "新建空壳子模块…", sub: "创建接口", cat: "操作", catKey: "action", search: "新建空壳子模块 shell create" },
    { action: "addPort", label: "添加模块端口…", sub: "快捷键 P", cat: "操作", catKey: "action", search: "添加端口 port p" }
  );
  return items;
}
