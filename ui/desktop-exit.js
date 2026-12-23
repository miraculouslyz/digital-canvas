// Only the optional desktop session owns a Python server's lifetime.
function workbenches(root) {
  const rows = [];
  function walk(win) {
    try {
      if (win.location.origin !== location.origin) return;
      if (win.digitalCanvasExitState) rows.push(win.digitalCanvasExitState());
      for (let i = 0; i < win.frames.length; i++) walk(win.frames[i]);
    } catch {
      // Do not inspect other origins. Frames owned by the app supply their own state.
    }
  }
  walk(root);
  return rows;
}

export async function mountDesktopExit() {
  if (window !== window.top) return;
  const id = () => crypto.randomUUID().replaceAll("-", "");
  let client = id(), closing = false, leaving = false, registered = false, working = false;
  const info = await fetch("/api/desktop-session").then(r=>r.ok ? r.json() : null).catch(()=>null);
  if(info?.enabled!==true){
    window.addEventListener("beforeunload",event=>{
      if(workbenches(window).some(r=>r.projectDirty)){event.preventDefault();event.returnValue=true;}
    });
    return;
  }
  async function post(endpoint, body={}, options={}) {
    const r=await fetch("/api/desktop-"+endpoint, {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({client,...body}), ...options
    });
    const result=await r.json();
    if (!r.ok || !result.ok) throw Error(result.error ?? "无法连接桌面会话。");
    return result;
  }
  const arrive=()=>post("arrive").then(()=>{registered=true;}).catch(()=>{});
  const dialog=document.getElementById("desktopExitDialog"), button=document.getElementById("desktopExitButton");
  const save=document.getElementById("desktopExitSave"), discard=document.getElementById("desktopExitDiscard");
  const cancel=document.getElementById("desktopExitCancel"), error=document.getElementById("desktopExitError");
  const message=document.getElementById("desktopExitMessage");
  function offer() {
    const rows=workbenches(window), dirty=rows.filter(r=>r.dirty||r.projectDirty).length;
    const busy=rows.some(r=>r.busy), incomplete=rows.some(r=>r.incomplete);
    error.textContent="";
    message.textContent=busy ? "有操作正在执行，请稍后再退出。" : incomplete ?
      "还有未完成的连线、拖动或对话框。返回完成它，或退出并丢弃未提交的预览。" :
      dirty ? "有尚未写回原文件的 Canvas 工程或未保存的离线 Verdi 图稿。保存后再退出。" :
      "已提交的工程修改已自动保存。退出会关闭本次启动的本地服务。";
    save.hidden=!dirty; save.disabled=busy||incomplete;
    discard.disabled=busy;
    discard.textContent=dirty||incomplete ? "不保存并退出" : "退出";
    dialog.showModal();
  }
  function warn(event) {
    if (!closing && workbenches(window).some(r=>r.dirty||r.projectDirty||r.incomplete||r.busy)) {
      event.preventDefault(); event.returnValue=true;
    }
  }
  window.addEventListener("beforeunload",warn);
  window.addEventListener("pagehide",()=>{
    if(closing||leaving||!registered)return;
    leaving=true;
    const body=new Blob([JSON.stringify({client})],{type:"application/json"});
    if(!navigator.sendBeacon("/api/desktop-leave",body))
      post("leave",{}, {keepalive:true}).catch(()=>{});
  });
  window.addEventListener("pageshow",e=>{
    if(e.persisted&&!closing){client=id();leaving=false;registered=false;arrive();}
  });
  await arrive();
  if(!registered)return;
  button.hidden=false;
  button.onclick=offer;
  cancel.onclick=()=>{if(!working)dialog.close();};
  dialog.addEventListener("cancel",e=>{if(working)e.preventDefault();});
  async function finish(keep) {
    if(working)return;
    const rows=workbenches(window);
    if(rows.some(r=>r.busy)||keep&&rows.some(r=>r.incomplete)){
      error.textContent="操作尚未完成，请先取消退出。";return;
    }
    working=true;save.disabled=discard.disabled=cancel.disabled=true;
    try {
      if(keep)for(const row of rows)if(row.projectDirty)await row.saveOriginal();
      const drawings=keep?rows.filter(r=>r.dirty).map(r=>JSON.parse(r.drawing())):[];
      const result=await post("quit",{drawings});
      closing=true;
      dialog.close();
      const panel=document.createElement("main"), heading=document.createElement("h1"), text=document.createElement("p");
      panel.className="desktop-exit-result";heading.textContent="Digital Canvas 已退出";
      text.textContent=result.saved?.length ? "离线图稿已保存到："+result.saved.join("；") : "现在可以关闭这个页面。已自动保存的工程不受影响。";
      panel.append(heading,text);document.body.replaceChildren(panel);
    } catch(err) {
      error.textContent=err.message;
      save.disabled=discard.disabled=cancel.disabled=false;
    } finally { working=false; }
  }
  save.onclick=()=>finish(true);
  discard.onclick=()=>finish(false);
}
