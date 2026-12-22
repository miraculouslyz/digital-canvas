import { projectFrameURL } from "/ui/project-window.js";
// The editable workbench and the read-only live workbench keep independent JS heaps.
// Mount the live panel once. Hiding a panel does not recreate its document or resize it.
export function mountWorkspaceTabs(startEditor, handleShellShortcut){
 const by=id=>document.getElementById(id), bar=by("workspaceTabs");
 const editor=by("editorWorkspace"), live=by("verdiWorkspace");
 const tabs={editor:by("editorWorkspaceTab"),verdi:by("verdiWorkspaceTab")};
 let active="", frame;
 const fromURL=()=>new URL(location.href).searchParams.get("verdi-live")==="1"?"verdi":"editor";
 function activate(next,push=false){
   if(next===active)return;
   active=next;const isLive=next==="verdi";
   // Move focus out before parking a pane; never send keys to an inactive workbench.
   if(document.activeElement!==document.body && !bar.contains(document.activeElement))
     tabs[next].focus({preventScroll:true});
   document.body.dataset.workspace=next;
   editor.inert=isLive; editor.setAttribute("aria-hidden",String(isLive));
   live.inert=!isLive; live.setAttribute("aria-hidden",String(!isLive));
   for(const [mode,button] of Object.entries(tabs)){
     button.setAttribute("aria-selected",String(mode===next));
     button.tabIndex=mode===next?0:-1;
   }
   if(push){const u=new URL(location.href);
     if(isLive)u.searchParams.set("verdi-live","1");else u.searchParams.delete("verdi-live");
     history.pushState(null,"",u);
   }
   if(isLive && !frame){
     frame=document.createElement("iframe");frame.title="Verdi KDB 只读工作区";
     frame.src=projectFrameURL();live.hidden=false;live.append(frame);
   }
   if(!isLive)startEditor();
   document.title=isLive?"Digital Canvas 0.4.8 · Verdi 浏览（只读）":(document.documentElement.dataset.projectName||"编辑工程")+" · Digital Canvas";
 }
 // Prefer a real resizable OS window on desktop. If the browser declines
 // window.open, let the native target=_blank form open its normal tab instead.
 const form=by("newProjectWindow")?.form;
 if(form)form.addEventListener("submit",event=>{
   let popup;
   try{
     popup=window.open("about:blank","_blank","popup=yes,width=1280,height=820,resizable=yes,scrollbars=yes");
     if(!popup)return;
     popup.opener=null;
     const post=popup.document.createElement("form");
     post.method="post";post.action=form.action;
     popup.document.body.append(post);post.submit();
     event.preventDefault();
   }catch{if(popup)popup.close();} // native form handles fallback
 });
 bar.hidden=false;
 for(const [mode,button] of Object.entries(tabs))button.onclick=()=>activate(mode,true);
 // Only tab/navigation keys belong to the tabs. Don't forward editing shortcuts.
 bar.addEventListener("keydown",e=>{
   if(!bar.contains(e.target))return;
   e.stopPropagation();
   if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){
     e.preventDefault();
     const next=e.key==="Home"?"editor":e.key==="End"?"verdi":active==="editor"?"verdi":"editor";
     activate(next,true);tabs[next].focus();
   }
 });
 window.addEventListener("popstate",()=>activate(fromURL()));
 // Preserve native Tab/Enter and shell navigation, but never dispatch parked-editor shortcuts.
 document.addEventListener("keydown",e=>{
   if (!document.querySelector("dialog[open]") && (bar.contains(e.target) || active==="verdi") && handleShellShortcut?.(e)) {
     e.preventDefault(); e.stopImmediatePropagation(); return;
   }
   if(active==="verdi"&&!bar.contains(e.target)){
     if(e.ctrlKey||e.metaKey||["Delete","Backspace"].includes(e.key))e.preventDefault();
     e.stopImmediatePropagation();
   }
 },true);
 activate(fromURL());
}
