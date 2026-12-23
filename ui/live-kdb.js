import { kdbWireSignals } from "/ui/kdb-display.js";
import { windowApiPath } from "/ui/project-window.js";
import { icon } from "/ui/icons.js";
import { uiConfirm } from "/ui/toast.js";

// Host callbacks are injected; mutable editor values are read at event time.
export function mountLiveKdb({
  state, $, liveKdbMode, canvas, btn, txtHtml, arrangedKeys, wireMarksByModule,
  hiddenSignalsByModule, hideWireTooltip, shell, togglePanel, status, api, pictureWires,
  offlineCameras, rememberOfflineCamera, renderBreadcrumbs, paintScopeData, syncOfflineArrange,
  restoreLiveGeometry, cancelOfflineDrag, renderLiveFallback,
}) {
  // ============ Verdi Read-Only Live Workspace ============
  const liveKnown = new Map(), liveExpanded = new Set(), liveParent = new Map();
  let liveContext = null, liveActive = "", livePending = "", liveSeq = 0;
  let liveFocusSeq = 0, liveFocusBusy = false, liveFocusOpening = false;
  function updateLiveFocusControls() {
    if (!liveKdbMode) return;
    const ready = Boolean(liveContext && !liveContext.offline && liveActive && !livePending && !liveFocusOpening);
    $("liveFocusFromFallback").hidden = Boolean(liveContext?.offline);
    $("liveFocusPanel").hidden = !ready;
    $("liveFocusNet").disabled = !ready;
    $("liveFocusSubmit").disabled = !ready || liveFocusBusy;
    $("liveFocusFromFallback").disabled = !ready;
  }
  function clearLiveFocus() {
    ++liveFocusSeq; liveFocusBusy = false;
    $("liveFocusForm").setAttribute("aria-busy", "false");
    $("liveFocusNet").value = "";
    $("liveFocusResult").replaceChildren(); $("liveFocusResult").hidden = true;
    $("liveFocusStatus").textContent = ""; $("liveFocusStatus").classList.remove("warn");
  }
  function liveFocusMessage(message, error = false) {
    $("liveFocusStatus").textContent = message; $("liveFocusStatus").classList.toggle("warn", error);
  }
  const liveFocusDirection = { input: "输入", output: "输出", inout: "双向", npiNlInput: "输入", npiNlOutput: "输出", npiNlInout: "双向" };
  const liveFocusReasons = {
    outside_scope: "端点不在当前层和直属子模块", unsupported_endpoint: "不支持该端点类型",
    wrong_direction: "端点方向与驱动/负载角色不一致", range_mismatch: "端点位宽或声明范围不一致",
    unverified_net: "无法核实端点属于此完整网络", duplicate: "重复端点",
    endpoint_limit: "端点超过本次处理上限", conflicting_roles: "同一端点同时报告为驱动和负载"
  };
  function liveFocusRange(x) {
    const range = x?.range;
    return Number.isInteger(x?.width) && x.width > 0
      ? (Array.isArray(range) && range.length === 2 && range.every(Number.isInteger) ? "[" + range.join(":") + "] · " : "") + x.width + " 位"
      : "位宽未核实";
  }
  function paintLiveFocusResult(data) {
    const host = $("liveFocusResult"); host.replaceChildren();
    const name = txtHtml("h3", data.net.path); name.title = data.net.path;
    host.append(name, txtHtml("p", liveFocusRange(data.net) + " · 只读端点报告"));
    const omissions = Array.isArray(data.omissions) ? data.omissions : [];
    const omitted = omissions.some(x => !x || !Number.isInteger(x.count) || x.count > 0);
    for (const [ids, role, title] of [["drivers", "driver", "驱动端"], ["loads", "load", "负载端"]]) {
      const rows = data[ids], observed = data.observed?.[role], hasCount = Number.isInteger(observed) && observed >= rows.length;
      const section = txtHtml("section", "");
      section.append(txtHtml("h4", title + " · 已核实 " + rows.length + (hasCount ? " / NPI 观察 " + observed : "")));
      if (!rows.length) {
        section.append(txtHtml("p", hasCount && observed === 0 && !omitted ? "本次查询未观察到" + title + "。" : "本次没有可核实的" + title + "。"));
      } else {
        const list = txtHtml("ul", "");
        for (const row of rows) {
          const item = txtHtml("li", ""), path = txtHtml("code", row.path || "端点路径未提供");
          const info = [row.owner ? "所属：" + row.owner : "", row.pin ? "引脚：" + row.pin : "", row.direction ? (Object.hasOwn(liveFocusDirection, row.direction) ? liveFocusDirection[row.direction] : row.direction) : "", liveFocusRange(row)].filter(Boolean).join(" · ");
          item.append(path, txtHtml("small", info)); list.append(item);
        }
        section.append(list);
      }
      host.append(section);
    }
    if (omitted) {
      const list = txtHtml("ul", "");
      for (const item of omissions) if (item && item.count !== 0) list.append(txtHtml("li", (Object.hasOwn(liveFocusReasons, item.reason) ? liveFocusReasons[item.reason] : String(item.reason ?? "未说明原因")) + "：" + String(item.count ?? "未核实")));
      const details = txtHtml("details", ""); details.open = true;
      details.append(txtHtml("summary", "未核实 / 省略的端点"), list);
      host.append(details, txtHtml("p", "省略不表示电路断开；只列出本次已核实的端点。"));
    }
    host.hidden = false;
  }
  $("liveFocusFromFallback").onclick = () => {
    if ($("liveFocusFromFallback").disabled) return;
    if (shell.classList.contains("hide-right")) togglePanel("right", true);
    $("liveFocusNet").focus(); $("liveFocusPanel").scrollIntoView({ block: "nearest" });
  };
  $("liveFocusForm").onsubmit = async event => {
    event.preventDefault();
    if (!liveKdbMode || $("liveFocusSubmit").disabled) return;
    const context = liveContext, scope = liveActive, entered = $("liveFocusNet").value.trim();
    const prefix = scope + ".", leaf = entered.startsWith(prefix) ? entered.slice(prefix.length) : entered;
    if (!/^[A-Za-z_$][A-Za-z0-9_$]*(?:\[-?\d{1,9}:-?\d{1,9}\])?$/.test(leaf)) {
      $("liveFocusResult").replaceChildren(); $("liveFocusResult").hidden = true;
      liveFocusMessage("请输入当前层声明的完整网络名。", true); return;
    }
    const net = prefix + leaf;
    if (net.length > 1024) { liveFocusMessage("网络路径太长。", true); return; }
    const generation = ++liveFocusSeq;
    const current = () => generation === liveFocusSeq && context === liveContext && scope === liveActive && !livePending && !liveFocusOpening;
    liveFocusBusy = true; updateLiveFocusControls(); $("liveFocusForm").setAttribute("aria-busy", "true");
    $("liveFocusResult").replaceChildren(); $("liveFocusResult").hidden = true;
    liveFocusMessage("正在从 KDB 读取此网络的端点…");
    try {
      const data = await api("verdi-live/focus", { session: context.session, revision: context.revision, scope, net });
      if (!current()) return;
      if (data.session !== context.session || data.revision !== context.revision || data.root !== context.root || data.scope !== scope || data.net?.path !== net || data.read_only !== true || !Array.isArray(data.drivers) || !Array.isArray(data.loads))
        throw Error("结果不属于当前只读作用域。请重新查询。");
      paintLiveFocusResult(data); liveFocusMessage("查询完成。");
    } catch (err) { if (current()) liveFocusMessage(err.message, true); }
    finally { if (current()) { liveFocusBusy = false; updateLiveFocusControls(); $("liveFocusForm").setAttribute("aria-busy", "false"); } }
  };

  const liveDialog = $("liveKdbDialog");
  let livePickerSeq = 0, pickerOpenSeq = 0, pickerBusy = false, pickerCanSubmit = false;
  function syncPickerButtons() {
    $("openOfflineKdb").disabled = pickerBusy;
    $("submitLiveKdb").disabled = pickerBusy || !pickerCanSubmit;
  }
  liveDialog.addEventListener("close", () => {
    // A close event from the previous presentation can queue behind a reopen.
    if (liveDialog.open) return;
    ++livePickerSeq; ++pickerOpenSeq; pickerBusy = false; liveFocusOpening = false;
    syncPickerButtons(); updateLiveFocusControls(); syncOfflineArrange();
  });
  // Replacement opens supersede navigation, not the currently displayed project.
  // Stop the pending indicator now: an invalid/canceled replacement must allow
  // that very same child to be requested again. No geometry/cache reset here.
  function startPickerOpen() {
    const stamp = ++pickerOpenSeq, picker = livePickerSeq;
    if (livePending) {
      ++liveSeq; livePending = ""; drawLiveTree(); syncOfflineArrange(); pictureWires.sync();
      if (liveActive) status(liveLabel() + " · " + liveActive);
    }
    pickerBusy = true; liveFocusOpening = true; clearLiveFocus(); updateLiveFocusControls();
    syncPickerButtons(); liveError();
    return () => stamp === pickerOpenSeq && picker === livePickerSeq && liveDialog.open;
  }
  function finishPickerOpen() {
    pickerBusy = false; liveFocusOpening = false; syncPickerButtons(); updateLiveFocusControls(); syncOfflineArrange();
  }
  function liveError(message = "") { $("liveKdbError").textContent = message; $("liveKdbError").hidden = !message; }

  function drawLiveTree(focusPath, focusKind) {
    const host = $("hierarchy"), scroll = host.scrollTop; if (!liveContext) return;
    const hq = ($("hierarchyFilter")?.value || "").trim().toLowerCase();
    const list = document.createElement("ul"); list.className = "hierarchy-list";
    let restore = null, remaining = 1200;
    function build(entry, at) {
      if (--remaining < 0) return;
      const children = liveKnown.get(entry.scope), expanded = liveExpanded.has(entry.scope);
      const matches = !hq || entry.name.toLowerCase().includes(hq) || (entry.definition || "").toLowerCase().includes(hq);
      if (!matches && !expanded) return;
      const node = document.createElement("li"); node.dataset.liveScope = entry.scope;
      const row = document.createElement("div"); row.className = "hierarchy-row";
      if (!children || children.length) {
        const toggle = btn("", () => {
          if (!children) { loadLiveScope(entry.scope, true, "toggle"); return; }
          if (expanded) liveExpanded.delete(entry.scope); else liveExpanded.add(entry.scope);
          drawLiveTree(entry.scope, "toggle");
        });
        toggle.className = "hierarchy-disclosure"; toggle.append(icon("chevron"));
        toggle.setAttribute("aria-expanded", String(expanded));
        toggle.setAttribute("aria-label", (expanded ? "折叠 " : "展开 ") + entry.name);
        if (focusPath === entry.scope && focusKind === "toggle") restore = toggle;
        row.append(toggle);
      } else { const spacer = document.createElement("span"); spacer.className = "hierarchy-placeholder"; row.append(spacer); }
      const label = btn(entry.name, () => loadLiveScope(entry.scope, true, "label"));
      label.className = "hierarchy-label"; label.prepend(icon("cube"));
      label.title = entry.scope + (entry.definition ? " : " + entry.definition : "");
      if (liveActive === entry.scope) label.setAttribute("aria-current", "location");
      if (livePending === entry.scope) label.setAttribute("aria-busy", "true");
      if (entry.definition && entry.name !== entry.definition) { const tag = txtHtml("small", entry.definition); tag.className = "hierarchy-def"; label.append(tag); }
      row.addEventListener("keydown", e => {
        const button = e.target.closest("button"); if (!button || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (!e.repeat) button.click(); return; }
        const find = (scope, part = ".hierarchy-label") => [...host.querySelectorAll("[data-live-scope]")].find(n => n.dataset.liveScope === scope)?.firstElementChild.querySelector(part);
        if (e.key === "ArrowRight") { e.preventDefault(); if (!expanded) row.querySelector(".hierarchy-disclosure")?.click(); else if (children?.[0]) find(children[0].scope)?.focus(); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); if (expanded && children?.length) row.querySelector(".hierarchy-disclosure")?.click(); else find(liveParent.get(entry.scope))?.focus(); }
        else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); const labels = [...host.querySelectorAll(".hierarchy-label")], i = labels.indexOf(label); labels[i + (e.key === "ArrowUp" ? -1 : 1)]?.focus(); }
      });
      if (focusPath === entry.scope && (focusKind === "label" || !restore)) restore = label;
      row.append(label); node.append(row); at.append(node);
      if (expanded && children?.length) {
        const more = document.createElement("ul"); more.className = "hierarchy-list"; node.append(more);
        for (const child of children) build(child, more);
      }
    }
    build(liveContext.head, list);
    if (remaining < 0) list.append(txtHtml("li", "树显示已达上限；请折叠其他分支。"));
    host.replaceChildren(list); host.scrollTop = scroll;
    restore?.focus({ preventScroll: true });
  }

  let snapshotDownloading = false;
  $("downloadKdbSnapshot").onclick = async () => {
    const context = liveContext, scope = liveActive, button = $("downloadKdbSnapshot");
    if (!context || context.offline || !scope || livePending || snapshotDownloading) return;
    if (!(await uiConfirm(`导出当前实例及子层为离线 JSON ZIP？最多 128 个实例，约 3 分钟上限。\n${scope}`, { title: "导出离线 KDB 快照", okText: "开始导出" }))) return;
    snapshotDownloading = true; button.disabled = true; status("正在从 Verdi 导出离线快照…");
    try {
      const r = await fetch(windowApiPath("/api/verdi-live/export"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session: context.session, revision: context.revision, scope }) });
      if (!r.ok) { const error = (await r.json().catch(() => ({}))).error; throw Error(error || "快照导出失败"); }
      const url = URL.createObjectURL(await r.blob()), link = document.createElement("a");
      link.href = url; link.download = "canvas-kdb-snapshot.zip"; document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 15000);
      status("离线快照已下载。", false, { tone: "success" });
    } catch (err) { status(err.message, true); }
    finally { snapshotDownloading = false; button.disabled = false; }
  };
  const liveLabel = () => (liveContext?.offline ? "离线 KDB 快照" : "Verdi KDB 实时");
  function showLiveScope(payload, expand = true, kind = null, mark = null) {
    if (!payload?.view || !Array.isArray(payload.entries)) throw Error("没有收到实时 KDB 作用域。");
    if (payload.entries.some(e => typeof e.scope !== "string" || typeof e.name !== "string")) throw Error("实时 KDB 层级格式不正确。");
    if(liveKdbMode){ state.figureTool = ""; canvas.dataset.figureTool = ""; $("figureTool").value = ""; }
    liveActive = payload.scope; livePending = ""; clearLiveFocus(); updateLiveFocusControls();
    $("downloadKdbSnapshot").hidden = payload.offline === true;
    liveKnown.set(payload.scope, payload.entries);
    for (const e of payload.entries) liveParent.set(e.scope, payload.scope);
    if (expand) liveExpanded.add(payload.scope);
    for (let parent = liveParent.get(payload.scope), left = 128; parent && left--; parent = liveParent.get(parent)) liveExpanded.add(parent);
    state.mod = payload.scope; state.topName = payload.root; state.rev = payload.revision;
    $("title").textContent = payload.view.module; $("title").title = payload.scope;
    $("scopePath").textContent = payload.scope; $("scopePath").title = payload.scope;
    renderBreadcrumbs();
    state.selected = ""; state.selectedPort = ""; state.selectedFigure = ""; state.selectedRoute = null; state.focus = ""; state.filter = "";
    state.draft = null; state.draftFigure = null; state.drag = null; state.signalVisibilitySelection = null; arrangedKeys.clear(); hideWireTooltip(); $("netQuery").value = "";
    state.s = { ...payload.view, verdi_snapshot: true, wire_signals:kdbWireSignals(payload.view) };
    state.s.wire_routes = { ...state.s.wire_routes, ...state.s.wire_tracks };
    const report = payload.report ?? {};
    restoreLiveGeometry(report);
    renderLiveFallback(report, state.s, payload.entries);
    let camera = report.hierarchy_only !== true && offlineCameras.get(liveContext)?.get(payload.scope);
    if (mark && report.hierarchy_only !== true && canvas.clientWidth && canvas.clientHeight) {
      const w = canvas.clientWidth/mark.scale, h = canvas.clientHeight/mark.scale;
      camera = {box:[mark.x-w/2, mark.y-h/2, w, h], fitted:false};
    }
    paintScopeData(true, report, camera);
    if (report.hierarchy_only === true) $("empty").hidden = true;
    drawLiveTree(kind ? payload.scope : null, kind);
    status(liveLabel() + (report.hierarchy_only === true ? " · 当前层仅显示层级" : " · 当前层只读") + (payload.snapshot_omissions ? " · " + payload.snapshot_omissions + " 个实例未导出" : ""));
  }
  async function loadLiveScope(scope, expand = true, kind = null, mark = null) {
    const context = liveContext;
    if (!context || livePending === scope) return;
    if (scope === liveActive) {
      ++liveSeq; livePending = ""; updateLiveFocusControls(); syncOfflineArrange();
      if (expand) liveExpanded.add(scope);
      drawLiveTree(scope, kind); status(liveLabel() + " · 当前层只读"); return;
    }
    cancelOfflineDrag();
    rememberOfflineCamera(liveActive);
    const generation = ++liveSeq; livePending = scope; clearLiveFocus(); updateLiveFocusControls(); syncOfflineArrange();
    status(liveContext.offline ? "正在从离线快照读取实例…" : "正在从 KDB 读取所选实例…");
    drawLiveTree(kind ? scope : null, kind);
    try {
      const data = await api("verdi-live/scope", { session: context.session, revision: context.revision, scope });
      if (generation !== liveSeq || context !== liveContext) return;
      if (data.session !== context.session || data.revision !== context.revision || data.root !== context.root || data.scope !== scope)
        throw Error("KDB 会话已变化，请重新打开 KDB。");
      if (mark && (data.report?.hierarchy_only || !canvas.clientWidth || !canvas.clientHeight))
        throw Error("目标实例当前没有可恢复的电路图。");
      showLiveScope(data, expand, kind, mark);
    } catch (err) {
      if (generation !== liveSeq) return;
      livePending = ""; updateLiveFocusControls(); syncOfflineArrange(); drawLiveTree(kind ? scope : null, kind); status(err.message, true);
    }
  }
  let openingOffline = false;
  async function showLiveKdbPicker() {
    const picker = ++livePickerSeq, button = $("submitLiveKdb");
    pickerCanSubmit = pickerBusy = false; syncPickerButtons(); liveError();
    $("liveKdbAvailability").textContent = "正在检查本地 Verdi 服务…";
    if (!liveDialog.open) liveDialog.showModal();
    try {
      const st = await api("verdi-live/status");
      if (picker !== livePickerSeq || !liveDialog.open) return;
      openingOffline = st.offline === true;
      $("liveKdbHeading").textContent = openingOffline ? "打开离线 KDB 快照" : "打开 Verdi KDB 实时视图";
      for (const key of ["liveKdbDir", "liveKdbRoot"]) { $(key).parentElement.hidden = openingOffline; $(key).required = !openingOffline; }
      button.textContent = openingOffline ? "打开快照" : "打开";
      if (openingOffline) {
        document.title = "Digital Canvas 0.5.2 · 离线 KDB 快照";
        document.querySelector(".live-only-brand small")?.replaceChildren("KDB SNAPSHOT · 0.5.2");
        if (!liveContext) $("title").textContent = "离线 KDB 快照";
        if (!pickerBusy) $("liveKdbAvailability").textContent = "从本地选定的 ZIP 读取层级；不使用 Verdi 或远程连接。";
        pickerCanSubmit = true; syncPickerButtons(); return;
      }
      if (!pickerBusy) $("liveKdbAvailability").textContent = st.available ? "已连接本地实时服务，也可以打开本地快照。" : "本机无需 Verdi 即可打开本地快照。";
      pickerCanSubmit = Boolean(st.available); syncPickerButtons();
    } catch (err) { if (picker === livePickerSeq && liveDialog.open && !pickerBusy) { $("liveKdbAvailability").textContent = "无法连接实时 KDB 服务。"; liveError(err.message); } }
  }
  function adoptLive(data) {
    if (!data?.session || typeof data.root !== "string" || data.scope !== data.root || !data.view || !Array.isArray(data.entries) ||
        data.entries.some(e => !e || typeof e.scope !== "string" || typeof e.name !== "string"))
      throw Error("KDB 服务没有返回有效的根实例。");
    cancelOfflineDrag();
    ++liveSeq; livePending = "";
    state.offlineArrange = false; state.canvasClipboard=null;
    liveKnown.clear(); liveParent.clear(); liveExpanded.clear(); hiddenSignalsByModule.clear(); wireMarksByModule.clear();
    liveContext = { session: data.session, revision: data.revision, root: data.root, offline: data.offline === true, head: { scope: data.root, name: data.root, definition: data.view.module } };
    if (liveContext.offline && /^[0-9a-f]{64}$/.test(data.snapshot_fingerprint ?? "") && Array.isArray(data.snapshot_scopes)) {
      liveContext.fingerprint=data.snapshot_fingerprint;
      liveContext.drawingScopes=new Set(data.snapshot_scopes);
    }
    showLiveScope(data);
    $("changeLiveKdb").title = data.offline ? "打开实时 KDB 或更换离线快照" : "打开 KDB 或离线快照";
    $("changeLiveKdb").textContent = "打开 KDB / 快照…";
    $("liveTreeHelp").textContent = data.offline ? "选择实例，按 Enter／空格打开。每一层都只从本地 ZIP 读取。" : "选择实例，按 Enter／空格打开。方向键浏览；首次展开时读取直属层级。";
    document.title = data.offline ? "Digital Canvas 0.5.2 · 离线 KDB 快照" : "Digital Canvas 0.5.2 · Verdi KDB 实时";
    document.querySelector(".live-only-brand small")?.replaceChildren(data.offline ? "KDB SNAPSHOT · 0.5.2" : "KDB LIVE · 0.5.2");
    liveDialog.close();
    $("hierarchy").querySelector(".hierarchy-label")?.focus();
  }
  $("openOfflineKdb").onclick = async () => {
    const file = $("offlineKdbFile").files[0];
    if (pickerBusy) return;
    if (!file) { liveError("请先选择 .zip 快照文件。"); return; }
    if (file.size <= 0 || file.size > 128 * 1024 * 1024) { liveError("快照文件为空或超过 128 MiB。"); return; }
    const current = startPickerOpen();
    $("liveKdbAvailability").textContent = "正在验证本地快照…";
    try {
      const r = await fetch(windowApiPath("/api/verdi-live/offline-upload"), { method: "POST", headers: { "Content-Type": "application/zip" }, body: file });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || "无法打开本地快照");
      if (!current()) return;
      adoptLive(data); $("offlineKdbFile").value = "";
    } catch (err) { if (current()) { liveError(err.message); $("liveKdbAvailability").textContent = "打开失败，可重新选择文件。"; } }
    finally { if (current()) finishPickerOpen(); }
  };
  $("changeLiveKdb").onclick = showLiveKdbPicker;
  $("cancelLiveKdb").onclick = () => liveDialog.close();
  $("liveKdbForm").onsubmit = async e => {
    e.preventDefault();
    const button = $("submitLiveKdb"), dbdir = $("liveKdbDir").value.trim(), root = $("liveKdbRoot").value.trim();
    if (button.disabled || (!openingOffline && (!dbdir || !root))) return;
    const current = startPickerOpen();
    $("liveKdbAvailability").textContent = "正在打开只读 KDB…";
    try {
      const data = await api("verdi-live/open", { dbdir, root });
      if (!current()) return;
      adoptLive(data);
    } catch (err) { if (current()) { liveError(err.message); $("liveKdbAvailability").textContent = "打开失败，可以重试。"; } }
    finally { if (current()) finishPickerOpen(); }
  };

  return {
    liveKnown, liveParent, get liveContext() { return liveContext; },
    get liveActive() { return liveActive; }, get livePending() { return livePending; },
    get pickerBusy() { return pickerBusy; }, drawLiveTree, loadLiveScope, showLiveKdbPicker,
  };
}
