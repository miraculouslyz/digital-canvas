// Presentation-only current-scope logic cone. Physical route order is not a pin direction.
const seq = /^(?:\$_?|DCV_)?(?:[AS]?DFF[A-Z0-9_]*|D?LATCH[A-Z0-9_]*|FF|REG|FLOP)$/i;
function isReg(c) {
  if (!c || c.child) return false;
  return [c.type, c.symbol?.kind, c.rtl_symbol?.kind].some(t => seq.test(t || ""));
}
const add = (m,k,v) => { let s=m.get(k); if(!s) m.set(k,s=new Set()); s.add(v); };
const owner = ep => ep && (ep[0]==="p" || ep[0]==="c") ? ep[0]+":"+ep[1] : "";
const keyOf = ep => JSON.stringify(ep);

export function createConeTracer({canvas,getScene,getRendered,onUpdate}) {
  let active=null, marked=new Set();
  function clearDom(){
    delete canvas.dataset.coneTrace; delete canvas.dataset.coneHeavy;
    for(const e of marked)e.removeAttribute("data-cone-hit"); marked.clear();
  }
  function apply(){
    clearDom(); if(!active)return;
    const scene=getScene(), v=getRendered();
    if(!scene || !v?.renderedEdges){active=null;return;}
    const cells=new Map((scene.cells||[]).map(c=>[c.name,c]));
    const ports=new Map((scene.ports||[]).map(p=>[p.name,p]));
    const pinDir=new Map();
    for(const c of cells.values())for(const p of c.pins||[])pinDir.set(keyOf(["c",c.name,p.name]),p.direction);
    const nets=new Map(), ins=new Map(), outs=new Map(), edgeInfo=new Map();
    function port(ep){return ep?.[0]==="p"?ports.get(ep[1]):null;}
    function role(ep) {
      const p=port(ep);
      if(p?.marker)return "";
      if(ep?.[0]==="p")return ({input:"output",output:"input",inout:"inout"})[p?.direction]||"";
      return ep?.[0]==="c"?pinDir.get(keyOf(ep)):"";
    }
    // known directions only; visual-only (unknown) endpoints are not drivers/loads.
    for(const [ek,r] of v.renderedEdges) {
      const id=r.netMeta?.id;if(!id || r.netMeta.constant)continue;
      if([r.a,r.b].some(ep=>!port(ep)?.marker_kind && (!role(ep)||role(ep)==="unknown")))continue;
      let n=nets.get(id);if(!n)nets.set(id,n={src:new Set(),dst:new Set(),edges:[],at:new Map(),fromTags:[],toTags:[]});
      n.edges.push(ek);edgeInfo.set(ek,r);
      for(const [ep,asSource] of [[r.a,true],[r.b,false]]){
        const o=owner(ep);if(!o)continue;
        if(port(ep)?.marker_kind==="tag"){
          (asSource?n.fromTags:n.toTags).push(ek); continue;
        }
        const d=role(ep);if(!d||d==="unknown")continue;
        add(n.at,o,ek);
        if(d==="output"||d==="inout"){n.src.add(o);add(outs,o,id);}
        if(d==="input"||d==="inout"){n.dst.add(o);add(ins,o,id);}
      }
    }
    // If a TAG replaces every direct route to a load, its original driver may
    // have no visible branch. Reattach by exact trusted conductor identity.
    const bitId = bits => Array.isArray(bits)&&bits.length&&bits.every(Number.isSafeInteger)?
      Array.from(new Set(bits)).sort((a,b)=>a-b).join("."):null;
    function recover(id,o,d){const n=nets.get(id);if(!n || !(n.fromTags.length||n.toTags.length))return;
      if(d==="output"||d==="inout"){n.src.add(o);add(outs,o,id);}
      if(d==="input"||d==="inout"){n.dst.add(o);add(ins,o,id);}
    }
    if([...nets.values()].some(n=>n.fromTags.length||n.toTags.length)){
      for(const c of cells.values())for(const p of c.pins||[])recover(bitId(p.bits),"c:"+c.name,p.direction);
      for(const p of ports.values())if(!p.marker)recover(p.signal_id,"p:"+p.name,role(["p",p.name,p.name]));
    }
    const hitNodes=new Set(), hitNets=new Set(), hitEdges=new Set(), hitPins=new Set();
    const {seed,depth,dir}=active;
    let sid=seed.kind==="net"?seed.id:null;
    if(seed.kind==="port" && ports.get(seed.id)?.marker_kind==="tag")sid=ports.get(seed.id).signal_id;
    for(const direction of dir==="both"?["fanin","fanout"]:[dir]){
      const back=direction==="fanin", links=back?ins:outs, limit=depth===1||depth===2?depth:Infinity;
      const queue=[],seen=new Set(),expanded=new Set();
      const enqueue=(node,hop)=>{if(!seen.has(node)){seen.add(node);queue.push([node,hop]);}hitNodes.add(node);};
      if(sid){
        const n=nets.get(sid);if(n){hitNets.add(sid);for(const e of n.edges)hitEdges.add(e);
          for(const t of back?n.src:n.dst)enqueue(t,1);}
      }else if(seed.kind==="cell"||seed.kind==="port")enqueue((seed.kind==="cell"?"c:":"p:")+seed.id,0);
      for(let i=0;i<queue.length;i++){
        const [node,h]=queue[i];
        if(h>=limit || h>0 && (node.startsWith("p:") || depth==="reg" && isReg(cells.get(node.slice(2)))))continue;
        for(const id of links.get(node)||[]){
          const n=nets.get(id);hitNets.add(id);
          for(const e of n.at.get(node)||[])hitEdges.add(e);
          if(expanded.has(id))continue;expanded.add(id);
          for(const e of back?n.toTags:n.fromTags)hitEdges.add(e);
          for(const t of back?n.src:n.dst)enqueue(t,h+1);
        }
      }
    }
    const mark=e=>{if(e&&!marked.has(e)){e.setAttribute("data-cone-hit","yes");marked.add(e);}};
    canvas.dataset.coneTrace="on";
    let cn=0;
    for(const [n,r] of v.renderedCells)if(hitNodes.has("c:"+n)){mark(r.groupEl);cn++;}
    for(const k of hitEdges){const r=edgeInfo.get(k);if(!r)continue;mark(r.readGroup);mark(r.pathEl);hitPins.add(keyOf(r.a));hitPins.add(keyOf(r.b));}
    for(const [k,r] of v.renderedPinEls)if(hitPins.has(k)||seed.kind==="port" && k===keyOf(["p",seed.id,seed.id]))mark(r.el);
    if(hitEdges.size>60)canvas.dataset.coneHeavy="yes";
    active.stats={cells:cn,edges:hitEdges.size,nets:hitNets.size};
  }
  return {
    get state(){return active;},
    start(seed,dir="fanin",depth=2){active={seed,dir,depth,stats:{cells:0,edges:0,nets:0}};apply();onUpdate?.();},
    setOption(patch){if(active){active={...active,...patch};apply();onUpdate?.();}},
    reapply:apply,
    clear(){if(!active)return false;active=null;clearDom();onUpdate?.();return true;}
  };
}
