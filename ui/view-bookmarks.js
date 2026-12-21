// Named cameras are transient, unlike electrical data. Reopening even the same ZIP
// replaces the context identity. Never retain the old scene, DOM or connection graph.
export function mountViewBookmarks({context, scope, ready, hasDiagram, capture, jump}) {
  const $ = id => document.getElementById(id);
  const trigger = $("scopeBookmarks"), dialog = $("bookmarkDialog"), list = $("bookmarkList"),
    input = $("bookmarkName"), submit = $("bookmarkSubmit"), cancel = $("bookmarkCancelRename");
  const max = 12; let owner = null, rows = [], edit = null;
  const action = (label, mark, fn) => {
    const original = owner;
    const b = document.createElement("button"); b.type = "button"; b.textContent = label;
    b.onclick = () => { if (dialog.open && original === context() && rows.includes(mark) && ready()) fn(); }; return b;
  };
  function draw() {
    const full = rows.length === max;
    $("bookmarkCount").textContent = rows.length ? rows.length + " / 12 个书签" : "尚未保存书签";
    submit.disabled = input.disabled = !edit && (full || !hasDiagram());
    submit.textContent = edit ? "确认重命名" : "保存当前视角"; cancel.hidden = !edit;
    list.replaceChildren(...rows.map(mark => {
      const item = document.createElement("li"), label = document.createElement("div");
      const go = action(mark.name, mark, () => { dialog.close(); jump(mark); });
      go.title = "跳转到 " + mark.scope; go.className = "bookmark-go";
      const detail = document.createElement("small"); detail.textContent = mark.scope + " · " + Math.round(mark.scale * 100) + "%";
      label.append(go, detail);
      item.append(label, action("重命名", mark, () => { edit = mark; draw(); input.value = mark.name; input.focus(); input.select(); }),
        action("删除", mark, () => { rows = rows.filter(x => x !== mark); if (edit === mark) reset(); draw(); }));
      return item;
    }));
  }
  function reset() { edit = null; input.value = ""; input.setCustomValidity(""); }
  function sync() {
    const now = context()?.offline ? context() : null;
    if (owner !== now) {
      if (dialog.open) dialog.close(); owner = now; rows = []; reset(); list.replaceChildren();
    }
    trigger.hidden = !owner; trigger.disabled = !owner || !ready();
    if (dialog.open && trigger.disabled) dialog.close();
  }
  trigger.onclick = () => {
    sync(); if (trigger.disabled) return;
    reset(); draw(); dialog.showModal();
  };
  input.oninput = () => input.setCustomValidity("");
  cancel.onclick = () => { reset(); draw(); };
  $("bookmarkForm").onsubmit = event => {
    event.preventDefault();
    if (owner !== context() || !ready() || submit.disabled) return;
    const name = input.value.trim();
    if (!name) { input.setCustomValidity("请输入书签名称"); input.reportValidity(); return; }
    if (edit) edit.name = name;
    else {
      const point = capture();
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !(point.scale > 0 && Number.isFinite(point.scale))) return;
      rows.push({name, scope:scope(), ...point});
    }
    reset(); draw();
  };
  function exportDrawing() {
    return owner && owner === context() ? rows.map(mark => ({...mark})) : [];
  }
  function importDrawing(items) {
    sync();
    if (!owner) return;
    rows = items.map(mark => ({...mark})); reset();
    if (dialog.open) draw();
  }
  return {sync, exportDrawing, importDrawing};
}
