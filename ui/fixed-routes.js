// Local edits solve one edge against the last painted geometry. Never derive
// electrical connections from the saved drawing or promote peers to manual.
import { WIRE_EPS, MAX_TRACKS, compactOrthogonal, simpleRouteSpec, validManualConnector, wireBook,
  rememberRoute, reserveTerminal, reserveJunction, pathCrowding, autoConnector,
  sharedWireBranch, drawnCost, wireRays, wireCorner, cornerDeparture } from "./routing.js";

const samePoint = (p, q) => p[0] === q[0] && p[1] === q[1];
const inside = (p, a, b, axis) => p[axis] > Math.min(a[axis], b[axis]) + WIRE_EPS &&
  p[axis] < Math.max(a[axis], b[axis]) - WIRE_EPS;
export function spanning(path, point) {
  for (let i = 1; i < path.length; i++) {
    const a = path[i-1], b = path[i], axis = a[1] === b[1] ? 0 : 1;
    if (a[1-axis] === point[1-axis] && inside(point,a,b,axis)) return i;
  }
  return 0;
}

export function replayRoute(record, trunk, source, end, S, T, rects) {
  if (record?.stubs) {
    const [a,b,c,d] = record.stubs;
    if (samePoint(a,source) && samePoint(c,end) &&
        (record.frozen || samePoint(a,b) || validManualConnector([a,b],S,[0,0],rects)) &&
        (record.frozen || samePoint(c,d) || validManualConnector([c,d],T,[0,0],rects)))
      return {path:[], blocked:[b,d], branch:null};
    return null;
  }
  const path = record?.path;
  if (!Array.isArray(path) || path.length < 2 || !samePoint(path.at(-1),end)) return null;
  if (!record.trunk)
    return samePoint(path[0],source) && (record.frozen || record.relaxed || validManualConnector(path,S,T,rects)) ? { path, branch:null } : null;
  const corner = trunk && wireCorner(trunk,path[0]);
  if (corner?.distance===0 && cornerDeparture(corner,path[1])) {
    const tangent=path[1].map((n,i)=>Math.sign(n-path[0][i]));
    return (record.frozen || record.relaxed || validManualConnector(path,tangent,T,rects)) ?
      { path, branch:{body:path, junction:path[0], segment:corner.segment} } : null;
  }
  const segment = trunk && spanning(trunk,path[0]);
  if (!segment) return null;
  const horizontal = trunk[segment-1][1] === trunk[segment][1];
  const tangent = horizontal ? [0,1] : [1,0];
  if (path[1][horizontal ? 0 : 1] !== path[0][horizontal ? 0 : 1]) return null;
  if (path[1][horizontal ? 1 : 0] < path[0][horizontal ? 1 : 0]) tangent[horizontal ? 1 : 0] = -1;
  return (record.frozen || record.relaxed || validManualConnector(path,tangent,T,rects)) ?
    { path, branch:{ body:path, junction:path[0], segment } } : null;
}

export function savedLayout(scene, target, replacement = null) {
  const layout = {};
  for (const [key,r] of scene.routes) {
    if (key === target || r.free) continue;
    if (r.stubs) { layout[key] = {stubs:r.stubs}; continue; }
    if (r.path.length < 2 || (r.manual && r.path.length > 256)) continue;
    layout[key] = { path:r.path, taps:r.taps };
    if (r.supportKey) layout[key].trunk = scene.routes.get(r.supportKey).edge;
    if (r.relaxed) layout[key].relaxed = true;
  }
  if (replacement) layout[JSON.stringify(replacement.edge)] = replacement.record;
  return layout;
}

// Mask of rays touching a point. Collinear overlapping runs contribute only once.
function rays(path, p) {
  let mask = 0;
  for (let i=1; i<path.length; i++) {
    const a = path[i-1], b = path[i], d = a[1] === b[1] ? 0 : 1;
    const lo = Math.min(a[d],b[d]), hi = Math.max(a[d],b[d]);
    if (a[1-d] !== p[1-d] || lo > p[d] || hi < p[d]) continue;
    if (lo < p[d]) mask |= 1 << (2*d);
    if (hi > p[d]) mask |= 2 << (2*d);
  }
  return mask;
}

export function fixedOccupancy(scene, key, edge = scene.routes.get(key).edge) {
  const prior = scene.routes.get(key), used = [], book = wireBook(used);
  const src = JSON.stringify(edge[0]), dst = JSON.stringify(edge[1]);
  const newDriver = src !== JSON.stringify(prior.edge[0]);
  let owner = newDriver ? JSON.stringify(edge) : prior.owner;
  const peers = [], children = [];
  for (const [id,r] of scene.routes) {
    if (id === key) continue;
    if (r.stubs) {
      rememberRoute(used,r.stubs.slice(0,2),r.owner);
      rememberRoute(used,r.stubs.slice(2),r.owner);
      continue;
    }
    if (!r.path.length) continue;
    if (r.supportKey === key) children.push(r.path[0]);
    if (r.whole && r.w === prior.w && JSON.stringify(r.edge[0]) === src) {
      peers.push(r);
      if (newDriver) owner = r.owner;
    }
    book.widths.set(r.owner,r.w);
    rememberRoute(used,r.path,r.owner);
  }
  book.widths.set(owner,prior.w);
  for (const [id,pin] of scene.pins) {
    const owners = id === src || id === dst ? new Set([...(pin.owners ?? []),owner]) : pin.owners;
    reserveTerminal(used,pin.tip,pin.normal,owners,pin.behind,pin.extension);
  }
  const protectedDots = [];
  for (const {point,owner:net} of scene.dots) {
    if (net !== prior.owner && net !== owner) { reserveJunction(point,used,net); continue; }
    // The selected branch may move its own departure. A tee supported by
    // this trunk or already formed by other edges must stay where it is.
    const others = wireRays(point,used,net);
    const independent = [7,11,13,14].includes(others);
    if (net === prior.owner && !independent && !spanning(prior.path,point)) continue;
    reserveJunction(point,used,net);
    // On source replacement, also protect tees on the destination net.
    const original = net === prior.owner ? others | rays(prior.path,point) : others;
    protectedDots.push({point, net, others, original});
  }
  return { used, owner, prior, edge, peers, children, protectedDots, scene };
}

// A visual endpoint edit may remove a shared prefix that is fully backed
// by another route from the same driver. Reparent only the old children
// whose unchanged first leg can still meet such a surviving route.
export function reassignJunctionChildren(plan, path, preferred) {
  const {prior, peers, scene, owner} = plan;
  const dependents = [...scene.routes.values()].filter(r => r.supportKey === prior.key);
  const keep = [], replacements = new Map();
  const independent = r => {
    const visited = new Set([prior.key]);
    for (let next=r; next; next=next.supportKey ? scene.routes.get(next.supportKey) : null) {
      if (visited.has(next.key) || (next.supportKey && !scene.routes.has(next.supportKey))) return false;
      visited.add(next.key);
    }
    return true;
  };
  const supports = (support, child) => {
    const [at, next] = child.path, seg = at && spanning(support,at);
    if (!at || !next || child.owner !== owner) return false;
    if (!seg) {
      const corner=wireCorner(support,at);
      return corner?.distance===0 && cornerDeparture(corner,next);
    }
    const horizontal = support[seg-1][1] === support[seg][1];
    const axis = horizontal ? 0 : 1;
    return next[axis] === at[axis] && next[1-axis] !== at[1-axis];
  };
  const survivors = peers.filter(r=>r.owner===owner && independent(r));
  survivors.sort((a,b)=>Number(b.key===preferred)-Number(a.key===preferred));
  for (const child of dependents) {
    if (supports(path,child)) { keep.push(child.path[0]); continue; }
    const survivor = survivors.find(r=>supports(r.path,child));
    if (!survivor) return null;
    replacements.set(child.key,{trunk:survivor.edge,path:child.path,taps:child.taps,relaxed:child.relaxed});
  }
  return { plan:{...plan,children:keep}, replacements };
}

// When a selected trunk is rerouted, remaining loads can keep receiving
// their old physical display path. Promote direct children to independent
// paths by copying exactly the former upstream segments. No net is added.
export function materializeJunctionPath(scene, key) {
    const r=scene.routes.get(key);
    if (!r?.path.length) return null;
    const spans = [], seen = new Set([r.key]);
    let child = r;
    while (child.supportKey) {
      const parent=scene.routes.get(child.supportKey);
      if (!parent || seen.has(parent.key)) return null;
      seen.add(parent.key);
      const at = child.path[0], corner=wireCorner(parent.path,at);
      const seg=spanning(parent.path,at) || (corner?.distance===0 ? corner.segment : 0);
      if (!seg) return null;
      spans.push(parent.path.slice(0,seg));
      child=parent;
    }
    // Retain every recorded detail, including past manual turns. Only
    // consecutive duplicate vertices are redundant.
    return [...spans.reverse().flat(),...r.path].filter((p,i,a)=>!i || !samePoint(a[i-1],p));
}

export function materializeJunctionChildren(scene, key) {
  const result = new Map();
  for (const r of scene.routes.values()) {
    if (r.supportKey!==key) continue;
    const path=materializeJunctionPath(scene,r.key);
    if (!path || path.length<2) continue;
    const known=(r.taps ?? []).map(i=>r.path[i]);
    for (const d of scene.dots) if (d.owner===r.owner && path.some(p=>samePoint(p,d.point))) known.push(d.point);
    const taps=path.flatMap((p,i)=>known.some(q=>samePoint(p,q))?[i]:[]);
    result.set(r.key,{path,taps,relaxed:true});
  }
  return result;
}

export function sharedConflict(plan, path, manual = false) {
  const { prior, owner, children, protectedDots } = plan;
  const shared = "这段主干承载其他支路的公共接点。请拖最后一个接点之后的线段，或选中独立支线。";
  if (children.length && prior.key !== JSON.stringify(plan.edge)) return shared;
  for (const p of children) {
    const i=spanning(prior.path,p), j=spanning(path,p);
    if (i && j && (prior.path[i][0] === p[0]) === (path[j][0] === p[0])) continue;
    const before=wireCorner(prior.path,p), after=wireCorner(path,p);
    // Do not block editing unrelated segments just because an existing
    // child is attached to a bend instead of a straight segment.
    const childPaths=[...plan.scene.routes.values()]
      .filter(r=>r.supportKey===prior.key && r.path[0] && samePoint(r.path[0],p));
    if (!childPaths.length || !childPaths.every(r=>{
      const compatible=(corner,line,seg)=>{
        if (corner?.distance===0) return cornerDeparture(corner,r.path[1]);
        return seg && (line[seg][0]===p[0] ? r.path[1][1]===p[1] : r.path[1][0]===p[0]);
      };
      return compatible(before,prior.path,i) && compatible(after,path,j);
    })) return shared;
  }
  for (const {point,net,others,original} of protectedDots) {
    const after = others | (owner === net ? rays(path,point) : 0);
    // A crossing delivered by the user's freehand track is not a new arm.
    // Only block removal of actual support for a peer's existing tee.
    if (manual ? ![7,11,13,14,15].includes(after) : after !== original) return shared;
  }
  return "";
}

// Move a real branch departure with its selected support segment. In
// each child, only the first coordinate may change. Pins, descendants
// and unrelated wires remain fixed; crossings never become junctions.
export function followTrunkTaps(plan, path, leg, value) {
  const {p,q,axis} = leg, moved = new Map(), oldTaps = [], byParent = new Map();
  for (const r of plan.scene.routes.values()) if (r.supportKey) {
    const children = byParent.get(r.supportKey) ?? [];
    children.push(r);
    byParent.set(r.supportKey,children);
  }
  const on = (list,at) => list.some(a => samePoint(a,at));
  for (const r of byParent.get(plan.prior.key) ?? []) {
    if (r.owner !== plan.owner) continue;
    const key = r.key;
    const old = r.path[0];
    if (!old || !spanning([p,q],old)) continue;
    const at = old.slice(); at[axis] = value;
    const next = r.path[1], seg = spanning(path,at);
    if (!next || !seg || path[seg][axis] !== value ||
        next[axis] === value || next[1-axis] !== at[1-axis] ||
        Math.sign(next[axis]-value) !== Math.sign(next[axis]-old[axis])) return null;
    const childPath = [at,...r.path.slice(1)];
    // Do not drag an ancestor past a junction on the child's first leg.
    for (const child of byParent.get(key) ?? []) {
      if (spanning(r.path,child.path[0]) === 1 &&
          spanning(childPath,child.path[0]) !== 1) return null;
    }
    oldTaps.push(old);
    moved.set(key,{path:childPath,trunk:plan.edge,taps:r.taps,relaxed:true});
  }
  if (!moved.size) return null;
  const pending={...plan, children:plan.children.filter(p=>!on(oldTaps,p)),
    protectedDots:plan.protectedDots.filter(({point})=>!on(oldTaps,point))};
  return sharedConflict(pending,path,true) ? null : moved;
}

export function routeConflict(plan, path) {
  return sharedConflict(plan,path) || (pathCrowding(path,plan.used,plan.owner) > WIRE_EPS ?
    "自动通道不足" : "");
}

// Only an existing departure may follow the moving track, and only along
// its original support segment. An incidental bend on a peer is never a tap.
export function manualTaps(plan, path) {
  const { prior, peers, used, owner } = plan, result = new Set();
  for (const index of prior.taps) {
    const p = prior.path[index];
    const supports = peers.filter(r => !prior.supportKey || r.key === prior.supportKey)
      .map(r => [r.path,spanning(r.path,p)]).filter(([,i]) => i);
    for (let i=1; i<path.length-1; i++) {
      const q = path[i];
      if (!samePoint(p,q)) {
        if (!supports.some(([rail,j]) => spanning(rail,q) === j &&
          (rail[j-1][0] === rail[j][0]) === (path[i-1][0] === q[0]))) continue;
        // The outgoing leg must belong to the old branch, not a later
        // return to the same rail after crossing another wire.
        if (i !== path.findIndex((z,k) => k>0 && supports.some(([rail,j]) => spanning(rail,z) === j))) continue;
      }
      const mask = wireRays(q,used,owner) | rays(path,q);
      if ([7,11,13,14].includes(mask) || (mask === 15 && samePoint(p,q))) {
        result.add(i);
        break;
      }
    }
  }
  return [...result];
}

// A long visible leg can contain both a common trunk and a private tail.
// Preserve the complete prefix through the last dependent tee and put a
// local jog in the remainder only when the pointer actually grabbed it.
export function privateTail(plan, body, leg, grab, value) {
  const {p,q,axis} = leg, along = 1-axis, sign = Math.sign(q[along]-p[along]);
  const length = Math.abs(q[along]-p[along]), at = (grab-p[along])*sign;
  const pins = [...plan.children, ...plan.protectedDots.filter(d => d.others !== d.original).map(d => d.point)];
  let last = 0;
  for (const z of pins) if (spanning([p,q],z)) last = Math.max(last,(z[along]-p[along])*sign);
  if (!last || at <= last || at >= length) return null;
  const i = body.findIndex((a,k) => k+1<body.length && a[axis] === p[axis] &&
    body[k+1][axis] === p[axis] && samePoint(body[k+1],q));
  if (i<0) return null;
  const stub = Math.min(16,(at-last)/2,(length-at)/2);
  const a = [...p], b = [...q];
  a[along] += (last+stub)*sign;
  b[along] -= stub*sign;
  const c=[...a], d=[...b];
  c[axis]=d[axis]=value;
  const next=compactOrthogonal([...body.slice(0,i+1),a,c,d,b,...body.slice(i+1)]);
  const spec=simpleRouteSpec(next);
  return spec.tracks.length && spec.tracks.length <= MAX_TRACKS ? spec : null;
}

function terminalAnchor(pin) {
  return pin.tip.map((v,i) => v + pin.extension * pin.normal[i]);
}

export function singleAutoRoute(plan) {
  const { scene, edge, used, owner, prior, peers } = plan;
  const [a,b] = edge.map(ep => scene.pins.get(JSON.stringify(ep)));
  if (!a || !b) return null;
  const A = terminalAnchor(a), B = terminalAnchor(b);
  const {body,blocked} = autoConnector(A,B,a.normal,b.normal,a.tip,b.tip,scene.obstacles,
    scene.tightObstacles,used,owner,{remaining:12000},prior.index);
  let best = null, cost = Infinity;
  function consider(path,trunk) {
    if (routeConflict(plan,path)) return;
    const score = drawnCost(path,used,owner);
    if (score < cost) {
      best = trunk ? {path,trunk} : {path};
      cost = score;
    }
  }
  if (!blocked) consider(compactOrthogonal([a.tip,...body,b.tip]));
  if (prior.whole) for (const r of peers.filter(r => !r.supportKey).slice(0,4)) {
    const branch = sharedWireBranch(r.path,b.tip,b.normal,scene.tightObstacles,used,owner,{remaining:0,branch:true});
    if (branch) consider(branch.body,r.edge);
  }
  return best;
}
