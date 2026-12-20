// Browser-local keymap. A default "Primary" binding accepts Ctrl or Cmd.
export const shortcutDefs={
 pointer:["选择工具","V"], wire:["连线工具","W"], line:["画直线","L"], rectangle:["画矩形","R"],
 ellipse:["画椭圆","O"], text:["添加文本框","T"], fit:["适应画布","F"],
 remove:["删除所选对象","Delete"], rename:["重命名选中实例","F2"],
 copy:["复制所选对象","Primary+C"], paste:["粘贴对象","Primary+V"], undo:["撤销编辑","Primary+Z"], redo:["重做编辑","Primary+Y"],
 save:["保存 Canvas 工程","Primary+S"], commandPalette:["全局搜索与命令","Primary+K"], enter:["进入子模块","E"], parent:["返回上一级","Ctrl+E"],
 panLeft:["视野向左","ArrowLeft"], panRight:["视野向右","ArrowRight"],
 panUp:["视野向上","ArrowUp"], panDown:["视野向下","ArrowDown"],
 mark:["标记选中网络","9"], unmark:["取消网络标记","0"],
};
const keyOrder=["Ctrl","Alt","Shift","Meta"], storageKey="dc-editor-shortcuts-v1";
const validKey=/^(?:[A-Z0-9]|[.,;/?[\]{}\\\x27\x22=\x60~!@#$%^&*()_<>:\x7c-]|Arrow(?:Up|Down|Left|Right)|Delete|Backspace|Enter|Home|End|PageUp|PageDown|F(?:[1-9]|1[0-2]))$/;
const browserKeys=/^(?:(?:Ctrl|Meta)\+(?:L|N|O|P|R|T|W|0|=|-)|Alt\+F4|F[15]|F1[12]|Alt\+Arrow(?:Left|Right))$/;
const defaults=Object.fromEntries(Object.entries(shortcutDefs).map(([id,[,binding]])=>[id,binding]));
export function pressedShortcut(e){
 if(e.isComposing||e.keyCode===229||e.getModifierState?.("AltGraph"))return "";
 const key=e.key?.length===1?e.key.toUpperCase():e.key;
 if(!validKey.test(key||""))return "";
 return [...keyOrder.filter((mod,index)=>[e.ctrlKey,e.altKey,e.shiftKey,e.metaKey][index]),key].join("+");
}
function keysFor(binding){
 return !binding?[]:binding.startsWith("Primary+")?["Ctrl+"+binding.slice(8),"Meta+"+binding.slice(8)]:[binding];
}
function label(binding){return binding?binding.replace("Primary","Ctrl / ⌘").replace("Meta","⌘").replaceAll("+"," + ").replace("ArrowLeft","←").replace("ArrowRight","→").replace("ArrowUp","↑").replace("ArrowDown","↓"):"未设置";}
function validBinding(id,binding){
 if(binding===null||binding===defaults[id])return true;
 if(typeof binding!=="string")return false;
 const mods=binding.split("+"),key=mods.pop();
 return validKey.test(key)&&!browserKeys.test(binding)&&mods.join("+")===keyOrder.filter(k=>mods.includes(k)).join("+");
}
function conflict(map){
 const seen=new Map();
 for(const [id,binding] of Object.entries(map)){
   for(const key of keysFor(binding)){
     if(seen.has(key))return [seen.get(key),id];
     seen.set(key,id);
   }
 }
 return null;
}
function load(){
 try{
   const saved=JSON.parse(localStorage.getItem(storageKey)||"{}"), result={...defaults};
   for(const id of Object.keys(defaults))if(Object.hasOwn(saved,id)&&validBinding(id,saved[id]))result[id]=saved[id];
   return conflict(result)?{...defaults}:result;
 }catch{return {...defaults};}
}
function indexFor(map){return new Map(Object.entries(map).flatMap(([id,binding])=>keysFor(binding).map(key=>[key,id])));}
export function createShortcutPanel(doc=document){
 const by=id=>doc.getElementById(id), dialog=by("shortcutDialog"), list=by("shortcutList"), notice=by("shortcutNotice");
 let map=load(), lookup=indexFor(map), recording=null;
 const toolbar={undo:["undoCanvas","撤销上一步编辑"],redo:["redoCanvas","重做上一步编辑"],save:["save","保存 Canvas 工程副本"]};
 function syncToolbar(){
   for(const [id,[buttonId,name]] of Object.entries(toolbar)){
     const button=by(buttonId),keys=keysFor(map[id]);
     if(!button)continue;
     button.title=name+(keys.length?" ("+label(map[id])+")":"");
     if(keys.length)button.setAttribute("aria-keyshortcuts",keys.map(k=>k.replace("Ctrl+","Control+")).join(" "));
     else button.removeAttribute("aria-keyshortcuts");
   }
 }
 function render(){
   recording=null;
   list.textContent="";
   for(const [id,[name,base]] of Object.entries(shortcutDefs)){
     const row=doc.createElement("li");
     row.dataset.shortcutAction=id;
     const title=doc.createElement("span"), effective=doc.createElement("kbd"), fallback=doc.createElement("small");
     const record=doc.createElement("button"),clear=doc.createElement("button");
     title.textContent=name;
     effective.dataset.shortcutEffective="";effective.textContent=label(map[id]);
     fallback.textContent="默认 "+label(base);
     record.type=clear.type="button";record.textContent="修改";clear.textContent="清除";
     record.dataset.shortcutRecord="";clear.dataset.shortcutClear="";
     record.setAttribute("aria-label","修改："+name);clear.setAttribute("aria-label","清除："+name);
     clear.disabled=map[id]===null;
     record.onclick=()=>{
       if(recording?.id===id){stop();say("已取消录入。");return;}
       stop();recording={id,button:record};record.textContent="请按键";
       record.setAttribute("aria-pressed","true");record.focus();
       say("按下新快捷键。Esc 取消录入，Tab 移到其他控件。");
     };
     record.onblur=()=>{if(recording?.id===id){stop();say("");}};
     clear.onclick=()=>save({...map,[id]:null},"已清除："+name,id);
     row.append(title,effective,fallback,record,clear);list.append(row);
   }
   syncToolbar();
 }
 function say(text,error=false){notice.textContent=text;notice.classList.toggle("err",error);}
 function stop(){
   if(!recording)return;
   const button=recording.button;recording=null;
   button.textContent="修改";button.removeAttribute("aria-pressed");
 }
 function save(next,message,id){
   map=next;lookup=indexFor(map);
   let failed=false;
   try{
     localStorage.setItem(storageKey,JSON.stringify(Object.fromEntries(Object.entries(map).filter(([k,v])=>v!==defaults[k]))));
   }catch{failed=true;}
   stop();render();say(message+(failed?" 浏览器未允许保存，仅本次会话有效。":""),failed);
   if(id)list.querySelector('[data-shortcut-action="'+id+'"] [data-shortcut-record]')?.focus();
 }
 dialog.addEventListener("keydown",e=>{
   if(!recording||e.key==="Tab"||e.isComposing)return;
   e.preventDefault();e.stopPropagation();if(e.repeat)return;
   const id=recording.id;
   if(e.key==="Escape"){stop();say("已取消录入。");return;}
   if(["Control","Shift","Alt","Meta"].includes(e.key))return;
   const key=pressedShortcut(e);
   if(!key||!validBinding(id,key)){say("此按键不能分配，请换一个组合。",true);return;}
   const next={...map,[id]:key};
   const duplicate=conflict(next);
   if(duplicate){const other=duplicate.find(i=>i!==id);say(label(key)+" 已分配给「"+shortcutDefs[other][0]+"」。请换一个组合或先清除现有绑定。",true);return;}
   save(next,"已设置："+shortcutDefs[id][0],id);
 },true);
 dialog.addEventListener("close",stop);
 by("resetShortcuts").onclick=()=>{save({...defaults},"已恢复所有默认快捷键。");by("resetShortcuts").focus();};
 by("closeShortcuts").onclick=()=>dialog.close();
 // Editor and read-only Verdi views share policy. Updates apply to other open tabs.
 window.addEventListener("storage",e=>{if(e.key!==storageKey&&e.key!==null)return;map=load();lookup=indexFor(map);if(dialog.open){render();say("快捷键已在另一个窗口中更新。");}else syncToolbar();});
 syncToolbar();
 return {
   open(){if(!dialog.open){render();say("");dialog.showModal();}},
   actionFor(e){return lookup.get(pressedShortcut(e))??"";},
   labelFor(id){return label(map[id]);},
 };
}
