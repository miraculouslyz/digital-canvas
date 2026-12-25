export function createMinimap({ canvasEl, cardEl, getState, onPanTo }) {
  const ctx = canvasEl.getContext("2d");
  let transform = null;
  let dragging = false;

  // Camera updates (wheel, keyboard, minimap drag, focus animation) often
  // leave the scene-to-minimap projection unchanged. Keep one DPR-sized
  // background bitmap; redraw the viewport frame independently. Never cache
  // a viewport, pointer transform or electrical/routing state.
  let layer = null, saved = null;
  function invalidate() { saved = null; }
  function sameSelection(keys, previous) {
    if ((keys?.size || 0) !== previous.size) return false;
    for (const key of previous) if (!keys?.has(key)) return false;
    return true;
  }
  function render() {
    if (cardEl.hidden || !ctx) return;
    const { scene, bounds, viewBox, selected, arrangedKeys, light, monochrome } = getState();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = 184, H = 118;
    if (canvasEl.width !== Math.floor(W * dpr) || canvasEl.height !== Math.floor(H * dpr)) {
      canvasEl.width = W * dpr;
      canvasEl.height = H * dpr;
      canvasEl.style.width = W + "px";
      canvasEl.style.height = H + "px";
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const paper = monochrome ? "#ffffff" : light ? "#f8faff" : "#0b0d13";
    if (!scene || !bounds) {
      transform = null; invalidate();
      ctx.fillStyle = paper; ctx.fillRect(0, 0, W, H);
      return;
    }
    const [bx, by, bw, bh] = bounds;
    const vx = Math.min(bx, viewBox[0]), vy = Math.min(by, viewBox[1]);
    const vr = Math.max(bx + bw, viewBox[0] + viewBox[2]), vb = Math.max(by + bh, viewBox[1] + viewBox[3]);
    const spanW = Math.max(100, vr - vx), spanH = Math.max(80, vb - vy);
    const pad = 8;
    const scale = Math.min((W - 2 * pad) / spanW, (H - 2 * pad) / spanH);
    const ox = (W - spanW * scale) / 2 - vx * scale;
    const oy = (H - spanH * scale) / 2 - vy * scale;
    transform = { scale, ox, oy };

    // Small scenes are cheaper to paint directly. A detached canvas works on
    // older offline browsers too; no OffscreenCanvas/worker dependency.
    const cacheable = scene.cells.length + scene.edges.length >= 240;
    let backing = null;
    if (cacheable) {
      layer ||= canvasEl.ownerDocument.createElement("canvas");
      if (layer.width !== canvasEl.width || layer.height !== canvasEl.height) {
        layer.width = canvasEl.width; layer.height = canvasEl.height; invalidate();
      }
      backing = layer.getContext("2d");
    }
    if (!backing || !saved || saved.scene !== scene || saved.scale !== scale ||
        saved.ox !== ox || saved.oy !== oy || saved.dpr !== dpr ||
        saved.light !== light || saved.monochrome !== monochrome ||
        saved.selected !== selected || !sameSelection(arrangedKeys, saved.keys)) {
      const dest = backing || ctx;
      dest.setTransform(dpr, 0, 0, dpr, 0, 0);
      dest.fillStyle = paper; dest.fillRect(0, 0, W, H);
      drawScene(dest, scene, scale, ox, oy, light, monochrome, selected, arrangedKeys);
      saved = backing ? {scene,scale,ox,oy,dpr,light,monochrome,selected,keys:new Set(arrangedKeys?.keys())} : null;
    }
    if (backing) {
      // 1:1 device pixels even for fractional devicePixelRatio and browser zoom.
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(layer, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // Draw viewport frame
    const rx = viewBox[0] * scale + ox, ry = viewBox[1] * scale + oy;
    const rw = viewBox[2] * scale, rh = viewBox[3] * scale;
    ctx.fillStyle = monochrome ? "rgba(0,0,0,0.08)" : "rgba(108,180,255,0.14)";
    ctx.strokeStyle = monochrome ? "#000000" : "#6cb4ff";
    ctx.lineWidth = 1.4;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeRect(rx, ry, rw, rh);
  }

  function drawScene(ctx, scene, scale, ox, oy, light, monochrome, selected, arrangedKeys) {
    // Draw subtle wires
    ctx.strokeStyle = monochrome ? "rgba(0,0,0,0.28)" : light ? "rgba(70,124,184,0.42)" : "rgba(130,176,245,0.34)";
    ctx.lineWidth = 1;
    const byCell = new Map(scene.cells.map(c => [c.name, c]));
    const byPort = new Map(scene.ports.map(p => [p.name, p]));
    const centerOf = ep => {
      if (ep[0] === "c") {
        const c = byCell.get(ep[1]);
        if (!c?.xy) return null;
        const d = c.dim ?? [140, 80];
        return [c.xy[0] + d[0] / 2, c.xy[1] + d[1] / 2];
      }
      if (ep[0] === "p") {
        const p = byPort.get(ep[1]);
        return p?.drawXY ?? p?.xy ?? null;
      }
      return null;
    };
    ctx.beginPath();
    for (const [a, b] of scene.edges.slice(0, 800)) {
      const p1 = centerOf(a), p2 = centerOf(b);
      if (!p1 || !p2) continue;
      ctx.moveTo(p1[0] * scale + ox, p1[1] * scale + oy);
      ctx.lineTo(p2[0] * scale + ox, p2[1] * scale + oy);
    }
    ctx.stroke();

    // Draw cells
    for (const c of scene.cells) {
      if (!c.xy) continue;
      const [w, h] = c.dim ?? [140, 80];
      const isSel = c.name === selected || arrangedKeys?.has(JSON.stringify(["cell", c.name]));
      ctx.fillStyle = isSel
        ? (monochrome ? "#000000" : "#6cb4ff")
        : c.child
          ? (monochrome ? "#444" : light ? "#8b74e8" : "#7c65d6")
          : (monochrome ? "#666" : light ? "#3b76b8" : "#4b74a8");
      ctx.fillRect(c.xy[0] * scale + ox, c.xy[1] * scale + oy, Math.max(2.5, w * scale), Math.max(2, h * scale));
    }

    // Draw ports
    for (const p of scene.ports) {
      const xy = p.drawXY ?? p.xy;
      if (!xy) continue;
      ctx.fillStyle = monochrome ? "#000" : p.direction === "output" ? "#3dd9b3" : "#60a5fa";
      ctx.fillRect(xy[0] * scale + ox - 1.5, xy[1] * scale + oy - 1.5, 3, 3);
    }
  }

  function worldFromEvent(e) {
    if (!transform) return null;
    const r = canvasEl.getBoundingClientRect();
    return {
      x: (e.clientX - r.left - transform.ox) / transform.scale,
      y: (e.clientY - r.top - transform.oy) / transform.scale
    };
  }

  canvasEl.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    e.stopPropagation();
    dragging = true;
    canvasEl.setPointerCapture(e.pointerId);
    const p = worldFromEvent(e);
    if (p) onPanTo(p.x, p.y);
  });
  canvasEl.addEventListener("pointermove", e => {
    if (!dragging) return;
    const p = worldFromEvent(e);
    if (p) onPanTo(p.x, p.y);
  });
  const end = () => { dragging = false; };
  canvasEl.addEventListener("pointerup", end);
  canvasEl.addEventListener("pointercancel", end);

  return { render, invalidate };
}
