// Sidebar width splitters + Split schematic/Verilog divider (view-only, localStorage persisted).

export function mountLayoutSplitters() {
  const shell = document.querySelector(".shell");
  if (shell && !shell.querySelector(".dc-split")) {
    const small = matchMedia("(max-width:980px)");
    const panels = [document.getElementById("palette"), document.getElementById("inspector")];
    const ids = ["left", "right"], labels = ["左侧栏宽度", "右侧栏宽度"];
    const storeKey = "dc.v036a.splitters.v1";
    let prefs = {};
    try { const o = JSON.parse(localStorage.getItem(storeKey) || "{}"); if (o && typeof o === "object") prefs = o; } catch {}
    const save = () => { try { localStorage.setItem(storeKey, JSON.stringify(prefs)); } catch {} };
    const cl = (v, a, b) => Math.max(a, Math.min(Math.max(a, b), v));
    const hidden = i => shell.classList.contains("hide-" + ids[i]);
    const mode = () => (small.matches ? "drawer" : "wide");
    const sideKey = i => mode() + "." + ids[i];
    const widths = [null, null];
    const probes = ids.map(side => {
      const x = document.createElement("i");
      x.setAttribute("aria-hidden", "true");
      x.className = "dc-split-probe";
      x.style.width = "var(--" + side + ")";
      shell.append(x);
      return x;
    });
    const minW = i => (small.matches ? Math.min(200, Math.max(140, shell.clientWidth - 42)) : [224, 224][i]);
    const budget = () => Math.max(0, shell.clientWidth - (small.matches ? 36 : 320));
    const wanted = i => (Number.isFinite(prefs[sideKey(i)]) ? prefs[sideKey(i)] : probes[i].getBoundingClientRect().width);
    const rangeW = i => [minW(i), Math.max(minW(i), budget() - (!small.matches && !hidden(1 - i) ? widths[1 - i] || minW(1 - i) : 0))];

    function sizeWidths(priority = 0) {
      const b = budget(), m = ids.map((_, i) => minW(i));
      for (let i = 0; i < 2; i++) widths[i] = cl(wanted(i), m[i], b);
      if (!small.matches && !hidden(0) && !hidden(1) && widths[0] + widths[1] > b) {
        widths[1 - priority] = Math.max(m[1 - priority], b - widths[priority]);
        widths[priority] = Math.max(m[priority], b - widths[1 - priority]);
      }
      ids.forEach((s, i) => shell.style.setProperty("--dc-" + s, widths[i] + "px"));
    }

    ids.forEach((side, i) => {
      const bar = document.createElement("div");
      bar.className = "dc-split dc-side-split dc-" + side;
      bar.tabIndex = 0;
      bar.setAttribute("role", "separator");
      bar.setAttribute("aria-orientation", "vertical");
      bar.setAttribute("aria-label", labels[i]);
      bar.setAttribute("aria-controls", panels[i].id);
      bar.title = labels[i] + "：拖动或使用方向键调节；双击或 Home 恢复默认";
      shell.append(bar);
      let active = null;
      const moveTo = v => { prefs[sideKey(i)] = Math.round(cl(v, ...rangeW(i))); sizeWidths(i); };
      bar.addEventListener("pointerdown", e => {
        if (!e.isPrimary || e.button !== 0) return;
        e.preventDefault(); e.stopPropagation();
        bar.setPointerCapture(e.pointerId);
        bar.classList.add("dc-dragging");
        shell.dataset.dcResize = "col";
        active = { id: e.pointerId, pos: e.clientX, base: widths[i] };
      });
      bar.addEventListener("pointermove", e => {
        if (!active || active.id !== e.pointerId) return;
        e.preventDefault();
        const delta = (e.clientX - active.pos) * (i === 1 ? -1 : 1);
        moveTo(active.base + delta);
      });
      const end = e => {
        if (!active || active.id !== e.pointerId) return;
        active = null; bar.classList.remove("dc-dragging"); delete shell.dataset.dcResize; save();
      };
      ["pointerup", "pointercancel", "lostpointercapture"].forEach(t => bar.addEventListener(t, end));
      bar.addEventListener("dblclick", e => { e.preventDefault(); delete prefs[sideKey(i)]; sizeWidths(i); save(); });
      bar.addEventListener("keydown", e => {
        if (e.key === "Home") { e.preventDefault(); delete prefs[sideKey(i)]; sizeWidths(i); save(); return; }
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        const step = (e.key === "ArrowRight" ? 1 : -1) * (i === 1 ? -1 : 1) * (e.shiftKey ? 32 : 10);
        moveTo(widths[i] + step); save();
      });
    });

    const refresh = () => sizeWidths();
    new ResizeObserver(refresh).observe(shell);
    new MutationObserver(refresh).observe(shell, { attributes: true, attributeFilter: ["class"] });
    small.addEventListener("change", refresh);
    refresh();
  }

  // Split view divider (Schematic <-> Verilog)
  const stage = document.getElementById("workspaceStage");
  const divider = document.getElementById("splitDivider");
  if (stage && divider) {
    const saved = Number(localStorage.getItem("dc.split.ratio"));
    if (Number.isFinite(saved) && saved >= 25 && saved <= 80) stage.style.setProperty("--split-ratio", saved + "%");
    let dragSplit = null;
    divider.addEventListener("pointerdown", e => {
      if (e.button !== 0) return;
      e.preventDefault();
      divider.setPointerCapture(e.pointerId);
      divider.classList.add("dragging");
      dragSplit = { id: e.pointerId };
    });
    divider.addEventListener("pointermove", e => {
      if (!dragSplit || dragSplit.id !== e.pointerId) return;
      const r = stage.getBoundingClientRect();
      if (!r.width) return;
      const pct = Math.max(25, Math.min(80, ((e.clientX - r.left) / r.width) * 100));
      stage.style.setProperty("--split-ratio", pct.toFixed(2) + "%");
      localStorage.setItem("dc.split.ratio", pct.toFixed(1));
    });
    const stop = e => {
      if (!dragSplit || dragSplit.id !== e.pointerId) return;
      dragSplit = null;
      divider.classList.remove("dragging");
    };
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(t => divider.addEventListener(t, stop));
    divider.addEventListener("dblclick", () => {
      stage.style.setProperty("--split-ratio", "58%");
      localStorage.removeItem("dc.split.ratio");
    });
  }

  // Vertical splitter between Hierarchy tree and Signals inside left pane
  const hierPane = document.querySelector(".hier-split-pane");
  const hierSplit = document.getElementById("hierSignalSplitter");
  if (hierPane && hierSplit) {
    const saved = Number(localStorage.getItem("dc.hier.ratio"));
    if (Number.isFinite(saved) && saved >= 18 && saved <= 78) hierPane.style.setProperty("--hier-ratio", saved + "%");
    let dragRow = null;
    const setRatio = pct => {
      const clamped = Math.max(18, Math.min(78, pct));
      hierPane.style.setProperty("--hier-ratio", clamped.toFixed(1) + "%");
      localStorage.setItem("dc.hier.ratio", clamped.toFixed(1));
    };
    hierSplit.addEventListener("pointerdown", e => {
      if (e.button !== 0) return;
      e.preventDefault();
      hierSplit.setPointerCapture(e.pointerId);
      hierSplit.classList.add("dragging");
      dragRow = { id: e.pointerId };
    });
    hierSplit.addEventListener("pointermove", e => {
      if (!dragRow || dragRow.id !== e.pointerId) return;
      const r = hierPane.getBoundingClientRect();
      if (!r.height) return;
      setRatio(((e.clientY - r.top) / r.height) * 100);
    });
    const endRow = e => {
      if (!dragRow || dragRow.id !== e.pointerId) return;
      dragRow = null;
      hierSplit.classList.remove("dragging");
    };
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(t => hierSplit.addEventListener(t, endRow));
    hierSplit.addEventListener("dblclick", () => {
      hierPane.style.setProperty("--hier-ratio", "42%");
      localStorage.removeItem("dc.hier.ratio");
    });
    hierSplit.addEventListener("keydown", e => {
      if (e.key === "Home") { e.preventDefault(); hierPane.style.setProperty("--hier-ratio", "42%"); localStorage.removeItem("dc.hier.ratio"); return; }
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      const cur = Number(localStorage.getItem("dc.hier.ratio")) || 42;
      setRatio(cur + (e.key === "ArrowDown" ? 5 : -5));
    });
  }
}

export function mountSidebarSectionHandles() {
  const clamp = (n) => Math.min(2400, Math.max(56, n));
  for (const pane of document.querySelectorAll("[data-side-section]")) {
    const key = "dc.sidebar.section." + pane.dataset.sideSection;
    const handle = document.createElement("div");
    handle.className = "hier-row-splitter sidebar-section-handle";
    handle.setAttribute("role", "separator");
    handle.setAttribute("aria-orientation", "horizontal");
    handle.setAttribute("aria-label", "调整" + pane.dataset.sideName + "高度");
    handle.title = "上下拖动调节高度；双击恢复默认";
    handle.tabIndex = 0;
    pane.after(handle);
    function setHeight(value, save = false) {
      const px = value === null ? null : Math.round(clamp(value));
      if (px === null) pane.style.removeProperty("--side-section-size");
      else pane.style.setProperty("--side-section-size", px + "px");
      pane.toggleAttribute("data-side-sized", px !== null);
      if (save) {
        try { if (px === null) localStorage.removeItem(key); else localStorage.setItem(key, String(px)); } catch {}
      }
    }
    try { const saved = Number(localStorage.getItem(key)); if (saved >= 56) setHeight(saved); } catch {}
    let drag = null;
    handle.addEventListener("pointerdown", e => {
      if (e.button !== 0) return;
      e.preventDefault();
      drag = { id:e.pointerId, y:e.clientY, height:pane.getBoundingClientRect().height, changed:false };
      handle.setPointerCapture(e.pointerId);
      handle.classList.add("dragging");
    });
    handle.addEventListener("pointermove", e => {
      if (drag?.id !== e.pointerId) return;
      drag.changed = true;
      setHeight(drag.height + e.clientY - drag.y);
    });
    const finish = e => {
      if (drag?.id !== e.pointerId) return;
      if (drag.changed) setHeight(pane.getBoundingClientRect().height, true);
      drag = null;
      handle.classList.remove("dragging");
    };
    for (const type of ["pointerup","pointercancel","lostpointercapture"]) handle.addEventListener(type, finish);
    handle.addEventListener("dblclick", () => setHeight(null, true));
    handle.addEventListener("keydown", e => {
      if (!["ArrowUp","ArrowDown","Home"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      setHeight(e.key === "Home" ? null : pane.getBoundingClientRect().height + (e.key === "ArrowUp" ? -24 : 24), true);
    });
  }
}