// A bus chooser for Dock TAG creation. Index order follows the HDL declaration.
const PAGE_SIZE = 64;
function element(tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function button(label, onClick, cls) {
  const el = element("button", label, cls);
  el.type = "button";
  el.addEventListener("click", onClick);
  return el;
}
// Compact contiguous runs without reordering an ascending declaration.
export function formatTagSelection(indices, step) {
  const parts = [];
  for (let i = 0; i < indices.length;) {
    let j = i + 1;
    while (j < indices.length && indices[j] - indices[j - 1] === step) j++;
    parts.push(j === i + 1 ? String(indices[i]) : String(indices[i]) + ":" + indices[j - 1]);
    i = j;
  }
  return parts.join(",");
}
export function chooseTagBits(name, [left, right], options={}) {
  if (!document.querySelector('link[href="/ui/tag-bit-picker.css"]')) {
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = "/ui/tag-bit-picker.css";
    document.head.append(css);
  }
  const step = left <= right ? 1 : -1;
  const width = Math.abs(right - left) + 1;
  const pages = Math.ceil(width / PAGE_SIZE);
  const selected = new Set();
  let page = 0, anchor = null;
  const dlg = element("dialog", null, "tag-bit-picker");
  dlg.id = "tagBitPicker";
  dlg.setAttribute("aria-labelledby", "tagBitPickerTitle");
  const title = element("h2", options.title||"TAG 选位");
  title.id = "tagBitPickerTitle";
  const range = element("p", (name || "总线") + " [" + left + ":" + right + "]", "tag-bit-range");
  const hint = element("p", "点击位号选择，可多选。Shift＋点击可成组选取。", "tag-bit-hint");
  const grid = element("div", null, "tag-bit-grid");
  grid.setAttribute("role", "group");
  grid.setAttribute("aria-label", "总线位号");
  const summary = element("small", null, "tag-bit-summary");
  summary.setAttribute("aria-live", "polite");
  const pager = element("div", null, "tag-bit-pager");
  const pageLabel = element("span");
  const prev = button("上一组", () => { page--; render(); });
  const next = button("下一组", () => { page++; render(); });
  pager.append(prev, pageLabel, next);
  pager.hidden = pages < 2;
  const actions = element("div", null, "tag-bit-actions");
  let finish;
  const clear = button("清空", () => { selected.clear(); anchor = null; sync(); });
  const cancel = button("取消", () => finish(undefined));
  const all = button(options.allText||"绑定整根", () => finish(null));
  const bind = button(options.selectedText||"绑定所选位", () => {
    const values = [...selected].sort((a,b) => (a-b)*step);
    if (values.length) finish(values.length === width ? null : formatTagSelection(values,step));
  }, "primary");
  actions.append(clear, cancel, all, bind);
  const sync = () => {
    for (const bit of grid.children) bit.setAttribute("aria-pressed", String(selected.has(Number(bit.dataset.tagBit))));
    const count = selected.size;
    summary.textContent = count ? "已选 " + count + " / " + width + " 位" : "尚未选位";
    bind.disabled = clear.disabled = count === 0;
  };
  function render() {
    grid.replaceChildren();
    for (let i = page*PAGE_SIZE; i < Math.min(width, (page+1)*PAGE_SIZE); i++) {
      const n = left+i*step;
      const b = button(String(n), event => {
        if (event.shiftKey && anchor !== null) {
          for (let k=Math.min(n,anchor); k<=Math.max(n,anchor); k++) selected.add(k);
        } else {
          if (selected.has(n)) selected.delete(n); else selected.add(n);
          anchor=n;
        }
        sync();
      });
      b.dataset.tagBit = n;
      b.setAttribute("aria-label", "位 " + n);
      grid.append(b);
    }
    pageLabel.textContent = (page+1) + " / " + pages;
    prev.disabled = page === 0;
    next.disabled = page === pages-1;
    sync();
  }
  render();
  dlg.append(title,range,hint,grid,summary,pager,actions);
  document.body.append(dlg);
  return new Promise(resolve => {
    finish = value => {
      dlg.close();
      dlg.remove();
      resolve(value);
    };
    dlg.addEventListener("cancel", e => { e.preventDefault(); finish(undefined); });
    dlg.showModal();
    grid.firstElementChild?.focus();
  });
}
