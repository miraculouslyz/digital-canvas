import { projectFrameURL, mountProjectSlots, isNestedProject } from "/ui/project-window.js";
// The editable workbench and the read-only live workbench keep independent JS heaps.
// Mount the live panel once. Hiding a panel does not recreate its document or resize it.
export function mountWorkspaceTabs(startEditor, handleShellShortcut){
 const by=id=>document.getElementById(id), bar=by("workspaceTabs");
 const editor=by("editorWorkspace"), live=by("verdiWorkspace");
 const tabs={editor:by("editorWorkspaceTab"),verdi:by("verdiWorkspaceTab")};
 let active="", frame, homeParked=false;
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
     history[isNestedProject?"replaceState":"pushState"](null,"",u);
   }
   if(isLive && !frame){
     frame=document.createElement("iframe");frame.title="Verdi KDB 只读工作区";
     frame.src=projectFrameURL();live.hidden=false;live.append(frame);
   }
   if(!isLive)startEditor();
   document.title=isLive?"Digital Canvas 0.5.3 · Verdi 浏览（只读）":(document.documentElement.dataset.projectName||"编辑工程")+" · Digital Canvas";
 }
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
 window.addEventListener("popstate",()=>{if(!homeParked)activate(fromURL());});
 // Preserve native Tab/Enter and shell navigation, but never dispatch parked-editor shortcuts.
 document.addEventListener("keydown",e=>{
   if(e.target.closest?.("#projectSlots")){
     if(e.target.matches("[role=tab]")&&["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
     e.stopImmediatePropagation();return;
   }
   if(homeParked) { e.stopImmediatePropagation();return; }
   if (!document.querySelector("dialog[open]") && (bar.contains(e.target) || active==="verdi") && handleShellShortcut?.(e)) {
     e.preventDefault(); e.stopImmediatePropagation(); return;
   }
   if(active==="verdi"&&!bar.contains(e.target)){
     if(e.ctrlKey||e.metaKey||["Delete","Backspace"].includes(e.key))e.preventDefault();
     e.stopImmediatePropagation();
   }
 },true);
 activate(fromURL());
 mountProjectSlots(parked=>{
   if(parked===homeParked)return;
   homeParked=parked;
   bar.inert=parked;
   if(parked){
     document.body.dataset.workspace="verdi";
     editor.inert=true;live.inert=true;
   } else {
     active=""; activate(fromURL());
   }
 });
}
