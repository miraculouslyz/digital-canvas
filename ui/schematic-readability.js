// Reading preferences never enter a project, sidecar, ops, or electrical export.
const defaults = {mode:"show", patterns:"clk*, rst*, reset*", fanout:2, widths:true};
const modes = ["show","dim","hide"];
const titles = ["全部显示","淡化","隐藏"];
const key = "dc-reading-display-v1";
export function mountReadability(change) {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
  const pref = {mode:modes.includes(p.mode)?p.mode:defaults.mode,
    widths:p.widths!==false, patterns:typeof p.patterns==="string"?p.patterns.slice(0,256):defaults.patterns,
    fanout:Number.isInteger(p.fanout)&&p.fanout>=1&&p.fanout<=999?p.fanout:2};
  const $ = id => document.getElementById(id);
  const sync = () => {
    const i=modes.indexOf(pref.mode), quick=$("globalNetCycle");
    quick.textContent="全局网："+titles[i]; quick.title="时钟 / 复位网络："+titles[i]+"。点击切换到"+titles[(i+1)%3];
    quick.dataset.mode=pref.mode;
    $("readingMode").value=pref.mode; $("readingPatterns").value=pref.patterns;
    $("readingFanout").value=pref.fanout; $("readingBusWidths").checked=pref.widths;
  };
  function save() { try { localStorage.setItem(key,JSON.stringify(pref)); } catch {} sync();change(); }
  $("globalNetCycle").onclick=()=>{pref.mode=modes[(modes.indexOf(pref.mode)+1)%3];save();};
  $("readingMode").onchange=e=>{pref.mode=e.target.value;save();};
  $("readingPatterns").onchange=e=>{pref.patterns=e.target.value.trim().slice(0,256);save();};
  $("readingFanout").onchange=e=>{const n=e.target.valueAsNumber;
    pref.fanout=Number.isFinite(n)?Math.max(1,Math.min(999,Math.round(n))):2;save();};
  $("readingBusWidths").onchange=e=>{pref.widths=e.target.checked;save();};sync();
  return pref;
}
// A bare name is a prefix; asterisk is a wildcard. No user-supplied regex.
function match(s,p) {
  if (!p.includes("*")) return s.startsWith(p);
  let i=0,j=0,star=-1,k=0;
  while(i<s.length) {
    if (p[j]==="*") {star=j++;k=i;}
    else if (p[j]===s[i]) {i++;j++;}
    else if (star>=0) {j=star+1;i=++k;}
    else return false;
  }
  while(p[j]==="*")j++;return j===p.length;
}
export function globalNetIds(view,pref) {
  const marked=new Set(), counts=new Map(), matches=new Set();
  if (!view || pref.mode==="show") return marked;
  const pats=pref.patterns.toLowerCase().split(/[,，;；\s]+/).filter(Boolean);
  if(!pats.length) return marked;
  for(const [i,edge] of (view.edges||[]).entries()){
    const m=view.wire_signals?.[i]; if(!m?.id || m.constant) continue; // no guesses from cell/pin names
    const id=m.id;
    if(!counts.has(id))counts.set(id,new Set());
    counts.get(id).add(JSON.stringify(edge[1]));
    if(matches.has(id)) continue;
    for(const name of [m.name,...(m.ports||[])]) if(typeof name==="string"&&
        pats.some(p=>match(name.toLowerCase(),p))) {matches.add(id);break;}
  }
  for(const id of matches)if(counts.get(id).size>=pref.fanout)marked.add(id);
  return marked;
}
export function present(el,masked,mode) {
  if(masked&&mode==="hide") el.setAttribute("display","none"); else el.removeAttribute("display");
  if(masked&&mode==="dim") el.setAttribute("opacity",".19"); else el.removeAttribute("opacity");
}
function bestAnchor(points) {
  let best=null;
  for(let i=1;i<points.length;i++) {
    const [a,b]=[points[i-1],points[i]],length=Math.hypot(a[0]-b[0],a[1]-b[1]);
    if(length>0 && (!best||length>best.length))best={x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,length};
  }
  return best;
}
export function busMark(sv,w,at,ink) {
  const el=sv("g",{"data-bus-width":w,transform:"translate("+at.x+" "+at.y+")","pointer-events":"none","aria-label":w+" 位总线"});
  el.append(sv("path",{d:"M -3 4 L 3 -4",stroke:ink,"stroke-width":1.15,fill:"none"}),
    sv("text",{x:5,y:-4,fill:ink,"font-family":"sans-serif","font-size":10},String(w)));
  return el;
}
// Prefer an actual unsplit trunk; do not cover every fan-out branch with duplicate labels.
export function labelBuses(edges,pref,sv,ink) {
  const reps=new Map();
  for(const [key,e] of edges){
    e.busMark?.remove(); e.busMark=null;
    if(!pref.widths || !(e.w>1) || e.blocked) continue;
    const at=bestAnchor(e.full);if(!at)continue;
    const id=e.netMeta?.id?JSON.stringify([e.netMeta.id,e.w]):key;
    const prev=reps.get(id);
    if(!prev || (Boolean(prev.e.branch)!==Boolean(e.branch)?!e.branch:at.length>prev.at.length))reps.set(id,{e,at});
  }
  for(const {e,at} of reps.values()) {
    e.busMark=busMark(sv,e.w,at,ink); e.readGroup.append(e.busMark);
  }
}
export function moveBusMark(e) {
  if(!e.busMark)return;
  const at=!e.blocked&&bestAnchor(e.full);
  if(at){e.busMark.removeAttribute("display");e.busMark.setAttribute("transform","translate("+at.x+" "+at.y+")");}
  else e.busMark.setAttribute("display","none");
}
