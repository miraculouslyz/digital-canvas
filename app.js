import { mountWorkspaceTabs } from "/workspace-tabs.js";
import { createShortcutPanel } from "/shortcuts.js";
const $=id=>document.getElementById(id);
const liveKdbMode=location.pathname==="/workspace/verdi";
const editorParked=()=>!liveKdbMode&&document.body.dataset.workspace==="verdi";
const canvas=$("canvas"), NS="http://www.w3.org/2000/svg";
// Only inline SVG is needed, including when the editor runs offline.
const icons={
 code:"m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16",
 link:"M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2",
 plus:"M5 12h14M12 5v14", minus:"M5 12h14",
 folder:"M3 17V6a2 2 0 0 1 2-2h4l3 3h7a2 2 0 0 1 2 2v1M3 19l2-8h17l-2 8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z",
 upload:"M12 16V3m-5 5 5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4",
 download:"M12 3v12m-5-5 5 5 5-5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3",
 save:"M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 3v6h7V3m1 18v-7H8v7",
 sun:"M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
 moon:"M21 13A9 9 0 0 1 11 3 9 9 0 1 0 21 13Z",
 settings:"M10 2h4l.8 2.5 2 .9 2.4-1.1 2 3.5-1.9 1.9v4.6l1.9 1.9-2 3.5-2.4-1.1-2 .9L14 22h-4l-.8-2.5-2-.9-2.4 1.1-2-3.5 1.9-1.9V9.7L2.8 7.8l2-3.5 2.4 1.1 2-.9ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
 tree:"M9 3h6v5H9zm3 5v4m-7 4v-4h14v4M2 16h6v5H2zm14 0h6v5h-6z",
 cube:"M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10M8 4.5l9 5",
 blocks:"M3 4h7v7H3zm0 11h7v6H3zm11 0h7v6h-7zM17.5 2l5 5-5 5-5-5z",
 cpu:"M5 5h14v14H5zm4 4h6v6H9zm0-7v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3",
 leftPanel:"M3 4h18v16H3zM9 4v16",rightPanel:"M3 4h18v16H3zM15 4v16",
 schematic:"M3 4h7v6H3zm11 10h7v6h-7zM10 7h7v7M7 10v7h7",
 cursor:"M4 3 21 11l-7.5 2.5L11 21z",
 wire:"M2 5h5v5H2zm15 9h5v5h-5zM7 7.5h3a2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h3",
 layout:"M3 9h6v6H3zm12-6h6v6h-6zm0 12h6v6h-6zM9 12h3m3-6h-3v12h3",
 lock:"M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zm7 4v3",
 unlock:"M7 10V7a5 5 0 0 1 10-1M5 10h14v11H5zm7 4v3",
 fit:"M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5",
 sliders:"M3 6h4m4 0h10M7 4h4v4H7zm-4 8h11m4 0h3m-7-2h4v4h-4zM3 18h5m4 0h9M8 16h4v4H8z",
 search:"M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
 focus:"M3 12h5m8 0h5M12 3v5m0 8v5m8-9a8 8 0 1 1-16 0 8 8 0 1 1 16 0",
 back:"M4 4v6h6M4 10a8 8 0 1 1 1 7",
 signal:"M2 13h5l3-9 4 16 3-10 2 3h3",
 bulb:"M9 17c0-3-4-3-4-8a7 7 0 1 1 14 0c0 5-4 5-4 8zm1 4h4",
 check:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6",
 grid:"M4 4h16v16H4zm0 8h16M12 4v16",
 chevron:"M9 6l6 6-6 6",close:"M6 6l12 12M6 18 18 6",
 trash:"M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"
};
function icon(name){
 const svg=sv("svg",{viewBox:"0 0 24 24",class:"icon",fill:"none",stroke:"currentColor","stroke-width":1.75,"stroke-linejoin":"round","stroke-linecap":"round","aria-hidden":"true"});
 svg.append(sv("path",{d:icons[name]}));return svg;
}
function iconButton(el,name,label,title=label){
 el.replaceChildren(icon(name));el.title=title;el.setAttribute("aria-label",label);
}
for(const el of document.querySelectorAll("[data-icon]"))el.prepend(icon(el.dataset.icon));
for(const el of document.querySelectorAll("dialog")){
 const close=btn("",()=>el.close());close.className="icon-only";
 iconButton(close,"close","关闭");el.querySelector("h2").append(close);
}

// The animation preference is local to this browser and separate from the project.
const root=document.documentElement;
const reduced=matchMedia("(prefers-reduced-motion: reduce)");
const timing={fast:155,soft:245,off:0};
let motionLevel=localStorage.getItem("dc-motion")||"fast";
let duration=0;
function updateMotion(){
 duration=reduced.matches?0:timing[motionLevel];
 root.dataset.motion=duration?motionLevel:"off";
 root.style.setProperty("--motion",duration+"ms");
 $("motionLevel").value=motionLevel;
 $("motionHelp").textContent=reduced.matches?"已按系统的减少动态效果设置关闭动效。":"选择缩放和切换速度。拖动与连线即时响应。";
}
function setSpeed(level){
 motionLevel=Object.hasOwn(timing,level)?level:"fast";
 localStorage.setItem("dc-motion",motionLevel);updateMotion();
}
$("motionLevel").onchange=e=>setSpeed(e.target.value);
reduced.addEventListener("change",updateMotion);
if(!Object.hasOwn(timing,motionLevel))motionLevel="fast";
updateMotion();
const activeCues=new WeakMap();
function cue(el,frames){
 if(!el||!duration)return;
 activeCues.get(el)?.cancel();
 activeCues.set(el,el.animate(frames,{duration,easing:"cubic-bezier(.18,.78,.24,1)"}));
}
function reveal(el,dy=6){
 cue(el,[{opacity:.55,translate:"0 "+dy+"px"},{opacity:1,translate:"0 0"}]);
}

const comparatorGlyphs=Object.freeze({CMP_EQ:"=",CMP_NE:"\u2260",CMP_EQX:"===",CMP_NEX:"!==",CMP_LT:"<",CMP_LE:"\u2264",CMP_GT:">",CMP_GE:"\u2265"});
function gateIcon(gate,category="gate"){
 const svg=sv("svg",{viewBox:"0 0 36 24",class:"gate-icon",fill:"none",stroke:"currentColor","stroke-width":previewStroke(category),"stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true"});
 if(Object.hasOwn(comparatorGlyphs,gate)){
   svg.append(sv("path",{d:"M6 3h19l5 5v8l-5 5H6L3 18V6z M0 8h3m-3 8h3m27-4h6"}),
     sv("text",{x:16.5,y:15,fill:"currentColor",stroke:"none","font-size":9,"text-anchor":"middle"},comparatorGlyphs[gate]));
   return svg;
 }
 const muxExtra=/^MUX(4|8|16)$/.exec(gate);
 if(muxExtra){
   svg.append(sv("path",{d:"M8 2l19 5v10L8 22zM2 6h6m-6 5h6m-6 5h6m19-4h7"}));
   svg.append(sv("text",{x:15,y:14,fill:"currentColor",stroke:"none","text-anchor":"middle","font-size":7},muxExtra[1]));
   return svg;
 }
 const wider=/^(AND|NAND|OR|NOR|XOR|XNOR)([34])$/.exec(gate);
 if(wider){
   const miniature=gateIcon(wider[1],category);
   miniature.append(sv("text",{x:20,y:14,fill:"currentColor",stroke:"none","text-anchor":"middle","font-size":7},wider[2]));
   return miniature;
 }
 const negative=["NOT","NOR","NAND","XNOR"].includes(gate);
 const unary=gate==="BUF"||gate==="NOT";
 let d;
 if(gate.startsWith("DFF")){
   const variant=dffVariants[gate], pins=variant?.pins??(gate==="DFFR"?["D","CLK","RST_N"]:["D","CLK"]);
   const step=pins.length===4?4.3:pins.length===3?5.4:7.4;
   d="M8 2.5H28V21.5H8Z M28 7H34";
   pins.forEach((pin,i)=>{
     const y=6+i*step, invert=dffPinBubble(gate,pin);
     d+=" M1.5 "+y+" H"+(invert?3.4:8);
     if(invert)svg.append(sv("circle",{cx:5.7,cy:y,r:2.1}));
     if(pin==="CLK")d+=" M8 "+(y-2)+" L11 "+y+" L8 "+(y+2);
   });
   if(variant)svg.append(sv("text",{x:20,y:16,fill:"currentColor",stroke:"none","text-anchor":"middle","font-size":6},variant.tag));
 }else if(gate==="AOI21"||gate==="OAI21"){
   const a=gate==="AOI21";
   const and="M6 2h6a5 5 0 0 1 0 10H6Z";
   const or="M6 2Q14 2 17 7Q14 12 6 12Q9 7 6 2Z";
   const last=a?"M19 7Q26 7 29 12Q26 17 19 17Q22 12 19 7Z":"M19 7h5a5 5 0 0 1 0 10h-5z";
   d=(a?and:or)+last+"M1 4h6M1 10h6M1 15h19M17 7h3v3M29 12a2 2 0 1 1 4 0 2 2 0 1 1-4 0M33 12H35";
 }else if(gate==="MUX")d="M8 2l19 5v10L8 22zM2 7h6m-6 10h6m19-5h7M18 20v3";
 else{
   if(unary)d="M2 12h7M9 3l17 9-17 9Z";
   else if(gate.endsWith("AND"))d="M2 7h6m-6 10h6M8 3h9a9 9 0 0 1 0 18H8Z";
   else d="M2 7h8M2 17h8M8 3Q20 3 26 12Q20 21 8 21Q14 12 8 3Z"+(["XOR","XNOR"].includes(gate)?"M4 3q6 9 0 18":"");
   d+=negative?"M26 12a2.2 2.2 0 1 1 4.4 0 2.2 2.2 0 1 1-4.4 0M30.4 12H35":"M26 12h8";
 }
 svg.append(sv("path",{d}));return svg;
}

const gates=["AND","OR","XOR","NAND","NOR","XNOR","NOT","BUF","MUX","AOI21","OAI21","DFF","DFFR"];
const dffVariants={
 DFFN:{pins:["D","CLK"],tag:"↓",caption:"DFF ↓",description:"下降沿采样"},
 DFFE:{pins:["D","CLK","EN"],tag:"EN",caption:"DFF-EN",description:"上升沿采样 · EN=1 更新"},
 DFFSYNC:{pins:["D","CLK","RST_N"],tag:"SR",caption:"DFF-SYNC",description:"上升沿采样 · RST_N 同步低有效复位"},
 DFFSET:{pins:["D","CLK","SET_N"],tag:"SET",caption:"DFF-SET",description:"上升沿采样 · SET_N 异步低有效置位"},
 DFFRH:{pins:["D","CLK","RST"],tag:"RH",caption:"DFF-RH",description:"上升沿采样 · RST 异步高有效复位"},
 DFFRS:{pins:["D","CLK","RST_N","SET_N"],tag:"RS",caption:"DFF-RS",description:"上升沿采样 · 异步低有效复位和置位 · 复位优先"},
 DFFSCAN:{pins:["D","CLK","SI","SE"],tag:"SCAN",caption:"DFF-SCAN",description:"上升沿采样 · SE=1 采 SI，否则采 D"}
};
function dffPinBubble(kind,pin){
 if(kind==="DFFN"&&/^(CLK|CK|CLOCK|CP)$/i.test(pin))return "clock-bubble";
 if((kind==="DFFR"||kind==="DFFSYNC"||kind==="DFFRS")&&/^(RST_N|RSTN|RESET_N|RESETN|RN)$/i.test(pin))return "reset-bubble";
 if((kind==="DFFSET"||kind==="DFFRS")&&/^SET_N$/i.test(pin))return "set-bubble";
 return "";
}
const catalogGates=new Set([...gates,...Object.keys(comparatorGlyphs),...Object.keys(dffVariants),"AND3","AND4","NAND3","NAND4","OR3","OR4","NOR3","NOR4","XOR3","XNOR3","MUX4","MUX8","MUX16"]);
let s, rev=0, mod="", selected="", mode="pointer", draft=null, filter="", focus="", drag=null, busy=false;
const arrangedKeys=new Map();
let selectedPort="", selectedFigure="", selectedRoute=null, figureTool="", draftFigure=null, canvasClipboard=null;
const wireInks=["#e9434e","#31a879","#459aff","#eea940","#a774e8","#1bafbd","#e66caa","#83a93e"];
const wireMarksByModule=new Map(), wireHints=new Map();
let shownWireHint="";
const wireTooltip=document.createElement("div");
wireTooltip.className="wire-tooltip";
wireTooltip.id="wireTooltip";wireTooltip.hidden=true;wireTooltip.setAttribute("role","tooltip");
document.body.append(wireTooltip);
function hideWireTooltip(){shownWireHint="";wireTooltip.hidden=true;}
function wireHint(meta,from,to){
 const shown=meta?.name||from||to||"未命名网络";
 const ports=meta?.ports??[];
 return (meta?.constant?"常量 ":ports.includes(shown)?"端口 ":"网络 ")+shown+
    (ports.some(p=>p!==shown)?" ｜ 端口 "+ports.filter(p=>p!==shown).join("、"):"");
}
function wireHover(e){
 if(drag||busy||e.buttons||e.pointerType==="touch"){hideWireTooltip();return;}
 const el=e.target.closest?.("[data-route-hit],[data-wire-tap],[data-route]");
 const key=el?.dataset.routeHit??el?.dataset.wireTap??el?.dataset.route, text=wireHints.get(key);
 if(!text){hideWireTooltip();return;}
 if(shownWireHint!==key){shownWireHint=key;wireTooltip.textContent=text;wireTooltip.hidden=false;}
 const x=Math.max(6,Math.min(e.clientX+14,innerWidth-wireTooltip.offsetWidth-8));
 const down=e.clientY+16, y=down+wireTooltip.offsetHeight+6<innerHeight?down:Math.max(4,e.clientY-wireTooltip.offsetHeight-10);
 wireTooltip.style.left=x+"px";wireTooltip.style.top=y+"px";
}
canvas.addEventListener("pointermove",wireHover);
canvas.addEventListener("pointerleave",hideWireTooltip);
canvas.addEventListener("pointerdown",hideWireTooltip,true);
window.addEventListener("blur",hideWireTooltip);
function selectedWireMeta(){
 if(!s||!selectedRoute)return null;
 const i=s.edges.findIndex(([a,b])=>JSON.stringify([a,b])===selectedRoute.key);
 return i<0?null:s.wire_signals?.[i]??null;
}
function changeWireMark(add){
 const meta=selectedWireMeta();if(!meta?.id)return false;
 const map=wireMarksByModule.get(mod)??new Map();
 if(add&&!map.has(meta.id)){
   const used=new Set(map.values());
   map.set(meta.id,wireInks.find(color=>!used.has(color))??wireInks[map.size%wireInks.length]);
   wireMarksByModule.set(mod,map);
 }else if(!add){
   map.delete(meta.id);if(!map.size)wireMarksByModule.delete(mod);
 }
 sketch();inspector();
 return true;
}
const figureNames={line:"直线",rect:"矩形",ellipse:"椭圆",text:"文本框"};
let light=localStorage.getItem("dc-theme")==="light", panLocked=localStorage.getItem("dc-pan")!=="open", nativeKdb=false;
let monochrome=localStorage.getItem("dc-monochrome")==="on";
const DEFAULT_STROKES=Object.freeze({gate:2.1,standard:1.6,module:1.15,wire:1.6});
const strokeInputs={gate:"strokeGate",standard:"strokeStandard",module:"strokeModule",wire:"strokeWire"};
const validStroke=n=>typeof n==="number"&&Number.isFinite(n)&&n>=.5&&n<=6;
const strokeNumber=(n)=>Math.round(n*1000)/1000;
function loadStrokeWidths(){
 const widths={...DEFAULT_STROKES};
 try{
   const saved=JSON.parse(localStorage.getItem("dc-stroke-widths")||"{}");
   for(const category of Object.keys(widths))if(validStroke(saved?.[category]))widths[category]=saved[category];
 }catch{}
 return widths;
}
let strokeWidths=loadStrokeWidths();
function cellStroke(c){
 return strokeWidths[c.child?"module":s?.generic_cell_types?.includes(c.type)?"gate":"standard"];
}
function previewStroke(category){
 return strokeNumber(1.6*strokeWidths[category]/DEFAULT_STROKES[category]);
}
function electricalStroke(bits,selected){
 return strokeNumber(strokeWidths.wire*(bits>1?1.75:1)*(selected?1.35:1));
}
function refreshStrokeSettings(){
 for(const [category,id] of Object.entries(strokeInputs))$(id).value=strokeWidths[category];
}
function applyStrokeSettings(){
 localStorage.setItem("dc-stroke-widths",JSON.stringify(strokeWidths));
 for(const icon of $("gates").querySelectorAll(".gate-icon"))icon.setAttribute("stroke-width",previewStroke("gate"));
 if(s)updateStdChoice();
 sketch();
}
for(const [category,id] of Object.entries(strokeInputs)){
 $(id).onchange=()=>{
   const value=$(id).valueAsNumber;
   if(!validStroke(value)||!$(id).checkValidity())return;
   strokeWidths[category]=value;applyStrokeSettings();
 };
}
$("resetStrokeWidths").onclick=()=>{strokeWidths={...DEFAULT_STROKES};refreshStrokeSettings();applyStrokeSettings();};
const DEFAULT_GRID=20, GRID_PRESETS=[5,10,20,40], GRID_MIN=1, GRID_MAX=200;
const validStep=n=>Number.isInteger(n)&&n>=GRID_MIN&&n<=GRID_MAX;
const storedStep=Number(localStorage.getItem("dc-grid-step"));
let gridStep=validStep(storedStep)?storedStep:DEFAULT_GRID;
let snapGrid=localStorage.getItem("dc-snap-grid")!=="off";
let smartGuide=localStorage.getItem("dc-smart-guide")!=="off",guideLines=[];
let autoReroute=localStorage.getItem("dc-auto-reroute")==="on";
function clearGuides(){
 guideLines=[];
 for(const e of canvas.querySelectorAll("[data-smart-guide]"))e.remove();
}
function guideBox(x,y,w=0,h=0){
 return {x:Math.min(x,x+w),y:Math.min(y,y+h),w:Math.abs(w),h:Math.abs(h)};
}
function dragGuideTargets(kind,key){
 const boxes=[];
 for(const c of s.cells)if(!(kind==="cell"&&c.name===key)&&c.dim)
   boxes.push(guideBox(...c.xy,...c.dim));
 for(const p of s.ports)if(!(kind==="port"&&p.name===key)&&p.drawXY)
   boxes.push(guideBox(...p.drawXY));
 for(const [id,a] of Object.entries(s.figures))if(!(kind==="figure"&&id===key))
   boxes.push(guideBox(a.x,a.y,a.width,a.height));
 return boxes;
}
// Snap actual, resized terminal rows rather than merely aligning bounding boxes.
function connectedRowTargets(name){
 const cells=new Map(s.cells.map(c=>[c.name,c])), ports=new Map(s.ports.map(p=>[p.name,p]));
 const pins=new Map(),targets=[];
 function anchor(e){
   if(e[0]==="p"){
     const p=ports.get(e[1]);
     if(!p?.drawXY)return null;
     return {at:p.drawXY,local:[0,0],side:p.direction==="output"?"left":"right"};
   }
   const c=e[0]==="c"&&cells.get(e[1]);if(!c?.dim)return null;
   if(!pins.has(c))pins.set(c,new Map(cellPins(c,pinRows(c)).map(i=>[i.p.name,i])));
   const a=pins.get(c).get(e[2]);return a?{at:c.xy,local:[a.x,a.y],side:a.edge}:null;
 }
 for(const [a,b] of s.edges){
   if(s.wire_routes[JSON.stringify([a,b])])continue; // Explicit tracks remain the user's choice.
   const own=a[0]==="c"&&a[1]===name?a:b[0]==="c"&&b[1]===name?b:null;
   const peer=own===a?b:a;if(!own||(peer[0]==="c"&&peer[1]===name))continue;
   const m=anchor(own),f=anchor(peer);
   if(!m||!f||!(m.side==="left"&&f.side==="right"||m.side==="right"&&f.side==="left"))continue;
   const [dx,dy]=m.local,fx=f.at[0]+f.local[0],fy=Number((f.at[1]+f.local[1]).toFixed(6));
   targets.push({dx,dy,fx,fy,side:m.side,peer:peer[0]==="c"?peer[1]:null});
 }
 return {targets,obstacles:s.cells.filter(c=>c.name!==name&&c.dim).map(c=>({name:c.name,x:c.xy[0],y:c.xy[1],w:c.dim[0],h:c.dim[1]}))};
}
function connectedRowGuide(d,name,bx,y,zoom,threshold){
 const {targets,obstacles}=d.pinRows??=connectedRowTargets(name);
 let win=null,rank=null;
 for(const t of targets){
   const x=bx+t.dx,delta=t.fy-t.dy-y,dist=Math.abs(delta),held=t===d.heldRow;
   if(t.fy-t.dy<0||dist>(held?threshold+2/zoom:threshold))continue;
   if((t.side==="left"?x-t.fx:t.fx-x)<22)continue; // Avoid backward-facing or colliding connectors.
   const lo=Math.min(t.fx,x),hi=Math.max(t.fx,x);
   if(obstacles.some(o=>o.name!==t.peer&&hi>o.x-8&&lo<o.x+o.w+8&&t.fy>o.y-8&&t.fy<o.y+o.h+8))continue;
   const score=[t.peer===null?1:0,held?0:1,dist,hi-lo];
   if(!rank||score.some((v,i)=>v<rank[i]&&score.slice(0,i).every((a,j)=>a===rank[j]))){rank=score;win=t;}
 }
 d.heldRow=win;
 return win?{line:win.fy,top:win.fy-win.dy,other:guideBox(win.fx,win.fy),cross:"x",crossExtent:"w"}:null;
}
function pointWithGuides(d,kind,key,x,y,relative){
 const plain=[locate(x),locate(y)];
 guideLines=[];d.smart=[false,false];
 if(!smartGuide)return plain;
 const ct=canvas.getScreenCTM();
 if(!ct)return plain;
 const zoom=Math.max(.08,Math.abs(ct.a)),threshold=6/zoom,padding=20/zoom;
 const boxes=d.guideTargets??=dragGuideTargets(kind,key);
 const moving={x:x+relative.x,y:y+relative.y,w:relative.w,h:relative.h};
 const best=[null,null];
 for(const [i,axis,extent,cross,crossExtent] of [[0,"x","w","y","h"],[1,"y","h","x","w"]]){
   for(const other of boxes){
     const span=Math.max(0,other[cross]-(moving[cross]+moving[crossExtent]),moving[cross]-(other[cross]+other[crossExtent]));
     if(span>320/zoom)continue; // Ignore objects well outside the current drag neighborhood.
     for(const f of [0,.5,1])for(const g of [0,.5,1]){
       const line=other[axis]+g*other[extent];
       const shift=line-(moving[axis]+f*moving[extent]),dabs=Math.abs(shift);
       if(dabs>threshold||(i===0?x:y)+shift<0)continue;
       const score=dabs+(f===g?0:.07/zoom)+span*.0003;
       if(best[i]&&score>=best[i].score)continue;
       best[i]={score,line,shift,other,cross,crossExtent};
     }
   }
 }
 const bx=best[0]?x+best[0].shift:plain[0];
 const pin=kind==="cell"?connectedRowGuide(d,key,bx,y,zoom,threshold):null;
 if(pin)best[1]=pin;
 const by=pin?pin.top:best[1]?y+best[1].shift:plain[1];
 const final={x:bx+relative.x,y:by+relative.y,w:relative.w,h:relative.h};
 best.forEach((b,i)=>{
   if(!b)return;
   d.smart[i]=true;
   const from=Math.min(final[b.cross],b.other[b.cross])-padding;
   const to=Math.max(final[b.cross]+final[b.crossExtent],b.other[b.cross]+b.other[b.crossExtent])+padding;
   guideLines.push(i===0?[b.line,from,b.line,to]:[from,b.line,to,b.line]);
 });
 return [bx,by];
}
function drawSmartGuides(){
 const added=[];if(!drag)return added;
 for(const [x1,y1,x2,y2] of guideLines){
   const node=sv("line",{x1,y1,x2,y2,stroke:monochrome?"#666":paint("accent"),"stroke-width":1.4,
     "stroke-dasharray":"5 4","vector-effect":"non-scaling-stroke","pointer-events":"none",
     "data-smart-guide":"yes","data-editor-only":"yes"});canvas.append(node);added.push(node);
 }
 return added;
}
function locate(x){const v=Math.max(0,x);return snapGrid?Math.round(v/gridStep)*gridStep:v;}
// Explicit SVG colors keep exports independent of the page stylesheet.
const inks={
 label:["#dfe3f8","#1f3954"], title:["#f1f3ff","#182d45"], instance:["#dbe2fa","#29455f"],
 gate:["#222c43","#e5effb"], gateSelected:["#393054","#eeeaff"], outline:["#9ccfff","#2b5f8e"],
 cell:["#1c2130","#f8faff"], cellSelected:["#252138","#f6f4ff"], library:["#8bc4ff","#2a628d"],
 module:["#b4a0ff","#7157d3"], moduleEdge:["#8172ba","#9887d9"], libraryEdge:["#638bbb","#75a3d1"],
 wire:["#91baf7","#467cb8"], accent:["#b7a1ff","#6642d7"], bubble:["#171b2a","#fffdf8"],
 draft:["#ffe085","#d4a00f"], unwired:["#141723","#fff"], unknown:["#ffbd68","#a64912"],
 input:["#8ac6ff","#2267b0"], output:["#65e2bf","#047d6a"],
 inputFill:["#182b41","#edf5fe"], outputFill:["#15322f","#e6f8f3"],
 background:["#101219","#fff"], minor:["#313543","#d8dce9"], major:["#464c60","#bbbed3"]
};
const themePaint=key=>inks[key][light?1:0];
const monochromeInks={
 gate:"none",gateSelected:"none",cell:"none",cellSelected:"none",inputFill:"none",outputFill:"none",
 background:"#fff",bubble:"#fff",unwired:"none",minor:"#dedede",major:"#c9c9c9"
};
const paint=key=>monochrome?(monochromeInks[key]??"#000"):themePaint(key);
function updateControls(){
 document.documentElement.dataset.theme=light?"light":"dark";
 canvas.dataset.monochrome=monochrome?"on":"off";$("monoInk").checked=monochrome;
 $("smartGuide").checked=smartGuide;
 $("autoReroute").checked=autoReroute;
 iconButton($("theme"),light?"moon":"sun",light?"深色模式":"浅色模式");
 $("theme").setAttribute("aria-pressed",String(light));
 $("gridSnap").checked=snapGrid;$("gridStatus").textContent=snapGrid?"吸附 · "+gridStep:"自由拖动";
 iconButton($("panLock"),panLocked?"lock":"unlock",panLocked?"平移已锁":"平移已开",panLocked?"解锁鼠标拖动画布（方向键始终可用）":"锁定鼠标拖动画布（方向键始终可用）");
 $("panLock").setAttribute("aria-pressed",String(panLocked));
 canvas.classList.toggle("pan",!panLocked);
}
window.addEventListener("storage",e=>{
 if(e.key==="dc-theme"){light=e.newValue==="light";updateControls();if(s)sketch();}
});
$("theme").onclick=()=>{light=!light;localStorage.setItem("dc-theme",light?"light":"dark");updateControls();sketch();};
$("panLock").onclick=()=>{panLocked=!panLocked;localStorage.setItem("dc-pan",panLocked?"locked":"open");updateControls();};
function updateStepField(){
 const custom=$("gridStepChoice").value==="custom";
 $("gridCustomRow").hidden=!custom;
 $("gridCustomStep").disabled=!custom;
}
$("settings").onclick=()=>{
 refreshStrokeSettings();
 $("gridStepChoice").value=GRID_PRESETS.includes(gridStep)?String(gridStep):"custom";
 $("gridCustomStep").value=String(gridStep);
 updateStepField();
 $("settingsDialog").showModal();
};
$("gridSettings").onclick=$("settings").onclick;
$("gridStepChoice").onchange=()=>{updateStepField();if(!$("gridCustomStep").disabled)$("gridCustomStep").focus();};
$("settingsForm").onsubmit=e=>{
 const step=$("gridStepChoice").value==="custom"?$("gridCustomStep").valueAsNumber:Number($("gridStepChoice").value);
 if(!validStep(step)){e.preventDefault();return;}
 if(step!==gridStep){
   gridStep=step;localStorage.setItem("dc-grid-step",String(step));updateControls();sketch();
 }
};
$("monoInk").onchange=()=>{monochrome=$("monoInk").checked;localStorage.setItem("dc-monochrome",monochrome?"on":"off");updateControls();sketch();};
$("autoReroute").onchange=()=>{autoReroute=$("autoReroute").checked;localStorage.setItem("dc-auto-reroute",autoReroute?"on":"off");};
$("smartGuide").onchange=()=>{smartGuide=$("smartGuide").checked;localStorage.setItem("dc-smart-guide",smartGuide?"on":"off");clearGuides();};
$("gridSnap").onchange=()=>{snapGrid=$("gridSnap").checked;localStorage.setItem("dc-snap-grid",snapGrid?"on":"off");updateControls();sketch();};
updateControls();
let box=[0,0,1000,550], dims=[1000,550];
let fitted=true, bounds=[0,0,1000,550];
const shell=document.querySelector(".shell"), compact=matchMedia("(max-width:980px)");
function panelState(left,right){
 shell.classList.toggle("hide-left",!left);
 shell.classList.toggle("hide-right",!right);
 $("scrim").hidden=!compact.matches||!(left||right);
}
function resetPanels(){panelState(!compact.matches,!compact.matches);}
function togglePanel(side,show){
 const other=side==="left"?"right":"left";
 const keep=!compact.matches&&!shell.classList.contains("hide-"+other);
 panelState(side==="left"?show:keep,side==="right"?show:keep);
 const suffix=side==="left"?"Palette":"Inspector";
 $((show?"close":"open")+suffix).focus({preventScroll:true});
}
for(const [side,name] of [["left","Palette"],["right","Inspector"]]){
 $("open"+name).onclick=()=>togglePanel(side,true);
 $("close"+name).onclick=()=>togglePanel(side,false);
}
$("scrim").onclick=resetPanels;
compact.addEventListener("change",resetPanels);
resetPanels();
function status(t,err=false){$("status").textContent=t;$("status").classList.toggle("err",err);}
async function api(path,b){
 if(editorParked()&&b!==undefined)throw Error("请先切换至编辑工程。");
 if(largeEditorOverview()&&b!==undefined&&["ops","undo","source-models","layout"].includes(path))
   throw Error("大图预览只读，请先打开局部邻域再编辑。");
 if(liveKdbMode&&!["verdi-live/status","verdi-live/open","verdi-live/scope","verdi-live/focus"].includes(path))
   throw Error("KDB 实时视图只读，不访问或写入 Canvas 工程。");
 const r=await fetch("/api/"+path,b===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)});const d=await r.json();if(!r.ok){const e=Error(d.error??r.status);if(d.code==="editor_scope_limit")e.editorScopeLimit=d;throw e;}return d;}
function btn(text,fn){const b=document.createElement("button");b.type="button";b.textContent=text;b.onclick=fn;return b;}
function opt(el,values,cur){el.replaceChildren(...values.map(x=>new Option(x,x,false,x===cur)));}
function sv(tag,attrs={},value){const a=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))a.setAttribute(k,v);if(value!==undefined)a.textContent=value;return a;}
function txt(x,y,text,opts={}){return sv("text",{x,y,fill:paint("label"),"font-family":"Consolas, Cascadia Mono, monospace","font-size":13,...opts},text);}
function setView(){
 canvas.setAttribute("viewBox",box.join(" "));
 const scale=Math.min(canvas.clientWidth/box[2],canvas.clientHeight/box[3]);
 if(!scale)return;
 prevScale=scale;
 $("zoomValue").textContent=Math.max(1,Math.round(scale*100))+"%";
 $("zoomIn").disabled=box[2]/1.2<180;
 $("zoomOut").disabled=box[2]*1.2>300000;
 const dots=canvas.querySelectorAll("pattern circle");
 dots.forEach((dot,i)=>dot.setAttribute("r",(i?1.2:.86)/scale));
 for(const el of canvas.querySelectorAll("[data-view-bg]")){
   for(const [i,k] of ["x","y","width","height"].entries())el.setAttribute(k,box[i]);
   const kind=el.getAttribute("data-grid");
   if(kind)el.setAttribute("visibility",scale*gridStep>=(kind==="minor"?11:2)?"visible":"hidden");
 }
}
function addWorldGrid(){
 const defs=sv("defs",{"data-grid-defs":"yes"});
 const shades=[paint("minor"),paint("major")];
 for(const [i,name] of ["minor","major"].entries()){
   const g=gridStep*(i?5:1), id="dc-grid-"+name;
   const pat=sv("pattern",{id,x:-g/2,y:-g/2,width:g,height:g,patternUnits:"userSpaceOnUse",viewBox:[0,0,g,g].join(" ")});
   pat.append(sv("circle",{cx:g/2,cy:g/2,r:1,fill:shades[i]}));
   defs.append(pat);
 }
 canvas.append(defs);
 for(const kind of ["minor","major"])canvas.append(sv("rect",{"data-view-bg":"yes","data-grid":kind,fill:"url(#dc-grid-"+kind+") none",
    opacity:snapGrid?1:0.62,"pointer-events":"none"}));
}
// Keep the diagram centered by changing the viewBox only. Reserve room for the zoom controls.
let viewFrame=0, destination=null;
function stopCamera(){
 if(viewFrame)cancelAnimationFrame(viewFrame);
 viewFrame=0;destination=null;
}
// A wheel burst keeps one target. Only the SVG camera moves, so pin coordinates
// and exported geometry are independent of the number of animation frames.
function moveCamera(to,ms){
 stopCamera();
 if(!ms||drag||box.every((v,i)=>Math.abs(v-to[i])<1e-6)){
   box=to;setView();return;
 }
 const start=performance.now(), from=box.slice(), ratio=Math.log(to[2]/from[2]);
 destination=to;
 function frame(now){
   const t=duration?Math.min(1,Math.max(0,(now-start+7)/ms)):1;
   const eased=1-(1-t)**3;
   const k=Math.abs(ratio)<.00001?eased:Math.expm1(eased*ratio)/Math.expm1(ratio);
   box=t===1?to:from.map((v,i)=>v+(to[i]-v)*k);
   setView();
   if(t<1)viewFrame=requestAnimationFrame(frame);
   else {viewFrame=0;destination=null;}
 }
 frame(start);
}
canvas.addEventListener("pointerdown",stopCamera,true);
function centerView(scale,x,y,ms=0){
 const w=canvas.clientWidth/scale,h=canvas.clientHeight/scale;
 moveCamera([x-w/2,y-h/2,w,h],ms);
}
function fit(smooth=false){
 const w=canvas.clientWidth,h=canvas.clientHeight;
 if(!w||!h)return;
 const [x,y,W,H]=bounds;
 const scale=Math.min(w/W,Math.max(1,h-Math.min(90,h*.22))/H);
 fitted=true;centerView(scale,x+W/2,y+H/2+Math.min(20,h*.05)/scale,smooth?duration:0);
}
let prevScale=1;
new ResizeObserver(()=>{
 if(!canvas.clientWidth||!canvas.clientHeight)return;
 if(fitted)fit();
 else centerView(prevScale,box[0]+box[2]/2,box[1]+box[3]/2);
}).observe($("viewport"));
function zoomAt(p,r,wheel=false){
 const base=destination||box;
 if(base[2]*r<180||base[2]*r>300000)return;
 fitted=false;
 const x=(p.x-box[0])/box[2], y=(p.y-box[1])/box[3];
 moveCamera([base[0]+x*base[2]*(1-r),base[1]+y*base[3]*(1-r),base[2]*r,base[3]*r],duration*(wheel ? .72 : 1));
}
const center=()=>({x:box[0]+box[2]/2,y:box[1]+box[3]/2});
$("zoomIn").onclick=()=>zoomAt(center(),1/1.2);
$("zoomOut").onclick=()=>zoomAt(center(),1.2);
$("zoomValue").onclick=()=>zoomAt(center(),canvas.clientWidth/(destination||box)[2]);
function pt(e){const c=canvas.getScreenCTM(); if(!c)return {x:0,y:0};return new DOMPoint(e.clientX,e.clientY).matrixTransform(c.inverse());}
const id=(...a)=>JSON.stringify(a);
const width=170;
const short=(x,n=20)=>x.length>n?x.slice(0,n-1)+"…":x;
function symbolType(cell){
 const bare=cell.type.startsWith("DCV_")?cell.type.slice(4):"";
 if(cell.symbol)return cell.symbol.kind;
 if(!cell.child&&catalogGates.has(bare))return bare;
 if(cell.rtl_symbol)return cell.rtl_symbol.kind;
 return null;
}
function pinRows(c){
 const kind=symbolType(c),left=c.pins.filter(p=>p.direction!=="output"),right=c.pins.filter(p=>p.direction==="output");
 const names=c.rtl_symbol?.inputs??(kind==="MUX"?["A","B","S"]:[]);
 if(names.slice(0,left.length).length===left.length&&left.every(p=>names.includes(p.name)))left.sort((a,b)=>names.indexOf(a.name)-names.indexOf(b.name));
 if(kind?.startsWith("DFF")&&!c.rtl_symbol){
   const role=p=>/^(D|DATA)$/i.test(p.name)?0:/^(CK|CLK|CLOCK|CP)$/i.test(p.name)?1:/^(RSTN|RST_N|RESETN|RESET_N|RN)$/i.test(p.name)?2:3;
   left.sort((a,b)=>role(a)-role(b));
 }
 const flip=kind?.startsWith("DFF"), expanded=/^MUX(4|8|16)$|^(AND|NAND|OR|NOR|XOR|XNOR)[34]$/.test(kind??"");
 const mid=expanded?47+10*(left.length-1):47+(kind&&!flip&&left.length>1?10:0);
 return {left,right,ice:flip,kind,mid};
}
function portY(c,p,i,side,{kind,mid,left,right}){
 if(kind==="custom"){
   const count=(side?right:left).length;
   const v=c.symbol.anchors[p.name]??100*(i+1)/(count+1);
   return 38+v*(c.dim[1]-49)/100;
 }
 return kind&&side?mid:47+i*20;
}
function exactAnchor(c,p,i,side,rows){
 const record=c.symbol.anchors[p.name], pins=side?rows.right:rows.left;
 if(record && typeof record==="object")return record;
 const offset=record??100*(i+1)/(pins.length+1);
 return {side:side?"right":"left",offset,x:side?80:20,y:offset};
}
function edgePin(a,w,h){
 const off=a.offset/100;
 return a.side==="left"?[0,h*off]:a.side==="right"?[w,h*off]:a.side==="top"?[w*off,0]:[w*off,h];
}
function pinPosition(c,p,i,side,rows){
 const [w,h]=c.normalDim,[aw,ah]=c.dim;
 if(c.symbol?.placement==="exact"){
   const a=exactAnchor(c,p,i,side,rows),[x,y]=edgePin(a,w,h);
   return [x*aw/w,y*ah/h,a.side];
 }
 return [side*aw,portY({...c,dim:c.normalDim},p,i,side,rows)*ah/h,side?"right":"left"];
}
const pinLabelContext=document.createElement("canvas").getContext("2d");
const pinLabelWidths=new Map();
function labelWidth(value){
 if(pinLabelWidths.has(value))return pinLabelWidths.get(value);
 if(pinLabelContext)pinLabelContext.font="12px Consolas, Cascadia Mono, monospace";
 const measured=pinLabelContext?.measureText(value).width??value.length*7.3;
 if(pinLabelWidths.size>=2048)pinLabelWidths.clear();
 pinLabelWidths.set(value,measured);
 return measured;
}
function signalLabel(name,p,max=Infinity){
 const ends=p.range;
 // Width-only records are not necessarily zero-based or descending.
 const suffix=Array.isArray(ends)&&ends.length===2&&ends.every(Number.isInteger)
     ?" ["+ends[0]+":"+ends[1]+"]":p.width>1?" ("+p.width+" bit)":"";
 return (Number.isFinite(max)?short(name,Math.max(3,max-suffix.length)):name)+suffix;
}
function compactOperatorPin(p){
 return p.name+(p.width>1?" "+p.width+"b":"");
}
// Ordinary module labels must never escape into their wire corridors.
// Keep declared ranges where possible; the unabridged pin stays in its SVG title.
function fitModuleLabel(name, suffix, pixels){
 if(pixels<=0)return "";
 const fits=value=>labelWidth(value)<=pixels;
 if(fits(name+suffix))return name+suffix;
 const chars=Array.from(name), ellipsis="\u2026";
 if(!fits(ellipsis+suffix))return suffix&&fits(suffix.trim())?suffix.trim():"";
 let lo=0,hi=chars.length;
 while(lo<hi){
   const mid=Math.ceil((lo+hi)/2);
   if(fits(chars.slice(0,mid).join("")+ellipsis+suffix))lo=mid;
   else hi=mid-1;
 }
 return chars.slice(0,lo).join("")+ellipsis+suffix;
}
function fitRectangularModulePins(c,groups){
 const [w,h]=c.dim, inset=8, gap=10, rowGap=13;
 const available=w-2*inset, visible={left:[],right:[]};
 for(const edge of ["left","right"]){
   let prev=-Infinity;
   for(const item of groups[edge]){
     const baseline=item.y+4;
     // If the user explicitly shrinks a module, don't let a dense stack of
     // labels cover the title or adjacent pins; the pin marks remain pickable.
     if(baseline<29||baseline>h-3||baseline-prev<rowGap)continue;
     prev=baseline;
     const text=signalLabel(item.p.name,item.p);
     visible[edge].push({item,baseline,suffix:text.slice(item.p.name.length),length:labelWidth(text),budget:available});
   }
 }
 const right=visible.right;
 let j=0;
 for(const a of visible.left){
   while(j<right.length&&right[j].baseline<=a.baseline-rowGap)j++;
   for(let k=j;k<right.length&&right[k].baseline<a.baseline+rowGap;k++){
     const b=right[k], span=Math.max(0,available-gap);
     if(a.length+b.length<=span)continue;
     // A short peer retains its full text; otherwise share the remaining row.
     a.budget=Math.min(a.budget,span-Math.min(b.length,span/2));
     b.budget=Math.min(b.budget,span-Math.min(a.length,span/2));
   }
 }
 for(const edge of ["left","right"])for(const {item,suffix,budget} of visible[edge]){
   const text=fitModuleLabel(item.p.name,suffix,budget);
   if(!text)continue;
   const x=edge==="left"?inset:w-inset;
   item.label={dx:x-item.x,dy:4,anchor:edge==="left"?"start":"end",drift:0,extent:labelWidth(text),halo:false,text};
 }
}
function cellPins(c,rows){
 const placed=[], sideGroups={left:[],right:[],top:[],bottom:[]};
 for(const [pins,side] of [[rows.left,0],[rows.right,1]])pins.forEach((p,i)=>{
   const [x,y,edge]=pinPosition(c,p,i,side,rows);
   const compact=rows.op||Object.hasOwn(comparatorGlyphs,rows.kind);
   const value=compact?compactOperatorPin(p):signalLabel(p.name,p,30);
   const item={p,x,y,edge,w:labelWidth(value),text:compact?value:null};
   placed.push(item);sideGroups[edge].push(item);
 });
 if(!rows.kind&&!rows.op){
   fitRectangularModulePins(c,sideGroups);
   return placed;
 }
 const [w]=c.dim,[nw]=c.normalDim,sx=w/nw;
 const bodyLeft=rows.ice?28*sx:0,bodyRight=rows.ice?142*sx:w;
 const leftByRow=sideGroups.left,rightByRow=sideGroups.right;
 const start=item=>rows.ice&&/^(CK|CLK|CLOCK|CP)$/i.test(item.p.name)?38*sx+5:bodyLeft+6;
 const end=bodyRight-7;
 const cannotFit=new Set();
 for(const item of leftByRow)if(start(item)+item.w>end)cannotFit.add(item);
 for(const item of rightByRow)if(end-item.w<bodyLeft+6)cannotFit.add(item);
 for(const left of leftByRow)for(const right of rightByRow){
   if(Math.abs(left.y-right.y)<13&&start(left)+left.w+5>end-right.w){
      // Only the longer of the colliding labels needs to leave this row.
      if(!cannotFit.has(left)&&!cannotFit.has(right))cannotFit.add(left.w>right.w?left:right);
   }
 }
 for(const [edge,items] of Object.entries(sideGroups)){
   const vertical=edge==="top"||edge==="bottom", sign=edge==="left"||edge==="top"?-1:1;
   const axis=vertical?"x":"y";
   items.sort((a,b)=>a[axis]-b[axis]);
   let crowded=false;
   const positions=items.map((item,i)=>{
     if(i===0)return item[axis];
     const prev=items[i-1],need=vertical?(item.w+prev.w)/2+5:15;
     if(item[axis]-prev[axis]<need)crowded=true;
     return need;
   });
   if(crowded){
     for(let i=1;i<items.length;i++)positions[i]=Math.max(positions[i-1]+positions[i],items[i][axis]);
     const center=((positions.at(-1)-items.at(-1)[axis])+(positions[0]-items[0][axis]))/2;
     positions.forEach((v,i)=>{positions[i]=v-center;});
   }else items.forEach((item,i)=>{positions[i]=item[axis];});
   items.forEach((item,i)=>{
     const drift=positions[i]-item[axis], external=vertical||cannotFit.has(item)||crowded||(!rows.kind&&item.y<29);
     if(item.text!=null&&!vertical){
       // Place labels over their own lead and away from the silhouette. At very
       // small manual resize, fan out dense rows instead of overlapping text.
       const dx=sign<0?7:-7,dy=drift-5;
       item.label={dx,dy,anchor:sign<0?"end":"start",drift,extent:item.w,halo:true,text:item.text};
       return;
     }
     let dx=0,dy=0,anchor="middle";
     if(vertical){dx=drift;dy=sign<0?-14:23;}
     else{
       dx=external?sign*14:(sign<0?start(item):end)-item.x;
       dy=drift+(external||rows.ice||!rows.kind?4:-6);
       anchor=dx<0?"end":"start";
     }
     item.label={dx,dy,anchor,drift,extent:item.w,halo:external||rows.ice};
   });
 }
 return placed;
}
function leadPoints(a,w,h){
 const [x,y]=edgePin(a,w,h),px=w*a.x/100,py=h*a.y/100;
 return a.side==="top"||a.side==="bottom" ? [[x,y],[x,py],[px,py]] : [[x,y],[px,y],[px,py]];
}
function logicSymbol(c,selectedNow,rows){
 const {kind,mid,ice,left,right}=rows;
 if(!kind)return null;
 const native=c.rtl_symbol?.native===true?c.rtl_symbol:null;
 const accents={seq:["#83b9ff","#23558f"],logic:["#72e5a7","#16653e"],arith:["#eab6ff","#763a92"],cmp:["#ffd482","#8a560b"],helper:["#a8beca","#48636f"]};
 const [x,y]=c.xy, [w,h]=c.dim, fill=selectedNow?paint("gateSelected"):paint("gate"), ink=selectedNow?paint("accent"):native&&!monochrome?(accents[native.group]??accents.helper)[light?1:0]:paint("outline");
 const g=sv("g",{transform:"translate("+x+" "+y+")","data-symbol":kind,...(native?{"data-native-kind":native.label}:{})});
 const baseStroke=cellStroke(c), leadStroke=strokeNumber(baseStroke*.81);
 const wire=(d,attrs={})=>sv("path",{d,stroke:ink,fill:"none","stroke-width":leadStroke,"stroke-linecap":"round","stroke-linejoin":"round",...attrs});
 const bodyStroke=strokeNumber(baseStroke*(selectedNow?1.3:1));
 const shape=(d)=>wire(d,{"stroke-width":bodyStroke,fill,"data-role":"symbol-body"});
 const bubble=(cx,cy,r,role)=>sv("circle",{cx,cy,r,fill:paint("bubble"),stroke:ink,"stroke-width":strokeNumber(baseStroke*.86),"data-role":role});
 // Transparent hit area is not a box symbol. Leads and terminals share coordinates with the graph.
 g.append(sv("rect",{x:0,y:0,width:w,height:h,fill:"transparent","data-hit":"cell"}));
 if(kind==="NPI_FF"&&native){
  const lo=28,hi=142,top=28,bot=h-6;
  g.append(shape(`M${lo} ${top} H${hi} V${bot} H${lo} Z`));
  for(const [i,p] of left.entries()){
    const y=portY(c,p,i,0,rows),neg=(p.name===native.reset&&native.reset_low)||(p.name===native.clock&&native.clock_falling);
    g.append(wire("M0 "+y+" H"+(neg?lo-8:lo),{"data-pin-lead":p.name}));
    if(neg)g.append(bubble(lo-4,y,4,p.name===native.reset?"reset-bubble":"clock-bubble"));
    if(p.name===native.clock)g.append(wire(`M${lo} ${y-6} L${lo+8} ${y} L${lo} ${y+6}`,{"data-role":"clock-edge"}));
  }
  if(right[0])g.append(wire(`M${hi} ${mid} H${w}`,{"data-pin-lead":right[0].name}));
  g.append(txt((lo+hi)/2,bot-6,native.mark,{"text-anchor":"middle",fill:ink,"font-size":14,"font-weight":"600"}));
 }else if(kind==="NPI_OP"&&native){
  const lo=27,hi=141,top=27,bot=h-6;
  for(const [side,pins] of [[0,left],[1,right]])pins.forEach((p,i)=>g.append(wire(`M${side?w:0} ${portY(c,p,i,side,rows)} H${side?hi:lo}`,{"data-pin-lead":p.name})));
  g.append(shape(`M${lo+10} ${top} H${hi-10} L${hi} ${top+9} V${bot-10} L${hi-10} ${bot} H${lo+10} L${lo} ${bot-10} V${top+10} Z`),
   txt((lo+hi)/2,(top+bot)/2+7,native.mark,{"text-anchor":"middle",fill:ink,"font-size":22,"font-weight":650}));
 }else if(kind==="custom"){
  const exact=c.symbol.placement==="exact";
  const f=y=>exact?h*y/100:36+(h-45)*y/100;
  for(const [side,pins] of [[0,left],[1,right]])pins.forEach((p,i)=>{
    if(exact)g.append(sv("polyline",{points:leadPoints(exactAnchor(c,p,i,side,rows),w,h).map(v=>v.join(",")).join(" "),stroke:ink,fill:"none","stroke-width":leadStroke,"stroke-linecap":"round","data-pin-lead":p.name}));
    else g.append(wire("M"+(side?w:0)+" "+portY(c,p,i,side,rows)+" H"+(side?143:27)));
  });
  for(const points of c.symbol.paths)g.append(sv("polyline",{"data-role":"symbol-body",points:points.map(([a,b])=>(exact?w*a/100:27+1.16*a)+","+f(b)).join(" "),fill:"none",stroke:ink,"stroke-width":bodyStroke,"stroke-linejoin":"round"}));
 }else if(ice){
  const clock=left.findIndex(p=>/^(CLK|CK|CLOCK|CP)$/i.test(p.name));
  for(const [i,p] of left.entries()){
    const cy=portY(c,p,i,0,rows), marker=dffPinBubble(kind,c.rtl_symbol?.pin_roles?.[p.name]??p.name);
    g.append(wire("M0 "+cy+" H"+(marker?20:28),{"data-pin-lead":p.name}));
    if(marker)g.append(bubble(24,cy,4,marker));
  }
  if(right[0])g.append(wire("M"+w+" "+mid+" H142",{"data-pin-lead":right[0].name}));
  g.append(sv("rect",{x:28,y:31,width:114,height:h-34,rx:1.5,fill,stroke:ink,"stroke-width":bodyStroke,"data-role":"symbol-body"}));
  if(left.length>=2){
    const i=clock<0?1:clock, cy=portY(c,left[i],i,0,rows);
    g.append(wire("M28 "+(cy-6)+" L38 "+cy+" L28 "+(cy+6),{"data-role":"clock-edge"}));
  }
 }else if(/^MUX(4|8|16)$/.test(kind)){
  const top=28, bottom=47+(left.length-1)*20+17;
  const endX=125, leftX=45, rightTop=top+Math.min(20,(bottom-top)/6),rightBot=bottom-Math.min(20,(bottom-top)/6);
  left.forEach((p,i)=>g.append(wire("M0 "+(47+20*i)+" H"+leftX)));
  g.append(wire("M"+endX+" "+mid+" H"+w),
    shape("M"+leftX+" "+top+" L"+endX+" "+rightTop+" V"+rightBot+" L"+leftX+" "+bottom+" Z"),
    txt(84,mid+5,kind.slice(3)+":1",{"text-anchor":"middle","font-size":16,fill:ink,"font-weight":"bold"}));
 }else if(kind==="MUX"){
  // One stock glyph for both a placed DCV_MUX and an inferred $mux bank.
  // Stretch the body within the same layout footprint, not the terminals.
  const lo=29,hi=141,select=85,selectY=84-14*(select-lo)/(hi-lo);
  for(const [i,d] of ["M0 47 H"+lo,"M0 67 H"+lo,"M0 87 H"+select+" V"+selectY].entries())
    if(left[i])g.append(wire(d,{"data-pin-lead":left[i].name}));
  if(right[0])g.append(wire("M"+w+" 57 H"+hi,{"data-pin-lead":right[0].name}));
  g.append(shape(`M${lo} 30 L${hi} 44 V70 L${lo} 84 Z`),
    txt((lo+hi)/2,62,"MUX",{"text-anchor":"middle",fill:ink,"font-size":14,"font-weight":600}));
 }else if(Object.hasOwn(comparatorGlyphs,kind)){
  // A/B at their actual input rows; one Boolean Y at the center.
  const lo=26,hi=144,top=28,bot=78;
  left.forEach((p,i)=>g.append(wire("M0 "+portY(c,p,i,0,rows)+" H"+lo,{"data-pin-lead":p.name})));
  if(right[0])g.append(wire("M"+w+" "+mid+" H"+hi,{"data-pin-lead":right[0].name}));
  g.append(shape(`M${lo+10} ${top} H${hi-10} L${hi} ${top+10} V${bot-10} L${hi-10} ${bot} H${lo+10} L${lo} ${bot-10} V${top+10} Z`),
    txt((lo+hi)/2,61,comparatorGlyphs[kind],{"text-anchor":"middle",fill:ink,"font-size":20,"font-weight":600}));
 }else if(/^(AND|NAND|OR|NOR|XOR|XNOR)[34]$/.test(kind)){
  const family=kind.slice(0,-1),and=family.endsWith("AND"),xor=family.endsWith("XOR"),neg=["NAND","NOR","XNOR"].includes(family);
  const top=28,bot=47+20*(left.length-1)+19,half=(bot-top)/2,tip=and?113:117;
  left.forEach((p,i)=>g.append(wire("M0 "+(47+i*20)+" H"+(and?44:65))));
  g.append(wire("M"+(neg?tip+12:tip)+" "+mid+" H"+w));
  if(and)g.append(shape("M44 "+top+" H80 A33 "+half+" 0 0 1 80 "+bot+" H44 Z"));
  else{
   g.append(shape("M45 "+top+" Q92 "+top+" "+tip+" "+mid+" Q92 "+bot+" 45 "+bot+" Q75 "+mid+" 45 "+top+" Z"));
   if(xor)g.append(wire("M36 "+top+" Q66 "+mid+" 36 "+bot,{"data-role":"xor-arc"}));
  }
  if(neg)g.append(bubble(tip+6,mid,6,"inversion-bubble"));
 }else if(kind==="AOI21"||kind==="OAI21"){
  const a=kind==="AOI21";
  g.append(wire("M0 47 H34 M0 67 H34 M0 87 H85 V72 H98 M71 57 H98 M153 57 H170"));
  g.append(shape(a?"M34 36 H50 A21 21 0 0 1 50 78 H34 Z":"M30 36 Q58 36 71 57 Q58 78 30 78 Q46 57 30 36 Z"));
  g.append(shape(a?"M94 31 Q126 31 141 57 Q126 83 94 83 Q109 57 94 31 Z":"M98 31 H115 A26 26 0 0 1 115 83 H98 Z"));
  g.append(bubble(147,57,6,"inversion-bubble"),txt(93,110,kind,{"text-anchor":"middle","font-size":11,fill:ink}));
 }else{
  const neg=["NOT","NAND","NOR","XNOR"].includes(kind),xor=["XOR","XNOR"].includes(kind);
  const unary=["NOT","BUF"].includes(kind);
  const tip=unary?105:kind.includes("AND")?105:114;
  const end=neg?tip+12:tip;
  left.forEach((p,i)=>g.append(wire("M0 "+(47+i*20)+" H"+(unary?47:kind.includes("AND")?43:58),{"data-pin-lead":p.name})));
  if(right[0])g.append(wire("M"+w+" "+mid+" H"+end,{"data-pin-lead":right[0].name}));
  if(unary)g.append(shape("M47 25 L105 47 L47 69 Z"));
  else if(kind.includes("AND"))g.append(shape("M43 32 H80 A25 25 0 0 1 80 82 H43 Z"));
  else{
   g.append(shape("M45 32 Q87 31 114 57 Q87 83 45 82 Q67 57 45 32 Z"));
   if(xor)g.append(wire("M36 32 Q58 57 36 82",{"stroke-width":baseStroke,"data-role":"xor-arc"}));
  }
  if(neg)g.append(bubble(tip+6,mid,6,"inversion-bubble"));
 }
 return g;
}
// Display-only symbols for Yosys internal operators. Never infer semantics from an instance name.
// Ports, bit vectors, source names and exported HDL still belong to the imported design.
function inferredOperator(c){
 if(c.child||c.symbol||!c.type.startsWith("$")||s?.types?.includes(c.type))return null;
 const t=c.type, width=n=>c.pins.find(p=>p.name===n)?.width??0;
 const mux=(name,glyph)=>[name,glyph,"mux"];
 const table={
  "$mux":mux("MUX 2:1","2:1"),"$pmux":mux("Parallel MUX","1-hot"),"$bmux":mux("Binary MUX","MUX"),"$demux":mux("DEMUX","DEMUX"),
  "$eq":["Equal","=","compare"],"$ne":["Not equal","≠","compare"],"$eqx":["Case equality","===","compare"],"$nex":["Case inequality","!==","compare"],
  "$lt":["Less than","<","compare"],"$le":["Less or equal","≤","compare"],"$gt":["Greater than",">","compare"],"$ge":["Greater or equal","≥","compare"],
  "$add":["Add","+","alu"],"$sub":["Subtract","−","alu"],"$mul":["Multiply","×","alu"],"$div":["Divide","÷","alu"],
  "$mod":["Remainder","%","alu"],"$neg":["Negate","−","alu"],"$shl":["Shift left","<<","alu"],"$shr":["Shift right",">>","alu"],
  "$sshr":["Arithmetic shift",">>>","alu"],"$sshl":["Arithmetic shift","<<<","alu"],
  "$logic_and":["Logical AND","&&","and"],"$logic_or":["Logical OR","||","or"],"$logic_not":["Logical NOT","!","not"],
  "$and":["Bitwise AND","&","and"],"$or":["Bitwise OR","|","or"],"$xor":["Bitwise XOR","^","xor"],"$xnor":["Bitwise XNOR","~^","xnor"],"$not":["Bitwise NOT","~","not"],
  "$reduce_and":["Reduce AND","&","reduce"],"$reduce_or":["Reduce OR","|","reduce"],"$reduce_bool":["Boolean test","≠0","reduce"],
  "$reduce_xor":["Reduce XOR","^","reduce"],"$reduce_xnor":["Reduce XNOR","~^","reduce"],
  "$dff":["D flip-flop","DFF","reg"],"$dffe":["Enabled DFF","DFFE","reg"],"$adff":["Async-reset DFF","ADFF","reg"],
  "$adffe":["Async-reset DFFE","ADFFE","reg"],"$sdff":["Sync-reset DFF","SDFF","reg"],"$sdffe":["Sync-reset DFFE","SDFFE","reg"],
  "$sdffce":["Sync-reset DFF/CE","SDFFCE","reg"],"$dffsr":["Set/reset DFF","DFFSR","reg"],"$dlatch":["D latch","LATCH","reg"]
 };
 if(!Object.hasOwn(table,t))return null;
 const [name,glyph,shape]=table[t];
 const w=width("Y")||width("Q");
 // Scalar ANSI gates can represent Boolean operations, but a vector logical input
 // first undergoes a truth-value test; never present that as bitwise AND or OR.
 const vectorTruth=t.startsWith("$logic_")&&c.pins.some(p=>p.direction!=="output"&&p.width>1);
 const heading=shape==="compare"?(c.rtl_symbol?.signed?"Comparator / signed":"Comparator"):c.rtl_symbol?.kind?.startsWith("DFF")?c.rtl_symbol.kind:name;
 return {name,glyph,shape:vectorTruth?"bool":shape,label:heading+(w>1?" · "+w+"b":""),width:w};
}
function inferredSymbol(c,on,rows,op){
 const [w,h]=c.dim, ink=on?paint("accent"):paint("outline"),fill=on?paint("gateSelected"):paint("gate");
 const stroke=strokeNumber(cellStroke(c)*(on?1.3:1));
 const g=sv("g",{"data-rtl-operator":c.type,"data-rtl-shape":op.shape});
 g.append(sv("rect",{x:0,y:0,width:w,height:h,fill:"transparent","data-hit":"cell"}));
 const line=(d,attrs={})=>sv("path",{d,stroke:ink,"stroke-width":stroke,"stroke-linejoin":"round","stroke-linecap":"round",fill:"none",...attrs});
 const L=w*.20,R=w*.80,T=29,B=h-4,H=B-T,M=(T+B)/2;
 const or=op.shape==="or"||op.shape==="xor"||op.shape==="xnor";
 const inv=op.shape==="not"||op.shape==="xnor";
 const shell={"data-role":"symbol-body",fill};
 // Path intersections are evaluated at the real pin row so leads end on the
 // silhouette, even when the output row is not centered on the symbol.
 const ly=(py)=>{const u=Math.max(0,Math.min(1,(py-T)/H));return or?L+24*u*(1-u):L;};
 const edgeR=(py)=>{
    if(op.shape==="mux")return R;
    if(op.shape==="compare")return R-9*Math.max(0,(Math.abs(py-M)-(H/2-11))/11);
    if(op.shape==="alu")return py<T+12?R-12*(1-(py-T)/12):R;
    return R;
 };
 let d;
 if(op.shape==="mux")d=`M${L} ${T} L${R} ${T+9} V${B-9} L${L} ${B} Z`;
 else if(op.shape==="compare")d=`M${L+9} ${T} H${R-9} L${R} ${T+11} V${B-11} L${R-9} ${B} H${L+9} L${L} ${B-11} V${T+11} Z`;
 else if(op.shape==="alu")d=`M${L} ${T} H${R-12} L${R} ${T+12} V${B} H${L} Z`;
 else if(op.shape==="and")d=`M${L} ${T} H${(L+R)/2} C${R+(R-L)/6} ${T} ${R+(R-L)/6} ${B} ${(L+R)/2} ${B} H${L} Z`;
 else if(or)d=`M${L} ${T} Q${R-14} ${T} ${R} ${M} Q${R-14} ${B} ${L} ${B} Q${L+12} ${M} ${L} ${T} Z`;
 else if(op.shape==="not")d=`M${L} ${T} L${R} ${M} ${L} ${B} Z`;
 else if(op.shape==="reduce")d=`M${L} ${T} H${R-10} L${R} ${M} ${R-10} ${B} H${L} Z`;
 else d=`M${L} ${T} H${R} V${B} H${L} Z`;
 for(const [pins,side] of [[rows.left,0],[rows.right,1]])pins.forEach((p,i)=>{
    const [,py]=pinPosition(c,p,i,side,rows),central=or||op.shape==="and"||op.shape==="not"||op.shape==="reduce";
    const left=op.shape==="compare"?L+9*Math.max(0,(Math.abs(py-M)-(H/2-11))/11):ly(py);
    const px=side?central?R+(inv?7:0):edgeR(py):left;
    // On ANSI silhouettes the actual output is centered. The orthogonal lead
    // joins it to the unmodified pin; never move the electrical endpoint.
    const lead=side&&central?`M${w} ${py} H${R+17} V${M} H${px}`:`M${side?w:0} ${py} H${px}`;
    g.append(line(lead,{"data-pin-lead":p.name,"stroke-width":strokeNumber(cellStroke(c)*.81)}));
 });
 g.append(line(d,shell));
 if(op.shape==="xor"||op.shape==="xnor")g.append(line(`M${L-4} ${T} Q${L+8} ${M} ${L-4} ${B}`));
 if(inv)g.append(sv("circle",{cx:R+3.5,cy:M,r:3.5,fill:paint("bubble"),stroke:ink,"stroke-width":stroke}));
 if(op.glyph)g.append(txt((L+R)/2-(op.shape==="not"?7:0),M+4,op.glyph,{"text-anchor":"middle","font-size":op.glyph.length>3?11:16,fill:ink,"font-weight":600}));
 return g;
}


function moduleBox(c,on){
 const [x,y]=c.xy,[w,h]=c.dim;
 return sv("rect",{x,y,width:w,height:h,rx:4,fill:on?paint("cellSelected"):paint("cell"),
   stroke:on?paint("accent"):paint(c.child?"moduleEdge":"libraryEdge"),
   "stroke-width":strokeNumber(cellStroke(c)*(on?1.3:1)),"vector-effect":"non-scaling-stroke","pointer-events":"all","data-hit":"cell","data-role":"module-outline"});
}
// Keep the terminal's model anchor on the symbol. Render its mark outside
// and use its exterior tangent as the visible connector endpoint.
function terminalGeometry(x,y,p){
 const cell=p.kind==="cell";
 const output=cell?p.source:p.target;
 const side=cell?(p.side??(p.source?"right":"left")):(p.target?"left":"right");
 const [dx,dy]={left:[-1,0],right:[1,0],top:[0,-1],bottom:[0,1]}[side];
 const r=monochrome?(output?3.7:3.8):(cell?4:3.7);
 const stroke=monochrome?(p.net?1.7:1.15):1.25;
 const half=r+stroke/2;
 const cx=x+(cell?half:0)*dx,cy=y+(cell?half:0)*dy;
 return {cx,cy,r,stroke,wireX:cx+half*dx,wireY:cy+half*dy};
}
const MODULE_PORT_WIDTH=24, MODULE_PORT_LABEL_GAP=6, MODULE_PORT_BODY_GAP=6;
function modulePortLabel(name,p){return signalLabel(name,p,38);}
function terminal(key,x,y,p,label,kind,inks){
 const port=kind!=="c", output=port?p.target:p.source;
 const {cx,cy,r,stroke,wireX,wireY}=terminalGeometry(x,y,p);
 const color=paint(output?"output":"input");
 const g=sv("g",{style:"cursor:crosshair","data-pin":port?kind+":"+p.net:p.cell+"."+p.pin});
 const sign=(port?!p.target:p.source)?-1:1;
 const value=signalLabel(label,p,port?14:30);
 if(kind==="p"){
   const w=MODULE_PORT_WIDTH;
   const start=sign<0?x-w-MODULE_PORT_BODY_GAP:x+MODULE_PORT_BODY_GAP;
   const tx=sign<0?start-MODULE_PORT_LABEL_GAP:start+w+MODULE_PORT_LABEL_GAP;
   g.append(sv("path",{d:"M"+start+" "+(y-7)+"h"+(w-5)+"l5 7-5 7h-"+(w-5)+"z",
     fill:paint(output?"outputFill":"inputFill"),stroke:color,"stroke-opacity":monochrome?1:.6,"stroke-width":.9,
     "pointer-events":"all","data-role":"port-outline"}),
     txt(tx,y+4,modulePortLabel(label,p),{"text-anchor":sign<0?"end":"start","font-size":12,fill:color,"data-role":"module-port-label"}));
 }else if(port){
   const w=Math.max(42,Math.ceil(value.length*6.6)+15);
   const start=sign<0?x-w-6:x+6;
   g.append(sv("path",{d:"M"+start+" "+(y-10)+"h"+(w-5)+"l5 10-5 10h-"+(w-5)+"z",
     fill:paint(output?"outputFill":"inputFill"),stroke:color,"stroke-opacity":monochrome?1:.5,"stroke-width":.9,"pointer-events":"all","data-role":"port-outline"}),
     txt(start+w/2-2,y+4,value,{"text-anchor":"middle","font-size":12,fill:color}));
 }else if(p.label){
   const {dx,dy,anchor,drift,halo}=p.label;
   const vertical=p.side==="top"||p.side==="bottom";
   if(Math.abs(drift)>.5){
     const xs=Math.sign(dx), ys=Math.sign(dy);
     const points=vertical?[[wireX,wireY],[x+dx,y+ys*11]]:[[wireX,wireY],[x+xs*11,y+drift]];
     g.append(sv("polyline",{points:points.map(point=>point.join(",")).join(" "),fill:"none",
       stroke:color,"stroke-opacity":.7,"stroke-width":1,"data-role":"pin-label-leader","pointer-events":"none"}));
   }
   const attrs={"font-size":12,"text-anchor":anchor,"pointer-events":"none","data-role":"pin-label"};
   if(halo)Object.assign(attrs,{"paint-order":"stroke","stroke":paint("background"),"stroke-width":1.6,"stroke-linejoin":"round"});
   g.append(txt(x+dx,y+dy,p.label.text??value,attrs));
 }
 g.append(sv("circle",{cx,cy,r:11,fill:"transparent","data-editor-only":"yes"}));
 const mark={fill:monochrome?"none":draft?.key===key?paint("draft"):p.net?color:paint("unwired"),
   stroke:monochrome?"#000":p.direction==="unknown"?paint("unknown"):p.net?paint("background"):color,
   "stroke-width":stroke,"pointer-events":"none","data-role":"terminal-mark"};
 if(!p.net||p.direction==="unknown")mark["stroke-dasharray"]="2 1.3";
 if(monochrome&&output)g.append(sv("rect",{x:cx-r,y:cy-r,width:2*r,height:2*r,...mark}));
 else g.append(sv("circle",{cx,cy,r,...mark}));
 // Highlight only the actual terminal mark. Keep the shape, anchor, hit area,
 // and export unmodified. A bus terminal can show several independently marked
 // conductors, in fixed palette order, without one color overwriting another.
 if(inks?.size){
   const colors=wireInks.filter(ink=>inks.has(ink)), a=Math.max(2,r-.55);
   const overlay=sv("g",{"data-pin-marks":colors.join(","),"data-editor-only":"yes","aria-hidden":"true","pointer-events":"none"});
   if(monochrome&&output){
     const width=2*a/colors.length;
     colors.forEach((ink,i)=>overlay.append(sv("rect",{x:cx-a+i*width,y:cy-a,width,height:2*a,fill:ink})));
   }else if(colors.length===1)overlay.append(sv("circle",{cx,cy,r:a,fill:colors[0]}));
   else colors.forEach((ink,i)=>{
     const angle=j=>-Math.PI/2+2*Math.PI*j/colors.length;
     const pt=j=>[cx+a*Math.cos(angle(j)),cy+a*Math.sin(angle(j))].join(" ");
     overlay.append(sv("path",{d:`M ${cx} ${cy} L ${pt(i)} A ${a} ${a} 0 0 1 ${pt(i+1)} Z`,fill:ink}));
   });
   g.append(overlay);
 }
 if(monochrome&&draft?.key===key)g.append(sv("circle",{cx,cy,r:7,fill:"none",stroke:"#000",
    "stroke-width":1.35,"stroke-dasharray":"2 1.7","pointer-events":"none","data-editor-only":"yes"}));
 return g;
}
// Each interior segment owns its fixed coordinate. Ends follow the live pin positions.
function routeBody(x,y,u,v,spec){
 const end=[u,v], start=[x,y], {first,tracks}=spec;
 const coord=i=>((i+(first==="h"?0:1))%2===0?1:0);
 const n=tracks.length+1;
 const offset=i=>i===0?start[coord(i)]:i===n?end[coord(i)]:tracks[i-1];
 const body=[start];
 for(let i=0;i<n;i++){
   const p=[];p[coord(i)]=offset(i);p[coord(i+1)]=offset(i+1);body.push(p);
 }
 return [...body,end];
}
// A zero leg can leave two parallel visits to the same line. Drop
// retraced runs as well as duplicate points so legacy routes have no spur.
function compactOrthogonal(points){
 const out=[];
 for(const point of points){
   for(;;){
     const end=out.at(-1);
     if(!end)break;
     if(end[0]===point[0]&&end[1]===point[1]){out.pop();continue;}
     const prev=out.at(-2);
     if(prev&&((prev[0]===end[0]&&end[0]===point[0])||
               (prev[1]===end[1]&&end[1]===point[1]))){out.pop();continue;}
     break;
   }
   out.push(point);
 }
 return out;
}
function simpleRouteSpec(body){
 const first=body[0][0]===body[1][0]?"v":"h",tracks=[];
 for(let i=1;i<body.length-2;i++){
   const P=body[i],Q=body[i+1];
   tracks.push(P[0]===Q[0]?P[0]:P[1]);
 }
 return {first,tracks};
}
function segmentClear(P,Q,obstacles){
 const [x,y]=P,[u,v]=Q;
 if(x===u)return !obstacles.some(([l,t,r,b])=>x>l&&x<r&&Math.max(y,v)>t&&Math.min(y,v)<b);
 if(y===v)return !obstacles.some(([l,t,r,b])=>y>t&&y<b&&Math.max(x,u)>l&&Math.min(x,u)<r);
 return false;
}
const routeNormals={left:[-1,0],right:[1,0],top:[0,-1],bottom:[0,1]};
function orientedStep(A,B,normal){
 return (B[0]-A[0])*normal[0]+(B[1]-A[1])*normal[1]>=0;
}
// Wire reservation is geometric, not electrical: the netlist is never mutated.
// Index parallel tracks by ordinate, including older segments and fixed pin leads.
const wirePitch=10,wireEps=.001;
function wireBook(used){
 if(!used.book)used.book={lanes:[new Map(),new Map()],widths:new Map(),seen:new Set(),joints:new Map(),jointBins:new Map()};
 return used.book;
}
function wireGap(used,owner,other){
 const widths=wireBook(used).widths;
 return (widths.get(owner)>1||widths.get(other)>1)?10:8;
}
function addSegment(used,P,Q,owner,reserved=false){
 const axis=P[1]===Q[1]?0:1,lo=Math.min(P[axis],Q[axis]),hi=Math.max(P[axis],Q[axis]);
 if(hi-lo<=wireEps)return;
 const fixed=P[1-axis],book=wireBook(used),key=JSON.stringify([axis,lo,hi,fixed,owner]);
 if(book.seen.has(key))return;
 book.seen.add(key);
 const segment={axis,lo,hi,fixed,owner},bucket=Math.floor(fixed/wirePitch),lanes=book.lanes[axis];
 if(!lanes.has(bucket))lanes.set(bucket,[]);
 lanes.get(bucket).push(segment);
 if(!reserved)used.push(segment);
}
function parallelPenalty(P,Q,used,owner){
 const axis=P[1]===Q[1]?0:1,lo=Math.min(P[axis],Q[axis]),hi=Math.max(P[axis],Q[axis]),fixed=P[1-axis];
 if(hi-lo<wireEps)return 0;
 const lanes=wireBook(used).lanes[axis],base=Math.floor(fixed/wirePitch);
 let cost=0;
 for(let b=base-1;b<=base+1;b++)for(const seg of lanes.get(b)||[]){
   if(seg.owner===owner)continue;
   const overlap=Math.min(hi,seg.hi)-Math.max(lo,seg.lo);
   if(overlap<=wireEps)continue;
   const d=Math.abs(seg.fixed-fixed),gap=wireGap(used,owner,seg.owner);
   // Much costlier than two extra bends. Use overlap length so subdividing the
   // search grid cannot make a long collision look free.
   if(d<wireEps)cost+=overlap*1500+.01;
   else if(d<gap-wireEps)cost+=overlap*7*(1-d/gap);
 }
 // A crossing is fine; running across another net's drawn T-dot is ambiguous.
 const joints=wireBook(used).jointBins.get(axis+':'+base)||[];
 for(const j of joints)if(j.owner!==owner&&Math.abs(fixed-j.p[1-axis])<4&&j.p[axis]>=lo-2&&j.p[axis]<=hi+2)cost+=5000;
 return cost;
}
function wireInterference(P,Q,used,owner){
 let cost=parallelPenalty(P,Q,used,owner);
 const axis=P[1]===Q[1]?0:1,lo=Math.min(P[axis],Q[axis]),hi=Math.max(P[axis],Q[axis]),fixed=P[1-axis];
 let cross=0;
 for(let i=Math.max(0,used.length-160);i<used.length&&cross<8;i++){
   const seg=used[i];
   if(seg.axis!==axis&&seg.owner!==owner&&seg.fixed>lo+.1&&seg.fixed<hi-.1&&fixed>seg.lo+.1&&fixed<seg.hi-.1)cross++;
 }
 return cost+cross*9;
}
function rememberRoute(used,points,owner,reserved=false){
 for(let i=1;i<points.length;i++)addSegment(used,points[i-1],points[i],owner,reserved);
}
function pathCrowding(path,used,owner){
 let penalty=0;
 for(let i=1;i<path.length;i++)penalty+=parallelPenalty(path[i-1],path[i],used,owner);
 return penalty;
}
function dotIsClear(q,used,owner){
 const book=wireBook(used);
 for(const axis of [0,1]){
   const fixed=q[1-axis],base=Math.floor(fixed/wirePitch);
   for(let b=base-1;b<=base+1;b++)for(const s of book.lanes[axis].get(b)||[])
     if(s.owner!==owner&&Math.abs(s.fixed-fixed)<4&&q[axis]>=s.lo-2&&q[axis]<=s.hi+2)return false;
 }
 return true;
}
function reserveJunction(p,used,owner){
 const book=wireBook(used),key=p.join(',')+'|'+owner;
 if(book.joints.has(key))return;
 book.joints.set(key,true);
 for(const axis of [0,1]){
   const base=Math.floor(p[1-axis]/wirePitch);
   for(let b=base-1;b<=base+1;b++){
     const k=axis+':'+b;if(!book.jointBins.has(k))book.jointBins.set(k,[]);
     book.jointBins.get(k).push({p,owner});
   }
 }
}
function exteriorLead(anchor,normal,rects){
 for(const length of [15,10,6,3]){
   const tip=[anchor[0]+length*normal[0],anchor[1]+length*normal[1]];
   if(segmentClear(anchor,tip,rects))return tip;
 }
 return null;
}
function obstacleRoute(A,B,S,T,obstacles,used,owner,budget,spread){
 const [x0,y0]=A,[x1,y1]=B;
 if(x0===x1&&y0===y1)return [A];
 const clear=path=>path.length>=2&&orientedStep(A,path[1],S)&&orientedStep(B,path.at(-2),T)&&
    path.every((p,i)=>i===0||segmentClear(path[i-1],p,obstacles));
 const distSeg=(P,Q)=>Math.abs(Q[0]-P[0])+Math.abs(Q[1]-P[1]),horizontalSeg=(P,Q)=>P[1]===Q[1];
 const startAxis=S[0]!==0?1:2,endAxis=T[0]!==0?1:2;
 const score=path=>{
   const initialTurn=horizontalSeg(path[0],path[1])!==(startAxis===1)?1:0;
   const finalTurn=horizontalSeg(path.at(-2),path.at(-1))!==(endAxis===1)?1:0;
   return (path.length-2+initialTurn+finalTurn)*15+
     path.slice(1).reduce((n,Q,i)=>n+distSeg(path[i],Q)+wireInterference(path[i],Q,used,owner),0);
 };
 let best=null,bestCost=Infinity;
 const consider=points=>{
   const path=compactOrthogonal(points);
   if(!clear(path))return;
   const total=score(path);
   if(total<bestCost){best=path;bestCost=total;}
 };
 // A clear aligned connection should not gain extra turns just to avoid a crossing.
 // Do not draw on top of a different net; retain the ordinary obstacle router then.
 if((x0===x1||y0===y1)&&clear([A,B])&&!parallelPenalty(A,B,used,owner))return [A,B];
 const horizontal=x=>consider([A,[x,y0],[x,y1],B]);
 const vertical=y=>consider([A,[x0,y],[x1,y],B]);
 const midX=x0+(x1-x0)*(.37+(spread%6)*.05),midY=(y0+y1)/2;
 for(const x of [midX,x0,x1])horizontal(x);
 for(const y of [midY,y0,y1])vertical(y);
 // Keep a simple unblocked path when it is already close to optimal.
 const shortest=Math.abs(x0-x1)+Math.abs(y0-y1);
 const straightAxis=y0===y1?1:x0===x1?2:0;
 const minTurns=straightAxis?Number(startAxis!==straightAxis)+Number(endAxis!==straightAxis):startAxis===endAxis?2:1;
 if(bestCost<=shortest+15*minTurns+2)return best;
 // Bounded cheap alternatives also work after the A* budget has been used.
 // Offset occupied channels, do not cosmetically translate the line endpoints.
 const pitch=wirePitch;
 for(const basis of [midX,x0,x1])for(const d of [-pitch,pitch])horizontal(basis+d);
 for(const basis of [midY,y0,y1])for(const d of [-pitch,pitch])vertical(basis+d);
 if(bestCost<=shortest+15*minTurns+2)return best;
 if(budget.branch)return best;
 const distance=([l,t,r,b])=>Math.max(l-Math.max(x0,x1),Math.min(x0,x1)-r,0)+Math.max(t-Math.max(y0,y1),Math.min(y0,y1)-b,0);
 const local=obstacles.map((rect,i)=>({rect,i,score:distance(rect)})).sort((a,b)=>a.score-b.score||a.i-b.i)
   .slice(0,18).map(entry=>entry.rect);
 const xs=new Set([x0,x1,midX]),ys=new Set([y0,y1,midY]);
 for(const [l,t,r,b] of local){xs.add(l);xs.add(r);ys.add(t);ys.add(b);}
 if(obstacles.length){
   xs.add(Math.min(x0,x1,...obstacles.map(r=>r[0]))-8);xs.add(Math.max(x0,x1,...obstacles.map(r=>r[2]))+8);
   ys.add(Math.min(y0,y1,...obstacles.map(r=>r[1]))-8);ys.add(Math.max(y0,y1,...obstacles.map(r=>r[3]))+8);
 }
 // Add a bounded selection of already occupied parallel tracks, with a gap on
 // BOTH sides. Without these coordinates a cost function alone cannot unstack wires.
 const nearby=local.filter(r=>distance(r)<=36);
 const minX=Math.min(x0,x1,...nearby.map(r=>r[0]))-5*pitch,maxX=Math.max(x0,x1,...nearby.map(r=>r[2]))+5*pitch;
 const minY=Math.min(y0,y1,...nearby.map(r=>r[1]))-5*pitch,maxY=Math.max(y0,y1,...nearby.map(r=>r[3]))+5*pitch;
 const localLanes=[new Set(),new Set()],nearest=[[],[]],mid=[midY,midX];
 for(let i=used.length-1;i>=0;i--){
   const z=used[i],h=z.axis===0;
   if(z.owner===owner||z.hi<(h?minX:minY)||z.lo>(h?maxX:maxY)||z.fixed<(h?minY:minX)||z.fixed>(h?maxY:maxX)||localLanes[z.axis].has(z.fixed))continue;
   localLanes[z.axis].add(z.fixed);nearest[z.axis].push(z.fixed);
 }
 for(const axis of [0,1])for(const v of nearest[axis].sort((a,b)=>Math.abs(a-mid[axis])-Math.abs(b-mid[axis])||a-b).slice(0,8)){
   const c=axis===0?ys:xs; c.add(v-pitch);c.add(v+pitch);
 }
 for(const x of xs)horizontal(x);
 for(const y of ys)vertical(y);
 if(bestCost<=shortest+15*(minTurns+1))return best;
 // Give an obstructed horizontal pair an independent lane at each end even
 // when a dense drawing has already consumed the bounded A* budget.
 if(!best||pathCrowding(best,used,owner)>1){
   const near=(set,p)=>[...set].sort((a,b)=>Math.abs(a-p)-Math.abs(b-p)||a-b).slice(0,5);
   if(startAxis===1&&endAxis===1){
     const xA=near(xs,x0),xB=near(xs,x1);
     for(const y of near(ys,midY))for(const u of xA)for(const v of xB)
       consider([A,[u,y0],[u,y],[v,y],[v,y1],B]);
   }else if(startAxis===2&&endAxis===2){
     const yA=near(ys,y0),yB=near(ys,y1);
     for(const x of near(xs,midX))for(const u of yA)for(const v of yB)
       consider([A,[x0,u],[x,u],[x,v],[x1,v],B]);
   }
 }
 if(budget.remaining<=0||best&&pathCrowding(best,used,owner)===0&&bestCost<=shortest+160)return best;
 const X=[...xs].sort((a,b)=>a-b),Y=[...ys].sort((a,b)=>a-b);
 const relevant=obstacles.filter(([l,t,r,b])=>l<X.at(-1)&&r>X[0]&&t<Y.at(-1)&&b>Y[0]);
 const sx=X.indexOf(x0),sy=Y.indexOf(y0),tx=X.indexOf(x1),ty=Y.indexOf(y1);
 const cells=X.length*Y.length,index=(x,y,axis)=>(x*Y.length+y)*3+axis;
 const dist=new Float64Array(cells*3).fill(Infinity),prev=new Int32Array(cells*3).fill(-1);
 const choices=[[1,0,1],[-1,0,1],[0,1,2],[0,-1,2]];
 const start=index(sx,sy,startAxis),queue=[],costs=new Map();
 const closeness=(x,y)=>Math.abs(X[x]-x1)+Math.abs(Y[y]-y1);
 const enqueue=(x,y,axis,cost)=>{
   const node={x,y,axis,cost,rank:cost+closeness(x,y)};let i=queue.length;
   while(i){const parent=(i-1)>>1;if(queue[parent].rank<=node.rank)break;queue[i]=queue[parent];i=parent;}
   queue[i]=node;
 };
 const pop=()=>{
   const first=queue[0],last=queue.pop();
   if(queue.length){
     let i=0;
     for(let j=1;j<queue.length;j=i*2+1){
       if(j+1<queue.length&&queue[j+1].rank<queue[j].rank)j++;
       if(queue[j].rank>=last.rank)break;queue[i]=queue[j];i=j;
     }
     queue[i]=last;
   }
   return first;
 };
 dist[start]=0;enqueue(sx,sy,startAxis,0);
 const edgeCost=(a,b,P,Q)=>{
   const pair=a<b?a*cells+b:b*cells+a;
   if(!costs.has(pair))costs.set(pair,segmentClear(P,Q,relevant)?distSeg(P,Q)+wireInterference(P,Q,used,owner):Infinity);
   return costs.get(pair);
 };
 for(let steps=0;queue.length&&steps<3200&&budget.remaining>0;steps++,budget.remaining--){
   const {x,y,axis,cost,rank}=pop(),at=index(x,y,axis);
   if(rank>=bestCost)break;
   if(cost!==dist[at])continue;
   if(x===tx&&y===ty){
     const route=[];
     for(let k=at;k>=0;k=prev[k]){const cell=Math.floor(k/3);route.push([X[Math.floor(cell/Y.length)],Y[cell%Y.length]]);}
     consider(route.reverse());continue;
   }
   for(const [dx,dy,nextAxis] of choices){
     const u=x+dx,v=y+dy;
     if(u<0||v<0||u>=X.length||v>=Y.length)continue;
     const P=[X[x],Y[y]],Q=[X[u],Y[v]],to=index(u,v,nextAxis);
     if(at===start&&!orientedStep(A,Q,S)||u===tx&&v===ty&&!orientedStep(B,P,T))continue;
     const step=edgeCost(Math.floor(at/3),Math.floor(to/3),P,Q),candidate=cost+step+(axis&&axis!==nextAxis?15:0);
     if(candidate>=dist[to])continue;
     dist[to]=candidate;prev[to]=at;enqueue(u,v,nextAxis,candidate);
   }
 }
 return best;
}
function drawnLength(path){
 let len=0;
 for(let i=1;i<path.length;i++)len+=Math.abs(path[i][0]-path[i-1][0])+Math.abs(path[i][1]-path[i-1][1]);
 return len;
}
function drawnCost(path,used,owner){
 let cost=drawnLength(path)+Math.max(0,path.length-2)*15;
 for(let i=1;i<path.length;i++)cost+=wireInterference(path[i-1],path[i],used,owner);
 return cost;
}
function autoConnector(A,B,S,T,tangentA,tangentB,obstacles,backup,used,owner,budget,spread){
 let ends=[tangentA,tangentB],roomy=null;
 const direct=Math.abs(tangentA[0]-tangentB[0])+Math.abs(tangentA[1]-tangentB[1]);
 for(const rects of [obstacles,backup]){
   const first=segmentClear(tangentA,A,rects)?exteriorLead(A,S,rects):null;
   const last=segmentClear(tangentB,B,rects)?exteriorLead(B,T,rects):null;
   if(rects===backup)ends=[first??tangentA,last??tangentB];
   if(!first||!last)continue;
   const middle=obstacleRoute(first,last,S,T,rects,used,owner,budget,spread);
   if(!middle)continue;
   const body=compactOrthogonal([A,...middle,B]);
   const full=compactOrthogonal([tangentA,...body,tangentB]);
   const cost=drawnCost(full,used,owner);
   if(rects===backup){
     // Only trade symbol clearance for a substantial shortcut; never run
     // through the symbol. Keep the generous track if the gain is cosmetic.
     if(!roomy||cost+40<roomy.cost&&
         (drawnLength(full)+36<roomy.length||pathCrowding(roomy.full,used,owner)>100))
       return {body,blocked:null};
   }else{
     const length=drawnLength(full);
     if(length-direct<40&&pathCrowding(full,used,owner)<100)return {body,blocked:null};
     roomy={body,full,cost,length};
   }
 }
 return roomy?{body:roomy.body,blocked:null}:{body:[],blocked:ends};
}

function routeDelta(d,delta){
 let n=d.base+delta;
 if(snapGrid)n=Math.round(n/gridStep)*gridStep;
 return clamp(n,d.min,d.max);
}
const obscuredManualRoutes=new Set();
const drawableWireTaps=new Map(), drawableWirePins=new Map(), editableBranches=new Map();
const junctionTargets=new Map();
let movingJunction=null;
const isWholeEdge=(hint,w,a,b)=>hint?.whole===true||(!Object.hasOwn(hint??{},"whole")&&a.net&&a.net===b.net&&a.width===w&&b.width===w);
const wallClamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function orderedJunctionEdges(edges,joins){
 const entries=edges.map((edge,index)=>[index,edge]), children=new Map(), keys=new Set();
 for(const [, [a,b]] of entries)keys.add(JSON.stringify([a,b]));
 const ready=[];
 for(const item of entries){
   const [,[a,b]]=item, parent=joins[JSON.stringify([a,b])]?.trunk;
   const pk=parent&&JSON.stringify(parent);
   if(pk&&keys.has(pk)){
     if(!children.has(pk))children.set(pk,[]);
     children.get(pk).push(item);
   }else ready.push(item);
 }
 for(let i=0;i<ready.length;i++){
   const [,[a,b]]=ready[i];
   const items=children.get(JSON.stringify([a,b]));
   if(items)ready.push(...items);
 }
 // Ignore malformed cycle(s) in old or untrusted drawings. This does not change the electrical model.
 if(ready.length!==entries.length){
   const accounted=new Set(ready.map(([i])=>i));
   ready.push(...entries.filter(([i])=>!accounted.has(i)));
 }
 return ready;
}
function junctionProjection(points,anchor,padded=true){
 let preferred=null;
 for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],axis=a[1]===b[1]?0:1;
   const low=Math.min(a[axis],b[axis]), high=Math.max(a[axis],b[axis]), length=high-low;
   if(padded&&length<8)continue;
   const margin=padded?Math.min(7,Math.max(4,length/4)):0;
   const min=low+margin,max=high-margin;
   const p=[...a];p[axis]=wallClamp(anchor[axis],min,max);
   const distance=Math.hypot(p[0]-anchor[0],p[1]-anchor[1]);
   if(!preferred||distance<preferred.distance)preferred={segment:i,axis,position:p[axis],point:p,distance,length,min,max};
 }
 return preferred;
}
const projectJunction=(points,anchor)=>junctionProjection(points,anchor);
function junctionEligible(key,from,k,to){
 if(k===key||!from?.whole||!to?.whole||from.owner!==to.owner||
    !to.path.some((p,i)=>i&&drawnLength([to.path[i-1],p])>=8))return false;
 // An explicit or implicit descendant cannot support its own parent.
 const seen=new Set([key,k]);
 let parent=to.supportKey;
 while(parent){
   if(seen.has(parent))return false;
   seen.add(parent);parent=junctionTargets.get(parent)?.supportKey;
 }
 return true;
}
function junctionPick(point,hitKey){
 if(!movingJunction)return null;
 const {key,module,revision}=movingJunction,from=junctionTargets.get(key);
 if(module!==mod||revision!==rev||!from)return null;
 const m=canvas.getScreenCTM(),scale=m?Math.hypot(m.a,m.b):1;
 const near=9/Math.max(.01,scale),tie=.75/Math.max(.01,scale),xy=[point.x,point.y];
 let best=null;
 for(const [target,to] of junctionTargets){
   if(!junctionEligible(key,from,target,to))continue;
   const pos=projectJunction(to.path,xy);
   if(!pos||pos.distance>near)continue;
   if(!best||pos.distance<best.pos.distance-tie)best={from,target,to,pos};
   else if(Math.abs(pos.distance-best.pos.distance)<=tie){
     // Coincident strokes represent the same net, but the longest exposed
     // straight segment is the natural trunk. On distinct axes use the hit.
     const coincident=pos.axis===best.pos.axis&&Math.abs(pos.point[1-pos.axis]-best.pos.point[1-pos.axis])<wireEps;
     if(coincident&&(pos.length>best.pos.length+wireEps||pos.length===best.pos.length&&target===hitKey)||
        !coincident&&target===hitKey)best={from,target,to,pos};
   }
 }
 if(best&&hitKey&&hitKey!==key&&hitKey!==best.target){
   const front=junctionTargets.get(hitKey);
   if(front&&front.owner!==from.owner){
     const frontPos=junctionProjection(front.path,xy,false);
     if(frontPos&&frontPos.distance+tie<best.pos.distance)return null;
   }
 }
 return best;
}
const manualJunctionBudget=()=>({remaining:1600,manual:true});
function showJunctionPreview(e){
 if(!movingJunction)return;
 const marker=canvas.querySelector("[data-junction-preview]");if(!marker)return;
 const hit=e.target.closest?.("[data-route-hit],[data-route]");
 const picked=junctionPick(pt(e),hit?.dataset.routeHit??hit?.dataset.route);
 if(!picked){marker.setAttribute("visibility","hidden");return;}
 marker.setAttribute("cx",picked.pos.point[0]);marker.setAttribute("cy",picked.pos.point[1]);
 marker.setAttribute("visibility","visible");
}
canvas.addEventListener("pointermove",showJunctionPreview);
canvas.addEventListener("pointerleave",()=>canvas.querySelector("[data-junction-preview]")?.setAttribute("visibility","hidden"));
canvas.addEventListener("pointerdown",e=>{
 if(!movingJunction||mode!=="pointer"||e.button!==0||busy)return;
 e.stopImmediatePropagation();e.preventDefault();
 const hit=e.target.closest?.("[data-route-hit],[data-route]");
 const picked=junctionPick(pt(e),hit?.dataset.routeHit??hit?.dataset.route);
 if(!picked){status("请点同一网络、同一驱动上的另一条线（高亮处），按 Esc 取消。",true);return;}
 const {from,to,pos}=picked;
 const solve=anchor=>sharedWireBranch(to.path,from.end,from.normal,from.obstacles,from.used,from.owner,manualJunctionBudget(),anchor);
 let built=solve(pos.point);
 if(!built)for(const slide of [-5,5]){
   const adjacent=[...pos.point];
   adjacent[pos.axis]=wallClamp(pos.position+slide,pos.min,pos.max);
   if(adjacent[pos.axis]===pos.position)continue;
   built=solve(adjacent);if(built)break;
 }
 if(!built){status("该处没有无穿模的 T 形接法；可沿高亮线换个位置。",true);return;}
 const edge=movingJunction.edge;
 movingJunction=null;
 ops([{op:"route_wire",edge,junction:{trunk:to.edge,anchor:built.junction}}]).then(ok=>{
   if(ok)status("T 形接点已移动，网络连接不变。");else{inspector();sketch();}
 });
},true);
let wireStartGesture=null, wireCursor=null;
const pathPoints=points=>points.map(([x,y],i)=>(i?"L ":"M ")+x+" "+y).join(" ");
function sharedWireBranch(trunk, end, normal, obstacles, used, owner, budget, anchor=null){
 const preferred=anchor&&projectJunction(trunk,anchor);
 const guarded=budget.manual?trunk.slice(1).map((q,i)=>{
   const p=trunk[i],g=.35;
   return [Math.min(p[0],q[0])-g,Math.min(p[1],q[1])-g,Math.max(p[0],q[0])+g,Math.max(p[1],q[1])+g];
 }):[];
 const searchObstacles=guarded.length?[...obstacles,...guarded]:obstacles;
 if(anchor&&!preferred)return null;
 let best=null, bestCost=Infinity;
 for(let i=1;i<trunk.length;i++){
   if(preferred&&i!==preferred.segment)continue;
   const a=trunk[i-1],b=trunk[i],h=a[1]===b[1],axis=h?0:1;
   const margin=preferred?Math.min(7,Math.max(4,Math.abs(a[axis]-b[axis])/4)):7;
   const lo=Math.min(a[axis],b[axis])+margin,hi=Math.max(a[axis],b[axis])-margin;
   if(lo>hi)continue;
   // Try actual projected alignments and both ends, not a forced center tap.
   const pos=k=>Math.max(lo,Math.min(hi,k));
   const at=pos(end[axis]);
   const samples=preferred?[preferred.position]:[at,pos(at-wirePitch),pos(at+wirePitch),lo,hi,(lo+hi)/2];
   for(const k of new Set(samples))for(const direction of [1,-1]){
     const q=h?[k,a[1]]:[a[0],k], tangent=h?[0,direction]:[direction,0];
     const far=[10,6].map(step=>[q[0]+tangent[0]*step,q[1]+tangent[1]*step]).find(z=>segmentClear(q,z,obstacles));
     if(!far||!dotIsClear(q,used,owner))continue;
     const tail=exteriorLead(end,normal,obstacles);
     if(!tail)continue;
     const distance=Math.abs(end[0]-q[0])+Math.abs(end[1]-q[1]);
     if(distance>bestCost)continue;
     const base=obstacleRoute(far,tail,tangent,normal,searchObstacles,used,owner,budget,0);
     if(!base)continue;
     const body=compactOrthogonal([q,...base,end]);
     if(!validManualConnector(body,tangent,normal,obstacles))continue;
     const cost=drawnCost(body,used,owner);
     // A T tap must touch the existing trunk exactly once, not draw a loop.
     const on=(p,u,v,d)=>p[d]>=Math.min(u[d],v[d])-wireEps&&p[d]<=Math.max(u[d],v[d])+wireEps;
     const near=(p,z)=>Math.abs(p[0]-z[0])<wireEps&&Math.abs(p[1]-z[1])<wireEps;
     if(body.slice(1).some((z,j)=>trunk.slice(1).some((v,n)=>{
       const u=trunk[n],p=body[j],d=p[1]===z[1]?0:1,e=u[1]===v[1]?0:1;
       if(d!==e){
         const x=d===0?[u[0],p[1]]:[p[0],u[1]];
         return on(x,p,z,d)&&on(x,u,v,e)&&!near(x,q);
       }
       if(Math.abs(p[1-d]-u[1-d])>=wireEps)return false;
       const lo2=Math.max(Math.min(p[d],z[d]),Math.min(u[d],v[d]));
       const hi2=Math.min(Math.max(p[d],z[d]),Math.max(u[d],v[d]));
       if(hi2-lo2>wireEps)return true;
       return hi2>=lo2-wireEps&&Math.abs(lo2-q[d])>=wireEps;
     })))continue;
     if(cost<bestCost){bestCost=cost;best={body,junction:q,segment:i};}
   }
   if(!preferred&&i===10)break;
 }
 return best;
}
function updateWirePreview(){
 const ghost=canvas.querySelector("[data-wire-preview]");
 if(!ghost)return;
 if(!wireCursor||mode!=="wire"||!draft){ghost.removeAttribute("d");return;}
 const a=draft.anchor,[x,y]=wireCursor,N=routeNormals[draft.side??"right"];
 const b=[a[0]+N[0]*12,a[1]+N[1]*12];
 const elbow=N[0]?[b[0],y]:[x,b[1]];
 ghost.setAttribute("d",pathPoints(compactOrthogonal([a,b,elbow,[x,y]])));
}
function validManualConnector(path,sourceSide,targetSide,rects){
 return path.length>=2&&orientedStep(path[0],path[1],sourceSide)&&orientedStep(path.at(-1),path.at(-2),targetSide)&&
   path.slice(1).every((q,i)=>segmentClear(path[i],q,rects));
}
function largeEditorOverview(){
 return !!s&&!liveKdbMode&&!s.focus&&s.cells.length>600;
}
function paintLargeEditorOverview(){
 hideWireTooltip();wireHints.clear();
 drawableWireTaps.clear();drawableWirePins.clear();editableBranches.clear();junctionTargets.clear();
 obscuredManualRoutes.clear();
 canvas.replaceChildren();
 canvas.append(sv("rect",{fill:"transparent","data-blank":"yes","data-view-bg":"yes"}));
 const points=new Map(), boxes=[];
 let xmin=Infinity,ymin=Infinity,xmax=-Infinity,ymax=-Infinity;
 const add=(type,name,kind,x,y,w,h)=>{
   x=Math.round(x);y=Math.round(y);
   const b={type,name,kind,x,y,w,h};
   boxes.push(b);points.set(type+"\0"+name,b);
   xmin=Math.min(xmin,x);ymin=Math.min(ymin,y);
   xmax=Math.max(xmax,x+w);ymax=Math.max(ymax,y+h);
 };
 for(const [i,c] of s.cells.entries()){
   const good=Array.isArray(c.xy)&&c.xy.length===2&&c.xy.every(Number.isFinite);
   const [x,y]=good?c.xy:[220+(i%20)*145,80+Math.floor(i/20)*64];
   add("c",c.name,c.type,x,y,112,34);
 }
 const right=xmax+130,left=xmin-190;
 for(const [i,p] of s.ports.entries()){
   const isOut=p.direction==="output",good=Array.isArray(p.xy)&&p.xy.length===2&&p.xy.every(Number.isFinite);
   const [x,y]=good?p.xy:[isOut?right:left,80+i*48];
   add("p",p.name,p.direction,x,y,92,25);
 }
 const scalar=[],buses=[];
 for(const [a,b,w] of s.edges){
   const u=points.get(a[0]+"\0"+a[1]),v=points.get(b[0]+"\0"+b[1]);
   if(!u||!v)continue;
   const aim=v.x+v.w/2>=u.x+u.w/2;
   (w>1?buses:scalar).push("M"+(u.x+(aim?u.w:0))+" "+Math.round(u.y+u.h/2)+"L"+(v.x+(aim?0:v.w))+" "+Math.round(v.y+v.h/2));
 }
 const layer=document.createDocumentFragment();
 for(const [paths,opacity] of [[scalar,.25],[buses,.46]])if(paths.length){
   layer.append(sv("path",{d:paths.join(""),fill:"none",stroke:paint("label"),opacity,
     "stroke-width":1,"vector-effect":"non-scaling-stroke","pointer-events":"none"}));
 }
 const go=(name)=>{
   if(!largeEditorOverview()||busy)return;
   focus=name;filter="";$("netQuery").value=name;doLoad(mod,true);
 };
 for(const b of boxes){
   const rect=sv("rect",{x:b.x,y:b.y,width:b.w,height:b.h,rx:4,fill:paint("cell"),
      stroke:paint("label"),"stroke-width":1,"vector-effect":"non-scaling-stroke","data-large-cell":b.type==="c"?b.name:undefined});
   if(b.type!=="c")rect.removeAttribute("data-large-cell");
   rect.append(sv("title",{},b.name+" · "+b.kind+"（双击打开邻域）"));
   rect.addEventListener("dblclick",()=>go(b.name));
   layer.append(rect);
   if(b.type==="p")layer.append(txt(b.x+5,b.y+16,b.name,{"pointer-events":"none"}));
 }
 canvas.append(layer);
 bounds=isFinite(xmin)?[xmin-45,ymin-45,Math.max(200,xmax-xmin+90),Math.max(140,ymax-ymin+90)]:[0,0,745,345];
 setView();
}
// A geometry scene remains valid until sketch() replaces it. Selection changes
// touch the old/new bodies and their incident wires, never re-run the router.
let interactionScene=null;
function updatePicked(){
 const scene=interactionScene;
 if(!scene||scene.data!==s||scene.complex||selectedFigure||selectedRoute||arrangedKeys.size){sketch();return;}
 scene.paintPicked();
}
function ownerKey(kind,name){return JSON.stringify([kind,name]);}
function moveOverlay(d,x,y){
 const scene=interactionScene;
 if(!scene||scene.data!==s)return;
 const key=ownerKey(d.port?"p":"c",d.port??d.cell);
 if(!d.preview){
   const nodes=[...(scene.pins.get(key)??[])];
   const body=scene.bodies.get(d.cell);
   if(body)nodes.push(body);
   if(d.cell&&scene.handle)nodes.push(scene.handle);
   const tails=sv("path",{fill:"none",stroke:paint("accent"),"stroke-width":1.75,
     "stroke-dasharray":"4 2","pointer-events":"none","data-editor-only":"yes","data-drag-tails":"yes"});
   canvas.append(tails);
   d.preview={nodes:nodes.map(n=>[n,n.getAttribute("transform")]), tails,ends:scene.ends.get(key)??new Map()};
 }
 const [ox,oy]=d.start,dx=x-ox,dy=y-oy;
 for(const [node,base] of d.preview.nodes)
   node.setAttribute("transform","translate("+dx+" "+dy+")"+(base?" "+base:""));
 // Elastic leads join a moving terminal back to its stationary routed net.
 // Shared trunks, manual bends and hidden wires are not touched.
 const tails=[];
 for(const [ax,ay,side] of d.preview.ends.values()){
   const h=side==="left"||side==="right";
   tails.push("M"+ax+" "+ay+(h?" V"+(ay+dy)+" H"+(ax+dx):" H"+(ax+dx)+" V"+(ay+dy)));
 }
 d.preview.tails.setAttribute("d",tails.join(" "));
}
function retirePreview(d){
 if(d?.frame){cancelAnimationFrame(d.frame);d.frame=0;}
 if(d?.preview){
   for(const [n,base] of d.preview.nodes)if(base==null)n.removeAttribute("transform");else n.setAttribute("transform",base);
   d.preview.tails.remove();d.preview=null;
 }
}
function applyMotion(d,ev){
 d.frame=0;
 if(d!==drag||!ev||d.scene!==interactionScene)return;
 const p=pt(ev),c=d.object;
 const rawX=d.start[0]+p.x-d.x,rawY=d.start[1]+p.y-d.y;
 d.moved ||= Math.hypot(ev.clientX-d.clientX,ev.clientY-d.clientY)>3;
 if(!d.moved)return;
 const before=d.end;
 d.end=pointWithGuides(d,d.port?"port":"cell",d.port??d.cell,rawX,rawY,guideBox(0,0,...(d.port?[0,0]:c.dim)));
 if(!before||before[0]!==d.end[0]||before[1]!==d.end[1])moveOverlay(d,...d.end);
 for(const n of d.guides??[])n.remove();
 d.guides=drawSmartGuides();
}
function sketch(){
 interactionScene=null;
 if(!s) return;
 if(largeEditorOverview()){paintLargeEditorOverview();return;}

 const scene={data:s,bodies:new Map(),pins:new Map(),ends:new Map(),wirePaint:new Map(),handle:null,portRing:null,
   oldCell:selected,oldPort:selectedPort,complex:!!(selectedRoute||selectedFigure||arrangedKeys.size)};
 const push=(map,k,v)=>{let group=map.get(k);if(!group)map.set(k,group=[]);group.push(v);};
 const hidden=hiddenSignalsByModule.get(mod), inks=wireMarksByModule.get(mod);
 const pinInks=inks?.size?new Map():null;
 hideWireTooltip();wireHints.clear();
 canvas.replaceChildren(); const points=new Map(), rowsByCell=new Map(), pinsByCell=new Map();
 const pid=(...k)=>id(...k);
 let mx=700,my=300;
 for(const c of s.cells){
   // The symbol, its pins and the routes share one pin order for this redraw.
   const [x,y]=c.xy, rows=pinRows(c), {left,right,kind}=rows;
   rows.op=inferredOperator(c);
   rowsByCell.set(c,rows);
   const h=Math.max(70,48+Math.max(left.length,right.length)*20);
   c.normalDim=[width,h];
   const stockDimensions=Object.hasOwn(comparatorGlyphs,kind)?[136,88]:rows.ice?[112,dffVariants[kind]?.pins.length===4?164:kind==="DFFR"?136:144]:c.normalDim;
   c.dim=c.geometry?[c.geometry.width,c.geometry.height]:stockDimensions;
   mx=Math.max(mx,x+c.dim[0]+165);my=Math.max(my,y+c.dim[1]+40);
   const arranged=cellPins(c,rows);
   pinsByCell.set(c,arranged);
   for(const {p,x:px,y:py,edge,label} of arranged){
     points.set(pid("c",c.name,p.name),[x+px,Number((y+py).toFixed(6)),{...p,label,side:edge,shape:kind,kind:"cell",cell:c.name,pin:p.name,source:p.direction==="output",target:p.direction!=="output"}]);
   }
 }
 let il=0,ir=0;
 for(const p of s.ports){
   const side=p.direction==="output"?1:0, index=side?ir++:il++;
   const [x,row]=p.xy??[side?mx-116:119,58+29*index],y=Number(row.toFixed(6));p.drawXY=[x,y];
   my=Math.max(my,y+46);
   points.set(pid("p",p.name,p.name),[x,y,{kind:"port",source:!side,target:!!side,net:p.name,width:p.width,range:p.range,direction:p.direction}]);
 }
 for(const k of ["0","1","x","z"])if(s.edges.some(e=>e[0][0]==="k"&&e[0][1]===k)){const y=68+29*il++;points.set(pid("k",k,k),[119,y,{net:"1'b"+k,width:1,source:true,kind:"constant"}]);my=Math.max(my,y+45);}
 let leftEdge=Infinity,rightEdge=-Infinity,topEdge=Infinity,bottomEdge=-Infinity;
 function include(x,y){
   leftEdge=Math.min(leftEdge,x);rightEdge=Math.max(rightEdge,x);
   topEdge=Math.min(topEdge,y);bottomEdge=Math.max(bottomEdge,y);
 }
 for(const c of s.cells){include(...c.xy);include(c.xy[0]+c.dim[0],c.xy[1]+c.dim[1]);}
 for(const f of [...Object.values(s.figures),...(draftFigure?[draftFigure]:[])]){
    include(f.x,f.y);include(f.x+f.width,f.y+f.height);
    mx=Math.max(mx,f.x,f.x+f.width);my=Math.max(my,f.y,f.y+f.height);
 }
 for(const [x,y,p] of points.values()){
   if(p.kind==="port"){
     const extent=MODULE_PORT_WIDTH+MODULE_PORT_LABEL_GAP+MODULE_PORT_BODY_GAP+labelWidth(modulePortLabel(p.net,p))+3;
     include(x+(p.target?extent:-extent),y-9);include(x,y+9);
   }else if(p.kind!=="cell")include(x+(p.target?112:-112),y);
   else{const t=terminalGeometry(x,y,p);include(t.wireX,t.wireY);}
   if(p.label){
     const {anchor,dx,dy,extent}=p.label;
     include(x+dx-(anchor==="start"?0:anchor==="middle"?extent/2:extent),y+dy-13);
     include(x+dx+(anchor==="end"?0:anchor==="middle"?extent/2:extent),y+dy+4);
   }
 }
 addWorldGrid();
 canvas.append(sv("rect",{fill:"transparent","data-blank":"yes","data-view-bg":"yes"}));
 const get=e=>points.get(pid(...e));
 const obstacles=s.cells.map(c=>{
   const [x,y]=c.xy,[w,h]=c.dim,clearance=8;
   return [x-clearance,y-clearance,x+w+clearance,y+h+clearance];
 });
 const tightObstacles=obstacles.map(([l,t,r,b])=>[l+5,t+5,r-5,b-5]);
 const routingBudget={remaining:12000},usedRoutes=[],blockedNets=[];
 const branchBudget={remaining:0,branch:true}, trunks=new Map(), junctions=new Map();
 const joins=s.wire_junctions??{}, drawnEdges=new Map();
 drawableWireTaps.clear();drawableWirePins.clear();editableBranches.clear();junctionTargets.clear();
 obscuredManualRoutes.clear();
 const edgeOwner=(a,b,w,an,bn,meta)=>isWholeEdge(meta,w,an,bn)?JSON.stringify([a,meta?.id??an.net,w]):JSON.stringify([a,b,w]);
 // Reserve valid manual geometry and mandatory pin escape corridors before
 // routing other nets. Edge draw order no longer hides these fixed geometries.
 for(const [index,[a,b,w]] of s.edges.entries()){
   const A=get(a),B=get(b);if(!A||!B)continue;
   const an=A[2],bn=B[2],owner=edgeOwner(a,b,w,an,bn,s.wire_signals?.[index]),key=JSON.stringify([a,b]);
   wireBook(usedRoutes).widths.set(owner,w);
   const ends=[[A,an.side??"right","right"],[B,bn.side??"left","left"]].map(([r,side,normal])=>{
     const g=terminalGeometry(r[0],r[1],r[2]),p=[g.wireX,g.wireY],N=routeNormals[side];
     const q=side===normal?p:[p[0]+12*N[0],p[1]+12*N[1]];
     const lead=exteriorLead(q,N,tightObstacles);
     return {p,q,N,lead};
   });
   const [i,o]=ends,bend=s.wire_routes[key];
   if(bend){
     const spec=bend.tracks?bend:Array.isArray(bend)?{first:"h",tracks:[bend[0],bend[1],o.q[0]-12]}:null;
     if(spec){const path=compactOrthogonal([i.p,...routeBody(...i.q,...o.q,spec),o.p]);
       if(validManualConnector(path,i.N,o.N,tightObstacles)){rememberRoute(usedRoutes,path,owner,true);continue;}}
   }
   for(const {p,q,lead} of ends)if(lead)rememberRoute(usedRoutes,[p,q,lead],owner,true);
 }
 let route=0;
 for(const [index,[a,b,w]] of liveRouteOrder(orderedJunctionEdges(s.edges,joins),joins,get)){const A=get(a),B=get(b);if(!A||!B)continue;
   const netMeta=s.wire_signals?.[index], ink=inks?.get(netMeta?.id);
   const hint=wireHint(netMeta,A[2].net,B[2].net);
   const [sx,sy,an]=A,[tx,ty,bn]=B;
   const {wireX:ax,wireY:ay}=terminalGeometry(sx,sy,an);
   const {wireX:bx,wireY:by}=terminalGeometry(tx,ty,bn);
   const key=JSON.stringify([a,b]),owner=edgeOwner(a,b,w,an,bn,netMeta),bend=s.wire_routes[key],join=joins[key];
   const ss=an.side??"right",ts=bn.side??"left",S=routeNormals[ss],T=routeNormals[ts];
   const outward=(x,y,side,normal)=>side===normal?[x,y]:[x+routeNormals[side][0]*12,y+routeNormals[side][1]*12];
   const [x,y]=outward(ax,ay,ss,"right"),[u,v]=outward(bx,by,ts,"left");
   const matches=filter&&(an.net.toLowerCase().includes(filter)||bn.net.toLowerCase().includes(filter)||String(an.cell??"").toLowerCase().includes(filter)||String(bn.cell??"").toLowerCase().includes(filter));
   const active=matches||selected&&(an.cell===selected||bn.cell===selected);
   let body, blocked=null;
   if(bend?.tracks)body=compactOrthogonal(routeBody(x,y,u,v,bend));
   else if(Array.isArray(bend))body=compactOrthogonal(routeBody(x,y,u,v,{first:"h",tracks:[bend[0],bend[1],u-12]}));
   if(body){
     const check=compactOrthogonal([[ax,ay],...body,[bx,by]]);
     if(!validManualConnector(check,S,T,tightObstacles)){obscuredManualRoutes.add(key);body=null;}
   }
   if(!body)({body,blocked}=autoConnector([x,y],[u,v],S,T,[ax,ay],[bx,by],obstacles,tightObstacles,usedRoutes,owner,routingBudget,route++));
   const whole=isWholeEdge(netMeta,w,an,bn), trunkKey=whole?owner:"";
   const joinKey=join&&JSON.stringify(join.trunk);
   const support=join?drawnEdges.get(joinKey):trunks.get(trunkKey);
   const trunk=support?.owner===owner?support.path:null;
   let branch=!bend&&trunk&&(!blocked||join)?sharedWireBranch(trunk,[bx,by],T,tightObstacles,usedRoutes,owner,
     join?manualJunctionBudget():branchBudget,join?.anchor):null;
   if(branch&&join)blocked=null;
   if(join&&!branch)obscuredManualRoutes.add(key);
   const ordinary=blocked?[]:compactOrthogonal([[ax,ay],...body,[bx,by]]);
   // A real shared trunk is useful only when its added geometry is clean
   // and not a longer U-turn than an ordinary source-to-sink route.
   if(branch&&!join&&(pathCrowding(branch.body,usedRoutes,owner)>pathCrowding(ordinary,usedRoutes,owner)+1||
      drawnCost(branch.body,usedRoutes,owner)>drawnCost(ordinary,usedRoutes,owner)+8))branch=null;
   const full=branch?.body??ordinary;
   const hideRoute=hidden?.size&&(hiddenSignalMatches(hidden,an.net)||hiddenSignalMatches(hidden,bn.net));
   if(full.length){
     rememberRoute(usedRoutes,full,owner);
     const record={key,path:full,owner};
     drawnEdges.set(key,record);
     if(trunkKey&&!join&&!trunk)trunks.set(trunkKey,record);
     if(branch){
       reserveJunction(branch.junction,usedRoutes,owner);
       if(!hideRoute)junctions.set(branch.junction.join(","),{point:branch.junction,w,active,ink});
     }
   }
   const data=blocked?"M "+ax+" "+ay+" L "+blocked[0].join(" ")+" M "+bx+" "+by+" L "+blocked[1].join(" "):
     pathPoints(full);
   for(const [px,py] of blocked?[[ax,ay],[bx,by],...blocked]:full){
     include(px,py);mx=Math.max(mx,px);my=Math.max(my,py);
   }
   if(hideRoute)continue; // Route is still reserved, but cannot be drawn, picked, or tapped.
   if(ink&&pinInks)for(const ep of [a,b]){
     const id=pid(...ep);
     let colors=pinInks.get(id);if(!colors)pinInks.set(id,colors=new Set());
     colors.add(ink);
   }
   if(full.length)junctionTargets.set(key,{edge:[a,b],path:full,owner,whole,end:[bx,by],normal:T,obstacles:tightObstacles,used:usedRoutes,supportKey:branch?support.key:null});
   const current=selectedRoute?.key===key;
   const path=sv("path",{d:data,fill:"none",stroke:ink??(active||current?paint("accent"):paint("wire")),opacity:filter&&!matches&&!current ? .16 : active||current||monochrome||ink ? 1 : .86,"stroke-width":electricalStroke(w,active||current),"stroke-linejoin":"round","data-route":key});
   // Keep per-connection styles and actual drawable terminal anchors in this scene.
   const repaint=()=>{
     const act=matches||selected&&(an.cell===selected||bn.cell===selected);
     path.setAttribute("stroke",ink??(act?paint("accent"):paint("wire")));
     path.setAttribute("opacity",filter&&!matches ? .16 : act||monochrome||ink ? 1 : .86);
     path.setAttribute("stroke-width",electricalStroke(w,!!act));
   };
   if(an.cell)push(scene.wirePaint,an.cell,repaint);
   if(bn.cell&&bn.cell!==an.cell)push(scene.wirePaint,bn.cell,repaint);
   for(const [ep,px,py,side] of [[a,ax,ay,ss],[b,bx,by,ts]]){
     const k=ownerKey(ep[0],ep[1]);
     if(!scene.ends.has(k))scene.ends.set(k,new Map());
     scene.ends.get(k).set(pid(...ep),[px,py,side]);
   }
   if(blocked){
     path.setAttribute("stroke-dasharray","3 3");path.setAttribute("data-route-blocked","true");
     blockedNets.push(an.net+" → "+bn.net);
   }
   if(obscuredManualRoutes.has(key))path.dataset.routeFallback="manual-overlap";
   const extra=blocked?" · 自动走线受阻，调整重叠对象":
     obscuredManualRoutes.has(key)?" · 保存的手动拐点已穿过器件或从反向入线，暂按自动走线显示":"";
   wireHints.set(key,hint+" / "+w+" bit"+extra);
   if(ink)path.dataset.markedWire="true";
   path.setAttribute("aria-label",hint);
   // Visible terminal legs can extend past the existing drag handles.
   // They should still select the wire, without turning into draggable geometry.
   if(mode==="pointer"&&!figureTool)path.addEventListener("pointerdown",e=>{
     if(e.button!==0||busy)return;e.stopPropagation();
     selected="";selectedPort="";selectedFigure="";
     selectedRoute={key,edge:[a,b],net:hint,shared:!!branch};inspector();sketch();
   });
   canvas.append(path);
   if(branch){
     path.dataset.wireBranch="true";
     if(join)path.dataset.manualJunction="true";
     const pathForEdit=compactOrthogonal([[x,y],...trunk.slice(1,branch.segment),...branch.body.slice(0,-1),[u,v]]);
     const trunkStartsAtSource=trunk[0][0]===ax&&trunk[0][1]===ay;
     if(trunkStartsAtSource&&pathForEdit.length>=3&&pathForEdit.length<=10&&validManualConnector(pathForEdit,S,T,tightObstacles))
       editableBranches.set(key,simpleRouteSpec(pathForEdit));
   }
   if(mode==="wire"&&!blocked){
     // Edge width is a count of shared bits, not an ordered bus mapping.
     const net=w>1?(whole?an.net:""):(bn.net&&bn.width===1?bn.net:an.net&&an.width===1?an.net:"");
     const hit=sv("path",{d:data,fill:"none",stroke:"transparent","stroke-width":13,
        "pointer-events":"stroke","data-editor-only":"yes","data-wire-tap":key,style:"cursor:crosshair"});
     drawableWireTaps.set(key,{full,net,width:w,targetKey:pid(...b)});
     hit.addEventListener("pointerdown",e=>{
       if(e.button!==0||busy)return;e.stopPropagation();
       const tap=tapPoint(key,pt(e)); if(tap)wireClick(key,tap);
     });
     canvas.append(hit);
   }
   if(mode==="pointer"&&!figureTool&&branch){
     const hit=sv("path",{d:data,fill:"none",stroke:"transparent","stroke-width":12,
       "pointer-events":"stroke","data-editor-only":"yes","data-route-hit":key});
     hit.addEventListener("pointerdown",e=>{
       if(e.button!==0||busy)return;
       e.stopPropagation();selected="";selectedPort="";selectedFigure="";
       selectedRoute={edge:[a,b],key,net:hint,shared:true};inspector();sketch();
     });
     canvas.append(hit);
   }
   if(mode==="pointer"&&!figureTool&&!branch){
     const selectRoute=(e,d)=>{
       if(e.button!==0||busy)return;e.stopPropagation();selected="";selectedPort="";selectedFigure="";
       selectedRoute={edge:[a,b],key,net:hint};
       if(d&&!liveKdbMode)beginVisualDrag(e,{kind:"route",key,edge:[a,b],...d});
       inspector();sketch();
     };
     const addHit=(P,Q,d,i)=>{
       const hit=sv("path",{d:"M "+P.join(" ")+" L "+Q.join(" "),fill:"none",stroke:"transparent","stroke-width":12,
         "pointer-events":"stroke","data-editor-only":"yes","data-route-hit":key,"data-route-segment":i,
         "data-route-axis":d?.axis??"",style:"cursor:"+(d?(d.axis===0?"ew-resize":"ns-resize"):"pointer")});
       hit.addEventListener("pointerdown",e=>selectRoute(e,d));canvas.append(hit);
     };
     // Only a straight connector acquires a new dogleg. Use the simplified
     // topology for both hit-testing and edits, not hidden/zero-length legs.
     if(blocked){
       addHit([ax,ay],blocked[0],null,"blocked-source");addHit([bx,by],blocked[1],null,"blocked-target");
     }else if(body.length===2){
       const first=x===u?"v":"h", axis=first==="v"?0:1;
       const long=1-axis,start=body[0],end=body[1],run=end[long]-start[long];
       if(Math.abs(run)>10){
         const stub=Math.min(20,Math.abs(run)/3)*Math.sign(run);
         addHit(start,end,{axis,index:1,base:start[axis],min:-99999,max:999999,
           spec:{first,tracks:[start[long]+stub,start[axis],end[long]-stub]}},"straight");
       }else addHit(start,end,null,"short");
     }else if(body.length>2){
       const spec=simpleRouteSpec(body),segments=[];
       for(let i=0;i<body.length-1;i++){
         const P=body[i],Q=body[i+1];
         if(P[0]===Q[0]&&P[1]===Q[1])continue;
         const interior=i>0&&i<body.length-2;
         const axis=P[0]===Q[0]?0:1,index=i-1;
         if(!interior){
           // A terminal leg stays anchored at both its pin and the next elbow.
           // Dragging the middle of that leg inserts a small dogleg instead.
           const along=1-axis, run=Q[along]-P[along];
           if(Math.abs(run)>15&&spec.tracks.length<=3){
             const stub=Math.min(20,Math.abs(run)/4)*Math.sign(run);
             const lead=P[along]+stub,tail=Q[along]-stub,base=P[axis];
             const head=i===0;
             const tracks=head?[lead,base,tail,base,...spec.tracks]:[...spec.tracks,base,lead,base,tail];
             addHit(P,Q,{axis,index:head?1:spec.tracks.length+2,base,min:-99999,max:999999,
               spec:{first:spec.first,tracks}},i);
           }else addHit(P,Q,null,i);
           continue;
         }
         if(spec.tracks.length>7){addHit(P,Q,null,i);continue;}
         let min=-99999,max=999999;
         // For a lone central segment, leave room for both terminal legs.
         if(spec.tracks.length===1){
           const lo=Math.min(body[0][axis],body.at(-1)[axis]),hi=Math.max(body[0][axis],body.at(-1)[axis]);
           if(hi-lo>2){const lead=Math.min(8,(hi-lo)/4);min=lo+lead;max=hi-lead;}
         }
         segments.push([P,Q,{axis,index,base:P[axis],min,max,spec},i]);
       }
       // Give the movable segment precedence when hit areas overlap at a corner.
       for(const [P,Q,d,i] of segments)addHit(P,Q,d,i);
     }
   }
 }
 if(movingJunction?.module===mod&&movingJunction.revision===rev){
   const key=movingJunction.key,from=junctionTargets.get(key);
   for(const [k,to] of junctionTargets){
     if(!junctionEligible(key,from,k,to))continue;
     canvas.append(sv("path",{d:pathPoints(to.path),fill:"none",stroke:"#46a5e9","stroke-width":3,
       "stroke-opacity":.72,"vector-effect":"non-scaling-stroke","pointer-events":"none","data-editor-only":"yes","data-junction-candidate":k}));
   }
   canvas.append(sv("circle",{r:5,fill:"#46a5e9",stroke:paint("background"),"stroke-width":1.2,visibility:"hidden",
     "pointer-events":"none","data-editor-only":"yes","data-junction-preview":"true"}));
 }
 for(const {point:[x,y],w,active,ink} of junctions.values()){
   canvas.append(sv("circle",{cx:x,cy:y,r:Math.max(3,electricalStroke(w,active)*.8),
     fill:monochrome||light?"#000":"#f1f5fb","pointer-events":"none","data-wire-junction":"true"}));
 }
 let blockedHint=$("blockedRouteHint");
 if(blockedNets.length){
   if(!blockedHint){
     blockedHint=document.createElement("p");blockedHint.id="blockedRouteHint";blockedHint.className="warn";
     $("diagnostic").append(blockedHint);
   }
   const message=blockedNets.length+" 条自动走线受阻，虚线短端仍有电气连接。"+(liveKdbMode?"可尝试重新布局。":"请移开重叠器件后重试。");
   if(blockedHint.textContent!==message)blockedHint.textContent=message;
   blockedHint.title=blockedNets.slice(0,8).join(" / ");
 }else blockedHint?.remove();
 let staleHint=$("manualRouteHint");
 if(obscuredManualRoutes.size){
   if(!staleHint){
     staleHint=document.createElement("p");staleHint.id="manualRouteHint";staleHint.className="warn";
     $("diagnostic").append(staleHint);
   }
   const message=obscuredManualRoutes.size+" 条旧手动走线会穿过器件或反向入线，已暂用自动路线显示。旧拐点仍保留。";
   if(staleHint.textContent!==message)staleHint.textContent=message;
 }else staleHint?.remove();
 function paintBody(c){
   const [x,y]=c.xy,[w,h]=c.dim;const on=c.name===selected;
   const g=sv("g",{"data-cell":c.name});
   const [nw,nh]=c.normalDim, original={...c,xy:[0,0],dim:c.normalDim};
   const scaled=sv("g",{transform:"translate("+x+" "+y+") scale("+w/nw+" "+h/nh+")"});
   const rows=rowsByCell.get(c), op=rows.op;
   const symbol=rows.kind?logicSymbol(original,on,rows):op?inferredSymbol(original,on,rows,op):null;
   if(symbol&&op){
     symbol.dataset.rtlOperator=c.type;
     symbol.dataset.rtlShape=op.shape;
     if(c.rtl_symbol)symbol.dataset.rtlStock=c.rtl_symbol.kind;
   }
   if(symbol)for(const ink of symbol.querySelectorAll("[stroke]"))ink.setAttribute("vector-effect","non-scaling-stroke");
   const captions=symbol?[...symbol.querySelectorAll("text")]:[];
   for(const node of captions)node.remove();
   if(symbol){scaled.append(symbol);g.append(scaled);}
   else g.append(moduleBox(c,on));
   for(const caption of captions){
     const atX=Number(caption.getAttribute("x")),atY=Number(caption.getAttribute("y"));
     const size=Number(caption.getAttribute("font-size"))||13;
     const labelWidth=caption.textContent.length*size*.62;
     // Keep type captions at the symbol's scaled anchor, but don't squeeze
     // the glyphs into a smaller body. The full type is always in the tooltip.
     if(w*.43<labelWidth+8||h*.38<size+5)continue;
     caption.setAttribute("x",x+atX*w/nw);caption.setAttribute("y",y+atY*h/nh);
     caption.setAttribute("data-role","symbol-caption");caption.setAttribute("pointer-events","none");g.append(caption);
   }
   if(symbol){
     const budget=Math.max(2,Math.min(21,Math.floor((w-4)/7.3)));
     const labelY=y+Math.min(17,Math.max(10,17*h/nh));
     g.append(txt(x+w/2,labelY,short(c.rtl_symbol?.native?c.rtl_symbol.label:op?op.label:c.name,budget),{"text-anchor":"middle",fill:on?paint("accent"):paint("instance"),
       "font-size":12,"data-role":"instance-label","pointer-events":"none"}));
     if(rows.ice&&h>=58){
       const top=31*h/nh,bottom=(nh-3)*h/nh;
       for(const line of [67*h/nh+5,bottom-3,top+18]){
         if(line-16<top||line+2>bottom)continue;
         const span=[w*28/nw+6,w*142/nw-7];
         for(const item of pinsByCell.get(c)??[]){
           const {label,x:px,y:py,w:tw}=item;
           if(Math.abs(py+label.dy-line)>14)continue;
           const tx=px+label.dx;
           if(item.edge==="left"&&label.anchor==="start")span[0]=Math.max(span[0],tx+tw+5);
           if(item.edge==="right"&&label.anchor==="end")span[1]=Math.min(span[1],tx-tw-5);
         }
         const caption=dffVariants[rows.kind]?.caption??"DFF", size=dffVariants[rows.kind]?11:17;
         if(span[1]-span[0]>=Math.max(39,caption.length*size*.62+5)){
           g.append(txt(x+(span[0]+span[1])/2,y+line,caption,{"text-anchor":"middle",
             fill:on?paint("accent"):paint("outline"),"font-size":size,"font-weight":"bold","data-role":"register-caption","pointer-events":"none"}));
           break;
         }
       }
     }
   }else{
     const label=fitModuleLabel(liveKdbMode?(c.display_name||c.name):c.name,"",w-16);
     if(label)g.append(txt(x+8,y+17,label,{
       fill:paint("title"),"font-size":12,"font-weight":600,"data-role":"instance-label","pointer-events":"none"}));
   }
   const native=c.rtl_symbol?.native?c.rtl_symbol:null;
   g.append(sv("title",{},(native?native.label+" | official Verdi NPI RTL class (not a technology cell)"+(native.reset?" · reset value unspecified":"")+"\n":op?op.name+(c.rtl_symbol?.signed?" (signed)":"")+" | inferred RTL operator (not a technology cell)\n":"")+(liveKdbMode?(c.display_name||c.name):c.name)+" : "+(liveKdbMode?(c.verdi_definition||c.verdi_cell_class||c.type):c.type)));
   g.style.cursor=mode==="wire"?"crosshair":"grab";
   g.addEventListener("pointerdown",e=>{if(e.button!==0||mode==="wire"||figureTool||busy)return;e.stopPropagation();selected=c.name;selectedFigure="";selectedRoute=null;if(liveKdbMode){inspector();return;}const k=pt(e);drag={cell:c.name,x:k.x,y:k.y,clientX:e.clientX,clientY:e.clientY,start:c.xy.slice(),moved:false,scene,object:c};canvas.setPointerCapture(e.pointerId);inspector();updatePicked();drag.scene=interactionScene;});
   g.addEventListener("dblclick",()=>{if(c.child&&!figureTool&&mode==="pointer")drill(c);});
   return g;
 }
 for(const c of s.cells){const g=paintBody(c);canvas.append(g);scene.bodies.set(c.name,g);}
 for(const [key,[x,y,p]] of points){
   const [kind,name,pn]=JSON.parse(key);
   const label=kind==="c"?pn:(p.net||name);
   const g=terminal(key,x,y,p,label,kind,pinInks?.get(key));
   if(kind==="p"){
     g.dataset.modulePort=name;

   }
   if(kind==="k")g.setAttribute("data-pin","k:"+name);
   g.append(sv("title",{},(p.cell?p.cell+".":"")+signalLabel(label,p)+(p.net?" → "+p.net:"")));
   if(mode==="wire"){
     const {wireX,wireY}=terminalGeometry(x,y,p);
     drawableWirePins.set(key,{...p,anchor:[wireX,wireY],side:p.side??(p.source?"right":"left")});
     g.dataset.wirePinKey=key;
   }
   g.style.cursor=mode==="wire"?"crosshair":kind==="p"?"grab":"pointer";
   g.addEventListener("pointerdown",e=>{
     if(e.button!==0||figureTool)return;
     e.stopPropagation();
     if(mode==="wire"){
       if(busy)return;
       const pin=drawableWirePins.get(key);
       if(!draft)wireStartGesture={key,clientX:e.clientX,clientY:e.clientY};
       const q=pt(e);wireCursor=[q.x,q.y];
       wireClick(key,pin);return;
     }
     if(kind==="p"){
       if(busy)return;
       const k=pt(e);selected="";selectedFigure="";selectedRoute=null;selectedPort=name;
       if(liveKdbMode){inspector();return;}
       drag={port:name,x:k.x,y:k.y,clientX:e.clientX,clientY:e.clientY,start:[x,y],moved:false,scene,object:s.ports.find(p=>p.name===name)};
       canvas.setPointerCapture(e.pointerId);inspector();updatePicked();drag.scene=interactionScene;
     }else if(kind==="c"){selected=p.cell;selectedFigure="";selectedRoute=null;inspector();updatePicked();}
   });
   canvas.append(g);push(scene.pins,ownerKey(kind,name),g);
 }
 for(const [key,f] of Object.entries(s.figures))renderFigure(key,f);
 if(draftFigure)renderFigure("",draftFigure);
 if(mode==="wire"&&draft){
   canvas.append(sv("path",{fill:"none",stroke:paint("accent"),"stroke-width":1.5,
     "stroke-dasharray":"4 3","pointer-events":"none","data-editor-only":"yes","data-wire-preview":"yes"}));
   updateWirePreview();
 }
 function pickedHandles(){
 scene.handle?.remove();scene.portRing?.remove();scene.handle=null;scene.portRing=null;
 if(selectedPort){
   const port=s.ports.find(p=>p.name===selectedPort),parent=scene.pins.get(ownerKey("p",selectedPort))?.[0];
   if(parent&&port?.drawXY){
     scene.portRing=sv("circle",{cx:port.drawXY[0],cy:port.drawXY[1],r:8.5,fill:"none",stroke:paint("accent"),"stroke-width":2,"pointer-events":"none","data-editor-only":"yes"});
     parent.append(scene.portRing);
   }
 }
 const picked=s.cells.find(c=>c.name===selected);
 if(picked&&mode==="pointer"&&!figureTool){
    const handle=visualHandle(picked.xy[0]+picked.dim[0],picked.xy[1]+picked.dim[1],"调整实例尺寸");
    handle.dataset.resizeCell=picked.name;
    handle.addEventListener("pointerdown",e=>{
      if(e.button!==0||busy)return;e.stopPropagation();
      beginVisualDrag(e,{kind:"resize",name:picked.name,start:picked.dim.slice(),locked:picked.geometry?.locked??false});
    });
    canvas.append(handle);scene.handle=handle;
 }
 }
 pickedHandles();
 scene.paintPicked=()=>{
   const prev=scene.oldCell;
   if(prev!==selected){
     const repaint=new Set();
     for(const name of [prev,selected]){
       if(!name)continue;
       const old=scene.bodies.get(name),cell=s.cells.find(c=>c.name===name);
       if(old&&cell){const next=paintBody(cell);old.replaceChildren(...next.childNodes);}
       for(const fn of scene.wirePaint.get(name)??[])repaint.add(fn);
     }
     for(const fn of repaint)fn();
   }
   if(prev!==selected||scene.oldPort!==selectedPort)pickedHandles();
   scene.oldCell=selected;scene.oldPort=selectedPort;
 };
 interactionScene=scene;
 showArrangement();drawSmartGuides();
 dims=[Math.max(mx+45,rightEdge+30),my+45];
 const W=Math.max(680,rightEdge-leftEdge+56),H=Math.max(340,bottomEdge-topEdge+72);
 bounds=isFinite(leftEdge)?[(leftEdge+rightEdge-W)/2,(topEdge+bottomEdge-H)/2,W,H]:[0,0,745,345];
 setView();
}
function txtHtml(tag,value){const el=document.createElement(tag);el.textContent=value;return el;}
function field(parent,label,type,value,onChange,min,max,step=1){
 const lab=txtHtml("label",label);lab.className="visual-field";const el=document.createElement("input");
 el.type=type;el.setAttribute("aria-label",label);
 if(type==="checkbox")el.checked=value;else el.value=value;
 if(type==="number"){el.min=min;el.max=max;el.step=step;el.required=true;}
 el.onchange=()=>{if(el.reportValidity())onChange(type==="checkbox"?el.checked:type==="number"?el.valueAsNumber:el.value);};
 lab.append(el);parent.append(lab);return el;
}
function visualHandle(x,y,label){
 const scale=Math.max(.6,Math.min(2.4,1/(canvas.getScreenCTM()?.a||1))), half=5*scale;
 const h=sv("rect",{x:x-half,y:y-half,width:2*half,height:2*half,rx:1.5,fill:paint("background"),stroke:paint("accent"),"stroke-width":1.5,"vector-effect":"non-scaling-stroke","data-editor-only":"yes",style:"cursor:nwse-resize","aria-label":label});
 h.append(sv("title",{},label));return h;
}
function figureInspector(place,key){
 const f=s.figures[key], update=patch=>ops([{op:"annotation",id:key,value:{...f,...patch}}]);
 place.append(txtHtml("h3",figureNames[f.kind]+" · 标注"));
 if(f.kind==="text"){
   const label=txtHtml("label","文本内容"), inp=document.createElement("textarea");
   inp.rows=4;inp.maxLength=1000;inp.value=f.text;inp.placeholder="输入说明文字";inp.id="figureText";
   inp.onchange=()=>update({text:inp.value});label.append(inp);place.append(label);
 }
 const lab=txtHtml("label","线型"), style=document.createElement("select");style.setAttribute("aria-label","线型");
 for(const [key,value] of [["solid","实线"],["dash","虚线"],["dot","点线"]])style.append(new Option(value,key,false,key===f.style));
 style.onchange=()=>update({style:style.value});lab.append(style);place.append(lab);
 field(place,"线宽","number",f.stroke,n=>update({stroke:n}),.5,12,.5);
 const horizontal=f.kind==="line"?"横向长度":"宽度", vertical=f.kind==="line"?"纵向长度":"高度", min=f.kind==="line"?-10000:8;
 field(place,horizontal,"number",Math.round(f.width),n=>update({width:n}),min,10000);
 field(place,vertical,"number",Math.round(f.height),n=>update({height:n}),min,10000);
 place.append(btn("删除标注",()=>removeSelection()));
}
function renderFigure(key,f){
 const g=sv("g",{"data-figure":key,style:"cursor:"+(mode==="pointer"&&!figureTool?"move":"default")});
 const active=key&&key===selectedFigure;
 const attrs={stroke:paint(active?"accent":"label"),"stroke-width":f.stroke+(monochrome&&active ? .6 : 0),fill:"none","stroke-linecap":"round","stroke-linejoin":"round"};
 if(f.style!=="solid")attrs["stroke-dasharray"]=(f.style==="dash"?[f.stroke*4,f.stroke*2]:[f.stroke*.4,f.stroke*2.6]).join(" ");
 const {x,y,width:w,height:h}=f;
 if(f.kind==="line"){
   if(key)g.append(sv("line",{x1:x,y1:y,x2:x+w,y2:y+h,stroke:"transparent","stroke-width":14,"data-editor-only":"yes"}));
   g.append(sv("line",{x1:x,y1:y,x2:x+w,y2:y+h,...attrs}));
 }else if(f.kind==="ellipse")g.append(sv("ellipse",{cx:x+w/2,cy:y+h/2,rx:w/2,ry:h/2,...attrs,fill:monochrome?"none":"transparent","pointer-events":"all"}));
 else {
   g.append(sv("rect",{x,y,width:w,height:h,rx:f.kind==="text"?2:0,...attrs,fill:monochrome?"none":"transparent","pointer-events":"all"}));
   if(f.kind==="text"&&w>10&&h>10){
     const window=sv("svg",{x:x+5,y:y+4,width:w-10,height:h-8,overflow:"hidden","pointer-events":"none"});
     const lines=f.text.split("\n").flatMap(line=>{
       const rows=[];let row="",used=0;
       for(const ch of line){const size=ch.codePointAt(0)>255?13:8;if(used+size>w-10&&row){rows.push(row);row="";used=0;}row+=ch;used+=size;}
       rows.push(row);return rows;
     });
     lines.slice(0,Math.ceil(h/17)).forEach((line,i)=>window.append(txt(0,13+i*17,line,{"xml:space":"preserve","pointer-events":"none"})));
     g.append(window);
   }
 }
 if(key&&mode==="pointer"&&!figureTool)g.addEventListener("pointerdown",e=>{
   if(e.button!==0||busy)return;e.stopPropagation();selected="";selectedRoute=null;selectedFigure=key;
   beginVisualDrag(e,{kind:"moveFigure",key,start:{...f}});
   inspector();sketch();
 });
 if(key&&mode==="pointer"&&!figureTool)g.addEventListener("dblclick",()=>{if(f.kind==="text")$("figureText")?.focus();});
 if(!key)g.dataset.editorOnly="yes";
 canvas.append(g);
 if(active&&mode==="pointer"&&!figureTool){
   const handle=visualHandle(x+w,y+h,"调整标注尺寸");handle.dataset.resizeFigure=key;
   handle.addEventListener("pointerdown",e=>{
      if(e.button!==0||busy)return;e.stopPropagation();
      beginVisualDrag(e,{kind:"resizeFigure",key,start:{...f}});
   });
   canvas.append(handle);
   if(f.kind==="line"){
      const from=visualHandle(x,y,"移动直线起点");from.dataset.resizeFigureStart=key;
      from.addEventListener("pointerdown",e=>{
         if(e.button!==0||busy)return;e.stopPropagation();
         beginVisualDrag(e,{kind:"resizeStart",key,start:{...f}});
      });
      canvas.append(from);
   }
 }
}
function beginVisualDrag(e,data){
 stopCamera();fitted=false;
 const q=pt(e);
 drag={visual:true,...data,x:q.x,y:q.y,clientX:e.clientX,clientY:e.clientY,moved:false};
 canvas.setPointerCapture(e.pointerId);
}
const clamp=(value,lo,hi)=>Math.min(hi,Math.max(lo,value));
function resizeDims(w,h,targetW,targetH,locked,axis){
 if(!locked)return [Math.round(clamp(targetW,48,3000)),Math.round(clamp(targetH,35,3000))];
 const ratio=clamp(axis===0?targetW/w:targetH/h,Math.max(48/w,35/h),Math.min(3000/w,3000/h));
 return [clamp(w*ratio,48,3000),clamp(h*ratio,35,3000)];
}
function updateVisualDrag(e){
 const d=drag, p=pt(e), dx=p.x-d.x,dy=p.y-d.y;
 const travel=d.kind==="route"?Math.abs(d.axis===0?e.clientX-d.clientX:e.clientY-d.clientY):
   Math.hypot(e.clientX-d.clientX,e.clientY-d.clientY);
 d.moved||=travel>3;
 if(!d.moved)return;
 if(d.kind==="createFigure"){
   const [x,y]=d.start,u=locate(p.x),v=locate(p.y);
   Object.assign(draftFigure,figureTool==="line"?{x,y,width:clamp(u-x,-10000,10000),height:clamp(v-y,-10000,10000)}:
     {x:Math.min(x,u),y:Math.min(y,v),width:clamp(Math.abs(u-x),8,10000),height:clamp(Math.abs(v-y),8,10000)});
 }else if(d.kind==="resize"){
   const cell=s.cells.find(c=>c.name===d.name);if(!cell)return;
   const [w,h]=d.start,tw=locate(w+dx),th=locate(h+dy);
   const [width,height]=resizeDims(w,h,tw,th,d.locked,Math.abs(dx/w)>=Math.abs(dy/h)?0:1);
   cell.geometry={width,height,locked:d.locked};
 }else if(d.kind==="route"){
   const tracks=d.spec.tracks.slice();
   tracks[d.index]=routeDelta(d,d.axis===0?dx:dy);
   s.wire_routes[d.key]={first:d.spec.first,tracks};
 }else{
   const f=d.start;
   const [x,y]=d.kind==="moveFigure"?pointWithGuides(d,"figure",d.key,f.x+dx,f.y+dy,guideBox(0,0,f.width,f.height)):
     [locate(f.x+dx),locate(f.y+dy)];
   const w=locate(f.x+f.width+dx)-f.x,h=locate(f.y+f.height+dy)-f.y;
   const signed=(n)=>snapGrid?Math.round(n/gridStep)*gridStep:n;
   s.figures[d.key]={...f,...(d.kind==="moveFigure"?{x,y}:d.kind==="resizeStart"?
     {x,y,width:clamp(f.x+f.width-x,-10000,10000),height:clamp(f.y+f.height-y,-10000,10000)}:
     {width:clamp(f.kind==="line"?signed(f.width+dx):w,f.kind==="line"?-10000:8,10000),
      height:clamp(f.kind==="line"?signed(f.height+dy):h,f.kind==="line"?-10000:8,10000)})};
 }
 sketch();
}
async function finishVisualDrag(d){
 if(d.kind==="createFigure"){
   const f=draftFigure;draftFigure=null;
   if(!f)return;
   if(!d.moved){f.width=f.kind==="text"?160:110;f.height=f.kind==="line"?0:64;}
   if(f.kind==="line"&&f.width===0&&f.height===0){f.width=1;}
   const key="figure_"+crypto.randomUUID().replaceAll("-","");
   selectedFigure=key;setMode("pointer");
   if(await ops([{op:"annotation",id:key,value:f}])&&f.kind==="text")$("figureText")?.focus();
   return;
 }
 if(!d.moved)return;
 if(d.kind==="resize"){
   const c=s.cells.find(c=>c.name===d.name);
   if(c)ops([{op:"resize_cell",cell:c.name,...c.geometry}]);
 }else if(d.kind==="route")ops([{op:"route_wire",edge:d.edge,bend:s.wire_routes[d.key]}]);
 else ops([{op:"annotation",id:d.key,value:s.figures[d.key]}]);
}
function chooseFigure(kind){
 setMode("pointer");
 arrangedKeys.clear();figureTool=kind;$("figureTool").value=kind;selectedPort="";
 if(!kind)return;
 $("empty").hidden=true;selected="";selectedFigure="";selectedRoute=null;
 status("拖动画出"+figureNames[kind]+"，或单击放置默认大小");inspector();sketch();
}
function copyCanvasSelection(){
 const figure=s.figures[selectedFigure], c=s.cells.find(c=>c.name===selected);
 if(figure){
   canvasClipboard={kind:"figure",data:structuredClone(figure),count:0};
   status("已复制"+figureNames[figure.kind]);return true;
 }
 if(c&&!s.verdi_snapshot){
   // A pasted cell is independent; never clone its wires or pin assignments.
   canvasClipboard={kind:"cell",type:c.type,name:c.name,xy:c.xy.slice(),geometry:c.geometry&&{...c.geometry},count:0};
   status("已复制实例 "+c.name+" · 粘贴后引脚未连接");return true;
 }
 return false;
}
async function pasteCanvasSelection(){
 const clip=canvasClipboard;
 if(!clip||busy||drag)return;
 arrangedKeys.clear();selectedPort="";
 const offset=(snapGrid?gridStep*Math.max(1,Math.ceil(24/gridStep)):24)*((clip.count%8)+1);
 const shifted=n=>Math.min(999999,locate(n+offset));
 const previous={selected,selectedFigure,selectedRoute,focus,filter,query:$("netQuery").value};
 let rows=[], success="";
 if(clip.kind==="figure"){
   const id="figure_"+crypto.randomUUID().replaceAll("-","");
   selected="";selectedRoute=null;selectedFigure=id;
   rows=[{op:"annotation",id,value:{...clip.data,x:shifted(clip.data.x),y:shifted(clip.data.y)}}];
   success="已粘贴"+figureNames[clip.data.kind];
 }else{
   if(s.verdi_snapshot||!s.types.includes(clip.type)){status("当前模块不能放置这个实例。",true);return;}
   const prefix=(/^[A-Za-z_]/.test(clip.name)?clip.name:"u_"+clip.name).replace(/[^A-Za-z0-9_$]/g,"_").slice(0,220)+"_copy";
   const taken=new Set(s.cells.map(c=>c.name));let i=1,name=prefix;
   if(s.total_cells>s.cells.length)name=prefix+"_"+crypto.randomUUID().slice(0,8);
   else while(taken.has(name))name=prefix+(++i);
   selected=name;selectedFigure="";selectedRoute=null;
   rows=[{op:"cell",name,type:clip.type,x:shifted(clip.xy[0]),y:shifted(clip.xy[1])}];
   if(clip.geometry)rows.push({op:"resize_cell",cell:name,...clip.geometry});
   if(focus){
     focus=s.total_cells>=600?name:"";filter="";$("netQuery").value=focus;
   }
   success="已粘贴 "+name+" · 引脚未连接";
 }
 setMode("pointer");
 if(await ops(rows)){
   clip.count++;
   status(success+" · rev "+rev);
 }else{
   const message=$("status").textContent;
   selected=previous.selected;selectedFigure=previous.selectedFigure;selectedRoute=previous.selectedRoute;
   if(focus!==previous.focus){focus=previous.focus;filter=previous.filter;$("netQuery").value=previous.query;await doLoad(mod);}
   else{sketch();inspector();}
   status(message,true);
 }
}
async function removeSelectedPort(){
 if(busy||!s||s.verdi_snapshot||!selectedPort)return;
 const port=selectedPort;
 if(s.edges.some(([a,b])=>[a,b].some(ep=>ep[0]==="p"&&ep[1]===port))&&
    !confirm("删除端口 "+port+"？此模块内仍使用的网络会保留，但不再是对外端口。"))return;
 selectedPort="";
 if(!await ops([{op:"remove_port",port}])){selectedPort=port;inspector();sketch();}
}
async function disconnectSelectedWire(){
 if(!selectedRoute||!s||busy)return;
 if(s.verdi_snapshot){status("Verdi RTL 快照是只读的，不能删除连线。",true);return;}
 const route=selectedRoute;
 if(await ops([{op:"disconnect_wire",edge:route.edge}])){
   selectedRoute=null;inspector();sketch();
   status("已断开选中的连线。可用撤销按钮"+(shortcuts.labelFor("undo")==="未设置"?"": "或 "+shortcuts.labelFor("undo"))+" 恢复。");
 }
}
function removeSelection(){
 if(busy||!s)return;
 if(arrangedKeys.size){status("先取消多选，再删除单个对象。");return;}
 if(selectedPort&&!s.verdi_snapshot){removeSelectedPort();return;}
 if(selectedFigure){const key=selectedFigure;selectedFigure="";ops([{op:"annotation",id:key,value:null}]);}
 else if(selected&&!s.verdi_snapshot){const key=selected;selected="";ops([{op:"remove_cell",cell:key}]);}
 else if(selectedRoute){disconnectSelectedWire();}
}
$("figureTool").onchange=()=>chooseFigure($("figureTool").value);
const shortcuts=createShortcutPanel();
$("canvasKeys").onclick=()=>shortcuts.open();
$("editShortcuts").onclick=()=>{$("settingsDialog").close();shortcuts.open();};
// Navigate the camera, not design geometry. Only the focused SVG owns these keys.
const keyPanVector={panLeft:[-1,0],panRight:[1,0],panUp:[0,-1],panDown:[0,1]};
let keyNavPending=false, definitionTrail=[];
function handleViewKey(e,action){
 if(!s||shownView!=="schematic"||drag||busy||!canvas.contains(document.activeElement)||
    !canvas.contains(e.target)||e.target.closest?.('button,a,summary,[role="button"],[role="textbox"],input,select,textarea,[contenteditable]'))return false;
 const v=Object.hasOwn(keyPanVector,action)?keyPanVector[action]:null;
 if(v){
   const m=canvas.getScreenCTM();if(!m||!(m.a>0&&m.d>0))return false;
   e.preventDefault();stopCamera();fitted=false;
   box[0]+=v[0]*48/m.a;box[1]+=v[1]*48/m.d;setView();return true;
 }
 const down=action==="enter", up=action==="parent";
 if(!down&&!up)return false;
 if(liveKdbMode){
   const target=down?s.cells.find(c=>c.name===selected)?.live_scope:liveParent.get(liveActive);
   if(!target)return false;
   e.preventDefault();if(!e.repeat)loadLiveScope(target);
   return true;
 }
 const c=down&&!arrangedKeys.size&&mode==="pointer"&&!figureTool&&s.cells.find(c=>c.name===selected&&c.child);
 if(down&&!c || up&&!(activeInstance?.length || (activeInstance===null&&definitionTrail.length)))return false;
 e.preventDefault();
 if(e.repeat||keyNavPending)return true;
 const seq=navSeq,path=activeInstance;
 keyNavPending=true;
 (async()=>{
   if(path===null){
     if(down){
       if(definitionTrail.length>=32||c.type===mod||definitionTrail.includes(c.type))return;
       await drill(c);
     }else await navigate(definitionTrail.at(-1),null,definitionTrail.slice(0,-1));
   }else{
     const next=down?[...path,c.name]:path.slice(0,-1);
     if(next.length>32)return;
     // Resolve actual instance paths; never guess a parent from the module type.
     const branch=await fetchBranch(next,0);
     if(seq!==navSeq)return;
     await navigate(branch.module,next);
   }
 })().catch(err=>{if(seq===navSeq)status(err.message,true);}).finally(()=>{keyNavPending=false;});
 return true;
}
document.addEventListener("keydown",e=>{
 if(e.defaultPrevented||e.isComposing||e.keyCode===229||e.getModifierState?.("AltGraph")||editorParked()||
    document.querySelector("dialog[open]")||e.target.closest?.("input,textarea,select,[contenteditable],[role=textbox]"))return;
 if(e.key==="Enter"&&e.target.closest?.("button,a,summary,[role=button]"))return;
 const cancel=e.key==="Escape";
 const action=cancel?"":shortcuts.actionFor(e);
 if(handleViewKey(e,action))return;
 if(liveKdbMode){
   if(["save","undo","paste"].includes(action)){e.preventDefault();return;}
   if(!s)return;
   if(action==="fit"){e.preventDefault();fit(true);}
   if(cancel){
     selected="";selectedPort="";selectedRoute=null;hideWireTooltip();inspector();sketch();
   }
   return;
 }
 if(action==="save"){e.preventDefault();if(!e.repeat)$("save").click();return;}
 if(s&&shownView==="schematic"&&!drag&&!busy){
   if(action==="undo"){e.preventDefault();if(!e.repeat)undoCanvas();return;}
   if(action==="copy"&&!e.repeat&&document.getSelection()?.isCollapsed!==false&&copyCanvasSelection()){
     e.preventDefault();return;
   }
   if(action==="paste"&&canvasClipboard){e.preventDefault();if(!e.repeat)pasteCanvasSelection();return;}
 }
 if(!s||shownView!=="schematic")return;
 if(drag&&cancel){if(drag.cell||drag.port){retirePreview(drag);drag=null;clearGuides();return;}drag=null;draftFigure=null;clearGuides();setMode("pointer");doLoad(mod);return;}
 if(drag||busy)return;
 if((action==="mark"||action==="unmark")&&mode==="pointer"&&selectedRoute){
   if(!e.repeat&&changeWireMark(action==="mark"))e.preventDefault();return;
 }
 if(cancel){e.preventDefault();arrangedKeys.clear();selected="";selectedPort="";selectedFigure="";selectedRoute=null;setMode("pointer");inspector();return;}
 const run={
   pointer:()=>$("pointer").click(),wire:()=>$("wire").click(),fit:()=>fit(true),
   line:()=>chooseFigure("line"),rectangle:()=>chooseFigure("rect"),ellipse:()=>chooseFigure("ellipse"),text:()=>chooseFigure("text"),
   remove:removeSelection,rename:()=>{const input=$("instanceRename");if(input){if(shell.classList.contains("hide-right"))togglePanel("right",true);input.focus();input.select();}}
 }[action];
 if(run){e.preventDefault();if(action!=="remove"||!e.repeat)run();}
});
function arrangementKey(kind,name){return JSON.stringify([kind,name]);}
function arrangementObjects(){
 if(!s)return [];
 const result=[];
 for(const [kind,name] of arrangedKeys.values()){
    let x,y,w=0,h=0,anchorX,anchorY,figure=null;
    if(kind==="cell"){
      const cell=s.cells.find(c=>c.name===name);if(!cell||!cell.dim)continue;
      [x,y]=cell.xy;[w,h]=cell.dim;[anchorX,anchorY]=[x,y];
    }else if(kind==="port"){
      const port=s.ports.find(p=>p.name===name);if(!port||!port.drawXY)continue;
      [x,y]=port.drawXY;[anchorX,anchorY]=[x,y];
    }else{
      figure=s.figures[name];if(!figure)continue;
      [anchorX,anchorY]=[figure.x,figure.y];
      x=Math.min(figure.x,figure.x+figure.width);y=Math.min(figure.y,figure.y+figure.height);
      w=Math.abs(figure.width);h=Math.abs(figure.height);
    }
    result.push({kind,name,figure,anchorX,anchorY,x,y,w,h});
 }
 return result;
}
function showArrangement(){
 const items=arrangementObjects();
 $("arrangeObjects").textContent=items.length>1?"对齐 · "+items.length:"对齐";
 $("arrangeObjects").disabled=items.length<2;
 for(const o of items){
   const shape=o.kind==="port"?sv("circle",{cx:o.x,cy:o.y,r:9}):
     sv("rect",{x:o.x-4,y:o.y-4,width:o.w+8,height:o.h+8});
   for(const [k,v] of Object.entries({fill:"none",stroke:paint("accent"),"stroke-width":1.5,
     "stroke-dasharray":"5 3","vector-effect":"non-scaling-stroke","pointer-events":"none","data-editor-only":"yes","data-alignment-selection":o.name}))
      shape.setAttribute(k,v);
   canvas.append(shape);
 }
}
function addToArrangement(target){
 const candidate=target.closest("[data-cell],[data-figure],[data-module-port]");
 if(!candidate)return false;
 const chosen=candidate.dataset.cell?["cell",candidate.dataset.cell]:
              candidate.dataset.modulePort?["port",candidate.dataset.modulePort]:
              ["figure",candidate.dataset.figure];
 if(!chosen[1])return false;
 const k=arrangementKey(...chosen);
 const initial=selected?["cell",selected]:selectedPort?["port",selectedPort]:selectedFigure?["figure",selectedFigure]:null;
 if(!arrangedKeys.size&&initial&&arrangementKey(...initial)!==k)arrangedKeys.set(arrangementKey(...initial),initial);
 if(arrangedKeys.has(k))arrangedKeys.delete(k);
 else if(arrangedKeys.size<200)arrangedKeys.set(k,chosen);
 else {status("每次最多对齐 200 个对象。",true);return true;}
 selected=selectedPort=selectedFigure="";selectedRoute=null;draft=null;
 inspector();sketch();return true;
}
function arrangementPlan(items,action){
 const horiz=["left","center","right","distribute-x"].includes(action);
 const axis=horiz?"x":"y",extent=horiz?"w":"h";
 const lo=Math.min(...items.map(o=>o[axis]));
 const hi=Math.max(...items.map(o=>o[axis]+o[extent]));
 const shifts=new Map();
 if(action.startsWith("distribute")){
   if(items.length<3)throw Error("等距分布至少需要选择三个对象。");
   const ordered=items.slice().sort((a,b)=>a[axis]-b[axis]||a[extent]-b[extent]||a.name.localeCompare(b.name));
   const start=ordered[0][axis], last=ordered.at(-1), end=last[axis]+last[extent];
   const total=ordered.reduce((n,o)=>n+o[extent],0);
   const gap=(end-start-total)/(ordered.length-1);
   if(gap<-.001)throw Error("首尾间距不足。先拉开两端，再等距分布。");
   let cursor=start;
   for(const o of ordered){shifts.set(o,cursor-o[axis]);cursor+=o[extent]+Math.max(0,gap);}
 }else{
   for(const o of items){
     const diff=["left","top"].includes(action)?lo-o[axis]:
       ["right","bottom"].includes(action)?hi-o[axis]-o[extent]:
       (lo+hi-o[extent])/2-o[axis];
     shifts.set(o,diff);
   }
 }
 const rows=[];
 for(const [o,offset] of shifts){
   if(Math.abs(offset)<.0001)continue;
   const x=o.anchorX+(horiz?offset:0),y=o.anchorY+(horiz?0:offset);
   if(o.kind==="port"&&(x<0||y<0))throw Error("对齐会把端口移到画布可编辑范围之外。");
   if(o.kind==="cell")rows.push({op:"move",cell:o.name,x,y});
   if(o.kind==="port")rows.push({op:"move_port",port:o.name,x,y});
   if(o.kind==="figure")rows.push({op:"annotation",id:o.name,value:{...o.figure,x,y}});
 }
 return rows;
}
$("arrangeObjects").onclick=()=>{
 const items=arrangementObjects();
 if(items.length<2||busy)return;
 $("arrangeCount").textContent=items.length+" 个对象已选中；从不改变端口连接。";
 $("arrangeError").textContent="";
 $("arrangeDialog").querySelectorAll('[data-arrange^="distribute"]').forEach(b=>b.disabled=items.length<3);
 $("arrangeDialog").showModal();
};
$("arrangeClose").onclick=()=>$("arrangeDialog").close();
$("arrangeDialog").onclick=async e=>{
 const action=e.target.closest("[data-arrange]")?.dataset.arrange;
 const items=arrangementObjects();
 if(!action||busy||items.length<2)return;
 try{
   const rows=arrangementPlan(items,action);
   if(rows.length&&!await ops(rows)){ $("arrangeError").textContent=$("status").textContent;return; }
   $("arrangeDialog").close();
 }catch(error){$("arrangeError").textContent=error.message;}
};
function inspector(){
 const place=$("selection"), c=s?.cells.find(c=>c.name===selected), pinfo=s?.ports.find(p=>p.name===selectedPort);
 if(place.dataset.current!==(c?.name||"")){
   if(place.dataset.current!==undefined)reveal(place,4);
   place.dataset.current=c?.name||"";
 }
 place.replaceChildren();
 if(arrangedKeys.size){
   place.append(txtHtml("h3","已选 "+arrangementObjects().length+" 个对象"),
     txtHtml("p","按住 Shift 或 Ctrl 继续选择。在工具栏点击「对齐」。"),
     btn("取消多选",()=>{arrangedKeys.clear();inspector();sketch();}));
   return;
 }
 if(pinfo){
   const dir={input:"输入端口",output:"输出端口",inout:"双向端口"}[pinfo.direction];
   place.append(txtHtml("h3",pinfo.name),txtHtml("p",dir+" · "+pinfo.width+" bit"));
   if(!s.verdi_snapshot){
     const del=btn("删除端口",removeSelectedPort);del.id="removePort";del.className="delete";place.append(del);
   }
   return;
 }
 if(selectedFigure&&s?.figures[selectedFigure]){figureInspector(place,selectedFigure);return;}
 if(selectedRoute&&s?.edges.some(([a,b])=>JSON.stringify([a,b])===selectedRoute.key)){
   const panel=txtHtml("div","");panel.className="wire-inspector";
   const key=selectedRoute.key,edge=selectedRoute.edge,meta=selectedWireMeta();
   const title=txtHtml("h3",meta?.name||selectedRoute.net);
   title.className="wire-inspector-name";title.title=selectedRoute.net;
   const joined=s.wire_junctions?.[key];
   const modeCopy=joined?"手动 T 形分支":selectedRoute.shared&&!s.wire_routes[key]?"自动 T 形分支":s.wire_routes[key]?"手动走线":"自动走线";
   const types=txtHtml("div","");types.className="wire-inspector-types";
   types.append(txtHtml("small",selectedRoute.net.startsWith("端口")?"端口连线":"网络连线"),txtHtml("span",modeCopy));
   panel.append(types,title);
   if(meta?.id){
     const keys=txtHtml("div","");keys.className="wire-inspector-keys";
     keys.append(txtHtml("span","网络标记"));
     for(const [key,label] of [["9","标记整网"],["0","取消标记"]]){
       const tip=txtHtml("span","");tip.append(txtHtml("kbd",key),txtHtml("span",label));keys.append(tip);
     }
     panel.append(keys);
   }
   const manual=editableBranches.get(key);
   const note=txtHtml("p",liveKdbMode?"此工作区只读。支持信号高亮，不修改连线。":obscuredManualRoutes.has(key)?"原路径被挡住了，当前显示绕行。":joined?"接点已固定在同网导线上，不改变连接。":
     selectedRoute.shared&&!s.wire_routes[key]?(manual?"转为手动后可拖动，不改连接。":"分支随同网的主线自动调整。"):"拖动线段调整路径，端点保持连接。");
   note.className="wire-inspector-note";panel.append(note);
   const actions=txtHtml("div","");actions.className="wire-inspector-actions";
   const from=junctionTargets.get(key);
   if(!liveKdbMode&&mode==="pointer"&&from?.whole&&[...junctionTargets.entries()].some(([k,v])=>junctionEligible(key,from,k,v))){
     const move=btn(movingJunction?"取消移动分支接点":"移动分支接点",()=>{
       if(movingJunction){movingJunction=null;status("已取消移动分支接点。");}
       else{
         movingJunction={key,edge,module:mod,revision:rev};
         status("点亮起的同网线路，按 Esc 取消。");
       }
       inspector();sketch();
     });move.id="moveWireJunction";actions.append(move);
   }
   if(!liveKdbMode&&selectedRoute.shared&&!s.wire_routes[key]&&!joined&&manual){
     const convert=btn("转为手动",()=>ops([{op:"route_wire",edge,bend:manual}]));
     convert.id="editAutoBranch";convert.title="转为可拖动走线";actions.append(convert);
   }
   if(!liveKdbMode&&(s.wire_routes[key]||joined)){
     const reset=btn("恢复自动",()=>ops([{op:"route_wire",edge,bend:null}]));
     reset.title="恢复自动走线";actions.append(reset);
   }
   if(!s.verdi_snapshot){
     const remove=btn("断开连线",disconnectSelectedWire);
     remove.className="delete";remove.id="disconnectSelectedWire";actions.append(remove);
   }
   if(actions.childElementCount)panel.append(actions);
   place.append(panel);
   return;
 }
 if(!c){place.append($("selectionHint").content.cloneNode(true));return;}
 const title=document.createElement("h3");title.className="pin-title";title.textContent=liveKdbMode?(c.display_name||c.name):c.name;const typ=document.createElement("div");typ.className="chip";typ.textContent=liveKdbMode?(c.verdi_definition||c.verdi_cell_class||c.type):c.type;place.append(title,typ);
 if(liveKdbMode&&c.live_scope){const path=txtHtml("small",c.live_scope);path.title=c.live_scope;place.append(path);}
 const act=document.createElement("div");act.className="detail-actions";if(c.child)act.append(btn("进入子模块",()=>drill(c)));if(!liveKdbMode&&s.symbol_types[c.type])act.append(btn("编辑符号",()=>openSymbol(c.type)));if(!s.verdi_snapshot)act.append(btn("删除实例",()=>ops([{op:"remove_cell",cell:c.name}])));place.append(act);
 if(!s.verdi_snapshot){act.lastChild.className="delete";act.lastChild.prepend(icon("trash"));}
 if(!s.verdi_snapshot){
   const rename=field(place,"实例名","text",c.name,async value=>{
     value=value.trim();if(value===c.name)return;
     if(!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(value)){status("实例名必须是合法的 Verilog 标识符",true);inspector();return;}
     selected=value;
     if(!await ops([{op:"rename_cell",cell:c.name,name:value}])){selected=c.name;inspector();sketch();}
   });
   rename.id="instanceRename";
 }
 if(!liveKdbMode){
 const [cw,ch]=c.dim??[width,Math.max(70,48+Math.max(...[0,1].map(side=>c.pins.filter(p=>(p.direction==="output")===!!side).length))*20)];
 const locked=c.geometry?.locked??false;
 const update=(w,h,lock=locked)=>ops([{op:"resize_cell",cell:c.name,width:w,height:h,locked:lock}]);
 field(place,"实例宽度","number",Math.round(cw),v=>{const [w,h]=resizeDims(cw,ch,v,ch,locked,0);update(w,h);},48,3000);
 field(place,"实例高度","number",Math.round(ch),v=>{const [w,h]=resizeDims(cw,ch,cw,v,locked,1);update(w,h);},35,3000);
 field(place,"锁定宽高比","checkbox",locked,v=>update(cw,ch,v));
 }
 for(const p of c.pins){const label=document.createElement("label");label.className="pinrow";label.textContent=p.name;const d=document.createElement("span");d.textContent=p.direction+(p.width?" / "+p.width+" bit":"");const inp=document.createElement("input");inp.readOnly=s.verdi_snapshot;inp.setAttribute("list","nets");inp.setAttribute("aria-label",c.name+"."+p.name);inp.placeholder=liveKdbMode?"未绘制或未返回":"未连接";inp.value=p.net;inp.onchange=()=>ops([{op:"connect",cell:c.name,pin:p.name,net:inp.value}]);label.append(d,inp);place.append(label);}
}
let fullEditorScope=null, pendingFullEditorScope=null;
function resetFullEditorPrompt(){
 pendingFullEditorScope=null;
 $("fullScopePrompt").hidden=true;
}
$("fullScopeOpen").onclick=()=>{
 if(liveKdbMode||editorParked()||!pendingFullEditorScope)return;
 fullEditorScope=pendingFullEditorScope;focus="";filter="";$("netQuery").value="";
 status("正在打开整图，大模块可能需要几秒…");
 doLoad(mod,true);
};
const visualOnlyOps=new Set(["move","move_port","resize_cell","route_wire","annotation","layout"]);
async function doLoad(target,reset=false,path=undefined,visualRevision=null){
 if(liveKdbMode)return;
 resetFullEditorPrompt();
 const seq=++navSeq;
 const wasLarge=largeEditorOverview();
 try{
 const info=await api("meta");if(seq!==navSeq)return;
 movingJunction=null;
 const next=target&&info.modules.includes(target)?target:info.top;
 if(path!==undefined) activeInstance=path;
 else if(!target || next!==mod) activeInstance=next===info.top?[]:null;
 const projectChanged=topName!==info.top, changed=projectChanged||rev!==info.revision;
 // A confirmed local geometry edit cannot change any branch, library, or scope.
 // A concurrent revision (including edits from another tab or MCP) uses the normal full load.
 const keepLeft=Boolean(s)&&!projectChanged&&next===mod&&!reset&&path===undefined&&visualRevision===info.revision;
 if(projectChanged){definitionTrail=[];wireMarksByModule.clear();}
 if(reset||projectChanged||next!==mod)arrangedKeys.clear();
 if(projectChanged&&path===undefined)activeInstance=next===info.top?[]:null;
 if(changed&&!keepLeft){
   ++treeSeq;treeCache.clear();
   if(activeInstance?.length){
     const query=new URLSearchParams();
     activeInstance.forEach(part=>query.append("instance",part));
     const current=await api("hierarchy?"+query).catch(()=>null);
     if(seq!==navSeq)return;
     if(!current||current.module!==next)activeInstance=null;
   }
 }
 topName=info.top;nativeKdb=info.kdb_direct;rev=info.revision;mod=next;
 $("title").textContent=mod;
 const scope=activeInstance===null?("模块定义 · "+mod):[topName,...activeInstance].join(".");
 $("scopePath").textContent=scope;$("scopePath").title=scope;
 $("title").title=scope;
 const editorScopeKey=JSON.stringify([mod,scope,activeInstance]);
 if(projectChanged||fullEditorScope!==editorScopeKey)fullEditorScope=null;
 $("scopePath").classList.toggle("root",scope===mod);
 if(!keepLeft)paintHierarchy();
 if(shownView==="source"&&!keepLeft)loadCode();
 try{
   const query=new URLSearchParams({module:mod,focus});
   if(!focus&&fullEditorScope===editorScopeKey)query.set("full","1");
   const data=await api("view?"+query);if(seq!==navSeq)return;
   if(keepLeft&&data.revision!==info.revision)return doLoad(target,reset,path);
   s=data;s.wire_routes={...s.wire_routes,...s.wire_tracks};
   const marks=wireMarksByModule.get(mod);
   if(!focus&&marks?.size){
     const ids=new Set(s.wire_signals?.map(net=>net.id));
     for(const id of marks.keys())if(!ids.has(id))marks.delete(id);
     if(!marks.size)wireMarksByModule.delete(mod);
   }
 }catch(e){
   if(seq!==navSeq)return;
   if(keepLeft)throw e;
   s=null;hideWireTooltip();canvas.replaceChildren();$("counts").textContent="";$("empty").hidden=true;$("ports").replaceChildren();
   $("signalNetRows").replaceChildren();$("signalNetCount").textContent="内部网络（0）";syncSignalVisibility();
   $("types").replaceChildren();$("types").disabled=true;$("openModule").disabled=true;$("addType").disabled=true;
   $("stdTypes").replaceChildren();$("stdPreview").hidden=true;$("diagnostic").textContent="";inspector();
   const limit=e.editorScopeLimit;
   if(limit?.can_expand===true){
     pendingFullEditorScope=editorScopeKey;
     $("fullScopeCopy").textContent="本层有 "+limit.total.toLocaleString()+" 个单元。可先打开邻域，或手动载入整图（最多 "+limit.full_limit.toLocaleString()+" 个，可能较慢）。";
     $("fullScopePrompt").hidden=false;
     status("大模块：请选择打开邻域或整图。");
     return;
   }
   if(limit?.code==="editor_scope_limit"){
     status(e.message);
     return;
   }
   throw e;
 }
 if(reset||projectChanged){selected="";selectedPort="";draft=null;selectedFigure="";selectedRoute=null;draftFigure=null;}
 if(!keepLeft){
   const direct=s.child_module_types, previous=$("types").value;
   const definitions=[...direct,...s.submodule_types.filter(t=>t!==mod&&!direct.includes(t))];
   const choice=direct.includes(previous)?previous:(direct[0]??(definitions.includes(previous)?previous:definitions[0]));
   opt($("types"),definitions,choice);
   setupStdChoices();updateStdChoice();
   updateOpenModule();
   $("types").disabled=!$("types").value;
   if(!$("types").value)$("types").append(new Option("暂无子模块",""));
   $("stdTypes").disabled=!$("stdTypes").value;
   if(!$("stdTypes").value)$("stdTypes").append(new Option("暂无标准单元",""));
   $("addType").disabled=s.verdi_snapshot||!$("types").value;
   $("addModule").disabled=s.verdi_snapshot;
   $("newStd").disabled=s.verdi_snapshot;
   for(const button of $("gates").querySelectorAll("button"))button.disabled=s.verdi_snapshot;
 }
 paintScopeData(reset);
 if(largeEditorOverview())status("大图轻量预览 · 只读 · 直线只表示连接关系，不代表详细布线；双击单元查看邻域。");
 else if(wasLarge)status(s.focus?"已打开详细邻域。":"已打开模块。");
 }catch(e){status(e.message,true);}
}
function paintScopeData(reset,liveReport=null){
 $("counts").textContent=s.cells.length+(s.focus?"/"+s.total_cells:"")+" 实例 · "+s.ports.length+" 端口"+(s.omitted_neighbors?" · 已截断 "+s.omitted_neighbors:"");
 $("nets").replaceChildren(...s.nets.map(n=>new Option(n.name+" ("+n.width+" bit)",n.name)));
 const directions={input:0,output:0,inout:0};
 for(const p of s.ports)if(Object.hasOwn(directions,p.direction))directions[p.direction]++;
 $("portCount").textContent=[["input","输入"],["output","输出"],["inout","双向"]]
   .filter(([dir])=>directions[dir]).map(([dir,label])=>label+" "+directions[dir]).join(" · ");
 $("ports").replaceChildren(...s.ports.map(p=>{
   const d=btn("",()=>{
     arrangedKeys.clear();selected="";selectedFigure="";selectedRoute=null;selectedPort=p.name;
     signalVisibilitySelection={module:mod,name:p.name};
     $("netQuery").value=filter===p.name.toLowerCase()?"":p.name;applyFilter();inspector();
   });
   d.className="port-row";d.dataset.dir=p.direction;d.dataset.net=p.name.toLowerCase();d.dataset.signalName=p.name;d.title="高亮 "+p.name;
   const x=document.createElement("span"),bits=document.createElement("small");
   x.textContent=p.direction==="input"?"IN":p.direction==="output"?"OUT":"IO";
   bits.textContent=p.width+" bit";bits.dataset.signalWidth=bits.textContent;d.append(x,p.name,bits);return d;
 }));
 renderSignalNets();
 markPorts();
 $("diagnostic").replaceChildren();for(const k of ["exportV","wire","addPort","addPortToolbar","addNet"])$(k).disabled=s.verdi_snapshot;
 if(s.verdi_snapshot&&mode==="wire")setMode("pointer");
 if(liveReport?.hierarchy_only===true){
   $("diagnostic").append(txtHtml("p","当前层只读浏览：未生成连线图，因此没有可供核对的本层连线省略统计。"));
 }else if(liveReport){
   const p=txtHtml("p","Verdi KDB 实时 · 只读 · 仅绘制当前层确认的连接");
   const details=txtHtml("details","");
   const omissions=Array.isArray(liveReport.omissions)?liveReport.omissions:[];
   const count=omissions.reduce((n,item)=>n+(Number(item.count)||0),0);
   details.append(txtHtml("summary",count?"未绘制关系："+count:"无报告的连接省略"));
   if(count){
     const ul=document.createElement("ul");
     const reasons={
       unsupported_port_metadata:"端口方向或位宽信息不完整",
       ambiguous_duplicate_pin:"存在同名引脚，无法唯一匹配",
       no_npi_net:"NPI 未返回网络（可能原本未连接）",
       slice_concat_constant_or_other:"位选、拼接、常量或非完整导线",
       outside_exact_scope:"连接不在当前实例的直属范围内",
       unmatched_range_or_width:"端口和网络的位宽或索引范围不一致",
       inconsistent_net_bounds:"同一网络的索引边界不一致",
       unresolved_bidirectional:"双向接点的驱动关系不明确",
       drawing_fanout_bound:"扇出超过当前绘制上限",
       no_supported_driver:"未确定同层驱动"
     };
     for(const item of omissions)ul.append(txtHtml("li",(Object.hasOwn(reasons,item.reason)?reasons[item.reason]:item.reason)+"："+item.count));
     details.append(ul,txtHtml("p","省略不等于电路断开，未推测位选、拼接或不明确的边界连接。"));
   }
   $("diagnostic").append(p,details);
 }else if(s.verdi_snapshot){const p=document.createElement("p");p.className="warn";p.textContent="Verdi RTL 快照 · 未绘制连接 "+s.snapshot_omissions+" 处；不用于还原 Verilog。";$("diagnostic").append(p);
 $("diagnostic").append(btn("查看导入报告",async()=>{try{const x=await api("verdi-report");download("verdi-report.json",JSON.stringify(x,null,2),"application/json");}catch(e){status(e.message,true);}}));}
 s.unknown.slice(0,15).forEach(n=>{const x=document.createElement("div");x.className="warn";x.textContent="未解析引脚方向："+n;$("diagnostic").append(x);});
 $("empty").hidden=Boolean(s.cells.length||s.ports.length||Object.keys(s.figures).length||figureTool);sketch();inspector();if(reset)fit();
}
async function ops(rows){
 if(liveKdbMode||busy)return false;
 if(largeEditorOverview()){status("大图预览只读。双击单元或输入网络名打开邻域后可编辑。");return false;}
 busy=true;
 try{
   const result=await api("ops",{module:mod,ops:rows,revision:rev});
   await doLoad(mod,false,undefined,rows.every(r=>visualOnlyOps.has(r.op))?result.revision:null);
   status("已保存 · rev "+rev);return true;
 }catch(e){await doLoad(mod);status(e.message,true);return false;}finally{busy=false;}
}
async function undoCanvas(){
 if(liveKdbMode||!s||busy||drag||document.querySelector("dialog[open]"))return;
 if(draft){draft=null;wireStartGesture=null;sketch();status("已取消尚未接上的预览线");return;}
 busy=true;
 try{
   const result=await api("undo",{revision:rev});
   if(!result.undone){status("没有可撤销的编辑");return;}
   const target=mod,existingFocus=focus,current=await api("meta");
   arrangedKeys.clear();selected="";selectedPort="";selectedFigure="";selectedRoute=null;
   treeCache.clear();showCounts.clear();
   const same=current.modules.includes(target), next=same?target:result.top;
   let focusWasRemoved=false;
   if(same&&existingFocus){
     try{await api("view?"+new URLSearchParams({module:target,focus:existingFocus}));}
     catch{focusWasRemoved=true;}
   }
   if(!same||focusWasRemoved){focus="";filter="";$("netQuery").value="";}
   await doLoad(next,false,same?undefined:[]);
   if(focusWasRemoved&&!s)status("已撤销；原邻域已不存在，请输入另一网络名或实例名。",true);
   else status("已撤销上一步 · rev "+rev);
 }catch(e){await doLoad(mod);status(e.message,true);}
 finally{busy=false;}
}
$("undoCanvas").onclick=undoCanvas;
function tapPoint(key,q){
 const tap=drawableWireTaps.get(key);
 if(!tap)return null;
 let best=null;
 for(let i=1;i<tap.full.length;i++){
   const a=tap.full[i-1],b=tap.full[i],h=a[1]===b[1];
   const clamp=(v,k)=>Math.min(Math.max(v,Math.min(a[k],b[k])),Math.max(a[k],b[k]));
   const anchor=h?[clamp(q.x,0),a[1]]:[a[0],clamp(q.y,1)];
   const dist=Math.hypot(q.x-anchor[0],q.y-anchor[1]);
   if(!best||dist<best.dist)best={anchor,dist,side:h?(q.y<a[1]?"top":"bottom"):(q.x<a[0]?"left":"right")};
 }
 return best?{...tap,...best,kind:"wire",source:true,target:false}:null;
}
async function wireClick(key,p){
 if(!p||busy||mode!=="wire"||s.verdi_snapshot)return;
 const say=(message,error=false)=>status(message,error);
 const name=p.net||(p.cell?p.cell+"."+p.pin:"");
 if(p.kind==="wire"&&(!p.net||p.net.includes("#"))){
   say("该线的位选、拼接或位序无法确定，请在检查器里明确连接。",true);return;
 }
 if(!p.source&&!p.target){say("这个引脚的方向未知，请用检查器。",true);return;}
 if(!draft){
   draft={...p,key};
   say(name+(p.target?"：点已有导线、输入端口或输出 pin。":"：点要连接的输入 pin 或输出端口。"));
   sketch();return;
 }
 if(key===draft.key){draft=null;sketch();return;}
 const a=draft;
 let source,target,targetKey;
 if(a.source&&p.target){source=a;target=p;targetKey=key;}
 else if(p.source&&a.target){source=p;target=a;targetKey=a.key;}
 else{say("请配对驱动端与接收端；不能并接两个输出。",true);return;}
 if(source.kind==="wire"&&source.targetKey===targetKey){draft=null;sketch();return;}
 if(source.width&&target.width&&source.width!==target.width){
   say("位宽不同；请用检查器选择位选或拼接。",true);return;
 }
 if(source.net&&target.net&&source.net!==target.net){
   say("这个 pin 已接到其他网络；如需换线，请先在检查器断开。",true);return;
 }
 // An unconnected driver may drive an external output port, but should
 // not be silently added to a signal already feeding an input pin.
 if(!source.net&&target.net&&target.kind!=="port"){
   say("这个输入已接到网络；如需换线，请先在检查器断开。",true);return;
 }
 let n=source.net||target.net;const rows=[];
 if(!n){
   let i=s.nets.length+1;
   while(s.nets.some(x=>x.name==="net_"+i))i++;
   n="net_"+i;rows.push({op:"net",name:n,width:source.width||target.width||1});
 }
 if(source.kind==="cell"&&!source.net)rows.push({op:"connect",cell:source.cell,pin:source.pin,net:n,undriven:true});
 if(target.kind==="cell"&&!target.net)rows.push({op:"connect",cell:target.cell,pin:target.pin,net:n});
 draft=null;wireStartGesture=null;sketch();
 if(rows.length&&await ops(rows))say("已连接 "+n);
}
function setMode(m){
 if(m!==mode)cue($(m).querySelector("svg"),[{scale:".78"},{scale:"1.07",offset:.7},{scale:"1"}]);
 if(m!=="pointer")arrangedKeys.clear();
 mode=m;draft=null;movingJunction=null;figureTool="";$("figureTool").value="";
 if(s)$("empty").hidden=Boolean(s.cells.length||s.ports.length||Object.keys(s.figures).length);
 for(const k of ["pointer","wire"]){
   $(k).classList.toggle("active",k===m);
   $(k).setAttribute("aria-pressed",String(k===m));
 }
 sketch();
}
async function newCell(type){
 if(!s||!type)return;arrangedKeys.clear();selectedPort="";
 const base=type.replace(/^DCV_/,"").replace(/[^a-z0-9_]/gi,"_").toLowerCase();
 let i=1;while(s.cells.some(c=>c.name==="u_"+base+i))i++;
 selected="u_"+base+i;
 // Ignore the empty margins added by centering when placing a component.
 const x=locate(Math.max(145,(fitted?Math.max(0,box[0]):box[0])+180+(s.cells.length%4)*90));
 const y=locate(Math.max(40,(fitted?Math.max(0,box[1]):box[1])+70+(s.cells.length%5)*95));
 const saved=await ops([{op:"cell",name:selected,type,x,y}]);
 if(saved){
   if(compact.matches)resetPanels();
   if(fitted)fit(true);
 }
 return saved;
}
for(const g of gates){
 const button=btn(g,()=>newCell("DCV_"+g));
 button.prepend(gateIcon(g));button.title="放置 "+g;
 $("gates").append(button);
}
$("addType").onclick=()=>newCell($("types").value);
function updateOpenModule(){
 const btn=$("openModule"), direct=s?.child_module_types??[];
 btn.disabled=!direct.includes($("types").value);
 btn.title=direct.length===0?"\u5f53\u524d\u5c42\u6ca1\u6709\u5df2\u4f8b\u5316\u7684\u5b50\u6a21\u5757":btn.disabled?"\u6240\u9009\u6a21\u5757\u672a\u5728\u5f53\u524d\u5c42\u4f8b\u5316":"\u6253\u5f00\u5f53\u524d\u5c42\u7684\u5b50\u6a21\u5757\u5b9a\u4e49";
}
$("types").onchange=updateOpenModule;
$("openModule").onclick=()=>{const type=$("types").value;if(s?.child_module_types.includes(type))navigate(type,null);};
$("placeStd").onclick=()=>newCell($("stdTypes").value);
$("stdTypes").onchange=updateStdChoice;
function setupStdChoices(){
 const select=$("stdTypes"), previous=select.value;
 const catalog=[
   ["通用库 · 多路选择",s.generic_cell_types.filter(t=>t.startsWith("DCV_MUX")).sort((a,b)=>(Number(a.slice(7))||2)-(Number(b.slice(7))||2))],
   ["通用库 · 组合逻辑",s.generic_cell_types.filter(t=>!/^DCV_(MUX|DFF)/.test(t))],
   ["通用库 · 时序逻辑",s.generic_cell_types.filter(t=>t.startsWith("DCV_DFF"))],
 ];
 const processGroups=new Map();
 for(const t of s.standard_cell_types){
   const group=s.cell_groups[t]??(s.standard_cell_origins[t]==="自建"?"自建":"Liberty");
   if(!processGroups.has(group))processGroups.set(group,[]);
   processGroups.get(group).push(t);
 }
 catalog.push(...processGroups);
 select.replaceChildren(...catalog.filter(([,values])=>values.length).map(([title,values])=>{
   const group=document.createElement("optgroup");group.label=title;
   group.append(...values.map(t=>new Option(t.startsWith("DCV_")?t.slice(4):t,t)));return group;
 }));
 if([...select.options].some(o=>o.value===previous))select.value=previous;
 else if(s.standard_cell_types.length)select.value=s.standard_cell_types[0];
}
function updateStdChoice(){
 const type=$("stdTypes").value;
 const generic=s.generic_cell_types.includes(type);
 $("viewStdCode").disabled=!type;
 $("deleteStd").disabled=s.verdi_snapshot||s.standard_cell_origins[type]!=="自建";
 $("renameCellGroup").disabled=!s.cell_groups[type]||s.verdi_snapshot;
 $("openModelLibrary").disabled=s.verdi_snapshot;
 $("stdOrigin").textContent=generic?"通用 · 内置":(s.standard_cell_origins[type]??"可导入 Liberty");
 const preview=$("stdPreview");
 const kind=generic?type.slice(4):s.symbols[type]?.kind;
 preview.replaceChildren();
 preview.hidden=!type;
 if(type){
   if(kind&&kind!=="custom")preview.append(gateIcon(kind,generic?"gate":"standard"));
   if(kind==="custom"){
      const fig=sv("svg",{viewBox:"-4 -5 108 110",class:"custom-mini","aria-hidden":"true"});
      const def=s.symbols[type];
      renderSymbolPreview(fig,def.paths,def.placement==="exact"?
         Object.fromEntries(Object.entries(def.anchors).filter(([,v])=>typeof v==="object")):{});
      preview.append(fig);
   }
   const caption=document.createElement("span");
   caption.textContent=generic?(dffVariants[kind]?.description??"功能模型，无工艺时序"):kind?"已绑定符号":"未绑定符号";
   if(generic&&dffVariants[kind])caption.title="通用功能模型，无工艺时序";
   preview.append(caption);
 }
 $("placeStd").disabled=!type||s.verdi_snapshot;
 $("symbolLibrary").disabled=!type||!s.symbol_types[type];
}
$("deleteStd").onclick=async()=>{
 const type=$("stdTypes").value;if(s.verdi_snapshot||s.standard_cell_origins[type]!=="自建")return;
 if(confirm("删除自建标准单元 "+type+"？内置和外部库不受影响。"))await ops([{op:"remove_standard_cell",type}]);
};
$("pointer").onclick=()=>setMode("pointer");$("wire").onclick=()=>setMode("wire");$("fit").onclick=()=>fit(true);
$("layout").onclick=async()=>{
 if(!s||busy)return;
 const count=Object.keys(s.wire_routes).length+Object.keys(s.wire_junctions??{}).length, reset=autoReroute&&Boolean(count);
 if(reset&&!confirm("重新自动走线？当前模块的 "+count+" 条手动走线会恢复自动，电气连接不变。"))return;
 if(await ops([{op:"layout",reset_routes:reset}])){
   if(mode!=="pointer"||figureTool)setMode("pointer");
   fit();
   status(reset?"已布局并重新自动走线 · rev "+rev:
          count?"已布局 · 手动走线保留 · rev "+rev:"已布局 · rev "+rev);
 }
};
$("addModule").onclick=async()=>{const name=prompt("模块名");if(name&&await ops([{op:"module",name}]))doLoad(name,true);};
function openPortDialog(){
 if(!s||s.verdi_snapshot||busy)return;
 const form=$("createPortForm");form.reset();
 $("createPortError").textContent="";$("createPortScope").textContent=mod;
 $("createPortDialog").showModal();$("createPortName").focus();
}
$("addPort").onclick=$("addPortToolbar").onclick=openPortDialog;
$("cancelCreatePort").onclick=()=>$("createPortDialog").close();
$("createPortForm").onsubmit=async e=>{
 e.preventDefault();if(!s||s.verdi_snapshot||busy)return;
 const form=e.currentTarget, n=$("createPortName").value.trim(), w=$("createPortWidth").valueAsNumber;
 const direction=$("createPortDirection").value,error=$("createPortError");
 if(!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(n)){error.textContent="请输入合法的 Verilog 端口名。";return;}
 if(s.ports.some(p=>p.name===n)||s.nets.some(p=>p.name===n)){error.textContent="已有同名端口或网络。";return;}
 if(!Number.isInteger(w)||w<1||w>4096){error.textContent="位宽应为 1–4096 之间的整数。";return;}
 const submit=form.querySelector('[type="submit"]');submit.disabled=true;
 try{
   if(await ops([{op:"port",name:n,width:w,direction}]))$("createPortDialog").close();
   else error.textContent=$("status").textContent;
 }finally{submit.disabled=false;}
};
let preferredSignalNet="";
function renderSignalNets(){
 const ports=new Set(s.ports.map(p=>p.name));
 const nets=s.nets.filter(n=>!ports.has(n.name));
 const preferred=nets.find(n=>n.name===preferredSignalNet);
 const visible=(preferred?[preferred,...nets.filter(n=>n!==preferred)]:nets).slice(0,120);
 $("signalNetCount").textContent="内部网络（"+nets.length+"）";
 const rows=visible.map(({name,width})=>{
   const b=btn("",()=>{
     signalVisibilitySelection={module:mod,name};
     $("netQuery").value=filter===name.toLowerCase()?"":name;
     applyFilter();
     status(name+" · "+width+" bit。可在实例检查器的引脚下拉框中选用。");
   });
   b.dataset.signalNet=name;b.dataset.signalName=name;b.className="port-row";b.title=name;
   const marker=document.createElement("span"),size=document.createElement("small");
   marker.textContent="NET";size.textContent=width+" bit";size.dataset.signalWidth=size.textContent;b.append(marker,name,size);return b;
 });
 if(nets.length>visible.length)rows.push(txtHtml("small","仅显示前 120 条；可按完整名称搜索其他网络。"));
 $("signalNetRows").replaceChildren(...rows);
}
$("addNet").onclick=()=>{
 if(!s||s.verdi_snapshot||busy)return;
 $("createNetForm").reset();
 $("createNetScope").textContent=mod;$("createNetError").textContent="";
 $("createNetDialog").showModal();$("createNetName").focus();
};
$("cancelCreateNet").onclick=()=>$("createNetDialog").close();
$("createNetForm").onsubmit=async e=>{
 e.preventDefault();if(!s||busy||s.verdi_snapshot)return;
 const name=$("createNetName").value.trim(), width=$("createNetWidth").valueAsNumber,error=$("createNetError");
 if(!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(name)){error.textContent="请输入合法的 Verilog 网络名。";return;}
 if(s.ports.some(p=>p.name===name)||s.nets.some(n=>n.name===name)){error.textContent="已有同名端口或网络。";return;}
 if(!Number.isInteger(width)||width<1||width>4096){error.textContent="位宽应为 1–4096。";return;}
 const submit=e.currentTarget.querySelector('[type="submit"]');submit.disabled=true;
 try{
   const previous=preferredSignalNet;preferredSignalNet=name;
   // Leave an error in the same dialog; do not close and silently lose user input.
   if(!await ops([{op:"net",name,width}])){preferredSignalNet=previous;error.textContent=$("status").textContent;return;}
   // A newly declared, as-yet unused net can be absent from a neighbourhood.
   if(s?.focus&&!s.nets.some(n=>n.name===name)){
     s.nets.push({name,width});$("nets").append(new Option(name+" ("+width+" bit)",name));
   }
   $("createNetDialog").close();$("signalNets").open=true;renderSignalNets();syncSignalVisibility();
   status("已添加 "+name+" · "+width+" bit；可在引脚下拉框中选用。");
 }finally{submit.disabled=false;}
};

const hiddenSignalsByModule=new Map();
let signalVisibilitySelection=null;
// Labels can be an exact signal, a part select, or a concatenation of named bit selects.
function hiddenSignalMatches(hidden,expression){
 if(!expression)return false;
 if(hidden.has(expression))return true;
 const terms=expression.startsWith("{")&&expression.endsWith("}")?expression.slice(1,-1).split(","):[expression];
 return terms.some(part=>{
   const n=part.trim();
   return hidden.has(n)||hidden.has(n.replace(/\[-?\d+(?::-?\d+)?\]$/,""));
 });
}
function syncSignalVisibility(){
 const hidden=hiddenSignalsByModule.get(mod), count=hidden?.size??0;
 const selectedName=signalVisibilitySelection?.module===mod?signalVisibilitySelection.name:null;
 const selectedExists=!!selectedName&&!!s&&(s.ports.some(p=>p.name===selectedName)||s.nets.some(n=>n.name===selectedName));
 $("toggleSignalVisibility").disabled=!selectedExists;
 $("toggleSignalVisibility").textContent=hidden?.has(selectedName)?"显示所选信号":"隐藏所选信号";
 $("restoreSignalVisibility").disabled=!count;
 const hint=$("signalVisibilityInfo");
 hint.hidden=!count;
 hint.textContent=count?"已隐藏 "+count+" 个信号 · 只影响当前模块显示":"";
 for(const row of $("inspector").querySelectorAll("[data-signal-name]")){
   const name=row.dataset.signalName, hide=!!hidden?.has(name), badge=row.querySelector("[data-signal-width]");
   row.dataset.signalHidden=String(hide);
   row.setAttribute("aria-pressed",String(Boolean(name===selectedName||filter&&filter===name.toLowerCase()&&!hide)));
   if(badge)badge.textContent=(hide?"已隐藏 · ":"")+badge.dataset.signalWidth;
 }
}
$("toggleSignalVisibility").onclick=()=>{
 if(!s||busy||signalVisibilitySelection?.module!==mod)return;
 const {name}=signalVisibilitySelection;
 if(!s.ports.some(p=>p.name===name)&&!s.nets.some(n=>n.name===name))return;
 const hidden=hiddenSignalsByModule.get(mod)??new Set(), show=hidden.has(name);
 if(show)hidden.delete(name);else hidden.add(name);
 if(hidden.size)hiddenSignalsByModule.set(mod,hidden);else hiddenSignalsByModule.delete(mod);
 if(!show&&$("netQuery").value.trim()===name){$("netQuery").value="";filter="";}
 selectedRoute=null;draft=null;
 markPorts();sketch();inspector();
 status((show?"已显示 ":"已隐藏 ")+name+" · 不改连接");
};
$("restoreSignalVisibility").onclick=()=>{
 if(!s||busy||!hiddenSignalsByModule.delete(mod))return;
 markPorts();sketch();status("已恢复当前模块的信号显示");
};
function markPorts(){syncSignalVisibility();}
function applyFilter(){filter=$("netQuery").value.toLowerCase();markPorts();sketch();}
$("netQuery").oninput=applyFilter;
$("focus").onclick=()=>{const val=$("netQuery").value.trim();if(!val)return;focus=val;doLoad(mod,true);};
$("unfocus").onclick=()=>{focus="";$("netQuery").value="";filter="";doLoad(mod,true);};
document.addEventListener("keydown",e=>{if(e.key==="Tab")delete canvas.dataset.pointerFocus;},true);
canvas.addEventListener("blur",()=>{delete canvas.dataset.pointerFocus;});
canvas.addEventListener("pointerdown",e=>{
 if(e.button===0){
   canvas.dataset.pointerFocus="true";
   canvas.focus({preventScroll:true});
   if(!liveKdbMode&&!busy&&mode==="pointer"&&!figureTool&&(e.shiftKey||e.ctrlKey||e.metaKey)&&addToArrangement(e.target)){
     e.preventDefault();e.stopImmediatePropagation();return;
   }
   if(arrangedKeys.size){
     arrangedKeys.clear();
     // The following handler will redraw selected objects. Also clear on blank clicks.
     if(e.target.hasAttribute("data-blank")){inspector();sketch();}
   }
   if(!e.target.closest("[data-module-port]")&&!e.target.hasAttribute("data-blank")){
     const clear=selectedPort;selectedPort="";
     if(clear)inspector();
   }
 }
},true);
canvas.addEventListener("pointerdown",e=>{
 if(e.button!==0||!s||busy)return;
 if(figureTool&&!largeEditorOverview()){
   e.preventDefault();const q=pt(e), x=locate(q.x), y=locate(q.y);
   selected="";selectedFigure="";selectedRoute=null;
   draftFigure={kind:figureTool,x,y,width:0,height:0,stroke:2,style:"solid",text:""};
   beginVisualDrag(e,{kind:"createFigure",start:[x,y]});sketch();return;
 }
 if(!e.target.hasAttribute("data-blank"))return;
 if(selected||selectedPort||selectedFigure||selectedRoute||draft){selected="";selectedPort="";draft=null;selectedFigure="";selectedRoute=null;inspector();sketch();}
 if(panLocked)return;
 fitted=false;canvas.setPointerCapture(e.pointerId);drag={pan:true,x:e.clientX,y:e.clientY,box:[...box]};
});
canvas.addEventListener("pointermove",e=>{
 if(mode==="wire"&&draft&&!drag){const q=pt(e);wireCursor=[q.x,q.y];updateWirePreview();}
 if(!drag)return;if(drag.visual){updateVisualDrag(e);return;}if(drag.pan){const m=canvas.getScreenCTM();box[0]=drag.box[0]-(e.clientX-drag.x)/m.a;box[1]=drag.box[1]-(e.clientY-drag.y)/m.d;setView();return;}const d=drag;
 if(!d.cell&&!d.port)return;
 d.last={clientX:e.clientX,clientY:e.clientY};
 if(!d.frame)d.frame=requestAnimationFrame(()=>applyMotion(d,d.last));
});
canvas.addEventListener("pointerup",e=>{
 const gesture=wireStartGesture;wireStartGesture=null;
 if(mode==="wire"&&gesture&&draft?.key===gesture.key&&!drag&&
    Math.hypot(e.clientX-gesture.clientX,e.clientY-gesture.clientY)>5){
   const pin=e.target.closest("[data-wire-pin-key]")?.dataset.wirePinKey;
   const tap=e.target.closest("[data-wire-tap]")?.dataset.wireTap;
   if(pin&&pin!==gesture.key)wireClick(pin,drawableWirePins.get(pin));
   else if(tap)wireClick(tap,tapPoint(tap,pt(e)));
 }
 const done=drag;
 if(done&&(done.cell||done.port)){
   if(done.frame){cancelAnimationFrame(done.frame);done.frame=0;}
   // Even a release before the next paint must use the actual pointerup position.
   applyMotion(done,e);
 }
 drag=null;clearGuides();
 if(done?.visual){finishVisualDrag(done);return;}
 if(!done?.moved||!(done.port||done.cell))return;
 if(done.scene!==interactionScene){retirePreview(done);return;} // Geometry changed externally during this gesture.
 const target=done.port?s.ports.find(p=>p.name===done.port):s.cells.find(c=>c.name===done.cell);
 if(!target)return;
 if(!done.end){retirePreview(done);return;}
 const end=done.end;
 const x=done.smart?.[0]?end[0]:Math.round(end[0]),y=done.smart?.[1]?end[1]:Math.round(end[1]);
 if(x!==done.start[0]||y!==done.start[1]){
   ops([done.port?{op:"move_port",port:done.port,x,y}:{op:"move",cell:done.cell,x,y}]).finally(()=>retirePreview(done));
 }else retirePreview(done);
});
canvas.addEventListener("pointercancel",()=>{
 if(drag?.cell||drag?.port){retirePreview(drag);drag=null;clearGuides();return;}
 if(drag?.moved)doLoad(mod);drag=null;draftFigure=null;clearGuides();sketch();
});
canvas.addEventListener("wheel",e=>{
 e.preventDefault();if(e.deltaY)zoomAt(pt(e),e.deltaY>0?1.13:1/1.13,true);
},{passive:false});
function download(file,data,type){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement("a");a.href=url;a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const projectSaveDialog=$("projectSaveDialog");
$("save").onclick=()=>{
 if(projectSaveDialog.open||editorParked()||liveKdbMode)return;
 $("includeProjectSource").checked=false;
 $("projectSaveError").hidden=true;
 projectSaveDialog.showModal();
 $("includeProjectSource").focus();
};
$("cancelProjectSave").onclick=()=>projectSaveDialog.close();
$("projectSaveForm").onsubmit=async e=>{
 e.preventDefault();
 const button=$("downloadProject"),error=$("projectSaveError");
 if(button.disabled)return;
 const include=$("includeProjectSource").checked;
 button.disabled=true;error.hidden=true;
 try{
   const data=await api("project-export?include_source="+(include?"1":"0"));
   if(!projectSaveDialog.open)return;
   download(data.top+".canvas.json",JSON.stringify(data,null,2),"application/json");
   projectSaveDialog.close();
   status(include?"已保存 Canvas 工程（附带源码）":"已保存 Canvas 工程（不附带源码）");
 }catch(err){error.hidden=false;error.textContent=err.message;}
 finally{button.disabled=false;}
};
$("exportV").onclick=async()=>{try{const x=await api("verilog");download((s?.top||mod)+".v",x.verilog,"text/plain");status(x.unresolved.length?"导出完成；未解析："+x.unresolved.join(", "):x.external_cells.length?"导出完成；仿真需另带单元模型："+x.external_cells.join(", "):"已导出 Verilog",x.unresolved.length>0);}catch(e){status(e.message,true);}};
$("exportSVG").onclick=()=>{if(!s)return;const pic=canvas.cloneNode(true),[bx,by,bw,bh]=bounds;pic.setAttribute("viewBox",bounds.join(" "));pic.setAttribute("width",Math.ceil(bw));pic.setAttribute("height",Math.ceil(bh));for(const g of pic.querySelectorAll("[data-grid],[data-grid-defs],[data-editor-only]"))g.remove();
// Editor marks never tint a monochrome drawing export.
if(monochrome)for(const node of pic.querySelectorAll("[data-marked-wire]"))node.setAttribute(node.tagName.toLowerCase()==="circle"?"fill":"stroke",paint("wire"));
const bg=pic.querySelector("[data-blank]");bg.setAttribute("fill",paint("background"));
for(const [k,v] of Object.entries({x:bx,y:by,width:bw,height:bh}))bg.setAttribute(k,v);download(mod+".svg",new XMLSerializer().serializeToString(pic),"image/svg+xml");};
async function replace(which,p={},onError=null){
 if(liveKdbMode||busy)return;busy=true;status("处理中…");
 try{const a=await api(which,{...p,revision:rev});fullEditorScope=null;resetFullEditorPrompt();canvasClipboard=null;sourceOverride=null;hiddenSignalsByModule.clear();wireMarksByModule.clear();hideWireTooltip();signalVisibilitySelection=null;focus="";filter="";$("netQuery").value="";if($("importDialog").open)$("importDialog").close();if($("verdiDialog").open)$("verdiDialog").close();treeCache.clear();openBranches.clear();openBranches.add("[]");showCounts.clear();await doLoad(a.top,true,[]);if(s)status("已打开 "+a.top+" · rev "+rev);}catch(e){
   if(onError)onError(e);
   else{status(e.message,true);if($("importDialog").open||$("verdiDialog").open)alert(e.message);}
 }finally{busy=false;}
}
function okReplace(){return (!s?.cells.length&&!s?.ports.length&&rev===0)||confirm("替换当前工程？如需保留，请先保存工程副本。");}
$("demo").onclick=() => {if(okReplace())replace("example");};
$("startDemo").onclick=$("demo").onclick;
$("new").onclick=()=>{if(okReplace())replace("new");};

let shownView="schematic", sourceOverride=null, shownSource=null, sourceRequest=0, sourceAttachTarget=null;
const sourceType=()=>sourceOverride??mod;
const sourceText=$("sourceText"), lineNumbers=$("lineNumbers");
// Only render the visible line numbers. Keep the original, selectable text intact.
let firstLine=1, lineCount=0;
function updateGutter(){
 if(!lineCount||!sourceText.clientHeight){lineNumbers.textContent="";return;}
 const height=parseFloat(getComputedStyle(sourceText).lineHeight);
 const skip=Math.floor(sourceText.scrollTop/height);
 const count=Math.min(lineCount-skip,Math.ceil(sourceText.clientHeight/height)+1);
 lineNumbers.textContent=Array.from({length:count},(_,i)=>firstLine+skip+i).join("\n");
 lineNumbers.style.marginTop=-(sourceText.scrollTop%height)+"px";
}
function renderCode(record){
 sourceText.value=record?.text??"";
 sourceText.scrollTop=sourceText.scrollLeft=0;
 firstLine=Number(record?.line)||1;
 lineCount=sourceText.value?(sourceText.value.match(/\n/g)?.length??0)+1:0;
 lineNumbers.style.minWidth=Math.max(4,String(firstLine+lineCount).length+2)+"ch";
 updateGutter();
}
sourceText.addEventListener("scroll",updateGutter);
new ResizeObserver(updateGutter).observe(sourceText);
function showView(view){
 const changed=shownView!==view;
 shownView=view;
 const code=view==="source";
 document.querySelector("main").dataset.view=view;
 $("sourcePanel").hidden=!code;
 if(changed){
   if(code)reveal($("sourcePanel"),5);
   // Never fade the entire SVG surface; it can expose a dark compositor clear color.
 }
 $("empty").inert=code;
 if($("status").textContent.startsWith("就绪"))status(code?"就绪　·　源码只读":"就绪　·　拖动元件，滚轮缩放");
 for(const [id,on] of [["showSchematic",!code],["showSource",code]]){
   $(id).classList.toggle("active",on);
   $(id).setAttribute("aria-pressed",String(on));
 }
 if(code)loadCode();
 else {sourceOverride=null;sourceRequest++;}
}
async function loadCode(){
 const type=sourceType(), seq=++sourceRequest;
 if(shownView!=="source"||!type)return;
 shownSource=null;$("sourceTitle").textContent=type;$("sourceOrigin").textContent="\u8bfb\u53d6\u4e2d\u2026";
 renderCode(null);$("attachSource").disabled=true;
 $("sourceTitle").hidden=!sourceOverride;
 $("sourceNote").textContent="";
 try{
  const data=await api("source?"+new URLSearchParams({module:type}));
  if(seq!==sourceRequest||shownView!=="source")return;
  shownSource=data;
  const record=data.source, labels={rtl:"\u5bfc\u5165\u65f6\u7684 RTL",manual:"\u624b\u52a8\u5173\u8054",model:"Verilog \u4eff\u771f\u6a21\u578b",generic:"\u5185\u7f6e\u901a\u7528\u529f\u80fd\u6a21\u578b"};
  $("sourceTitle").textContent=type;
  $("sourceTitle").title=type;
  $("sourceOrigin").textContent=record?[labels[record.origin],record.file?record.file+":"+record.line:""].filter(Boolean).join(" \u00b7 "):"\u8fd8\u6ca1\u6709\u5173\u8054\u4ee3\u7801";
  $("sourceOrigin").title=$("sourceOrigin").textContent;
  renderCode(record);
  $("sourceText").placeholder=record?"":"\u5bfc\u5165 RTL \u53ef\u81ea\u52a8\u5b9a\u4f4d\uff1b\u65e7\u5de5\u7a0b\u6216 KDB \u53ef\u624b\u52a8\u5173\u8054\u4ee3\u7801\u3002";
  $("attachSource").disabled=data.target_kind==="generic";
  $("sourceNote").textContent=data.target_kind==="generic"?"内置功能模型只读，不含工艺时序。":"关联代码随工程一起保存，不会改变网表。";
 }catch(e){
  if(seq!==sourceRequest)return;
  $("sourceOrigin").textContent=e.message;
 }
}
$("showSchematic").onclick=()=>showView("schematic");
$("showSource").onclick=()=>{sourceOverride=null;showView("source");};
$("viewStdCode").onclick=()=>{
 const type=$("stdTypes").value;
 if(!type)return;
 if(compact.matches)resetPanels();
 sourceOverride=type;showView("source");
};
$("attachSource").onclick=()=>{
 const data=shownSource;if(!data||data.target_kind==="generic")return;
 sourceAttachTarget=data.module;
 $("sourceForm").reset();$("sourceEditor").value=data.source?.text??"";
 $("sourceEditTitle").textContent="\u5173\u8054 Verilog \u00b7 "+sourceAttachTarget;
 $("sourceDialog").showModal();
};
$("closeSourceEdit").onclick=()=>$("sourceDialog").close();
$("sourceFile").onchange=async()=>{
 const f=$("sourceFile").files[0];if(!f)return;
 if(f.size>2*1024*1024){alert("\u6bcf\u4e2a\u4ee3\u7801\u89c6\u56fe\u6700\u5927 2 MiB");$("sourceFile").value="";return;}
 try{const text=await f.text();if($("sourceDialog").open&&$("sourceFile").files[0]===f)$("sourceEditor").value=text;}catch(e){alert(e.message);}
};
$("sourceForm").onsubmit=async(e)=>{
 e.preventDefault();
 const file=$("sourceFile").files[0];
 const button=$("submitSource");if(button.disabled)return;
 button.disabled=true;
 try{
   if(await ops([{op:"source_view",target:sourceAttachTarget,value:{text:$("sourceEditor").value,origin:"manual",file:file?.name??""}}])){
     $("sourceDialog").close(); // ops() already refreshes the current source view.
   }
 }finally{button.disabled=false;}
};
$("openModelLibrary").onclick=()=>{
 $("modelLibraryForm").reset();
 $("modelLibraryDialog").showModal();
};
$("closeModelLibrary").onclick=()=>$("modelLibraryDialog").close();
$("modelLibraryForm").onsubmit=async e=>{
 e.preventDefault();
 if(busy)return;
 const files=[...$("stdModelFiles").files],group=$("modelGroup").value.trim();
 if(files.reduce((sum,f)=>sum+f.size,0)>40*1024*1024){alert("\u6a21\u578b\u6587\u4ef6\u603b\u91cf\u4e0a\u9650 40 MiB\uff0c\u53ef\u6309\u5c0f\u5e93\u5206\u6279\u5bfc\u5165\u3002");return;}
 busy=true;$("submitModelLibrary").disabled=true;
 try{
   const packed=await Promise.all(files.map(async f=>({file:f.name,text:await f.text()})));
   if(!$("modelLibraryDialog").open)return;
   const result=await api("source-models",{group,files:packed,revision:rev});
   $("modelLibraryDialog").close();
   await doLoad(mod);
   if(result.matched.length){$("stdTypes").value=result.matched[0];updateStdChoice();}
   status("\u5df2\u5bfc\u5165 "+result.matched.length+" \u4e2a\u6807\u51c6\u5355\u5143 Verilog \u6a21\u578b");
 }catch(x){status(x.message,true);alert(x.message);}
 finally{busy=false;$("submitModelLibrary").disabled=false;}
};
$("renameCellGroup").onclick=async()=>{
 const old=s?.cell_groups[$("stdTypes").value];if(!old)return;
 const name=prompt("\u6807\u51c6\u5355\u5143\u5e93\u7ec4\u540d",old)?.trim();
 if(name&&name!==old)await ops([{op:"rename_cell_group",old,new:name}]);
};

const importPicks={hdl:[],lib:[]};
let importSession=0;
const importError=document.createElement("section"), importErrorMessage=txtHtml("p","");
importError.id="importError";importError.className="warn";importError.hidden=true;
importError.setAttribute("role","alert");
const importErrorDetails=document.createElement("details"), importErrorLog=txtHtml("pre","");
importErrorLog.style.cssText="white-space:pre-wrap;overflow-wrap:anywhere;max-height:11rem;overflow:auto";
importErrorDetails.append(txtHtml("summary","查看原始诊断"),importErrorLog);
importError.append(importErrorMessage,importErrorDetails);
$("submitImport").closest(".buttons").before(importError);
function clearImportError(){
 importError.hidden=true;importErrorDetails.open=false;
 for(const el of $("importForm").querySelectorAll("[data-import-error-row]")){
   delete el.dataset.importErrorRow;el.classList.remove("warn");
 }
}
function showImportError(error,hdls=[],libs=[]){
 clearImportError();
 const raw=String(error?.message||error||"无法导入。");
 const lines=raw.split(/\r?\n/).filter(x=>x.trim());
 // Yosys receives sandbox-defined filenames in the exact order of the submitted arrays.
 // Only replace references with a location in the actual diagnostic, not tokens in the command echo.
 let failed=null;
 const loc=/\b(design(\d+)\.sv|lib(\d+)\.lib):(\d+)(?::(\d+))?/i;
 const from=lines.find(x=>loc.test(x))??lines.find(x=>/\bERROR:/i.test(x))??lines[0]??raw;
 const lead=from.replace(loc,(match,token,sv,lib,row,col)=>{
   const kind=sv===undefined?"lib":"hdl", index=Number(sv??lib), file=(kind==="hdl"?hdls:libs)[index];
   if(!file)return match;
   failed={kind,index,file};
   return (file.webkitRelativePath||file.name)+" 第 "+row+" 行"+(col?"第 "+col+" 列":"")+"（清单第 "+(index+1)+" 个 "+(kind==="hdl"?"HDL":"Liberty")+" 文件）";
 });
 importError.hidden=false;
 importErrorMessage.textContent=lead.replace(/:\s*ERROR:\s*/i,"：").trim();
 importErrorLog.textContent=raw.slice(0,12000);
 importErrorDetails.hidden=raw.trim()===lead.trim();
 if(failed){
   // If a file was removed while importing, don't highlight an unrelated row.
   const at=importPicks[failed.kind].indexOf(failed.file), item=$(failed.kind+"List").children[at];
   if(item){item.dataset.importErrorRow="true";item.classList.add("warn");}
 }
 status("导入失败 · "+(failed?.file.name??"见导入窗口诊断"),true);
 importError.scrollIntoView({block:"nearest"});
}
function renderImportPicks(kind){
 const files=importPicks[kind];
 $(kind+"Picks").hidden=files.length===0;
 $(kind+"Count").textContent="已选 "+files.length+" 个文件";
 $(kind+"List").replaceChildren(...files.map((file,index)=>{
   const li=document.createElement("li"), label=document.createElement("span");
   label.textContent=file.name;label.title=file.name;
   const remove=btn("移除",()=>{clearImportError();importPicks[kind].splice(index,1);renderImportPicks(kind);});
   remove.setAttribute("aria-label","移除 "+file.name);
   li.append(label,remove);return li;
 }));
}
for(const [kind,clear] of [["hdl","clearHdl"],["lib","clearLib"]]){
 const picker=$(kind+"Files");
 picker.onchange=()=>{
   clearImportError();importPicks[kind].push(...picker.files);
   picker.value="";
   renderImportPicks(kind);
 };
 $(clear).onclick=()=>{clearImportError();importPicks[kind]=[];renderImportPicks(kind);};
}
function resetImportPicks(){
 importSession++;
 clearImportError();$("importForm").reset();
 $("submitImport").disabled=false;
 for(const kind of ["hdl","lib"]){importPicks[kind]=[];renderImportPicks(kind);}
}
$("import").onclick=()=>{resetImportPicks();$("importDialog").showModal();};
$("closeImport").onclick=()=>$("importDialog").close();
$("importDialog").addEventListener("close",()=>{if(!$("importDialog").open)resetImportPicks();});
$("importForm").onsubmit=async e=>{
 e.preventDefault();
 const submit=$("submitImport");
 if(submit.disabled||busy)return;
 const session=importSession, current=()=>session===importSession&&$("importDialog").open;
 clearImportError();submit.disabled=true;
 try{
   const j=$("jsonFile").files[0], top=$("topName").value.trim();
   const hdls=importPicks.hdl.slice(), libs=importPicks.lib.slice();
   if(j){
     if(hdls.length||libs.length)throw Error("请选择 JSON 或 Verilog/Liberty，不要同时选择。");
     const project=JSON.parse(await j.text());
     if(current())await replace("project",{project,top},x=>{if(current())showImportError(x);});
     return;
   }
   if(!hdls.length)throw Error("请至少添加一个 Verilog / SystemVerilog 文件。");
   const files=[...hdls,...libs];
   if(files.reduce((a,f)=>a+f.size,0)>60*1024*1024)throw Error("输入文件总量上限约 60 MiB");
   const texts=await Promise.all(files.map(f=>f.text()));
   if(current())await replace("import",{sources:texts.slice(0,hdls.length),libs:texts.slice(hdls.length),source_names:hdls.map(f=>f.name),top},
     x=>{if(current())showImportError(x,hdls,libs);});
 }catch(x){if(current())showImportError(x);}
 finally{if(session===importSession)submit.disabled=false;}
};
document.addEventListener("keydown",e=>{
 if(e.key!=="Escape"||document.querySelector("dialog[open]"))return;
 if(!$("scrim").hidden){resetPanels();return;}
 if(e.target.matches("input, select"))return;
 if(draft)draft=null;
 else if(selected){selected="";inspector();}
 sketch();
});
$("openVerdi").onclick=()=>{
 $("importDialog").close();
 $("nativeKdb").hidden=!nativeKdb;
 $("verdiHelp").textContent=nativeKdb?"直接读配置目录内的 KDB，或者导入连接快照。不读取波形。":"本机未配置 Verdi 运行环境。可用有 Verdi 的 Linux/WSL 导出 .npi.tsv，再在这里导入。";
 $("verdiDialog").showModal();
};
$("closeVerdi").onclick=()=>$("verdiDialog").close();
$("verdiForm").onsubmit=async e=>{
 e.preventDefault();
 try{
  const snap=$("kdbSnapshot").files[0];let route,args;
  if(snap){
   if(snap.size>8*1024*1024)throw Error("Verdi 快照上限 8 MiB");
   route="verdi-snapshot";args={snapshot:await snap.text()};
  }else if(nativeKdb){
   route="verdi-kdb";args={dbdir:$("kdbDir").value.trim(),root:$("kdbRoot").value.trim(),net:$("kdbNet").value.trim(),depth:Number($("kdbDepth").value)};
  }else throw Error("请先选择 .npi.tsv 文件");
  if(okReplace())await replace(route,args);
 }catch(err){status(err.message,true);alert(err.message);}
};
const symDialog=$("symbolDialog"), symPreview=$("symbolPreview");
const symbolSides=[["left","左"],["right","右"],["top","上"],["bottom","下"]];
const symbolHelp={select:"点击轮廓可选中，拖轮廓可移动；拖方框缩放，拖圆点只改顶点。",line:"按住拖动，画一条直线。",
 rect:"按住拖动，画一个矩形。",ellipse:"按住拖动，画一个椭圆。",poly:"依次点击顶点，双击或按 Enter 完成；Esc 取消。",
 pin:"选中引脚，点击轮廓设接点；拖方形沿边移动外部端口。"};
let paths=[],anchors={},anchorPin="",shapeSelection=-1,symbolDrawMode="select",symDrag=null,symDraft=null,symTail=null;
let symUndo=[],symRedo=[],symBaseline="",symType="";
let symbolSnap=localStorage.getItem("dc-symbol-snap")!=="off";
let symbolStep=Number(localStorage.getItem("dc-symbol-step"))||5;
if(![1,2,5,10].includes(symbolStep))symbolStep=5;
const editorPins=()=>s?.symbol_types[$("symbolCell").value]??[];
const p100=(n)=>Math.min(100,Math.max(0,n));
const symRound=n=>Math.round(n*100)/100;
const samePoint=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const symbolSnapshot=()=>structuredClone({paths,anchors});
const symbolState=()=>JSON.stringify({paths,anchors,kind:$("symbolKind").value});
function symWarn(message=""){
 $("symbolError").textContent=message;$("symbolError").hidden=!message;
}
function symMark(before){
 if(JSON.stringify(before)===JSON.stringify({paths,anchors}))return;
 symUndo.push(before);if(symUndo.length>100)symUndo.shift();symRedo=[];
 symWarn();drawPreview();
}
function symHistory(redo=false){
 if(symDrag)return;
 if(symDraft){
   if(!redo){symDraft.pop();if(!symDraft.length)symDraft=null;drawPreview();}
   return;
 }
 const source=redo?symRedo:symUndo,target=redo?symUndo:symRedo;
 if(!source.length)return;
 target.push(symbolSnapshot());({paths,anchors}=source.pop());
 shapeSelection=-1;symWarn();renderPinRows();
}
function symbolAnchorRows(pins){
 const before={input:0,output:0};
 const totals={input:pins.filter(p=>p.direction!=="output").length,output:pins.filter(p=>p.direction==="output").length}, rows={};
 for(const p of pins){
    const group=p.direction==="output"?"output":"input", out=group==="output";
    const offset=100*(++before[group])/(totals[group]+1);
    rows[p.name]={side:out?"right":"left",offset,x:out?80:20,y:offset};
 }
 return rows;
}
const symPolyPoints=line=>line.map(k=>k.join(",")).join(" ");
function renderSymbolPreview(svg,outline,pins,selectedPin=""){
 const interactive=svg===symPreview;
 const previewFactor=interactive?1:strokeWidths.standard/DEFAULT_STROKES.standard;
 for(const [index,line] of outline.entries()){
   const active=interactive&&shapeSelection===index;
   if(line.length===1)svg.append(sv("circle",{cx:line[0][0],cy:line[0][1],r:1,fill:"currentColor","pointer-events":"none"}));
   else if(line.length){
     const stroke=sv("polyline",{points:symPolyPoints(line),fill:"none",
       stroke:active?themePaint("accent"):"currentColor","stroke-width":active?1:strokeNumber(.68*previewFactor),"stroke-linejoin":"round","pointer-events":"none"});
     svg.append(stroke);
     if(interactive&&symbolDrawMode==="select")svg.append(sv("polyline",{points:symPolyPoints(line),fill:"none",stroke:"transparent",
       "stroke-width":3.8,"pointer-events":"stroke","data-shape-index":index}));
   }
 }
 for(const [name,p] of Object.entries(pins)){
   const [x,y]=edgePin(p,100,100),active=name===selectedPin,ink=active?themePaint("accent"):themePaint("output");
   svg.append(sv("polyline",{points:symPolyPoints(leadPoints(p,100,100)),stroke:ink,fill:"none","stroke-width":strokeNumber(.6*previewFactor),"pointer-events":"none"}));
   const data=part=>interactive?{"data-anchor-pin":name,"data-anchor-part":part}:{};
   const visible=interactive&&active?2.1:1.5;
   svg.append(sv("rect",{x:x-visible,y:y-visible,width:2*visible,height:2*visible,fill:interactive?themePaint("background"):ink,
      stroke:ink,"stroke-width":.7,...data("edge")}));
   if(interactive){
     svg.append(sv("circle",{cx:p.x,cy:p.y,r:active?1.6:1,fill:ink,...data("attach")}));
     const side=p.side, vertical=side==="top"||side==="bottom";
     svg.append(sv("text",{x:x+(vertical?0:side==="left"?3:-3),y:y+(vertical?(side==="top"?-3:5):-2),
       "text-anchor":vertical?"middle":side==="left"?"start":"end",fill:ink,"font-size":3.3,"pointer-events":"none"},short(name,16)));
   }
 }
}
function pathBounds(path){
 const xx=path.map(p=>p[0]), yy=path.map(p=>p[1]);
 return [Math.min(...xx),Math.min(...yy),Math.max(...xx),Math.max(...yy)];
}
function paintSymbolHandles(){
 const line=paths[shapeSelection];
 if(symbolDrawMode!=="select"||!line?.length)return;
 const ink=themePaint("accent"),bg=themePaint("background"), [x,y,u,v]=pathBounds(line);
 if(u-x>=1&&v-y>=1){
   symPreview.append(sv("rect",{x,y,width:u-x,height:v-y,fill:"none",stroke:ink,"stroke-width":.3,"stroke-dasharray":"1.3 1",
     "pointer-events":"none"}));
   // Vertex handles lie on the outline. Resize handles have a separate outside hit area.
   for(const [i,[a,b]] of [[x-2,y-2],[u+2,y-2],[u+2,v+2],[x-2,v+2]].entries())
     symPreview.append(sv("rect",{x:a-1.05,y:b-1.05,width:2.1,height:2.1,fill:bg,stroke:ink,"stroke-width":.45,"data-shape-resize":i}));
 }
 const closed=line.length>2&&samePoint(line[0],line.at(-1));
 const vertices=line.length>16?[0,Math.floor(line.length/4),Math.floor(line.length/2),Math.floor(line.length*3/4)]:line.map((_,i)=>i);
 for(const i of vertices){
   if(closed&&i===line.length-1)continue;
   const [cx,cy]=line[i];
   symPreview.append(sv("circle",{cx,cy,r:1.2,fill:bg,stroke:ink,"stroke-width":.5,"data-geometry-handle":i}));
 }
}
function drawPreview(){
 symPreview.replaceChildren();
 const step=symbolSnap?symbolStep:10, defs=sv("defs"), pat=sv("pattern",{id:"symbol-editor-grid",patternUnits:"userSpaceOnUse",width:step,height:step});
 pat.append(sv("circle",{r:step<5?.22:.34,fill:themePaint("major")}));defs.append(pat);symPreview.append(defs,
   sv("rect",{x:0,y:0,width:100,height:100,fill:"url(#symbol-editor-grid)",stroke:themePaint("major"),"stroke-width":.35,"data-symbol-blank":"yes"}));
 renderSymbolPreview(symPreview,paths,anchors,anchorPin);
 paintSymbolHandles();
 if(symDraft?.length){
   const preview=(!symDrag&&symbolDrawMode==="poly"&&symTail)?[...symDraft,symTail]:symDraft;
   symPreview.append(sv("polyline",{points:symPolyPoints(preview),fill:"none",stroke:themePaint("accent"),"stroke-width":.75,
     "stroke-dasharray":"2 1","pointer-events":"none"}));
 }
 $("symbolUndo").disabled=symDraft?!symDraft.length:!symUndo.length;
 $("symbolRedo").disabled=!symRedo.length||!!symDraft;
 $("symbolDeleteShape").disabled=shapeSelection<0;
 $("clearStrokes").disabled=!paths.length;
 $("symbolFinish").disabled=symbolDrawMode!=="poly"||(symDraft?.length??0)<2;
 $("symbolEditorHint").textContent=symbolHelp[symbolDrawMode];
}
function setDrawMode(mode){
 if(symDrag)return;
 symbolDrawMode=mode;symDraft=null;symTail=null;if(mode!=="select")shapeSelection=-1;
 for(const tool of $("symbolDraw").querySelectorAll("[data-symbol-tool]"))tool.setAttribute("aria-pressed",String(tool.dataset.symbolTool===mode));
 symPreview.dataset.mode=mode;symWarn();drawPreview();
}
function showDraw(){$("symbolDraw").hidden=$("symbolKind").value!=="custom";drawPreview();}
function renderPinRows(){
 const target=$("anchorList"), tabs=$("symbolPinList"), pins=editorPins();
 target.replaceChildren();tabs.replaceChildren();
 for(const p of pins){
   const button=btn(p.name,()=>{anchorPin=p.name;setDrawMode("pin");renderPinRows();
     tabs.querySelector('button[aria-pressed="true"]')?.focus({preventScroll:true});});
   button.setAttribute("aria-pressed",String(p.name===anchorPin));
   button.title=p.direction==="output"?"输出":p.direction==="inout"?"双向":"输入";
   tabs.append(button);
 }
 const p=pins.find(pin=>pin.name===anchorPin), current=anchors[anchorPin];
 if(p&&current){
   const group=document.createElement("div");group.className="custom-pin-editor";
   group.dataset.customPin=p.name;
   group.append(txtHtml("h4",p.name+" · "+(p.direction==="output"?"输出":p.direction==="inout"?"双向":"输入")));
   const label=txtHtml("label","引出边"), select=document.createElement("select");
   select.setAttribute("aria-label",p.name+" 引出边");
   for(const [k,v] of symbolSides)select.append(new Option(v,k,false,k===current.side));
   select.onchange=()=>{const before=symbolSnapshot();current.side=select.value;symMark(before);};
   label.append(select);group.append(label);
   for(const [key,caption] of [["offset","边位置 %"],["x","接点 X %"],["y","接点 Y %"]]){
     const input=field(group,caption+" "+p.name,"number",symRound(current[key]),v=>{
       const before=symbolSnapshot();current[key]=v;symMark(before);
     },0,100,.01);
     input.dataset.anchorValue=key;
   }
   target.append(group);
 }
 drawPreview();
}
function loadSymbol(){
 const type=$("symbolCell").value, def=s.symbols[type], pins=editorPins();
 $("symbolKind").value=def?.kind??"box";paths=structuredClone(def?.paths??[]);anchors=symbolAnchorRows(pins);
 if(def?.kind==="custom"&&def.placement==="exact"){
   for(const [name,record] of Object.entries(def.anchors??{})){
      if(!Object.hasOwn(anchors,name))continue;
      anchors[name]=typeof record==="number"?{...anchors[name],offset:record,y:record}:structuredClone(record);
   }
 }else if(def?.kind==="custom"){
   const w=170, h=Math.max(70,48+20*Math.max(pins.filter(p=>p.direction==="output").length,pins.filter(p=>p.direction!=="output").length));
   paths=paths.map(line=>line.map(([x,y])=>[(27+1.16*x)*100/w,(36+(h-45)*y/100)*100/h]));
   for(const [name,record] of Object.entries(anchors)){
      const old=def.anchors?.[name]??record.offset;
      const y=(38+(h-49)*old/100)*100/h;
      anchors[name]={...record,offset:y,x:(record.side==="right"?143:27)*100/w,y};
   }
 }
 anchorPin=pins[0]?.name??"";shapeSelection=-1;symDrag=null;symUndo=[];symRedo=[];
 const normal=pins.filter(p=>p.direction==="input"), out=pins.filter(p=>p.direction==="output");
 $("customMux").disabled=normal.length!==3||out.length!==1||pins.length!==4;
 $("saveSymbol").disabled=!type;
 $("symbolSnap").checked=symbolSnap;$("symbolStep").value=String(symbolStep);$("symbolStep").disabled=!symbolSnap;
 setDrawMode("select");renderPinRows();showDraw();symType=type;symBaseline=symbolState();
}
function openSymbol(type){
 const choices=Object.keys(s?.symbol_types??{}).sort();
 if(!choices.length){status("先导入带 Liberty 的网表，或打开包含黑盒单元的工程。",true);return;}
 opt($("symbolCell"),choices,choices.includes(type)?type:choices[0]);loadSymbol();symDialog.showModal();
}
$("symbolLibrary").onclick=()=>openSymbol($("stdTypes").value);
$("symbolCell").onchange=()=>{
 if(symbolState()!==symBaseline&&!confirm("放弃未保存的符号修改并切换单元？")){$("symbolCell").value=symType;return;}
 loadSymbol();
};
$("symbolKind").onchange=()=>{setDrawMode("select");showDraw();};
function closeSymbolEditor(){
 if(symbolState()===symBaseline||confirm("放弃未保存的符号修改？"))symDialog.close();
}
$("closeSymbol").onclick=closeSymbolEditor;
symDialog.addEventListener("cancel",e=>{e.preventDefault();closeSymbolEditor();});
for(const tool of $("symbolDraw").querySelectorAll("[data-symbol-tool]"))tool.onclick=()=>{
 setDrawMode(tool.dataset.symbolTool);symPreview.focus({preventScroll:true});
};
$("symbolSnap").onchange=()=>{
 symbolSnap=$("symbolSnap").checked;localStorage.setItem("dc-symbol-snap",symbolSnap?"on":"off");
 $("symbolStep").disabled=!symbolSnap;drawPreview();
};
$("symbolStep").onchange=()=>{symbolStep=Number($("symbolStep").value);localStorage.setItem("dc-symbol-step",String(symbolStep));drawPreview();};
$("customMux").onclick=()=>{
 const pins=editorPins(), inputs=pins.filter(p=>p.direction==="input"), output=pins.find(p=>p.direction==="output");
 if(inputs.length!==3||!output)return;
 const before=symbolSnapshot(), control=inputs.find(p=>/^(s([01])?|sel(ect)?|ctrl|s_i)$/i.test(p.name))??inputs[2];
 const [a,b]=inputs.filter(p=>p!==control);
 paths=[[[29,18],[77,33],[77,64],[29,79],[29,18]]];
 anchors[a.name]={side:"left",offset:36,x:29,y:36};
 anchors[b.name]={side:"left",offset:59,x:29,y:59};
 anchors[control.name]={side:"bottom",offset:54,x:54,y:71.19};
 anchors[output.name]={side:"right",offset:49,x:77,y:49};
 anchorPin=control.name;shapeSelection=-1;setDrawMode("pin");symMark(before);renderPinRows();
};
function symPoint(e){
 const xy=new DOMPoint(e.clientX,e.clientY).matrixTransform(symPreview.getScreenCTM().inverse());
 return [xy.x,xy.y];
}
function symCoordinate(n,unsnapped){
 return p100(symRound(symbolSnap&&!unsnapped?Math.round(n/symbolStep)*symbolStep:n));
}
function symAnchorMove(e,part){
 const a=anchors[anchorPin];if(!a)return;
 const [rawX,rawY]=symPoint(e),[x,y]=[rawX,rawY].map(n=>symCoordinate(n,e.altKey));
 if(part==="edge"){
   const side=[["left",rawX],["right",100-rawX],["top",rawY],["bottom",100-rawY]].sort((a,b)=>a[1]-b[1])[0][0];
   a.side=side;a.offset=side==="left"||side==="right"?y:x;
 }else{a.x=x;a.y=y;}
}
function symCreate(kind,start,end){
 const [x,y]=start,[u,v]=end;
 if(kind==="line")return [start,end];
 if(kind==="rect")return [start,[u,y],end,[x,v],start];
 const cx=(x+u)/2, cy=(y+v)/2, rx=Math.abs(u-x)/2, ry=Math.abs(v-y)/2;
 const oval=Array.from({length:32},(_,i)=>[symRound(cx+rx*Math.cos(i*Math.PI/16)),symRound(cy+ry*Math.sin(i*Math.PI/16))]);
 return [...oval,oval[0]];
}
function addSymbolOutline(line){
 const valid=line?.filter((point,i)=>!i||!samePoint(point,line[i-1]))??[];
 if(valid.length<2){drawPreview();return;}
 if(paths.length>=12){symWarn("自绘符号最多保留 12 条轮廓。");drawPreview();return;}
 const before=symbolSnapshot();paths.push(valid);shapeSelection=paths.length-1;setDrawMode("select");symMark(before);
}
function finishSymbolPolyline(){
 const line=symDraft;symDraft=null;symTail=null;
 if(line?.length>=2)addSymbolOutline(line);else drawPreview();
}
function startSymDrag(e,data){
 symDrag={...data,before:symbolSnapshot(),origin:symPoint(e),screen:[e.clientX,e.clientY],moved:false,pointerId:e.pointerId};
 symPreview.setPointerCapture(e.pointerId);
}
symPreview.addEventListener("pointerdown",e=>{
 if(e.button!==0||symDrag)return;
 symPreview.focus({preventScroll:true});
 const target=e.target.dataset;
 const point=symPoint(e).map(v=>symCoordinate(v,e.altKey));
 if(symbolDrawMode==="poly"){
   if(!symDraft)symDraft=[];
   if(symDraft.length<48&&(!symDraft.length||!samePoint(symDraft.at(-1),point)))symDraft.push(point);
   if(symDraft.length===48||e.detail>=2)finishSymbolPolyline();else{symTail=null;drawPreview();}
   return;
 }
 if(["line","rect","ellipse"].includes(symbolDrawMode)){
   startSymDrag(e,{kind:"draw",tool:symbolDrawMode,start:point});return;
 }
 if(target.anchorPin&&(symbolDrawMode==="select"||symbolDrawMode==="pin")){
   anchorPin=target.anchorPin;shapeSelection=-1;
   startSymDrag(e,{kind:"pin",part:target.anchorPart});renderPinRows();return;
 }
 if(symbolDrawMode==="pin"&&anchorPin){
   const before=symbolSnapshot();symAnchorMove(e,"attach");symMark(before);renderPinRows();return;
 }
 if(symbolDrawMode!=="select")return;
 const vertex=target.geometryHandle, resize=target.shapeResize, shape=target.shapeIndex;
 if(vertex!==undefined&&paths[shapeSelection]){
   startSymDrag(e,{kind:"vertex",shape:shapeSelection,vertex:Number(vertex)});return;
 }
 if(resize!==undefined&&paths[shapeSelection]){
   startSymDrag(e,{kind:"resize",shape:shapeSelection,corner:Number(resize)});return;
 }
 if(shape!==undefined){
   shapeSelection=Number(shape);startSymDrag(e,{kind:"move",shape:shapeSelection});drawPreview();return;
 }
 shapeSelection=-1;drawPreview();
});
symPreview.addEventListener("pointermove",e=>{
 if(!symDrag){
   if(symbolDrawMode==="poly"&&symDraft){symTail=symPoint(e).map(n=>symCoordinate(n,e.altKey));drawPreview();}
   return;
 }
 const d=symDrag;if(e.pointerId!==d.pointerId)return;
 d.moved ||= Math.hypot(e.clientX-d.screen[0],e.clientY-d.screen[1])>2;
 if(!d.moved)return;
 const raw=symPoint(e), at=raw.map(n=>symCoordinate(n,e.altKey));
 if(d.kind==="draw")symDraft=symCreate(d.tool,d.start,at);
 else if(d.kind==="pin")symAnchorMove(e,d.part);
 else {
   const old=d.before.paths[d.shape], [x,y,u,v]=pathBounds(old);
   if(d.kind==="move"){
     const delta=raw.map((n,i)=>{
       const v=n-d.origin[i];return symRound(symbolSnap&&!e.altKey?Math.round(v/symbolStep)*symbolStep:v);
     });
     const dx=Math.min(100-u,Math.max(-x,delta[0])),dy=Math.min(100-v,Math.max(-y,delta[1]));
     paths[d.shape]=old.map(([a,b])=>[symRound(a+dx),symRound(b+dy)]);
   }else if(d.kind==="vertex"){
     const local=old.map(t=>t.slice());local[d.vertex]=at;
     if(d.vertex===0&&old.length>2&&samePoint(old[0],old.at(-1)))local[local.length-1]=at;
     paths[d.shape]=local;
   }else if(u-x>=1&&v-y>=1){
     const corner=[[x,y],[u,y],[u,v],[x,v]][d.corner], pivot=[[u,v],[x,v],[x,y],[u,y]][d.corner];
     const moved=corner.map((n,i)=>symCoordinate(n+raw[i]-d.origin[i],e.altKey));
     const size=moved.map((n,i)=>{
       const prior=corner[i]-pivot[i],span=(n-pivot[i])*Math.sign(prior);
       return Math.max(1,Math.abs(prior)<1?1:span)/Math.abs(prior);
     });
     paths[d.shape]=old.map(point=>point.map((n,i)=>p100(symRound(pivot[i]+(n-pivot[i])*size[i]))));
   }
 }
 drawPreview();
});
symPreview.addEventListener("pointerup",e=>{
 const d=symDrag;if(!d||e.pointerId!==d.pointerId)return;
 symDrag=null;
 if(d.kind==="draw"){
   const line=symDraft;symDraft=null;
   if(!d.moved||!line){drawPreview();return;}
   if(d.tool!=="line"){
     const [x,y,u,v]=pathBounds(line);
     if(u-x<.5||v-y<.5){drawPreview();return;}
   }
   addSymbolOutline(line);return;
 }
 if(d.moved)symMark(d.before);
 if(d.kind==="pin")renderPinRows();else drawPreview();
});
function cancelSymbolDrag(){
 if(!symDrag)return false;
 const d=symDrag;({paths,anchors}=d.before);symDrag=null;symDraft=null;
 if(symPreview.hasPointerCapture(d.pointerId))symPreview.releasePointerCapture(d.pointerId);
 renderPinRows();return true;
}
symPreview.addEventListener("pointercancel",cancelSymbolDrag);
symPreview.addEventListener("dblclick",e=>{if(symbolDrawMode==="poly"){e.preventDefault();finishSymbolPolyline();}});
$("symbolFinish").onclick=finishSymbolPolyline;
$("symbolUndo").onclick=()=>symHistory(false);$("symbolRedo").onclick=()=>symHistory(true);
function deleteSymbolShape(){
 if(shapeSelection<0)return;
 const before=symbolSnapshot();paths.splice(shapeSelection,1);shapeSelection=-1;symMark(before);
}
$("symbolDeleteShape").onclick=deleteSymbolShape;
$("clearStrokes").onclick=()=>{const before=symbolSnapshot();paths=[];shapeSelection=-1;symMark(before);};
symDialog.addEventListener("keydown",e=>{
 if($("symbolDraw").hidden||e.target.closest("input,select,textarea,[contenteditable]"))return;
 const key=e.key.toLowerCase();
 if(key==="escape"){
   if(cancelSymbolDrag()){e.preventDefault();return;}
   if(symDraft){e.preventDefault();symDraft=null;symTail=null;drawPreview();return;}
   if(symbolDrawMode!=="select"||shapeSelection>=0){e.preventDefault();shapeSelection=-1;setDrawMode("select");return;}
   return;
 }
 if((e.ctrlKey||e.metaKey)&&(key==="z"||key==="y")){e.preventDefault();if(!e.repeat)symHistory(e.shiftKey||key==="y");return;}
 if(key==="backspace"&&symDraft){e.preventDefault();symHistory(false);return;}
 if(key==="delete"&&shapeSelection>=0){e.preventDefault();deleteSymbolShape();}
 if(key==="enter"&&symbolDrawMode==="poly"&&e.target===symPreview){e.preventDefault();finishSymbolPolyline();}
});
$("symbolForm").onsubmit=async e=>{
 e.preventDefault();if(symDrag)return;
 if(symbolDrawMode==="poly"&&symDraft){finishSymbolPolyline();return;}
 const type=$("symbolCell").value,kind=$("symbolKind").value,valid=paths.filter(line=>line.length>=2);
 if(kind==="custom"){
   if(!valid.length){symWarn("先画一条轮廓，或使用 MUX 模板。");return;}
   const used=new Map();
   for(const [pin,anchor] of Object.entries(anchors)){
     const where=edgePin(anchor,100,100).map(symRound).join(",");
     if(used.has(where)){symWarn("引脚 "+used.get(where)+" 与 "+pin+" 的外部端口重叠，请移动其中一个。");return;}
     used.set(where,pin);
   }
 }
 const value=kind==="box"?null:kind==="custom"?{kind,paths:valid,anchors,placement:"exact"}:{kind};
 if(await ops([{op:"symbol",type,value}]))symDialog.close();
 else symWarn($("status").textContent);
};
let topName="", activeInstance=[], navSeq=0, treeSeq=0;
const treeCache=new Map(), openBranches=new Set(["[]"]);
const showCounts=new Map();
const branchKey=a=>JSON.stringify(a);
function navigate(type,path,trail=[]){
 stopCamera();
 definitionTrail=trail;
 sourceOverride=null;
 if(compact.matches)resetPanels();
 focus="";filter="";$("netQuery").value="";
 if(path!==null){
   for(let i=0;i<path.length;i++)openBranches.add(branchKey(path.slice(0,i)));
 }
 return doLoad(type,true,path);
}
function drill(cell){
 if(liveKdbMode)return cell.live_scope?loadLiveScope(cell.live_scope):undefined;
 if(activeInstance!==null&&activeInstance.length>=32){
   status("显示层级最多 32 层，可以打开模块定义。",true);
   return;
 }
 return navigate(cell.type,activeInstance===null?null:[...activeInstance,cell.name],activeInstance===null?[...definitionTrail,mod]:[]);
}
function fetchBranch(path,offset){
 const k=JSON.stringify([path,offset]);let req=treeCache.get(k);
 if(!req){
   const q=new URLSearchParams({offset});
   path.forEach(part=>q.append("instance",part));
   req=api("hierarchy?"+q).catch(err=>{treeCache.delete(k);throw err;});
   treeCache.set(k,req);
 }
 return req;
}
function hierarchicalNode(item,path,depth){
 const key=branchKey(path), node=document.createElement("li");
 node.dataset.instancePath=key;
 const row=document.createElement("div");row.className="hierarchy-row";
 const isRoot=depth===0;
 if(item.expandable||isRoot){
   const expanded=openBranches.has(key);
   const toggle=btn(expanded?"▾":"▸",()=>{if(openBranches.has(key))openBranches.delete(key);else openBranches.add(key);paintHierarchy(key);});
   toggle.className="hierarchy-disclosure";
   toggle.replaceChildren(icon("chevron"));
   toggle.setAttribute("aria-expanded",String(expanded));
   toggle.setAttribute("aria-label",(expanded?"折叠 ":"展开 ")+item.name);
   row.append(toggle);
 }else{
   const placeholder=document.createElement("span");placeholder.className="hierarchy-placeholder";row.append(placeholder);
 }
 const label=btn(item.name,()=>{if(!item.recursive)navigate(item.module,path);});
 label.className="hierarchy-label";
 label.prepend(icon("cube"));
 if(activeInstance!==null&&branchKey(activeInstance)===key)label.setAttribute("aria-current","location");
 label.title=[topName,...path].join(".")+" : "+item.module;
 if(item.recursive){label.disabled=true;label.title+="（递归例化）";}
 if(!isRoot){
   const tag=document.createElement("small");tag.className="hierarchy-def";tag.textContent=item.module;label.append(tag);
 }
 row.append(label);node.append(row);
 return node;
}
function paintHierarchy(remember){
 const root=$("hierarchy");
 if(!topName)return;
 // Paint generations change with structure / navigation, not geometry-only saves.
 const gen=++treeSeq, scroll=root.scrollTop;
 const list=document.createElement("ul");list.className="hierarchy-list";
 root.replaceChildren(list);let remaining=1000;
 async function fill(container,path,depth){
   let data;
   try{data=await fetchBranch(path,0);}
   catch(err){
     if(gen===treeSeq){const m=document.createElement("li");m.className="hierarchy-msg";m.textContent=err.message;container.append(m);}
     return;
   }
   if(gen!==treeSeq)return;
   const cap=showCounts.get(branchKey(path))??100;
   let offset=0;
   while(gen===treeSeq&&data){
     for(const item of data.children){
       if(remaining--<=0)return;
       const it=[...path,item.name], n=hierarchicalNode(item,it,depth+1);
       container.append(n);
       if(remember===branchKey(it))n.querySelector(".hierarchy-disclosure")?.focus({preventScroll:true});
       if(item.expandable&&openBranches.has(branchKey(it))){
         const ul=document.createElement("ul");ul.className="hierarchy-list";n.append(ul);fill(ul,it,depth+1);
       }
     }
     offset=data.next_offset;
     if(offset===null)break;
     if(offset>=cap){
       const li=document.createElement("li");
       const more=btn("再显示 "+Math.min(100,data.total-offset)+" 项",()=>{showCounts.set(branchKey(path),cap+100);paintHierarchy();});
       more.className="hierarchy-more";li.append(more);container.append(li);break;
     }
     try{data=await fetchBranch(path,offset);}catch{break;}
     if(gen!==treeSeq)break;
   }
   if(gen===treeSeq)root.scrollTop=scroll;
 }
 const head=hierarchicalNode({name:topName,module:topName},[],0);list.append(head);
 if(openBranches.has("[]")){const ul=document.createElement("ul");ul.className="hierarchy-list";head.append(ul);fill(ul,[],0);}
 if(remember){
   const row=[...root.querySelectorAll("[data-instance-path]")].find(n=>n.dataset.instancePath===remember);
   row?.querySelector(".hierarchy-disclosure")?.focus({preventScroll:true});
 }
}
function addStdPin(initial="",dir="input",w=1){
 const list=$("stdPorts");
 if(list.children.length>=48)return;
 const row=document.createElement("div");row.className="std-pin";
 const n=document.createElement("input");n.required=true;n.maxLength=100;n.pattern="[A-Za-z_][A-Za-z0-9_$]*";n.value=initial;n.setAttribute("aria-label","引脚名");
 const d=document.createElement("select");d.setAttribute("aria-label","方向");
 for(const [k,v] of [["input","输入"],["output","输出"],["inout","双向"]])d.append(new Option(v,k,false,k===dir));
 const b=document.createElement("input");b.type="number";b.min=1;b.max=4096;b.step=1;b.required=true;b.value=w;b.setAttribute("aria-label","位宽");
 const rm=btn("×",()=>row.remove());rm.setAttribute("aria-label","删除引脚");
 row.append(n,d,b,rm);list.append(row);
}
$("newStd").onclick=()=>{
 $("stdForm").reset();$("stdError").hidden=true;$("stdPorts").replaceChildren();
 addStdPin("A","input");addStdPin("Y","output");$("stdDialog").showModal();
};
$("addStdPin").onclick=()=>addStdPin();
$("closeStd").onclick=()=>$("stdDialog").close();
$("stdForm").onsubmit=async e=>{
 e.preventDefault();$("stdError").hidden=true;
 const name=$("stdName").value.trim(),ports=[...$("stdPorts").children].map(row=>{
    const [a,b,c]=row.children;return {name:a.value.trim(),direction:b.value,width:Number(c.value)};
 });
 if(!ports.length){$("stdError").textContent="请至少添加一个引脚";$("stdError").hidden=false;return;}
 $("saveStd").disabled=true;
 try{
   if(await ops([{op:"standard_cell",name,ports}])){$("stdTypes").value=name;updateStdChoice();$("stdDialog").close();openSymbol(name);$("symbolKind").value="custom";showDraw();}
   else{$("stdError").textContent=$("status").textContent;$("stdError").hidden=false;}
 }finally{$("saveStd").disabled=false;}
};
// The live viewer does not load, poll, register edits against, or replace the active project.
// Top-level tabs own workspace changes; the live workbench never visits editor routes.
const liveKnown=new Map(), liveExpanded=new Set(), liveParent=new Map();
let liveContext=null,liveActive="",livePending="",liveSeq=0;
let liveFocusSeq=0,liveFocusBusy=false,liveFocusOpening=false;
function updateLiveFocusControls(){
 if(!liveKdbMode)return;
 const ready=Boolean(liveContext&&!liveContext.offline&&liveActive&&!livePending&&!liveFocusOpening);
 $("liveFocusFromFallback").hidden=Boolean(liveContext?.offline);
 $("liveFocusPanel").hidden=!ready;
 $("liveFocusNet").disabled=!ready;
 $("liveFocusSubmit").disabled=!ready||liveFocusBusy;
 $("liveFocusFromFallback").disabled=!ready;
}
function clearLiveFocus(){
 ++liveFocusSeq;liveFocusBusy=false;
 $("liveFocusForm").setAttribute("aria-busy","false");
 $("liveFocusNet").value="";
 $("liveFocusResult").replaceChildren();$("liveFocusResult").hidden=true;
 $("liveFocusStatus").textContent="";
 $("liveFocusStatus").classList.remove("warn");
}
function liveFocusMessage(message,error=false){
 $("liveFocusStatus").textContent=message;
 $("liveFocusStatus").classList.toggle("warn",error);
}
const liveFocusDirection={ input:"输入",output:"输出",inout:"双向",npiNlInput:"输入",npiNlOutput:"输出",npiNlInout:"双向" };
const liveFocusReasons={
 outside_scope:"端点不在当前层和直属子模块",
 unsupported_endpoint:"不支持该端点类型",
 wrong_direction:"端点方向与驱动/负载角色不一致",
 range_mismatch:"端点位宽或声明范围不一致",
 unverified_net:"无法核实端点属于此完整网络",
 duplicate:"重复端点",
 endpoint_limit:"端点超过本次处理上限",
 conflicting_roles:"同一端点同时报告为驱动和负载"
};

function liveFocusRange(x){
 const range=x?.range;
 return Number.isInteger(x?.width)&&x.width>0
   ?(Array.isArray(range)&&range.length===2&&range.every(Number.isInteger)?"["+range.join(":")+"] · ":"")+x.width+" 位"
   :"位宽未核实";
}
function paintLiveFocusResult(data){
 const box=$("liveFocusResult");
 box.replaceChildren();
 const name=txtHtml("h3",data.net.path);name.title=data.net.path;
 box.append(name,txtHtml("p",liveFocusRange(data.net)+" · 只读端点报告"));
 const omissions=Array.isArray(data.omissions)?data.omissions:[];
 const omitted=omissions.some(x=>!x||!Number.isInteger(x.count)||x.count>0);
 for(const [ids,role,title] of [["drivers","driver","驱动端"],["loads","load","负载端"]]){
   const rows=data[ids];
   const observed=data.observed?.[role];
   const hasCount=Number.isInteger(observed)&&observed>=rows.length;
   const section=txtHtml("section","");
   section.append(txtHtml("h4",title+" · 已核实 "+rows.length+(hasCount?" / NPI 观察 "+observed:"")));
   if(!rows.length){
     section.append(txtHtml("p",hasCount&&observed===0&&!omitted
       ?"本次查询未观察到"+title+"。"
       :"本次没有可核实的"+title+"；不能据此判断网络没有此类端点。"));
   }else{
     const list=txtHtml("ul","");
     for(const row of rows){
       const item=txtHtml("li","");
       const path=txtHtml("code",row.path||"端点路径未提供");
       const info=[row.owner?"所属："+row.owner:"",row.pin?"引脚："+row.pin:"",
         row.direction?(Object.hasOwn(liveFocusDirection,row.direction)?liveFocusDirection[row.direction]:row.direction):"",liveFocusRange(row)].filter(Boolean).join(" · ");
       item.append(path,txtHtml("small",info));list.append(item);
     }
     section.append(list);
   }
   box.append(section);
 }
 if(omitted){
   const list=txtHtml("ul","");
   for(const item of omissions){if(item&&item.count!==0)list.append(txtHtml("li",(Object.hasOwn(liveFocusReasons,item.reason)?liveFocusReasons[item.reason]:String(item.reason??"未说明原因"))+"："+String(item.count??"未核实")));}
   const details=txtHtml("details","");details.open=true;
   details.append(txtHtml("summary","未核实 / 省略的端点"),list);box.append(details,txtHtml("p","省略不表示电路断开；只列出本次已核实的端点。"));
 }
 box.hidden=false;
}
$("liveFocusFromFallback").onclick=()=>{
 if($("liveFocusFromFallback").disabled)return;
 if(shell.classList.contains("hide-right"))togglePanel("right",true);
 $("liveFocusNet").focus();$("liveFocusPanel").scrollIntoView({block:"nearest"});
};
$("liveFocusForm").onsubmit=async event=>{
 event.preventDefault();
 if(!liveKdbMode||$("liveFocusSubmit").disabled)return;
 const context=liveContext,scope=liveActive,entered=$("liveFocusNet").value.trim();
 const prefix=scope+".",leaf=entered.startsWith(prefix)?entered.slice(prefix.length):entered;
 if(!/^[A-Za-z_$][A-Za-z0-9_$]*(?:\[-?\d{1,9}:-?\d{1,9}\])?$/.test(leaf)){
   $("liveFocusResult").replaceChildren();$("liveFocusResult").hidden=true;
   liveFocusMessage("请输入当前层声明的完整网络：使用网络名称或本层完整路径；仅接受完整声明范围，不支持其他层、位选或通配符。",true);return;
 }
 const net=prefix+leaf;
 if(net.length>1024){liveFocusMessage("网络路径太长。",true);return;}
 const generation=++liveFocusSeq;
 const current=()=>generation===liveFocusSeq&&context===liveContext&&scope===liveActive&&!livePending&&!liveFocusOpening;
 liveFocusBusy=true;updateLiveFocusControls();$("liveFocusForm").setAttribute("aria-busy","true");
 $("liveFocusResult").replaceChildren();$("liveFocusResult").hidden=true;
 liveFocusMessage("正在从 KDB 读取此网络的端点…");
 try{
   const data=await api("verdi-live/focus",{session:context.session,revision:context.revision,scope,net});
   if(!current())return;
   if(data.session!==context.session||data.revision!==context.revision||data.root!==context.root||
      data.scope!==scope||data.net?.path!==net||data.read_only!==true||
      !Array.isArray(data.drivers)||!Array.isArray(data.loads))throw Error("结果不属于当前只读作用域。请重新查询。");
   paintLiveFocusResult(data);
   liveFocusMessage("查询完成。");
 }catch(err){if(current())liveFocusMessage(err.message,true);}
 finally{if(current()){liveFocusBusy=false;updateLiveFocusControls();$("liveFocusForm").setAttribute("aria-busy","false");}}
};
const liveDialog=$("liveKdbDialog");
liveDialog.addEventListener("close",()=>{liveFocusOpening=false;updateLiveFocusControls();});
let livePickerSeq=0;
liveDialog.addEventListener("close",()=>{++livePickerSeq;});
function liveError(message=""){
 $("liveKdbError").textContent=message;
 $("liveKdbError").hidden=!message;
}
function drawLiveTree(focusPath,focusKind){
 const host=$("hierarchy"),scroll=host.scrollTop;
 if(!liveContext)return;
 const list=document.createElement("ul");list.className="hierarchy-list";
 let restore=null,remaining=1200;
 function build(entry,at){
   if(--remaining<0)return;
   const node=document.createElement("li");node.dataset.liveScope=entry.scope;
   const row=document.createElement("div");row.className="hierarchy-row";
   const children=liveKnown.get(entry.scope),expanded=liveExpanded.has(entry.scope);
   if(!children||children.length){
     const toggle=btn("",()=>{
       if(!children){loadLiveScope(entry.scope,true,"toggle");return;}
       if(expanded)liveExpanded.delete(entry.scope);else liveExpanded.add(entry.scope);
       drawLiveTree(entry.scope,"toggle");
     });
     toggle.className="hierarchy-disclosure";
     toggle.append(icon("chevron"));toggle.setAttribute("aria-expanded",String(expanded));
     toggle.setAttribute("aria-label",(expanded?"折叠 ":"展开 ")+entry.name);
     if(focusPath===entry.scope&&focusKind==="toggle")restore=toggle;
     row.append(toggle);
   }else{
     const spacer=document.createElement("span");spacer.className="hierarchy-placeholder";row.append(spacer);
   }
   const label=btn(entry.name,()=>loadLiveScope(entry.scope,true,"label"));
   label.className="hierarchy-label";label.prepend(icon("cube"));
   label.title=entry.scope+(entry.definition?" : "+entry.definition:"");
   if(liveActive===entry.scope)label.setAttribute("aria-current","location");
   if(livePending===entry.scope)label.setAttribute("aria-busy","true");
   if(entry.definition&&entry.name!==entry.definition){
     const tag=txtHtml("small",entry.definition);tag.className="hierarchy-def";label.append(tag);
   }
   // Native Tab navigation plus tree-style arrow navigation.
   row.addEventListener("keydown",e=>{
     const button=e.target.closest("button");
     if(!button||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
     if(e.key==="Enter"||e.key===" "){
       e.preventDefault();if(!e.repeat)button.click();return;
     }
     const find=(scope,part=".hierarchy-label")=>[...host.querySelectorAll("[data-live-scope]")]
       .find(n=>n.dataset.liveScope===scope)?.firstElementChild.querySelector(part);
     if(e.key==="ArrowRight"){
       e.preventDefault();
       if(!expanded)row.querySelector(".hierarchy-disclosure")?.click();
       else if(children?.[0])find(children[0].scope)?.focus();
     }else if(e.key==="ArrowLeft"){
       e.preventDefault();
       if(expanded&&children?.length)row.querySelector(".hierarchy-disclosure")?.click();
       else find(liveParent.get(entry.scope))?.focus();
     }else if(e.key==="ArrowUp"||e.key==="ArrowDown"){
       e.preventDefault();
       const labels=[...host.querySelectorAll(".hierarchy-label")],i=labels.indexOf(label);
       labels[i+(e.key==="ArrowUp"?-1:1)]?.focus();
     }
   });
   if(focusPath===entry.scope&&(focusKind==="label"||!restore))restore=label;
   row.append(label);node.append(row);at.append(node);
   if(expanded&&children?.length){
     const more=document.createElement("ul");more.className="hierarchy-list";node.append(more);
     for(const child of children)build(child,more);
   }
 }
 build(liveContext.head,list);
 if(remaining<0)list.append(txtHtml("li","树显示已达上限；请折叠其他分支。"));
 host.replaceChildren(list);host.scrollTop=scroll;
 restore?.focus({preventScroll:true});
}
const liveFallbackReasons={
 child_limit:"实例数超过单层绘制上限",
 pin_limit:"引脚数超过单层绘制上限",
 bit_limit:"总线位元数量超过单层绘制上限",
 metadata_limit:"元数据超过读取预算",
 byte_limit:"原始数据超过读取大小上限",
 view_byte_limit:"生成的视图超过大小上限"
};
// These are exact NPI enum matches. Unknown kinds retain their original spelling.
const livePrimitiveNames={
 npiNlMuxCell:"多路选择器 (MUX)",
 npiNlFlipFlopCell:"触发器 (FF)",
 npiNlLatchCell:"锁存器",
 npiNlAdderCell:"加法器",
 npiNlMinusCell:"减法器",
 npiNlSubCell:"减法器",
 npiNlMulCell:"乘法器",
 npiNlSraCell:"算术右移",
 npiNlSlaCell:"算术左移",
 npiNlAndCell:"与逻辑",
 npiNlLogOrCell:"逻辑或",
 npiNlEqCompCell:"等于比较",
 npiNlGreateCompCell:"大于比较",
 npiNlLessCompCell:"小于比较",
 npiNlUnsignedCell:"无符号转换",
 npiNlAssignCell:"赋值"
};
// View geometry belongs to a single opened KDB session, never to a Canvas project.
// At most 16 visited scopes; electrical data is neither cached nor altered here.
const liveGeometryBySession=new WeakMap();
let liveGeometry=null;
function rememberLiveGeometry(){
 if(!liveContext||!liveGeometry)return;
 let cache=liveGeometryBySession.get(liveContext);
 if(!cache){cache=new Map();liveGeometryBySession.set(liveContext,cache);}
 cache.delete(liveActive);cache.set(liveActive,liveGeometry);
 if(cache.size>16)cache.delete(cache.keys().next().value);
}
function restoreLiveGeometry(report){
 const full=report.hierarchy_only!==true&&s.cells.length<=600;
 // Detach the few objects sketch() decorates; never mutate the received view.
 s.cells=s.cells.map(c=>({...c}));s.ports=s.ports.map(p=>({...p}));
 liveGeometry=full?(liveGeometryBySession.get(liveContext)?.get(liveActive)??{reroute:false}):null;
 if(liveGeometry?.cells){
   for(const c of s.cells)if(liveGeometry.cells.has(c.name))c.xy=liveGeometry.cells.get(c.name).slice();
   for(const p of s.ports)if(liveGeometry.ports.has(p.name))p.xy=liveGeometry.ports.get(p.name).slice();
 }
 for(const [key,eligible] of [["liveAutoLayout",s.cells.length||s.ports.length],["liveReroute",s.edges.length]]){
   const b=$(key);b.hidden=false;b.disabled=!full||!eligible;
   b.title=!full?"本层仅有层级摘要，没有可重排的完整连接图":key==="liveAutoLayout"?"按真实连接重排本层，仅改变显示":"保留器件位置，按走线长度和真实扇出重新分配通道";
 }
}
// Arrange strongly connected components as units (loops are still drawn). Known
// sequential inputs terminate rank propagation; no other edge is inferred.
function layoutLiveGeometry(view){
 const cs=view.cells,by=new Map(cs.map(c=>[c.name,c])),idx=new Map(cs.map((c,i)=>[c.name,i]));
 const adj=cs.map(()=>new Set()),links=cs.map(()=>[]),touched=new Set(),portHits=new Map();
 const rel=new Map();
 for(const c of cs){const rows=pinRows(c);rows.op=inferredOperator(c);
   rel.set(c.name,new Map(cellPins(c,rows).map(p=>[p.p.name,p])));}
 for(const [a,b] of view.edges){
   if(a[0]==="c")touched.add(a[1]);if(b[0]==="c")touched.add(b[1]);
   if(a[0]==="c"&&b[0]==="c"&&by.has(a[1])&&by.has(b[1])&&a[1]!==b[1]){
     const i=idx.get(a[1]),j=idx.get(b[1]);links[j].push([i,a[2],b[2]]);
     if(by.get(b[1]).rtl_symbol?.group!=="seq")adj[i].add(j);
   }else for(const [p,c] of [[a,b],[b,a]])if(p[0]==="p"&&c[0]==="c"&&by.has(c[1])){
     if(!portHits.has(p[1]))portHits.set(p[1],[]);
     portHits.get(p[1]).push([c[1],c[2]]);
   }
 }
 const seen=new Map(),low=new Map(),stack=[],open=new Set(),parts=[],owner=[];
 function visit(i){const order=seen.size;seen.set(i,order);low.set(i,order);stack.push(i);open.add(i);
   for(const j of adj[i]){if(!seen.has(j)){visit(j);low.set(i,Math.min(low.get(i),low.get(j)));}
     else if(open.has(j))low.set(i,Math.min(low.get(i),seen.get(j)));}
   if(low.get(i)===order){let k;const members=[];do{k=stack.pop();open.delete(k);owner[k]=parts.length;members.push(k);}while(k!==i);
     parts.push(members);}
 }
 cs.forEach((c,i)=>{if(!seen.has(i))visit(i);});
 const dag=parts.map(()=>new Set()),degree=parts.map(()=>0),rank=parts.map(()=>0);
 adj.forEach((to,i)=>{for(const j of to){const x=owner[i],y=owner[j];if(x!==y&&!dag[x].has(y)){dag[x].add(y);degree[y]++;}}});
 const queue=degree.flatMap((x,i)=>x?[]:[i]);
 for(let q=0;q<queue.length;q++){const x=queue[q];for(const y of dag[x]){rank[y]=Math.max(rank[y],rank[x]+1);if(!--degree[y])queue.push(y);}}
 const cols=[],slot=[],coord=new Map(),ports=new Map();
 for(let i=0;i<cs.length;i++)if(touched.has(cs[i].name)){
   const r=rank[owner[i]];(cols[r]??=[]).push(i);
 }
 // Stable median sweeps reduce crossing among neighboring logic levels.
 const incoming=adj.map(()=>[]);adj.forEach((to,i)=>{for(const j of to)incoming[j].push(i);});
 const mid=values=>{const a=values.sort((x,y)=>x-y);return (a[(a.length-1)>>1]+a[a.length>>1])/2;};
 const lex=(a,b)=>a<b?-1:a>b?1:0;
 for(const col of cols){if(col)col.sort((i,j)=>lex(cs[i].name,cs[j].name)).forEach((i,p)=>slot[i]=p);}
 for(const forward of [true,false,true,false]){
   const levels=forward?cols:[...cols].reverse();
   for(const col of levels){if(!col)continue;
     const scores=new Map(col.map(i=>{const n=[...(forward?incoming[i]:adj[i])].filter(j=>rank[owner[j]]!==rank[owner[i]]);
       return [i,n.length?mid(n.map(j=>slot[j])):slot[i]];}));
     col.sort((i,j)=>scores.get(i)-scores.get(j)||slot[i]-slot[j]).forEach((i,p)=>slot[i]=p);
   }
 }
 let x=248,bottom=0,right=230;
 for(const col of cols){if(!col)continue;let y=58,maxW=0;
   for(const i of col){const c=cs[i],[w,h]=c.dim;
     const ys=links[i].flatMap(([j,out,pin])=>{const prev=cs[j],p=coord.get(prev.name),src=rel.get(prev.name).get(out),dst=rel.get(c.name).get(pin);
       return p&&p[0]<x&&src?.edge==="right"&&dst?.edge==="left"?[p[1]+src.y-dst.y]:[];});
     // Do not trade compactness for a far-away feedback pin. Earlier cells in
     // this same column retain full body and pin-label clearance.
     if(ys.length)y=Math.max(y,Math.min(y+128,mid(ys)));
     coord.set(c.name,[x,y]);bottom=Math.max(bottom,y+h);right=Math.max(right,x+w);y+=h+56;maxW=Math.max(maxW,w);
   }
   x+=maxW+146;
 }
 // Missing connections are not reversed or guessed. Park unconnected glyphs on
 // a separate shelf, rather than laying a false pipeline through them.
 let sx=248,sy=bottom?bottom+100:58,line=0;const end=248+Math.max(780,Math.min(1600,right-248));
 for(const c of cs.filter(c=>!touched.has(c.name)).sort((a,b)=>lex(a.name,b.name))){
   const [w,h]=c.dim;if(sx>248&&sx+w>end){sx=248;sy+=line+50;line=0;}
   coord.set(c.name,[sx,sy]);right=Math.max(right,sx+w);sx+=w+86;line=Math.max(line,h);
 }
 for(const output of [false,true]){
   const names=view.ports.filter(p=>(p.direction==="output")===output);
   const rows=names.map(p=>{const hits=(portHits.get(p.name)??[]).flatMap(([n,pin])=>{const at=coord.get(n),pt=rel.get(n)?.get(pin);return at&&pt?[[at[0]+pt.x,at[1]+pt.y]]:[];});
     const nearest=hits.sort((a,b)=>(output?b[0]-a[0]:a[0]-b[0])||a[1]-b[1])[0];
     return [p.name,nearest?.[1]??Infinity];}).sort((a,b)=>a[1]-b[1]||lex(a[0],b[0]));
   let prev=22;for(const [n,wish] of rows){const y=Number.isFinite(wish)?Math.max(prev+20,wish):prev+29;
     ports.set(n,[output?right+90:145,y]);prev=y;}
 }
 return {cells:coord,ports,reroute:true};
}
// Re-run the editor's obstacle router; keep each input index so the Aria label,
// conductor identity, widths and proven junction semantics still match the source.
function liveRouteOrder(entries,joins,get){
 if(!liveKdbMode||!liveGeometry?.reroute||Object.keys(joins).length)return entries;
 const families=new Map();
 for(const row of entries){
   const [index,[a,b]]=row,A=get(a),B=get(b),w=row[1][2];
   const meta=s.wire_signals?.[index],whole=A&&B&&isWholeEdge(meta,w,A[2],B[2]);
   const key=whole?JSON.stringify([a,meta?.id??A[2].net,w]):"edge:"+index;
   if(!families.has(key))families.set(key,[]);
   families.get(key).push({row,d:A&&B?Math.abs(A[0]-B[0])+Math.abs(A[1]-B[1]):Infinity});
 }
 const ordered=[...families.values()];
 // Establish long trunks for true fan-out; short single nets get first choice
 // of straight tracks. Tie-break on original order to keep redraws repeatable.
 for(const f of ordered)f.sort((a,b)=>b.d-a.d||a.row[0]-b.row[0]);
 return ordered.sort((a,b)=>a[0].d-b[0].d||a[0].row[0]-b[0].row[0]).flatMap(f=>f.map(x=>x.row));
}
function liveVisualCommand(arrange){
 if(!liveKdbMode||!s||!liveGeometry||livePending)return;
 if(arrange){
   liveGeometry=layoutLiveGeometry(s);
   for(const c of s.cells)c.xy=liveGeometry.cells.get(c.name).slice();
   for(const p of s.ports)p.xy=liveGeometry.ports.get(p.name).slice();
 }else liveGeometry.reroute=true;
 rememberLiveGeometry();sketch();if(arrange)fit();
 const blocked=canvas.querySelectorAll("[data-route-blocked]").length;
 status((arrange?"已自动布局并布线":"已按当前位置重新布线")+" · "+liveActive+" · 仅更改显示"+(blocked?" · "+blocked+" 条受阻，见诊断":""));
}
$("liveAutoLayout").onclick=()=>liveVisualCommand(true);
$("liveReroute").onclick=()=>liveVisualCommand(false);
function renderLiveFallback(report,view,entries){
 const isFallback=report.hierarchy_only===true, panel=$("liveHierarchyFallback");
 panel.hidden=!isFallback;
 $("viewport").classList.toggle("live-hierarchy-only",isFallback);
 $("viewport").classList.toggle("live-hierarchy-leaf",isFallback&&!view.cells.length);
 $("exportSVG").hidden=isFallback;
 if(!isFallback)return;
 const counts=report.scope_summary??{}, hasChildren=entries.length>0;
 const exact=counts.hierarchy_exact===true, shown=counts.shown_hierarchy??entries.length;
 const out=$("liveHierarchyScopeNote");
 if(exact&&counts.hierarchical_children===0){
   out.textContent="这一层没有下一级模块，可查看原语统计。";
 }else if(hasChildren){
   out.textContent="可继续打开左侧层级中的模块。画布上的模块框不表示连线。";
 }else{
   out.textContent="本次未读取到可显示的下一级模块，不能据此判断本层没有子模块。";
 }
 $("liveHierarchyLimit").textContent=(liveFallbackReasons[report.fallback_reason]??"本层超过显示预算")+"。本次未生成连线图，这是显示限制，不代表电路断开。";
 const stats=$("liveHierarchyStats");
 stats.replaceChildren();
 function field(title,val){const div=txtHtml("div","");div.append(txtHtml("dt",title),txtHtml("dd",String(val)));stats.append(div);}
 const count=(n,isExact)=>Number.isInteger(n)&&n>=0?(isExact?String(n):"至少 "+n):"未统计";
 field("直属对象",count(counts.objects,counts.objects_exact===true));
 field("下一级模块",count(counts.hierarchical_children,exact));
 field("已列出模块",count(shown,true));
 field("边界端口",count(counts.port_count,true));
 field(counts.objects_exact===true&&counts.scanned_objects===counts.objects?"RTL 原语":"已扫描 RTL 原语",count(counts.rtl_objects,true));
 if(counts.objects_exact!==true||counts.scanned_objects!==counts.objects)field("已扫描对象",count(counts.scanned_objects,true));
 const kinds=Array.isArray(counts.cell_types)?counts.cell_types:[];
 $("liveHierarchyPrimitives").hidden=kinds.length===0;$("liveHierarchyPrimitives").open=false;
 $("liveHierarchyKinds").replaceChildren(...kinds.map(item=>txtHtml("li",
   (Object.hasOwn(livePrimitiveNames,item.kind)?livePrimitiveNames[item.kind]:item.kind)+"："+item.count)));
}
let snapshotDownloading=false;
$("downloadKdbSnapshot").onclick=async()=>{
 const context=liveContext,scope=liveActive,button=$("downloadKdbSnapshot");
 if(!context||context.offline||!scope||livePending||snapshotDownloading)return;
 if(!window.confirm("导出当前实例及子层为离线 JSON ZIP？最多 128 个实例，约 3 分钟上限。\n"+scope))return;
 snapshotDownloading=true;button.disabled=true;status("正在从 Verdi 导出离线快照…");
 try{
   const r=await fetch("/api/verdi-live/export",{method:"POST",headers:{"Content-Type":"application/json"},
                 body:JSON.stringify({session:context.session,revision:context.revision,scope})});
   if(!r.ok){const error=(await r.json().catch(()=>({}))).error;throw Error(error||"快照导出失败");}
   const url=URL.createObjectURL(await r.blob()), link=document.createElement("a");
   link.href=url;link.download="canvas-kdb-snapshot.zip";document.body.append(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),15000);
   status("离线快照已下载。缺失／摘要层级可在快照中查看。");
 }catch(err){status(err.message,true);}
 finally{snapshotDownloading=false;button.disabled=false;}
};
function liveLabel(){return liveContext?.offline ? '离线 KDB 快照' : 'Verdi KDB 实时';}
function showLiveScope(payload,expand=true,kind=null){
 if(!payload?.view||!Array.isArray(payload.entries))throw Error("没有收到实时 KDB 作用域。");
 if(payload.entries.some(e=>typeof e.scope!=="string"||typeof e.name!=="string"))throw Error("实时 KDB 层级格式不正确。");
 liveActive=payload.scope;livePending="";clearLiveFocus();updateLiveFocusControls();
 $("downloadKdbSnapshot").hidden=payload.offline===true;
 liveKnown.set(payload.scope,payload.entries);
 for(const e of payload.entries)liveParent.set(e.scope,payload.scope);
 if(expand)liveExpanded.add(payload.scope);
 for(let parent=liveParent.get(payload.scope), left=128; parent&&left--;parent=liveParent.get(parent))
   liveExpanded.add(parent);
 mod=payload.scope;topName=payload.root;rev=payload.revision;
 $("title").textContent=payload.view.module;$("title").title=payload.scope;
 $("scopePath").textContent=payload.scope;$("scopePath").title=payload.scope;
 $("scopePath").classList.toggle("root",payload.scope===payload.root);
 selected="";selectedPort="";selectedFigure="";selectedRoute=null;focus="";filter="";
 draft=null;draftFigure=null;drag=null;signalVisibilitySelection=null;arrangedKeys.clear();hideWireTooltip();$("netQuery").value="";
 s={...payload.view,verdi_snapshot:true};
 s.wire_routes={...s.wire_routes,...s.wire_tracks};
 const report=payload.report??{};
 restoreLiveGeometry(report);
 renderLiveFallback(report,s,payload.entries);
 paintScopeData(true,report);
 if(report.hierarchy_only===true)$("empty").hidden=true;
 drawLiveTree(kind?payload.scope:null,kind);
 status(liveLabel()+(report.hierarchy_only===true?" · 当前层仅显示层级":" · 当前层只读")+(payload.snapshot_omissions ? " · "+payload.snapshot_omissions+" 个实例未导出" : ""));
}
async function loadLiveScope(scope,expand=true,kind=null){
 const context=liveContext;
 if(!context||livePending===scope)return;
 if(scope===liveActive){
   ++liveSeq;livePending="";updateLiveFocusControls();
   if(expand)liveExpanded.add(scope);
   drawLiveTree(scope,kind);status(liveLabel()+" · 当前层只读");return;
 }
 const generation=++liveSeq;livePending=scope;clearLiveFocus();updateLiveFocusControls();
 status(liveContext.offline?"正在从离线快照读取实例…":"正在从 KDB 读取所选实例…");
 drawLiveTree(kind?scope:null,kind);
 try{
   const data=await api("verdi-live/scope",{session:context.session,revision:context.revision,scope});
   if(generation!==liveSeq||context!==liveContext)return;
   if(data.session!==context.session||data.revision!==context.revision||data.root!==context.root||data.scope!==scope)
     throw Error("KDB 会话已变化，请重新打开 KDB。");
   showLiveScope(data,expand,kind);
 }catch(err){
   if(generation!==liveSeq)return;
   livePending="";updateLiveFocusControls();drawLiveTree(kind?scope:null,kind);status(err.message,true);
 }
}
let openingOffline=false;
async function showLiveKdbPicker(){
 const picker=++livePickerSeq;
 const button=$("submitLiveKdb");
 button.disabled=true;liveError();
 $("liveKdbAvailability").textContent="正在检查本地 Verdi 服务…";
 if(!liveDialog.open)liveDialog.showModal();
 try{
   const st=await api("verdi-live/status");
   if(picker!==livePickerSeq||!liveDialog.open)return;
   openingOffline=st.offline===true;
   $("liveKdbHeading").textContent=openingOffline?"打开离线 KDB 快照":"打开 Verdi KDB 实时视图";
   for(const key of ["liveKdbDir","liveKdbRoot"]){
     $(key).parentElement.hidden=openingOffline;
     $(key).required=!openingOffline;
   }
   button.textContent=openingOffline?"打开快照":"打开";
   if(openingOffline){
     document.title="Digital Canvas · 离线 KDB 快照";
     document.querySelector("header .brand small")?.replaceChildren("KDB SNAPSHOT");
     $("title").textContent="离线 KDB 快照";
     $("liveKdbAvailability").textContent="从本地选定的 ZIP 读取层级；不使用 Verdi 或远程连接。";
     button.disabled=false;
     return;
   }
   $("liveKdbAvailability").textContent=st.available?"已连接本地实时服务，也可以打开本地快照。":"本机无需 Verdi 即可打开本地快照。";
   button.disabled=!st.available;
 }catch(err){if(picker===livePickerSeq&&liveDialog.open){$("liveKdbAvailability").textContent="无法连接实时 KDB 服务。";liveError(err.message);}}
}
function adoptLive(data){
 if(!data.session||typeof data.root!=="string"||data.scope!==data.root||!data.view||!Array.isArray(data.entries))
   throw Error("KDB 服务没有返回有效的根实例。");
 liveKnown.clear();liveParent.clear();liveExpanded.clear();hiddenSignalsByModule.clear();wireMarksByModule.clear();
 liveContext={session:data.session,revision:data.revision,root:data.root,offline:data.offline===true,head:{scope:data.root,name:data.root,definition:data.view.module}};
 showLiveScope(data);
 $("changeLiveKdb").title=data.offline?"打开实时 KDB 或更换离线快照":"打开 KDB 或离线快照";
 $("changeLiveKdb").textContent="打开 KDB / 快照…";
 $("liveTreeHelp").textContent=data.offline?"选择实例，按 Enter／空格打开。每一层都只从本地 ZIP 读取。":"选择实例，按 Enter／空格打开。方向键浏览；首次展开时读取直属层级。";
 document.title=data.offline?"Digital Canvas · 离线 KDB 快照":"Digital Canvas 0.3.8 · Verdi KDB 实时";
 document.querySelector("header .brand small")?.replaceChildren(data.offline?"KDB SNAPSHOT":"KDB LIVE");
 liveDialog.close();
 $("hierarchy").querySelector(".hierarchy-label")?.focus();
}
$("openOfflineKdb").onclick=async()=>{
 const file=$("offlineKdbFile").files[0],button=$("openOfflineKdb"),liveButton=$("submitLiveKdb");
 if(!file){liveError("请先选择 .zip 快照文件。");return;}
 if(file.size<=0||file.size>128*1024*1024){liveError("快照文件为空或超过 128 MiB。");return;}
 const generation=++liveSeq,picker=livePickerSeq;
 const current=()=>generation===liveSeq&&picker===livePickerSeq&&liveDialog.open;
 const previousLive=liveButton.disabled;
 liveButton.disabled=button.disabled=true;liveError();
 $("liveKdbAvailability").textContent="正在验证本地快照…";
 try{
   const r=await fetch("/api/verdi-live/offline-upload",{method:"POST",headers:{"Content-Type":"application/zip"},body:file});
   const data=await r.json();
   if(!r.ok)throw Error(data.error||"无法打开本地快照");
   if(!current())return;
   adoptLive(data);
   $("offlineKdbFile").value="";
 }catch(err){if(current()){liveError(err.message);$("liveKdbAvailability").textContent="打开失败，可重新选择文件。";}}
 finally{button.disabled=false;liveButton.disabled=previousLive;}
};
$("changeLiveKdb").onclick=showLiveKdbPicker;
$("cancelLiveKdb").onclick=()=>liveDialog.close();
$("liveKdbForm").onsubmit=async e=>{
 e.preventDefault();
 const button=$("submitLiveKdb"), dbdir=$("liveKdbDir").value.trim(),root=$("liveKdbRoot").value.trim();
 if(button.disabled||(!openingOffline&&(!dbdir||!root)))return;
 button.disabled=true;liveError();status("正在打开只读 KDB…");
 const generation=++liveSeq,picker=livePickerSeq;livePending="";liveFocusOpening=true;clearLiveFocus();updateLiveFocusControls();
 const current=()=>generation===liveSeq&&picker===livePickerSeq&&liveDialog.open;
 try{
   const data=await api("verdi-live/open",{dbdir,root});
   if(!current())return;
   adoptLive(data);
 }catch(err){if(current()){status(err.message,true);liveError(err.message);}}
 finally{if(generation===liveSeq){button.disabled=false;liveFocusOpening=false;updateLiveFocusControls();}}
};
if(liveKdbMode){
 document.body.classList.add("verdi-live");
 document.title="Digital Canvas 0.3.8 · Verdi KDB 实时";
 document.querySelector("header .brand small")?.replaceChildren("KDB LIVE");
 $("changeLiveKdb").hidden=$("liveTreeHelp").hidden=false;
 $("empty").hidden=true;$("title").textContent="Verdi KDB 实时";$("hierarchy").textContent="尚未打开 KDB。";
 status("请打开本机 KDB");
 showLiveKdbPicker();
}else{
 let started=false;
 const startEditor=async()=>{
   if(started)return;
   started=true;
   await doLoad("",true);
   if(s)status("就绪　·　拖动元件，滚轮缩放");
   // A quick switch can park an editor during its first async read.
   if(!s)started=false;
 };
 mountWorkspaceTabs(startEditor);

setInterval(async()=>{
 if(editorParked()||!started||busy||drag||draft||document.querySelector("dialog[open]")||document.activeElement.matches("input, select"))return;
 try{
   const a=await api("meta");
   if(a.revision!==rev){await doLoad(mod);if(s)status("已同步本地修改 · rev "+rev);}
 }catch{}
},1500);
}

/* dc-sidebar-splitters: view-only; no Canvas project state. */
(() => {
 const shell=document.querySelector('.shell'), small=matchMedia('(max-width:980px)');
 if(!shell || shell.querySelector('.dc-split')) return;
 const panels=[document.getElementById('palette'),document.getElementById('inspector')];
 const ids=['left','right'], tabs=['左侧栏','右侧栏'], k='dc.workbench.splitters.v1';
 let prefs={};try{const o=JSON.parse(localStorage.getItem(k)||'{}');if(o&&typeof o==='object'&&!Array.isArray(o))prefs=o;}catch{}
 const save=()=>{try{localStorage.setItem(k,JSON.stringify(prefs));}catch{}};
 const cl=(v,a,b)=>Math.max(a,Math.min(Math.max(a,b),v)), finite=Number.isFinite;
 const rect=(el)=>el.getBoundingClientRect();
 const groups=panels.map(p=>Array.from(p.children).filter(x=>x.matches('section,details')&&(!liveKdbMode||getComputedStyle(x).display!=='none')));
 const handles=[], widths=[null,null], minPane=52;
 const hidden=i=>shell.classList.contains('hide-'+ids[i]);
 const mode=()=>small.matches?'drawer':'wide';
 const sideKey=i=>mode()+'.'+ids[i];
 const paneKey=(i,j)=>'pane.'+ids[i]+'.'+j;
 const maxH=()=>Math.max(180,shell.clientHeight-10);
 // Keep the native responsive clamp() as the default, independently of any custom width.
 const probes=ids.map(side=>{const x=document.createElement('i');x.setAttribute('aria-hidden','true');x.className='dc-split-probe';x.style.width='var(--'+side+')';shell.append(x);return x;});
 const minW=i=>small.matches?Math.min(175,Math.max(100,shell.clientWidth-42)):[182,205][i];
 const budget=()=>Math.max(0,shell.clientWidth-(small.matches?36:300));
 const wanted=i=>finite(prefs[sideKey(i)])?prefs[sideKey(i)]:rect(probes[i]).width;
 const rangeW=i=>[minW(i),Math.max(minW(i),budget()-(!small.matches&&!hidden(1-i)?widths[1-i]||minW(1-i):0))];
 function sizeWidths(priority=0){
   const b=budget(),m=ids.map((s,i)=>minW(i));
   for(let i=0;i<2;i++)widths[i]=cl(wanted(i),m[i],b);
   if(!small.matches&&!hidden(0)&&!hidden(1)&&widths[0]+widths[1]>b){
     widths[1-priority]=Math.max(m[1-priority],b-widths[priority]);
     widths[priority]=Math.max(m[priority],b-widths[1-priority]);
   }
   ids.forEach((s,i)=>shell.style.setProperty('--dc-'+s,widths[i]+'px'));
 }
 function setH(i,j,v){
   const p=groups[i][j];if(p.matches('details:not([open])')){p.style.removeProperty('height');p.removeAttribute('data-dc-sized');return;}
   if(!finite(v)){p.style.removeProperty('height');p.removeAttribute('data-dc-sized');return;}
   p.style.height=cl(v,minPane,maxH())+'px';p.dataset.dcSized='';
 }
 function applyHeights(){groups.forEach((g,i)=>g.forEach((p,j)=>setH(i,j,prefs[paneKey(i,j)])));}
 function aria(){
   handles.forEach(h=>{
     const {i,j,bar}=h;
     const range=j<0?rangeW(i):[minPane,maxH()];
     const v=j<0?widths[i]:rect(groups[i][j]).height;
     bar.setAttribute('aria-valuemin',Math.round(range[0]));bar.setAttribute('aria-valuemax',Math.round(Math.max(range[1],v)));
     bar.setAttribute('aria-valuenow',Math.round(v));bar.setAttribute('aria-valuetext',Math.round(v)+' 像素');
   });
 }
 function state(i,j){
   if(j<0)return {value:widths[i],range:rangeW(i)};
   const a=rect(groups[i][j]).height, el=groups[i][j+1], b=rect(el).height;
   const pair=!el.matches('details:not([open])');
   return {value:a,total:a+b,pair,range:pair?[Math.max(minPane,a+b-Math.max(maxH(),b)),Math.max(minPane,Math.min(maxH(),a+b-minPane))]:[minPane,maxH()]};
 }
 function move(i,j,start,delta){
   const n=Math.round(cl(start.value+delta,...start.range));
   if(j<0){prefs[sideKey(i)]=n;sizeWidths(i);}
   else{prefs[paneKey(i,j)]=n;setH(i,j,n);if(start.pair){const b=Math.round(start.total-n);prefs[paneKey(i,j+1)]=b;setH(i,j+1,b);}}
   aria();
 }
 function handle(i,j){
   const bar=document.createElement('div');bar.className=j<0?'dc-split dc-side-split dc-'+ids[i]:'dc-split dc-row-split';
   bar.id='dc-split-'+ids[i]+'-'+(j<0?'width':j+1);
   const orient=j<0?'vertical':'horizontal', g=groups[i];
   const title=j<0?tabs[i]+'宽度':(g[j].querySelector('h2,summary')?.firstChild?.textContent?.trim()||tabs[i]+'第 '+(j+1)+' 区')+'高度';
   bar.tabIndex=0;bar.setAttribute('role','separator');bar.setAttribute('aria-orientation',orient);
   bar.setAttribute('aria-label',title);bar.title=title+'：拖动或使用方向键调节；双击或 Home 恢复默认';
   if(j<0){bar.setAttribute('aria-controls',panels[i].id);shell.append(bar);}
   else{if(!g[j].id)g[j].id='dc-pane-'+ids[i]+'-'+j;bar.setAttribute('aria-controls',g[j].id);g[j].after(bar);}
   handles.push({i,j,bar});
   const reset=()=>{if(j<0){delete prefs[sideKey(i)];sizeWidths(i);}else{delete prefs[paneKey(i,j)];delete prefs[paneKey(i,j+1)];applyHeights();}aria();save();};
   let active=null;
   bar.addEventListener('pointerdown',e=>{
     if(!e.isPrimary||e.button!==0)return;e.preventDefault();e.stopPropagation();
     bar.focus({preventScroll:true});bar.setPointerCapture(e.pointerId);bar.classList.add('dc-dragging');shell.dataset.dcResize=j<0?'col':'row';
     active={id:e.pointerId,pos:j<0?e.clientX:e.clientY,start:state(i,j)};
   });
   bar.addEventListener('pointermove',e=>{if(!active||active.id!==e.pointerId)return;e.preventDefault();
     const delta=(j<0?e.clientX:e.clientY)-active.pos; move(i,j,active.start,j<0&&i===1?-delta:delta);});
   const end=e=>{if(!active||active.id!==e.pointerId)return;active=null;bar.classList.remove('dc-dragging');delete shell.dataset.dcResize;save();};
   ['pointerup','pointercancel','lostpointercapture'].forEach(t=>bar.addEventListener(t,end));
   bar.addEventListener('dblclick',e=>{e.preventDefault();reset();});
   bar.addEventListener('keydown',e=>{
     if(e.key==='Home'){e.preventDefault();e.stopPropagation();reset();return;}
     const keys=j<0?['ArrowLeft','ArrowRight']:['ArrowUp','ArrowDown'];
     if(!keys.includes(e.key))return;e.preventDefault();e.stopPropagation();
     move(i,j,state(i,j),(e.key===keys[1]?1:-1)*(j<0&&i===1?-1:1)*(e.shiftKey?32:8));save();
   });
 }
 ids.forEach((_,i)=>{handle(i,-1);groups[i].forEach((_,j)=>{if(j+1<groups[i].length)handle(i,j);});});
 const refresh=()=>{sizeWidths();applyHeights();aria();};
 for(const g of groups)for(const p of g)if(p.matches('details'))p.addEventListener('toggle',refresh);
 new ResizeObserver(refresh).observe(shell);
 new MutationObserver(refresh).observe(shell,{attributes:true,attributeFilter:['class']});
 small.addEventListener('change',refresh);refresh();
})();
