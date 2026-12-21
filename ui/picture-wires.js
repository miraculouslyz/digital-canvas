import { sv } from "/ui/icons.js";

// A drawing overlay, never a netlist or a source of KDB-derived wire identity.
const NEUTRAL = "#000000", INK = "#b14ba2";
const DEFAULT_STYLE = Object.freeze({color:INK,width:2.1,pattern:"dash"});
const EPS = 0.1, MAX_ROUTES = 512, MAX_WAYPOINTS = 24;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const dist = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);

function orthogonalPoints(a, bends, b) {
  const points = [a];
  for (const next of [...bends, b]) {
    const last = points.at(-1);
    if (dist(last,next) < EPS) continue;
    if (Math.abs(last[0]-next[0]) >= EPS && Math.abs(last[1]-next[1]) >= EPS)
      points.push([next[0],last[1]]);
    points.push(next);
  }
  return points;
}
function svgPath(points) {
  return points.map((p,i) => (i ? "L" : "M")+p[0]+" "+p[1]).join(" ");
}
function orthogonal(a,bends,b) {return svgPath(orthogonalPoints(a,bends,b));}
function compact(points) {
  const out=[];
  for(const p of points){
    if(!out.length){out.push(p);continue;}
    const b=out.at(-1),a=out.at(-2);
    if(dist(p,b)<EPS)continue;
    if(a&&[0,1].some(i=>Math.abs(a[i]-b[i])<EPS&&Math.abs(b[i]-p[i])<EPS&&
       b[1-i]>=Math.min(a[1-i],p[1-i])-EPS&&b[1-i]<=Math.max(a[1-i],p[1-i])+EPS))out[out.length-1]=p;
    else out.push(p);
  }
  return out;
}
function nearestSegment(points,at) {
  let best=null;
  for(let i=0;i<points.length-1;i++){
    const a=points[i],b=points[i+1],long=Math.abs(a[0]-b[0])>=EPS?0:1,perp=1-long;
    const d=Math.hypot(at[perp]-a[perp],at[long]-clamp(at[long],Math.min(a[long],b[long]),Math.max(a[long],b[long])));
    if(!best||d<best.distance)best={i,long,perp,distance:d};
  }
  return best;
}
function slideSegment(points,seg,delta,leadLimit){
  const {i,long,perp}=seg,a=points[i],b=points[i+1],first=i===0,last=i+1===points.length-1;
  const lead=Math.sign(b[long]-a[long])*Math.min(Math.abs(b[long]-a[long])/4,leadLimit);
  const left=[...a],right=[...b],out=points.slice(0,i);
  // Leave short terminal legs when moving the first/last or only segment.
  // Its pin/wire attachment point stays in exactly the same location.
  if(first){out.push(a);left[long]+=lead;out.push([...left]);}
  if(last)right[long]-=lead;
  left[perp]+=delta;right[perp]+=delta;out.push(left,right);
  if(last){const r=[...b];r[long]-=lead;out.push(r,b);}
  return compact([...out,...points.slice(i+2)]);
}
function onPath(path, t) {
  try {
    const n=path.getTotalLength();
    if (!Number.isFinite(n) || n < EPS) return null;
    const q=path.getPointAtLength(clamp(t,0,1)*n);
    return [q.x,q.y];
  } catch { return null; }
}
function nearestPath(path, point) {
  // Deterministic bounded projection; no topology is read or inferred from proximity.
  const metric=t=>{const hit=onPath(path,t);return hit ? dist(hit,point) : Infinity;};
  let best=0, score=metric(0);
  for (let i=1;i<=48;i++) {const t=i/48,d=metric(t);if(d<score){score=d;best=t;}}
  for(let gran=1/96;gran>0.00004;gran/=2) for(const sign of [-1,1]) {
    const t=clamp(best+gran*sign,0,1),d=metric(t);
    if(d<score){score=d;best=t;}
  }
  return Number.isFinite(score) ? best : null;
}

function projectPolyline(points,point) {
  if(!Array.isArray(points)||points.length<2)return null;
  let length=0,best=null;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],dx=b[0]-a[0],dy=b[1]-a[1],span=Math.hypot(dx,dy);
    if(span<EPS)continue;
    const q=clamp(((point[0]-a[0])*dx+(point[1]-a[1])*dy)/(span*span),0,1);
    const distance=dist(point,[a[0]+dx*q,a[1]+dy*q]);
    if(!best||distance<best.distance)best={offset:length+span*q,distance};
    length+=span;
  }
  return best?{t:best.offset/length,distance:best.distance}:null;
}

export function createPictureWires({canvas,controls,active,visible,scope,project,ports,edges,targets,world,status,monochrome}) {
  const editedScopes = new WeakMap(), maskedLayers = new WeakSet();
  let state = null, currentContext = null, currentScope = "", root = null, draft = null,
      preview = null, mode = "", gesture = null, selected = null, hiddenDrawing = new Set();
  let defaults={...DEFAULT_STYLE}, manualDrag=null;
  const by=id=>canvas.ownerDocument.getElementById(id), styleButton=by("pictureStyleWire"),
    styleDialog=by("pictureWireStyleDialog"), styleForm=by("pictureWireStyleForm");
  let styleTarget=null;
  canvas.addEventListener("dc-annotation-mode",()=>{ if(mode||draft||selected||manualDrag){resetTool();render();} });
  function resetTool() { cancelManualDrag();mode=""; draft=null; gesture=null; selected=null; }
  function look(r){return r?.style??DEFAULT_STYLE;}
  if(styleButton&&styleDialog&&styleForm){
    const syncStylePreview=()=>{
      const line=by("pictureWirePreviewLine");
      if(!line)return;
      const color=by("pictureWireColor")?.value||defaults.color;
      const width=clamp(Number(by("pictureWireWidth")?.value)||defaults.width,0.5,12);
      const pattern=by("pictureWirePattern")?.value||defaults.pattern;
      line.setAttribute("stroke",monochrome()?NEUTRAL:color);
      line.setAttribute("stroke-width",String(width));
      if(pattern==="dash")line.setAttribute("stroke-dasharray","7 4");
      else line.removeAttribute("stroke-dasharray");
    };
    for(const id of ["pictureWireColor","pictureWireWidth","pictureWirePattern"]){
      by(id)?.addEventListener("input",syncStylePreview);
      by(id)?.addEventListener("change",syncStylePreview);
    }
    styleButton.onclick=()=>{
      if(!state||!active())return;
      styleTarget={state,id:selected?.kind==="manual"&&state.routes.has(selected.id)?selected.id:null};
      const style=styleTarget.id===null?defaults:look(state.routes.get(styleTarget.id));
      by("pictureWireStyleHint").textContent=(styleTarget.id===null?"新画图线的默认样式。":"所选手绘图线的样式。")+" 不改变 KDB 连接。"+(monochrome()?" 当前黑白显示，颜色设置仍会保留。":"");
      by("pictureWireColor").value=style.color;by("pictureWireWidth").value=style.width;by("pictureWirePattern").value=style.pattern;
      syncStylePreview();
      styleDialog.showModal();
    };
    by("pictureWireStyleCancel").onclick=()=>styleDialog.close();
    styleDialog.addEventListener("close",()=>{styleTarget=null;});
    styleForm.onsubmit=e=>{
      e.preventDefault();
      const color=by("pictureWireColor").value, width=by("pictureWireWidth").valueAsNumber,pattern=by("pictureWirePattern").value;
      if(!styleTarget||styleTarget.state!==state||!active()||!/^#[a-fA-F0-9]{6}$/.test(color)||
         !Number.isFinite(width)||width<0.5||width>12||!["dash","solid"].includes(pattern))return;
      const style={color,width,pattern};
      if(styleTarget.id===null)defaults=style;
      else { const item=state.routes.get(styleTarget.id);if(item)item.style=style; }
      styleDialog.close();canvas.focus({preventScroll:true});render();
      status("已更新图线样式，只影响图稿");
    };
  }
  // Nonempty, user-authored overlays belong to the opened snapshot, not the
  // renderer’s LRU. Never store SVG, scene objects or merely visited scopes.
  function rememberDrawing() {
    if (!state || !currentContext) return;
    let list=editedScopes.get(currentContext);
    if (state.routes.size || state.hidden.size) {
      if (!list) { list=new Map(); editedScopes.set(currentContext,list); }
      list.set(currentScope,state);
    } else if (list) {
      list.delete(currentScope);
      if (!list.size) editedScopes.delete(currentContext);
    }
  }
  function sync() {
    const context = visible() && project(), key = context ? scope() : "";
    if (currentContext !== context || currentScope !== key) {
      currentContext=context; currentScope=key; resetTool();
      state=null;
    }
    if(context && !state) {
      state=editedScopes.get(context)?.get(key) ?? {routes:new Map(),hidden:new Set(),next:1};
    }
    if (!context) state=null;
    if (!active()) resetTool();
    render();
  }
  function attach(host) { cancelManualDrag();root=host; }
  function position(ref) {
    if (ref.kind==="pin") return ports(ref.key);
    if (ref.kind==="wire" && !hiddenDrawing.has(ref.key)) {
      const path=edges().get(ref.key)?.pathEl;
      return path?.isConnected ? onPath(path,ref.t) : null;
    }
    return null;
  }
  function directPin(target) {
    const hit=target.closest?.("[data-endpoint-key],[data-pin-lead]");
    const cell=hit?.closest("[data-cell]");
    const key=hit?.dataset.endpointKey ?? (cell && hit.dataset.pinLead ? JSON.stringify(["c",cell.dataset.cell,hit.dataset.pinLead]) : null);
    return key&&ports(key)?{kind:"pin",key}:null;
  }
  function routeKey(node) {
    const row=node.closest?.("[data-route],[data-route-hit]");
    return row?.dataset.routeHit??row?.dataset.route;
  }
  function measureWire(key,pt,force=false) {
    if(!key||hiddenDrawing.has(key))return null;
    const rec=edges().get(key),path=rec?.pathEl;
    if(!path?.isConnected||path.hasAttribute("data-picture-hidden"))return null;
    let result=projectPolyline(rec.full,pt);
    // Fault/blocked paths may have discontinuous stubs instead of a polyline;
    // only project those if the user directly hit the rendered path/its hitbox.
    if(!result&&force){
      const t=nearestPath(path,pt),at=t===null?null:onPath(path,t);
      if(at)result={t,distance:dist(at,pt)};
    }
    return result?{kind:"wire",key,...result}:null;
  }
  function anchor(e,point,near=true) {
    const pt=[point.x,point.y];
    const m=canvas.getScreenCTM(),scale=m&&Math.hypot(m.a,m.b);
    if(!scale)return null;
    const stack=[e.target,...document.elementsFromPoint(e.clientX,e.clientY)].filter(node=>canvas.contains(node));
    for(const node of stack){const pin=directPin(node);if(pin)return pin;}
    const radius=11/scale;
    // Pick the nearest real segment, not an arbitrary underlying hitbox at
    // a crossing. Compare in screen pixels so zoom/pan does not change grip.
    const picks=[...new Set(stack.map(routeKey))].map(key=>measureWire(key,pt,true))
      .filter(wire=>wire && wire.distance<=radius).sort((a,b)=>a.distance-b.distance);
    let best=picks[0] ?? null;
    if(best && picks.some(p=>p.distance<=best.distance+0.75/scale &&
        edges().get(p.key)?.owner!==edges().get(best.key)?.owner)) return null;
    if(best||!near)return best;
    // Some pin captions/leads are intentionally pointer-transparent; let their
    // displayed geometry still be a usable endpoint in picture mode only.
    let pin=null,pinScore=Infinity;
    for(const node of canvas.querySelectorAll("[data-endpoint-key]")) {
      const key=node.dataset.endpointKey,at=ports(key);if(!at)continue;
      let score=dist(at,pt)*scale;
      if(score>11){
        const label=node.querySelector("[data-role=pin-label],[data-role=module-port-label]");
        if(label) {
          const r=label.getBoundingClientRect(), x=e.clientX, y=e.clientY;
          if(r.width&&r.height&&x>=r.left-2&&x<=r.right+2&&y>=r.top-2&&y<=r.bottom+2)
            score=Math.min(score,8+Math.abs(y-(r.top+r.bottom)/2)*0.1);
        }
      }
      if(score<=11&&score<pinScore){pin={kind:"pin",key};pinScore=score;}
    }
    if(pin)return pin;
    for(const key of edges().keys()){
      const wire=measureWire(key,pt);
      if(wire&&wire.distance<=radius&&(!best||wire.distance<best.distance))best=wire;
    }
    return best;
  }
  function same(a,b) { return a.kind===b.kind && a.key===b.key && (a.t===undefined || Math.abs(a.t-b.t)<0.0005); }

  function hideImported() {
    if (!root?.isConnected || !state?.hidden.size && !maskedLayers.has(root)) return;
    if(state?.hidden.size)maskedLayers.add(root);else maskedLayers.delete(root);
    // Suppress only branches actually drawn on a hidden trunk, never every
    // route on an electrical net. Keep the original topology and masks separate.
    hiddenDrawing=new Set(state?.hidden ?? []);
    if(hiddenDrawing.size) {
      const children=new Map(), pending=[...hiddenDrawing];
      for(const [key, record] of targets()) if(record.supportKey) {
        let list=children.get(record.supportKey);
        if(!list)children.set(record.supportKey,list=[]);
        list.push(key);
      }
      for(let i=0;i<pending.length;i++) for(const child of children.get(pending[i])??[]) {
        if(!hiddenDrawing.has(child)){hiddenDrawing.add(child);pending.push(child);}
      }
    }
    // The transparent hitpaths must be hidden along with the connector itself.
    for(const node of canvas.querySelectorAll("[data-route],[data-route-hit],[data-wire-tap]")) {
      const key=node.dataset.routeHit??node.dataset.wireTap??node.dataset.route;
      if(hiddenDrawing.has(key)) node.dataset.pictureHidden="true";
      else delete node.dataset.pictureHidden;
    }
    // Junction decorations are part of the image, but only while at least one
    // branch at that exact displayed point survives the visual mask.
    const visibleBranches = new Set();
    const maskedBranches = new Set();
    for (const [key,rec] of edges()) if (rec.branch?.junction) {
      const point = rec.branch.junction.join(",");
      (hiddenDrawing.has(key) ? maskedBranches : visibleBranches).add(point);
    }
    for (const node of canvas.querySelectorAll("[data-wire-junction]")) {
      const point = node.getAttribute("cx")+","+node.getAttribute("cy");
      if (maskedBranches.has(point) && !visibleBranches.has(point)) node.dataset.pictureHidden="true";
      else delete node.dataset.pictureHidden;
    }
  }
  function drawable(path, style, attrs={}) {
    return sv("path",{d:path,stroke:monochrome()?NEUTRAL:style.color,fill:"none","stroke-width":style.width,
      ...(style.pattern==="dash"?{"stroke-dasharray":"7 4"}:{}),"stroke-linecap":"round","stroke-linejoin":"round",...attrs});
  }
  function clearPreview(){preview?.remove();preview=null;}
  function paintPreview(end) {
    clearPreview();if(!root?.isConnected||!draft||!end)return;
    const start=position(draft.anchor);
    if(!start)return;
    const color=monochrome()?NEUTRAL:defaults.color;
    preview=sv("g",{"data-editor-only":"yes","pointer-events":"none","data-picture-wire-draft":"yes"});
    preview.append(drawable(orthogonal(start,draft.bends,end),defaults,{"pointer-events":"none",opacity:"0.8"}));
    const ct=canvas.getScreenCTM(),scale=ct&&Math.hypot(ct.a,ct.b)||1;
    preview.append(sv("circle",{cx:start[0],cy:start[1],r:5/scale,fill:color,stroke:"#fff",
      "stroke-width":"1.25","vector-effect":"non-scaling-stroke","data-picture-wire-origin":"yes"}));
    root.append(preview);
  }
  function render(){
    controls.group.hidden=!state||!active();
    controls.draw.setAttribute("aria-pressed",String(mode==="draw"));
    controls.erase.setAttribute("aria-pressed",String(mode==="erase"));
    if(!state?.hidden.size)hiddenDrawing.clear();
    controls.reset.disabled=!state||(!state.hidden.size&&!state.routes.size);
    if(mode) canvas.dataset.pictureTool=mode; else delete canvas.dataset.pictureTool;
    if(!root?.isConnected)return;
    root.replaceChildren();preview=null;hideImported();
    if(!state)return;
    for(const [id,r] of state.routes) {
      const a=position(r.a),b=position(r.b);
      if(!a||!b)continue;
      const data=orthogonal(a,r.bends,b);
      if(!data)continue;
      const style=look(r);
      const visible=drawable(data,style,{"data-picture-wire":id,"pointer-events":"none"});
      visible.append(sv("title",{},"手绘图线：仅为图片标注，不表示 KDB 连接"));
      const hit=sv("path",{d:data,fill:"none",stroke:"transparent","stroke-width":14,"vector-effect":"non-scaling-stroke","pointer-events":"stroke",
        "data-picture-wire-hit":id,"data-editor-only":"yes","aria-label":"手绘图线（仅图稿）"});
      if(selected?.id===id)root.append(drawable(data,style,{stroke:"#5caaff","stroke-width":style.width+3,
        "stroke-opacity":0.45,"pointer-events":"none","data-editor-only":"yes","data-picture-wire-selected":id}));
      root.append(visible,hit);
    }
  }

  function remove(target) {
    if (!state || !target) return false;
    const changed=target.kind==="manual" ? state.routes.delete(target.id)
      : !state.hidden.has(target.id) && state.hidden.size < MAX_ROUTES && (state.hidden.add(target.id),true);
    if (changed) {rememberDrawing();selected=null;render();status(target.kind==="manual"?"已删除手绘图线":"已从图稿隐藏 KDB 连线，数据库未变");}
    return changed;
  }
  function eraseTarget(target) {
    const manual=target.closest?.("[data-picture-wire-hit]");
    if(manual)return {kind:"manual",id:Number(manual.dataset.pictureWireHit)};
    const row=target.closest?.("[data-route],[data-route-hit]");
    const route=row?.dataset.routeHit??row?.dataset.route;
    return route ? {kind:"imported",id:route} : null;
  }
  function toggle(tool){
    if(!state)return;
    const use=mode!==tool;resetTool();mode=use?tool:"";render();
    if(mode==="draw")status("画图线：点选引脚或原有图线为起点，再点终点；点空白增加折点。可拖到终点。");
    else if(mode==="erase")status("删图线：点击手绘线可删除，点击 KDB 连线只在图稿隐藏；隐藏主干也会隐藏附着的分支。");
    else status("返回图稿选择模式");
    canvas.focus({preventScroll:true});
  }
  controls.draw.onclick=()=>toggle("draw");
  controls.erase.onclick=()=>toggle("erase");
  controls.reset.onclick=()=>{if(state){state.routes.clear();state.hidden.clear();rememberDrawing();resetTool();render();status("已清除本层手绘图线，并恢复 KDB 连线的显示");canvas.focus({preventScroll:true});}};
  const block=e=>{e.preventDefault();e.stopImmediatePropagation();};
  function end(ref) {
    if (!draft || same(draft.anchor,ref)) return false;
    if(state.routes.size>=MAX_ROUTES){status("本层手绘图线已达上限，请先删除不需要的线。");return false;}
    state.routes.set(state.next++,{a:draft.anchor,b:ref,bends:draft.bends,style:{...defaults}});
    rememberDrawing();draft=null;gesture=null;render();
    status("已添加手绘图线，仅保存在图稿，不代表 KDB 连接");
    return true;
  }

  // Capture one level above the canvas selectors so a previously selected
  // route/junction cannot steal clicks after the user switches to drawing.
  window.addEventListener("pointerdown",e=>{
    if(!canvas.contains(e.target)||!state||!active()||e.button!==0||e.altKey||canvas.dataset.figureTool||canvas.classList.contains("pan"))return;
    const hit=eraseTarget(e.target);
    if(!mode){
      if(hit?.kind==="manual"){
        block(e);selected=hit;canvas.focus({preventScroll:true});render();
        beginManualDrag(e,hit.id);
        status("已选中手绘图线：拖动线段调整，点「图线样式」修改样式。");
      }
      else if(selected){selected=null;render();}
      return;
    }
    block(e);canvas.focus({preventScroll:true});
    if(mode==="erase"){remove(hit);return;}
    const point=world(e), ref=anchor(e,point);
    if(!draft) {
      if(!ref){status("还没选中起点：请点端口、引脚或靠近已有线段。");return;}
      draft={anchor:ref,bends:[]};gesture={id:e.pointerId,client:[e.clientX,e.clientY]};
      paintPreview([point.x,point.y]);
      status("起点已吸附。点另一端口、引脚或线段完成；点空白加折点。");
      return;
    }
    if(ref) {
      if(same(draft.anchor,ref))status("终点和起点重合，请选另一处。");
      else end(ref);
      return;
    }
    if(draft.bends.length<MAX_WAYPOINTS){
      draft.bends.push([point.x,point.y]);paintPreview([point.x,point.y]);
      status("已添加折点；点端口、引脚或已有线段结束。");
    }
  },true);
  function beginManualDrag(e,id){
    const route=state.routes.get(id),a=route&&position(route.a),b=route&&position(route.b);
    if(!a||!b)return;
    const q=world(e),points=compact(orthogonalPoints(a,route.bends,b)), segment=nearestSegment(points,[q.x,q.y]);
    if(!segment)return;
    const scale=canvas.getScreenCTM();
    manualDrag={id,route,state,points,segment,pointer:e.pointerId,start:[q.x,q.y],client:[e.clientX,e.clientY],
      lead:12/Math.max(0.04,scale&&Math.hypot(scale.a,scale.b)||1),next:null};
    try{canvas.setPointerCapture(e.pointerId);}catch{}
  }
  function updateManualDrag(e){
    const d=manualDrag;
    if(!d||state!==d.state||e.pointerId!==d.pointer)return;
    const coord=[e.clientX,e.clientY],axis=d.segment.perp;
    if(!d.next&&Math.abs(coord[axis]-d.client[axis])<=4)return;
    const q=world(e),point=[q.x,q.y],delta=point[axis]-d.start[axis];
    if(!Number.isFinite(delta))return;
    d.next=slideSegment(d.points,d.segment,delta,d.lead);
    const data=svgPath(d.next);
    for(const node of root.querySelectorAll('[data-picture-wire="'+d.id+'"],[data-picture-wire-hit="'+d.id+'"],[data-picture-wire-selected="'+d.id+'"]')){
      node.setAttribute("d",data);node.dataset.pictureWireDrag="true";
    }
  }
  function finishManualDrag(e){
    const d=manualDrag;
    if(!d||e.pointerId!==d.pointer)return false;
    block(e);updateManualDrag(e);manualDrag=null;
    if(canvas.hasPointerCapture(d.pointer))canvas.releasePointerCapture(d.pointer);
    if(d.next&&state===d.state&&d.next.length<=2*MAX_WAYPOINTS+6){
      d.route.bends=d.next.slice(1,-1);status("已调整手绘线段；两端吸附点不变，未修改 KDB。");
    }else if(d.next&&state===d.state)status("这根手绘线的折点已达上限，未保存本次移动。");
    render();return true;
  }
  function cancelManualDrag(){
    const d=manualDrag;if(!d)return false;manualDrag=null;
    if(canvas.hasPointerCapture(d.pointer))canvas.releasePointerCapture(d.pointer);
    return true;
  }
  window.addEventListener("pointermove",e=>{if(manualDrag?.pointer===e.pointerId){block(e);updateManualDrag(e);}},true);
  canvas.addEventListener("pointermove",e=>{
    if(!state||!active()||mode!=="draw"||!draft)return;
    e.stopImmediatePropagation();
    const point=world(e);
    // Avoid projecting every pointer-move onto a SVG path. Terminal snaps are O(1).
    const ref=anchor(e,point,false);
    paintPreview((ref&&position(ref))||[point.x,point.y]);
  },true);
  window.addEventListener("pointerup",e=>{
    if(finishManualDrag(e))return;
    if(!state||!active()||!gesture||gesture.id!==e.pointerId||mode!=="draw")return;
    const g=gesture;gesture=null;
    if(Math.hypot(e.clientX-g.client[0],e.clientY-g.client[1])<5 || !canvas.contains(e.target))return;
    const ref=anchor(e,world(e));if(ref){block(e);end(ref);}
    else status("未在终点吸附；可再点端口、引脚或已有线段结束。");
  },true);
  window.addEventListener("pointercancel",e=>{
    if(manualDrag?.pointer===e.pointerId&&cancelManualDrag())render();
    if(gesture?.id===e.pointerId)gesture=null;
  },true);
  canvas.addEventListener("lostpointercapture",e=>{
    if(manualDrag?.pointer===e.pointerId&&cancelManualDrag())render();
  });
  document.addEventListener("keydown",e=>{
    if(!state||!active()||e.isComposing||canvas.dataset.figureTool||document.querySelector("dialog[open]")||e.target.closest?.("input,textarea,select,[contenteditable]"))return;
    if(e.key==="Escape"&&manualDrag){block(e);cancelManualDrag();render();status("已取消移动手绘线。");return;}
    if(e.key==="Escape"&&(mode||selected)){block(e);if(draft){draft=null;gesture=null;clearPreview();}else{resetTool();render();}return;}
    if((e.key==="Delete"||e.key==="Backspace")&&selected){block(e);remove(selected);}
  },true);

  function prepareExport(pic, box) {
    if(!state||!visible()||(!state.routes.size&&!state.hidden.size)) return box;
    for(const node of pic.querySelectorAll("[data-picture-hidden]"))node.remove();
    if(manualDrag){
      const node=pic.querySelector('[data-picture-wire="'+manualDrag.id+'"]');
      if(node)node.setAttribute("d",svgPath(manualDrag.points));
    }
    for(const node of pic.querySelectorAll("[data-picture-wire-drag]"))node.removeAttribute("data-picture-wire-drag");
    let [x,y,w,h]=box;
    let right=x+w,bottom=y+h;
    for (const route of state.routes.values()) for (const [px,py] of route.bends) {
      x=Math.min(x,px-12);y=Math.min(y,py-12);
      right=Math.max(right,px+12);bottom=Math.max(bottom,py+12);
    }
    w=right-x;h=bottom-y;
    const bg=pic.querySelector("[data-blank]");
    if(bg) for(const [k,v] of Object.entries({x,y,width:w,height:h}))bg.setAttribute(k,v);
    const labels=[];
    if(state.routes.size)labels.push("手绘图线（实线或虚线）只用于图稿，不代表 KDB 连接");
    if(state.hidden.size)labels.push("部分 KDB 图线已隐藏");
    const footer=sv("g",{"data-picture-legend":"true"});
    const background=sv("rect",{x,y:y+h,width:w,height:24,fill:"#ffffff"});
    const text=sv("text",{x:x+12,y:y+h+16,fill:"#263346","font-size":12,"font-family":"sans-serif"},labels.join(" · "));
    footer.append(background,text);pic.append(footer);
    return [x,y,w,h+24];
  }
  function exportDrawing(context) {
    const ref=({kind,key,t}) => ({kind,key,...(kind==="wire"?{t}:{})});
    return Array.from(editedScopes.get(context) ?? [], ([key,item]) =>
      [key, {routes:Array.from(item.routes.values(), route =>
        ({...route,a:ref(route.a),b:ref(route.b)})), hidden:[...item.hidden]}]);
  }
  function importDrawing(context, entries) {
    editedScopes.set(context, new Map(entries.map(([key,item])=>[key,{
      routes:new Map(item.routes.map((route,i)=>[i+1,route])), hidden:new Set(item.hidden), next:item.routes.length+1,
    }])));
    if (context === currentContext) { state=null; resetTool(); sync(); }
  }
  return {attach,sync,prepareExport,exportDrawing,importDrawing};
}
