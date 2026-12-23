// Draggable floating canvas dock with viewport clamping, ResizeObserver re-clamp,
// double-click reset to top-center, localStorage persistence, and selection-pill avoidance.
export function mountDraggableDock({ dock, grip, viewport, selectionPill, storageKey = "dc-dock-pos" }) {
  if (!dock || !viewport) return { reset() {}, sync() {} };

  const MARGIN = 8;
  const SNAP_CENTER_X = 14;
  const SNAP_TOP_Y = 22;
  let custom = null; // clamped rendered { left, top } in viewport px, or null at default top-center
  let desired = null; // user-intended { left, top } preserved across transient viewport resizes (e.g. Manager dock)
  let drag = null;

  function loadSaved() {
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (raw && Number.isFinite(raw.left) && Number.isFinite(raw.top)) return { left: raw.left, top: raw.top };
    } catch {}
    return null;
  }

  function persist(pos) {
    try {
      if (!pos) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, JSON.stringify({ left: Math.round(pos.left), top: Math.round(pos.top) }));
    } catch {}
  }

  function syncSelectionPill() {
    if (!selectionPill) return;
    if (!custom) {
      selectionPill.style.removeProperty("top");
      return;
    }
    const vpW = viewport.clientWidth;
    const dRect = dock.getBoundingClientRect();
    const vRect = viewport.getBoundingClientRect();
    if (!vpW || !dRect.width) return;
    const dockLeft = dRect.left - vRect.left;
    const dockRight = dockLeft + dRect.width;
    const dockTop = dRect.top - vRect.top;
    const dockBottom = dockTop + dRect.height;
    const pillHalf = Math.min(220, Math.max(120, (selectionPill.offsetWidth || 260) / 2));
    const centerLeft = vpW / 2 - pillHalf;
    const centerRight = vpW / 2 + pillHalf;
    const overlapsTopCenter = dockTop < 54 && dockRight > centerLeft && dockLeft < centerRight;
    selectionPill.style.top = (overlapsTopCenter ? Math.round(dockBottom + 8) : 10) + "px";
  }

  function applyPosition(pos, { save = false, updateDesired = true } = {}) {
    if (!pos) {
      custom = null;
      desired = null;
      dock.removeAttribute("data-dock-free");
      dock.style.removeProperty("left");
      dock.style.removeProperty("top");
      dock.style.removeProperty("transform");
      if (save) persist(null);
      syncSelectionPill();
      return;
    }
    const vpW = viewport.clientWidth;
    const vpH = viewport.clientHeight;
    const dW = dock.offsetWidth;
    const dH = dock.offsetHeight;
    if (!vpW || !vpH || !dW || !dH) return;
    const maxLeft = Math.max(MARGIN, vpW - dW - MARGIN);
    const maxTop = Math.max(MARGIN, vpH - dH - MARGIN);
    const left = Math.min(maxLeft, Math.max(MARGIN, pos.left));
    const top = Math.min(maxTop, Math.max(MARGIN, pos.top));
    custom = { left, top };
    if (updateDesired) desired = { left, top };
    dock.dataset.dockFree = "true";
    dock.style.left = Math.round(left) + "px";
    dock.style.top = Math.round(top) + "px";
    dock.style.transform = "none";
    if (save) persist(desired || custom);
    syncSelectionPill();
  }

  function reset() {
    applyPosition(null, { save: true });
  }

  function beginDrag(e) {
    if (e.button !== 0) return;
    // Only drag from the grip handle or empty non-interactive chrome on the dock itself.
    const onGrip = grip && (e.target === grip || grip.contains(e.target));
    if (!onGrip && e.target.closest("button, select, input, textarea, a, label")) return;
    e.preventDefault();
    e.stopPropagation();
    const vRect = viewport.getBoundingClientRect();
    const dRect = dock.getBoundingClientRect();
    drag = {
      pointerId: e.pointerId,
      captureEl: onGrip ? grip : dock,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startLeft: dRect.left - vRect.left,
      startTop: dRect.top - vRect.top,
      moved: false,
      snappedDefault: false
    };
  }

  function onMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) <= 3) return;
      drag.moved = true;
      dock.classList.add("dock-dragging");
      try { drag.captureEl.setPointerCapture(e.pointerId); } catch {}
    }
    const rawLeft = drag.startLeft + dx;
    const rawTop = drag.startTop + dy;
    const vpW = viewport.clientWidth;
    const dW = dock.offsetWidth;
    const centeredLeft = (vpW - dW) / 2;
    if (Math.abs(rawLeft - centeredLeft) <= SNAP_CENTER_X && rawTop <= SNAP_TOP_Y) {
      drag.snappedDefault = true;
      applyPosition(null, { save: false });
      return;
    }
    drag.snappedDefault = false;
    applyPosition({ left: rawLeft, top: rawTop }, { save: false });
  }

  function endDrag(e) {
    if (!drag || (e.pointerId != null && e.pointerId !== drag.pointerId)) return;
    const finished = drag;
    drag = null;
    dock.classList.remove("dock-dragging");
    try {
      if (finished.captureEl.hasPointerCapture?.(finished.pointerId)) {
        finished.captureEl.releasePointerCapture(finished.pointerId);
      }
    } catch {}
    if (!finished.moved) return;
    if (finished.snappedDefault) persist(null);
    else if (desired || custom) persist(desired || custom);
    syncSelectionPill();
  }

  dock.addEventListener("pointerdown", beginDrag);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);

  if (grip) {
    grip.addEventListener("dblclick", e => {
      e.preventDefault();
      e.stopPropagation();
      reset();
    });
    grip.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        reset();
      }
    });
  }

  // Keep custom position clamped inside viewport when window/sidebars/Manager dock size changes,
  // while preserving `desired` so closing Manager smoothly restores a bottom-placed dock.
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => {
    if (desired || custom) applyPosition(desired || custom, { save: false, updateDesired: false });
    else syncSelectionPill();
  }) : null;
  ro?.observe(viewport);
  ro?.observe(dock);

  // Restore saved position on mount (after layout is measurable).
  const initial = loadSaved();
  if (initial) {
    desired = initial;
    requestAnimationFrame(() => applyPosition(desired, { save: false, updateDesired: false }));
  }

  return {
    reset,
    sync: () => {
      if (desired || custom) applyPosition(desired || custom, { save: false, updateDesired: false });
      else syncSelectionPill();
    }
  };
}
