import { sv } from "/ui/icons.js";

const reducedMotion = () =>
  document.documentElement.dataset.motion === "off" ||
  (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);

// 1. Sliding Pill Glider (#05 Gooey / #22 Leaf Tabs)
export function mountSlidingTabs(container, selector = "button") {
  if (!container) return { sync() {} };
  container.classList.add("has-tab-glider");
  let glider = container.querySelector(":scope > .tab-glider");
  if (!glider) {
    glider = document.createElement("span");
    glider.className = "tab-glider";
    glider.setAttribute("aria-hidden", "true");
    container.prepend(glider);
  }

  let raf = 0;
  function measure() {
    raf = 0;
    const items = [...container.querySelectorAll(`:scope > ${selector}`)];
    const active = items.find(
      el =>
        !el.hidden &&
        (el.classList.contains("active") ||
          el.getAttribute("aria-pressed") === "true" ||
          el.getAttribute("aria-selected") === "true")
    );
    if (!active || active.offsetWidth <= 0 || active.offsetHeight <= 0) {
      glider.style.opacity = "0";
      return;
    }
    glider.style.opacity = "1";
    glider.style.width = active.offsetWidth + "px";
    glider.style.height = active.offsetHeight + "px";
    glider.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`;
    if (!container.dataset.gliderReady) {
      requestAnimationFrame(() => {
        container.dataset.gliderReady = "true";
      });
    }
  }

  function schedule() {
    if (!raf) raf = requestAnimationFrame(measure);
  }

  const mo = new MutationObserver(schedule);
  mo.observe(container, {
    attributes: true,
    subtree: true,
    attributeFilter: ["class", "aria-pressed", "aria-selected", "hidden"]
  });
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
  ro?.observe(container);
  schedule();

  return { sync: schedule };
}

// 2. Download / Save Ring → Checkmark Morph (#21 Download Ring)
const fxTimers = new WeakMap();
export function setButtonBusy(btn, busy) {
  if (!btn) return;
  const prev = fxTimers.get(btn);
  if (prev) {
    clearTimeout(prev);
    fxTimers.delete(btn);
  }
  if (busy) btn.dataset.fxState = "busy";
  else if (btn.dataset.fxState === "busy") delete btn.dataset.fxState;
}

export function flashButtonDone(btn, durationMs = 1350) {
  if (!btn) return;
  const prev = fxTimers.get(btn);
  if (prev) clearTimeout(prev);
  btn.dataset.fxState = "done";
  const t = setTimeout(() => {
    if (btn.dataset.fxState === "done") delete btn.dataset.fxState;
    fxTimers.delete(btn);
  }, durationMs);
  fxTimers.set(btn, t);
}

// 3. Concentric Canvas Locate Ripple (#19 Ripple Pad)
export function pulseCanvasPoint(canvas, wx, wy) {
  if (!canvas || reducedMotion() || !Number.isFinite(wx) || !Number.isFinite(wy)) return;
  for (const old of canvas.querySelectorAll("[data-locate-ripple]")) old.remove();
  const g = sv("g", {
    "data-editor-only": "yes",
    "data-locate-ripple": "yes",
    "pointer-events": "none",
    transform: `translate(${wx} ${wy})`
  });
  g.append(
    sv("circle", { r: 10, class: "locate-ripple-ring" }),
    sv("circle", { r: 10, class: "locate-ripple-ring locate-ripple-ring-2" })
  );
  canvas.append(g);
  setTimeout(() => g.remove(), 580);
}

// 4. Odometer Micro-Tick (#29 Odometer)
export function tickCounter(el) {
  if (!el || reducedMotion()) return;
  el.classList.remove("odometer-tick");
  requestAnimationFrame(() => {
    if (!el.isConnected) return;
    el.classList.add("odometer-tick");
  });
}
