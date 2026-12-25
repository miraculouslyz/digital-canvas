// Only app-issued window handles select an independent editor. Malformed handles
// must fail closed, never read or mutate the default --project.
const params = new URLSearchParams(location.search);
const ids = params.getAll("project-window");
const key = ids.length === 0 ? null : ids.length === 1 && /^[0-9a-f]{32}$/.test(ids[0]) ? ids[0] : "invalid";
export const projectFrameURL = () => "/workspace/verdi" + (key === null ? "" : "?project-window=" + key);
export function windowApiPath(path) {
  if (key === "invalid") throw Error("无效的工程窗口地址，请从「新工程窗口」重新打开。");
  return key === null ? path : "/w/" + key + path;
}

// Keep each open project document mounted. Switching only parks the old canvas;
// the project server's saved document and undo history are never shared.
const SLOT = /^[0-9a-f]{32}$/;
export const isNestedProject = location.pathname === "/workspace/project";
export function mountProjectSlots(parkHome) {
  if (isNestedProject) return false;
  const nav = document.getElementById("projectSlots");
  const strip = document.getElementById("projectSlotTabs");
  const panels = document.getElementById("projectSlotPanels");
  const home = document.getElementById("originalProjectTab");
  const form = document.getElementById("newProjectWindow").form;
  const add = document.getElementById("newProjectWindow");
  const back = document.getElementById("reopenProjectTab");
  const info = document.getElementById("projectSlotStatus");
  const workspaceMeta = document.querySelector("#workspaceTabs .win-meta");
  const slots = new Map();
  const cacheKey = "dc-editor-project-tabs:" + (key ?? "main");
  const maxOpen = 8;
  let active = "", recent = null, pending = false;
  const safe = n => typeof n === "string" && n.trim() ? n.trim().slice(0, 100) : "空白工程";
  function syncSlotStrip() {
    const multi = slots.size > 0 || !back.hidden || Boolean(info.textContent.trim());
    nav.hidden = !multi;
    document.body.classList.toggle("has-project-slots", multi);
    if (multi) {
      if (form.parentElement !== nav) nav.insertBefore(form, back);
    } else if (workspaceMeta && form.parentElement !== workspaceMeta) {
      workspaceMeta.prepend(form);
    }
  }
  const persist = () => {
    try {
      sessionStorage.setItem(cacheKey, JSON.stringify({active, recent,
        rows: [...slots.values()].map(r => [r.id, r.label])}));
    } catch {}
  };
  function activate(id, focus=false) {
    if (id && !slots.has(id)) id="";
    active=id;
    const child=!!id;
    document.body.dataset.projectSlot=child?"child":"home";
    parkHome(child);
    home.setAttribute("aria-selected",String(!child)); home.tabIndex=child?-1:0;
    for (const r of slots.values()) {
      const shown=r.id===id;
      r.frame.inert=!shown;
      r.frame.setAttribute("aria-hidden",String(!shown));
      r.frame.tabIndex=shown?0:-1;
      r.tab.setAttribute("aria-selected",String(shown)); r.tab.tabIndex=shown?0:-1;
    }
    if(focus)(slots.get(id)?.tab??home).focus({preventScroll:true});
    if(child)document.title=slots.get(id).label + " · Digital Canvas";
    persist();
  }
  function build(id, label) {
    if (!SLOT.test(id) || slots.has(id)) return;
    const item=document.createElement("span"); item.className="project-slot-item";
    const tab=document.createElement("button"); tab.type="button"; tab.id="project-tab-"+id;
    tab.setAttribute("role","tab"); tab.setAttribute("aria-controls","project-pane-"+id);
    const close=document.createElement("button"); close.type="button"; close.className="project-slot-close";
    close.textContent="×"; close.title="关闭标签，不删除工程文件";
    const frame=document.createElement("iframe");
    frame.className="project-slot-frame"; frame.id="project-pane-"+id;
    frame.setAttribute("role","tabpanel"); frame.setAttribute("aria-labelledby",tab.id);
    frame.src="/workspace/project?project-window="+id;
    const r={id,label:safe(label),item,tab,frame};
    const name=value=>{
      const next=safe(value); if(r.label===next && tab.textContent) return;
      r.label=next; tab.textContent=next; tab.title=next;
      close.setAttribute("aria-label","关闭 "+next);
      frame.title=next;
      if(active===id) document.title=next+" · Digital Canvas";
      persist();
    };
    tab.onclick=()=>activate(id,true);
    close.onclick=()=>{
      try{if(frame.contentWindow?.digitalCanvasExitState?.().projectDirty&&!window.confirm("这个工程还未写回原文件。确定关闭标签？建议取消并先保存。"))return;}catch{}
      const order=[...slots.keys()], ix=order.indexOf(id);
      recent=[id,r.label];
      slots.delete(id); r.observe?.disconnect(); item.remove();frame.remove();back.hidden=false;
      if(active===id) activate(order[ix+1]??order[ix-1]??"",true);
      else { (slots.get(active)?.tab??home).focus({preventScroll:true}); persist(); }
      add.disabled=pending||slots.size>=maxOpen;
      syncSlotStrip();
    };
    frame.addEventListener("load",()=>{
      r.observe?.disconnect();
      const doc=frame.contentDocument?.documentElement;
      if(!doc)return;
      const update=()=>name(doc.dataset.projectName||label);
      r.observe=new MutationObserver(update);
      r.observe.observe(doc,{attributes:true,attributeFilter:["data-project-name"]});update();
    });
    name(r.label);
    slots.set(id,r); item.append(tab,close); strip.append(item); panels.append(frame);
    syncSlotStrip();
  }
  home.onclick=()=>activate("",true);
  const updateHome=()=>{home.textContent=safe(document.documentElement.dataset.projectName||"当前工程");};
  new MutationObserver(updateHome).observe(document.documentElement,{attributes:true,attributeFilter:["data-project-name"]});
  updateHome();
  strip.addEventListener("keydown",e=>{
    if(e.target.getAttribute("role")!=="tab"||!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    const order=["",...slots.keys()], i=order.indexOf(active), n=order.length;
    activate(order[e.key==="Home"?0:e.key==="End"?n-1:(i+(e.key==="ArrowLeft"?n-1:1))%n],true);
  });
  form.addEventListener("submit",async e=>{
    e.preventDefault();
    if(pending || slots.size>=maxOpen)return;
    pending=true; add.disabled=true; info.textContent="";
    try {
      const resp=await fetch(form.action,{method:"POST",headers:{"Accept":"application/json"},redirect:"error"});
      if(!resp.ok)throw Error("新工程创建失败");
      const result=await resp.json();
      if(!SLOT.test(result.project_window))throw Error("服务器返回了无效的工程地址");
      build(result.project_window,"空白工程");activate(result.project_window,true);
    } catch(err) {info.textContent=err.message||"新工程创建失败"; info.title=info.textContent; syncSlotStrip();}
    finally {pending=false;add.disabled=slots.size>=maxOpen;}
  });
  back.onclick=()=>{
    if(!recent||slots.size>=maxOpen)return;
    const [id,label]=recent;recent=null;back.hidden=true;
    build(id,label);activate(id,true);add.disabled=slots.size>=maxOpen;
    syncSlotStrip();
  };
  let stored=null;
  try {stored=JSON.parse(sessionStorage.getItem(cacheKey)||"null");} catch {}
  if(Array.isArray(stored?.rows))for(const row of stored.rows.slice(0,maxOpen)) {
    if(Array.isArray(row) && typeof row[0]==="string" && SLOT.test(row[0]))build(row[0],row[1]);
  }
  if(Array.isArray(stored?.recent)&&typeof stored.recent[0]==="string"&&SLOT.test(stored.recent[0])){
    recent=stored.recent;back.hidden=false;
  }
  add.disabled=slots.size>=maxOpen;
  syncSlotStrip();
  activate(typeof stored?.active==="string"?stored.active:"");
  return true;
}
