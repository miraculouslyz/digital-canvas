export function createCommandPalette({ getEntries, documentRoot: document = window.document }) {
  const dlg = document.getElementById("commandPalette");
  const input = document.getElementById("cmdInput");
  const list = document.getElementById("cmdList");
  let job = 0, timer = 0;
  let filtered = [];
  let activeIdx = 0;

  function scoreMatch(text, query) {
    const t = text.toLowerCase(), q = query.toLowerCase();
    const pos = t.indexOf(q);
    if (pos === 0) return 100 - t.length * 0.01;
    if (pos > 0) return 70 - pos * 0.2;
    let qi = 0;
    for (let i = 0; i < t.length && qi < q.length; i++) if (t[i] === q[qi]) qi++;
    return qi === q.length ? 30 : 0;
  }

  const limit = 40;
  function stop() {
    ++job; clearTimeout(timer);
    list.removeAttribute("aria-busy");
  }
  function refresh() {
    stop(); activeIdx = 0;
    const generation = job, it = getEntries()[Symbol.iterator]();
    const q = input.value.trim().toLowerCase();
    if (!q) {
      const rows = [];
      while (rows.length < limit) { const v = it.next(); if (v.done) break; rows.push(v.value); }
      render(rows); return;
    }
    // New input/close cancels old work. Keep only the best forty matches,
    // retaining source order on ties, and release the main thread each slice.
    const best = []; filtered = []; list.replaceChildren(); list.setAttribute("aria-busy", "true");
    function slice() {
      if (generation !== job || !dlg.open) return;
      const start = performance.now();
      do {
        const step = it.next();
        if (step.done) { list.removeAttribute("aria-busy"); render(best.map(x => x.item)); return; }
        const item = step.value;
        const score = item.label.toLowerCase() === q ? 200 : scoreMatch(item.label + " " + (item.sub || "") + " " + item.category, q);
        if (score <= 0 || (best.length === limit && best[limit-1].score >= score)) continue;
        let at = best.length;
        while (at && best[at-1].score < score) --at;
        best.splice(at, 0, {item,score}); if (best.length > limit) best.pop();
      } while (performance.now() - start < 5);
      timer = setTimeout(slice, 0);
    }
    slice();
  }
  function render(rows) {
    filtered = rows;
    activeIdx = Math.min(activeIdx, Math.max(0, filtered.length - 1));
    list.replaceChildren();
    if (!filtered.length) {
      const li = document.createElement("li");
      li.className = "cmd-empty";
      li.textContent = "没有匹配的实例、网络或命令";
      list.append(li);
      return;
    }
    filtered.forEach((item, i) => {
      const li = document.createElement("li");
      li.className = "cmd-item";
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(i === activeIdx));
      const cat = document.createElement("span");
      cat.className = "cmd-cat";
      cat.textContent = item.category;
      const main = document.createElement("span");
      main.className = "cmd-main";
      main.textContent = item.label;
      li.append(cat, main);
      if (item.sub) {
        const sub = document.createElement("span");
        sub.className = "cmd-sub";
        sub.textContent = item.sub;
        li.append(sub);
      }
      li.onmouseenter = () => {
        activeIdx = i;
        updateActive();
      };
      li.onclick = () => run(item);
      list.append(li);
    });
  }

  function updateActive() {
    [...list.children].forEach((el, i) => {
      el.setAttribute("aria-selected", String(i === activeIdx));
      if (i === activeIdx) el.scrollIntoView({ block: "nearest" });
    });
  }

  function run(item) {
    if (!item) return;
    dlg.close();
    item.run();
  }

  function open(initialQuery = "") {

    input.value = initialQuery;
    activeIdx = 0;
    if (!dlg.open) dlg.showModal();
    refresh();
    input.focus();
    input.select();
  }

  input.addEventListener("input", () => {
    activeIdx = 0;
    refresh();
  });

  dlg.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length) { activeIdx = (activeIdx + 1) % filtered.length; updateActive(); }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length) { activeIdx = (activeIdx - 1 + filtered.length) % filtered.length; updateActive(); }
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(filtered[activeIdx]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      dlg.close();
    }
  });

  dlg.addEventListener("close", () => { if (!dlg.open) { stop(); filtered = []; } });
  dlg.addEventListener("click", e => {
    if (e.target !== dlg) return;
    const r = dlg.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX >= r.right || e.clientY < r.top || e.clientY >= r.bottom) dlg.close();
  });

  return { open, close: () => dlg.open && dlg.close(), isOpen: () => dlg.open };
}
