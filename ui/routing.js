// Pure orthogonal obstacle router, T-junction solver, and wire-track geometry.

export const WIRE_PITCH = 10;
export const WIRE_EPS = 0.001;
// Same bound as the engine's route_bend (previously just seven tracks).
export const MAX_TRACKS = 256;
export const ROUTE_NORMALS = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };

export const pathPoints = points => points.map(([x, y], i) => (i ? "L " : "M ") + x + " " + y).join(" ");
export const wallClamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const isWholeEdge = (hint, w, a, b) =>
  hint?.whole === true || (!Object.hasOwn(hint ?? {}, "whole") && a.net && a.net === b.net && a.width === w && b.width === w);

export function routeBody(x, y, u, v, spec) {
  const end = [u, v], start = [x, y], { first, tracks } = spec;
  const coord = i => ((i + (first === "h" ? 0 : 1)) % 2 === 0 ? 1 : 0);
  const n = tracks.length + 1;
  const offset = i => (i === 0 ? start[coord(i)] : i === n ? end[coord(i)] : tracks[i - 1]);
  const body = [start];
  for (let i = 0; i < n; i++) {
    const p = [];
    p[coord(i)] = offset(i);
    p[coord(i + 1)] = offset(i + 1);
    body.push(p);
  }
  return [...body, end];
}

export function compactOrthogonal(points) {
  const out = [];
  for (const point of points) {
    for (;;) {
      const end = out.at(-1);
      if (!end) break;
      if (end[0] === point[0] && end[1] === point[1]) { out.pop(); continue; }
      const prev = out.at(-2);
      if (prev && ((prev[0] === end[0] && end[0] === point[0]) || (prev[1] === end[1] && end[1] === point[1]))) {
        out.pop();
        continue;
      }
      break;
    }
    out.push(point);
  }
  return out;
}

export function simpleRouteSpec(body) {
  const first = body[0][0] === body[1][0] ? "v" : "h", tracks = [];
  for (let i = 1; i < body.length - 2; i++) {
    const P = body[i], Q = body[i + 1];
    tracks.push(P[0] === Q[0] ? P[0] : P[1]);
  }
  return { first, tracks };
}

// Track i moves the segment between vertices i+1 and i+2. Expose only
// the visible part of a branch, never the prefix borrowed from its trunk.
export function routeLegs(body, visible = body) {
  if (body.length < 2) return [];
  const spec = simpleRouteSpec(body), legs = [];
  for (let j = 1; j < visible.length; j++) {
    const p = visible[j - 1], q = visible[j], axis = p[0] === q[0] ? 0 : 1, along = 1 - axis;
    const leg = { p, q, axis, move: null };
    legs.push(leg);
    const i = body === visible ? j - 1 : body.findIndex((a, k) => {
      const b = body[k + 1];
      return b && a[axis] === p[axis] && b[axis] === p[axis] &&
        Math.max(Math.min(a[along], b[along]), Math.min(p[along], q[along])) <
        Math.min(Math.max(a[along], b[along]), Math.max(p[along], q[along]));
    });
    if (i < 0) continue;
    const base = p[axis], head = i === 0, tail = i === body.length - 2;
    let index = i - 1, tracks = spec.tracks;
    if (head || tail) {
      // Keep the terminal fixed by adding a short perpendicular jog.
      const run = q[along] - p[along];
      if (!run) continue;
      const stub = Math.min(20, Math.abs(run) / 3) * Math.sign(run);
      const start = p[along] + stub, end = q[along] - stub;
      index = head ? 1 : tracks.length;
      tracks = head && tail ? [start, base, end] :
        head ? [start, base, ...tracks] : [...tracks, base, end];
    }
    if (tracks.length <= MAX_TRACKS) leg.move = { axis, index, base, spec: { first: spec.first, tracks } };
  }
  return legs;
}

export function segmentClear(P, Q, obstacles) {
  const [x, y] = P, [u, v] = Q;
  if (x === u) return !obstacles.some(([l, t, r, b]) => x > l && x < r && Math.max(y, v) > t && Math.min(y, v) < b);
  if (y === v) return !obstacles.some(([l, t, r, b]) => y > t && y < b && Math.max(x, u) > l && Math.min(x, u) < r);
  return false;
}

export function orientedStep(A, B, normal) {
  return (B[0] - A[0]) * normal[0] + (B[1] - A[1]) * normal[1] >= 0;
}

export function validManualConnector(path, sourceSide, targetSide, rects) {
  return path.length >= 2 &&
    orientedStep(path[0], path[1], sourceSide) &&
    orientedStep(path.at(-1), path.at(-2), targetSide) &&
    path.slice(1).every((q, i) => segmentClear(path[i], q, rects));
}

export function wireBook(used) {
  if (!used.book) used.book = { lanes: [new Map(), new Map()], terminals: [new Map(), new Map()],
    widths: new Map(), seen: new Map(), joints: new Map(), jointBins: new Map() };
  return used.book;
}

// The obstacle boxes stop at the device. Outside them a terminal has both
// a glyph and an escape stub, even when its net hasn't been routed yet.
const PIN_GAP = 8, LEAD = 15, BIN = 32;
export function reserveTerminal(used, tip, normal, owners, behind = 10, extension = 0) {
  const along = normal[0] ? 0 : 1;
  const lo = tip.map(v => v - PIN_GAP), hi = tip.map(v => v + PIN_GAP);
  const forward = LEAD + extension;
  lo[along] -= normal[along] > 0 ? behind : forward;
  hi[along] += normal[along] > 0 ? forward : behind;
  const bins = wireBook(used).terminals;
  for (const axis of [0, 1]) {
    const fixed = 1 - axis, index = bins[axis];
    const zone = { owners, min: lo[fixed], max: hi[fixed], lo: lo[axis], hi: hi[axis],
      along, tip: tip[along], sign: normal[along] };
    for (let b = Math.floor(zone.min / BIN); b <= Math.floor(zone.max / BIN); b++) {
      if (!index.has(b)) index.set(b, []);
      index.get(b).push(zone);
    }
  }
}

function terminalPenalty(book, owner, axis, fixed, lo, hi) {
  const zones = book.terminals[axis].get(Math.floor(fixed / BIN));
  if (!zones) return 0;
  let cost = 0;
  for (const z of zones) {
    if (fixed <= z.min + WIRE_EPS || fixed >= z.max - WIRE_EPS ||
        hi <= z.lo + WIRE_EPS || lo >= z.hi - WIRE_EPS || z.owners?.has(owner)) continue;
    // Keep a perpendicular through-crossing cheaper than turning at a pin
    // or running over a lead. Charge every pin in a row, without a fanout cap.
    const throughLead = axis !== z.along && (fixed - z.tip) * z.sign >= PIN_GAP;
    cost += throughLead && lo <= z.lo && hi >= z.hi ? 1200 : 4800;
  }
  return cost;
}

function wireGap(used, owner, other) {
  const widths = wireBook(used).widths;
  return (widths.get(owner) > 1 || widths.get(other) > 1) ? 10 : 8;
}

function addSegment(used, P, Q, owner, reserved = false) {
  const axis = P[1] === Q[1] ? 0 : 1, lo = Math.min(P[axis], Q[axis]), hi = Math.max(P[axis], Q[axis]);
  if (hi - lo <= WIRE_EPS) return;
  const fixed = P[1 - axis], book = wireBook(used), key = JSON.stringify([axis, lo, hi, fixed, owner]);
  const prior = book.seen.get(key);
  if (prior) {
    if (!reserved && prior.reserved) { prior.reserved = false; used.push(prior); }
    return;
  }
  const segment = { axis, lo, hi, fixed, owner, reserved }, bucket = Math.floor(fixed / WIRE_PITCH), lanes = book.lanes[axis];
  book.seen.set(key, segment);
  if (!lanes.has(bucket)) lanes.set(bucket, []);
  lanes.get(bucket).push(segment);
  if (!reserved) used.push(segment);
}

export function parallelPenalty(P, Q, used, owner) {
  const axis = P[1] === Q[1] ? 0 : 1, lo = Math.min(P[axis], Q[axis]), hi = Math.max(P[axis], Q[axis]), fixed = P[1 - axis];
  if (hi - lo < WIRE_EPS) return 0;
  const book = wireBook(used), lanes = book.lanes[axis], base = Math.floor(fixed / WIRE_PITCH);
  let cost = terminalPenalty(book, owner, axis, fixed, lo, hi);
  for (let b = base - 1; b <= base + 1; b++) for (const seg of lanes.get(b) || []) {
    if (seg.owner === owner) continue;
    const overlap = Math.min(hi, seg.hi) - Math.max(lo, seg.lo);
    if (overlap <= WIRE_EPS) continue;
    const d = Math.abs(seg.fixed - fixed), gap = wireGap(used, owner, seg.owner);
    if (d < WIRE_EPS) cost += overlap * 1500 + 0.01;
    else if (d < gap - WIRE_EPS) cost += overlap * 7 * (1 - d / gap);
  }
  const joints = wireBook(used).jointBins.get(axis + ":" + base) || [];
  for (const j of joints) if (j.owner !== owner && Math.abs(fixed - j.p[1 - axis]) < 4 && j.p[axis] >= lo - 2 && j.p[axis] <= hi + 2) cost += 5000;
  return cost;
}

export function wireInterference(P, Q, used, owner) {
  let cost = parallelPenalty(P, Q, used, owner);
  const axis = P[1] === Q[1] ? 0 : 1, lo = Math.min(P[axis], Q[axis]), hi = Math.max(P[axis], Q[axis]), fixed = P[1 - axis];
  let cross = 0;
  for (let i = Math.max(0, used.length - 160); i < used.length && cross < 8; i++) {
    const seg = used[i];
    if (seg.axis !== axis && seg.owner !== owner && seg.fixed > lo + 0.1 && seg.fixed < hi - 0.1 && fixed > seg.lo + 0.1 && fixed < seg.hi - 0.1) cross++;
  }
  return cost + cross * 9;
}

export function rememberRoute(used, points, owner, reserved = false) {
  for (let i = 1; i < points.length; i++) addSegment(used, points[i - 1], points[i], owner, reserved);
}

export function pathCrowding(path, used, owner) {
  let penalty = 0;
  for (let i = 1; i < path.length; i++) penalty += parallelPenalty(path[i - 1], path[i], used, owner);
  return penalty;
}

export function dotIsClear(q, used, owner) {
  const book = wireBook(used);
  if (terminalPenalty(book, owner, 0, q[1], q[0], q[0])) return false;
  for (const axis of [0, 1]) {
    const fixed = q[1 - axis], base = Math.floor(fixed / WIRE_PITCH);
    for (let b = base - 1; b <= base + 1; b++) for (const s of book.lanes[axis].get(b) || [])
      if (s.owner !== owner && Math.abs(s.fixed - fixed) < 4 && q[axis] >= s.lo - 2 && q[axis] <= s.hi + 2) return false;
  }
  return true;
}

// A dot requires three distinct rays from the same verified conductor.
// Check after routing so a later wire crossing the junction also vetoes it.
export function wireRays(q, used, owner) {
  const { lanes } = wireBook(used);
  let mask = 0;
  for (const axis of [0, 1]) {
    const fixed = q[1 - axis], bin = Math.floor(fixed / WIRE_PITCH);
    let before = false, after = false;
    for (const seg of lanes[axis].get(bin) ?? []) {
      if (seg.reserved || seg.owner !== owner || Math.abs(fixed - seg.fixed) > WIRE_EPS ||
          seg.lo > q[axis] + WIRE_EPS || seg.hi < q[axis] - WIRE_EPS) continue;
      before ||= seg.lo < q[axis] - WIRE_EPS;
      after ||= seg.hi > q[axis] + WIRE_EPS;
    }
    mask |= (Number(before) | (Number(after) << 1)) << (2 * axis);
  }
  return mask;
}

export function isWireT(q, used, owner) {
  return dotIsClear(q, used, owner) && [7,11,13,14].includes(wireRays(q,used,owner));
}

export function reserveJunction(p, used, owner) {
  const book = wireBook(used), key = p.join(",") + "|" + owner;
  if (book.joints.has(key)) return;
  book.joints.set(key, true);
  for (const axis of [0, 1]) {
    const base = Math.floor(p[1 - axis] / WIRE_PITCH);
    for (let b = base - 1; b <= base + 1; b++) {
      const k = axis + ":" + b;
      if (!book.jointBins.has(k)) book.jointBins.set(k, []);
      book.jointBins.get(k).push({ p, owner });
    }
  }
}

export function exteriorLead(anchor, normal, rects) {
  for (const length of [LEAD, 10, 6, 3]) {
    const tip = [anchor[0] + length * normal[0], anchor[1] + length * normal[1]];
    if (segmentClear(anchor, tip, rects)) return tip;
  }
  return null;
}

export function drawnLength(path) {
  let len = 0;
  for (let i = 1; i < path.length; i++) len += Math.abs(path[i][0] - path[i - 1][0]) + Math.abs(path[i][1] - path[i - 1][1]);
  return len;
}

export function drawnCost(path, used, owner) {
  let cost = drawnLength(path) + Math.max(0, path.length - 2) * 15;
  for (let i = 1; i < path.length; i++) cost += wireInterference(path[i - 1], path[i], used, owner);
  return cost;
}

export function obstacleRoute(A, B, S, T, obstacles, used, owner, budget, spread) {
  const [x0, y0] = A, [x1, y1] = B;
  if (x0 === x1 && y0 === y1) return [A];
  const clear = path => path.length >= 2 && orientedStep(A, path[1], S) && orientedStep(B, path.at(-2), T) &&
    path.every((p, i) => i === 0 || segmentClear(path[i - 1], p, obstacles));
  const distSeg = (P, Q) => Math.abs(Q[0] - P[0]) + Math.abs(Q[1] - P[1]), horizontalSeg = (P, Q) => P[1] === Q[1];
  const startAxis = S[0] !== 0 ? 1 : 2, endAxis = T[0] !== 0 ? 1 : 2;
  const score = path => {
    const initialTurn = horizontalSeg(path[0], path[1]) !== (startAxis === 1) ? 1 : 0;
    const finalTurn = horizontalSeg(path.at(-2), path.at(-1)) !== (endAxis === 1) ? 1 : 0;
    return (path.length - 2 + initialTurn + finalTurn) * 15 +
      path.slice(1).reduce((n, Q, i) => n + distSeg(path[i], Q) + wireInterference(path[i], Q, used, owner), 0);
  };
  let best = null, bestCost = Infinity;
  const consider = points => {
    const path = compactOrthogonal(points);
    if (!clear(path)) return;
    const total = score(path);
    if (total < bestCost) { best = path; bestCost = total; }
  };
  if ((x0 === x1 || y0 === y1) && clear([A, B]) && !parallelPenalty(A, B, used, owner)) return [A, B];
  const horizontal = x => consider([A, [x, y0], [x, y1], B]);
  const vertical = y => consider([A, [x0, y], [x1, y], B]);
  const midX = x0 + (x1 - x0) * (0.37 + (spread % 6) * 0.05), midY = (y0 + y1) / 2;
  for (const x of [midX, x0, x1]) horizontal(x);
  for (const y of [midY, y0, y1]) vertical(y);
  const shortest = Math.abs(x0 - x1) + Math.abs(y0 - y1);
  const straightAxis = y0 === y1 ? 1 : x0 === x1 ? 2 : 0;
  const minTurns = straightAxis ? Number(startAxis !== straightAxis) + Number(endAxis !== straightAxis) : startAxis === endAxis ? 2 : 1;
  if (bestCost <= shortest + 15 * minTurns + 2) return best;
  const pitch = WIRE_PITCH;
  for (const basis of [midX, x0, x1]) for (const d of [-pitch, pitch]) horizontal(basis + d);
  for (const basis of [midY, y0, y1]) for (const d of [-pitch, pitch]) vertical(basis + d);
  if (bestCost <= shortest + 15 * minTurns + 2) return best;
  // A fast branch never reaches the grid search. Give it a channel past
  // both ends of a row before accepting a crowded (or blocked) candidate.
  if (!best || pathCrowding(best, used, owner) > 0) {
    for (const offset of [-4 * pitch, 4 * pitch]) {
      horizontal(x0 + offset); horizontal(x1 + offset);
      vertical(y0 + offset); vertical(y1 + offset);
    }
  }
  if (budget.branch) return best;
  const distance = ([l, t, r, b]) => Math.max(l - Math.max(x0, x1), Math.min(x0, x1) - r, 0) + Math.max(t - Math.max(y0, y1), Math.min(y0, y1) - b, 0);
  const local = obstacles.map((rect, i) => ({ rect, i, score: distance(rect) })).sort((a, b) => a.score - b.score || a.i - b.i).slice(0, 18).map(e => e.rect);
  const xs = new Set([x0, x1, midX]), ys = new Set([y0, y1, midY]);
  for (const [l, t, r, b] of local) {
    xs.add(l); xs.add(r); ys.add(t); ys.add(b);
    if (distance([l,t,r,b]) <= 36) {
      const gap = LEAD + PIN_GAP + WIRE_PITCH;
      xs.add(l - gap); xs.add(r + gap); ys.add(t - gap); ys.add(b + gap);
    }
  }
  if (obstacles.length) {
    xs.add(Math.min(x0, x1, ...obstacles.map(r => r[0])) - 8);
    xs.add(Math.max(x0, x1, ...obstacles.map(r => r[2])) + 8);
    ys.add(Math.min(y0, y1, ...obstacles.map(r => r[1])) - 8);
    ys.add(Math.max(y0, y1, ...obstacles.map(r => r[3])) + 8);
  }
  const nearby = local.filter(r => distance(r) <= 36);
  const minX = Math.min(x0, x1, ...nearby.map(r => r[0])) - 5 * pitch, maxX = Math.max(x0, x1, ...nearby.map(r => r[2])) + 5 * pitch;
  const minY = Math.min(y0, y1, ...nearby.map(r => r[1])) - 5 * pitch, maxY = Math.max(y0, y1, ...nearby.map(r => r[3])) + 5 * pitch;
  const localLanes = [new Set(), new Set()], nearest = [[], []], mid = [midY, midX];
  for (let i = used.length - 1; i >= 0; i--) {
    const z = used[i], h = z.axis === 0;
    if (z.owner === owner || z.hi < (h ? minX : minY) || z.lo > (h ? maxX : maxY) || z.fixed < (h ? minY : minX) || z.fixed > (h ? maxY : maxX) || localLanes[z.axis].has(z.fixed)) continue;
    localLanes[z.axis].add(z.fixed); nearest[z.axis].push(z.fixed);
  }
  for (const axis of [0, 1]) for (const v of nearest[axis].sort((a, b) => Math.abs(a - mid[axis]) - Math.abs(b - mid[axis]) || a - b).slice(0, 8)) {
    const c = axis === 0 ? ys : xs; c.add(v - pitch); c.add(v + pitch);
  }
  for (const x of xs) horizontal(x);
  for (const y of ys) vertical(y);
  if (bestCost <= shortest + 15 * (minTurns + 1)) return best;
  if (!best || pathCrowding(best, used, owner) > 1) {
    const near = (set, p) => [...set].sort((a, b) => Math.abs(a - p) - Math.abs(b - p) || a - b).slice(0, 5);
    if (startAxis === 1 && endAxis === 1) {
      const xA = near(xs, x0), xB = near(xs, x1);
      for (const y of near(ys, midY)) for (const u of xA) for (const v of xB) consider([A, [u, y0], [u, y], [v, y], [v, y1], B]);
    } else if (startAxis === 2 && endAxis === 2) {
      const yA = near(ys, y0), yB = near(ys, y1);
      for (const x of near(xs, midX)) for (const u of yA) for (const v of yB) consider([A, [x0, u], [x, u], [x, v], [x1, v], B]);
    }
  }
  if (budget.remaining <= 0 || best && pathCrowding(best, used, owner) === 0 && bestCost <= shortest + 160) return best;
  const X = [...xs].sort((a, b) => a - b), Y = [...ys].sort((a, b) => a - b);
  const relevant = obstacles.filter(([l, t, r, b]) => l < X.at(-1) && r > X[0] && t < Y.at(-1) && b > Y[0]);
  const sx = X.indexOf(x0), sy = Y.indexOf(y0), tx = X.indexOf(x1), ty = Y.indexOf(y1);
  const cells = X.length * Y.length, index = (x, y, axis) => (x * Y.length + y) * 3 + axis;
  const dist = new Float64Array(cells * 3).fill(Infinity), prev = new Int32Array(cells * 3).fill(-1);
  const choices = [[1, 0, 1], [-1, 0, 1], [0, 1, 2], [0, -1, 2]];
  const start = index(sx, sy, startAxis), queue = [], costs = new Map();
  const closeness = (x, y) => Math.abs(X[x] - x1) + Math.abs(Y[y] - y1);
  const enqueue = (x, y, axis, cost) => {
    const node = { x, y, axis, cost, rank: cost + closeness(x, y) }; let i = queue.length;
    while (i) { const parent = (i - 1) >> 1; if (queue[parent].rank <= node.rank) break; queue[i] = queue[parent]; i = parent; }
    queue[i] = node;
  };
  const pop = () => {
    const first = queue[0], last = queue.pop();
    if (queue.length) {
      let i = 0;
      for (let j = 1; j < queue.length; j = i * 2 + 1) {
        if (j + 1 < queue.length && queue[j + 1].rank < queue[j].rank) j++;
        if (queue[j].rank >= last.rank) break; queue[i] = queue[j]; i = j;
      }
      queue[i] = last;
    }
    return first;
  };
  dist[start] = 0; enqueue(sx, sy, startAxis, 0);
  const edgeCost = (a, b, P, Q) => {
    const pair = a < b ? a * cells + b : b * cells + a;
    if (!costs.has(pair)) costs.set(pair, segmentClear(P, Q, relevant) ? distSeg(P, Q) + wireInterference(P, Q, used, owner) : Infinity);
    return costs.get(pair);
  };
  for (let steps = 0; queue.length && steps < 3200 && budget.remaining > 0; steps++, budget.remaining--) {
    const { x, y, axis, cost, rank } = pop(), at = index(x, y, axis);
    if (rank >= bestCost) break;
    if (cost !== dist[at]) continue;
    if (x === tx && y === ty) {
      const route = [];
      for (let k = at; k >= 0; k = prev[k]) { const cell = Math.floor(k / 3); route.push([X[Math.floor(cell / Y.length)], Y[cell % Y.length]]); }
      consider(route.reverse()); continue;
    }
    for (const [dx, dy, nextAxis] of choices) {
      const u = x + dx, v = y + dy;
      if (u < 0 || v < 0 || u >= X.length || v >= Y.length) continue;
      const P = [X[x], Y[y]], Q = [X[u], Y[v]], to = index(u, v, nextAxis);
      if (at === start && !orientedStep(A, Q, S) || u === tx && v === ty && !orientedStep(B, P, T)) continue;
      const step = edgeCost(Math.floor(at / 3), Math.floor(to / 3), P, Q), candidate = cost + step + (axis && axis !== nextAxis ? 15 : 0);
      if (candidate >= dist[to]) continue;
      dist[to] = candidate; prev[to] = at; enqueue(u, v, nextAxis, candidate);
    }
  }
  return best;
}

export function autoConnector(A, B, S, T, tangentA, tangentB, obstacles, backup, used, owner, budget, spread) {
  let ends = [tangentA, tangentB], roomy = null;
  const axis = A[1] === B[1] ? 0 : 1;
  if (A[1-axis] === B[1-axis] && (B[axis] - A[axis]) * S[axis] > 0 && S[axis] === -T[axis] &&
      segmentClear(tangentA, tangentB, obstacles) && !parallelPenalty(tangentA, tangentB, used, owner))
    return { body: [A, B], blocked: null };
  const direct = Math.abs(tangentA[0] - tangentB[0]) + Math.abs(tangentA[1] - tangentB[1]);
  for (const rects of [obstacles, backup]) {
    const first = segmentClear(tangentA, A, rects) ? exteriorLead(A, S, rects) : null;
    const last = segmentClear(tangentB, B, rects) ? exteriorLead(B, T, rects) : null;
    if (rects === backup) ends = [first ?? tangentA, last ?? tangentB];
    if (!first || !last) continue;
    const middle = obstacleRoute(first, last, S, T, rects, used, owner, budget, spread);
    if (!middle) continue;
    const body = compactOrthogonal([A, ...middle, B]);
    const full = compactOrthogonal([tangentA, ...body, tangentB]);
    const cost = drawnCost(full, used, owner);
    if (rects === backup) {
      if (!roomy || cost + 40 < roomy.cost && (drawnLength(full) + 36 < roomy.length || pathCrowding(roomy.full, used, owner) > 100))
        return { body, blocked: null };
    } else {
      const length = drawnLength(full);
      if (length - direct < 40 && pathCrowding(full, used, owner) < 100) return { body, blocked: null };
      roomy = { body, full, cost, length };
    }
  }
  return roomy ? { body: roomy.body, blocked: null } : { body: [], blocked: ends };
}

export function orderedJunctionEdges(edges, joins) {
  const entries = edges.map((edge, index) => [index, edge]), children = new Map(), keys = new Set();
  for (const [, [a, b]] of entries) keys.add(JSON.stringify([a, b]));
  const ready = [];
  for (const item of entries) {
    const [, [a, b]] = item, parent = joins[JSON.stringify([a, b])]?.trunk;
    const pk = parent && JSON.stringify(parent);
    if (pk && keys.has(pk)) {
      if (!children.has(pk)) children.set(pk, []);
      children.get(pk).push(item);
    } else ready.push(item);
  }
  for (let i = 0; i < ready.length; i++) {
    const [, [a, b]] = ready[i];
    const items = children.get(JSON.stringify([a, b]));
    if (items) ready.push(...items);
  }
  if (ready.length !== entries.length) {
    const accounted = new Set(ready.map(([i]) => i));
    ready.push(...entries.filter(([i]) => !accounted.has(i)));
  }
  return ready;
}

export function junctionProjection(points, anchor, padded = true) {
  let preferred = null;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], axis = a[1] === b[1] ? 0 : 1;
    const low = Math.min(a[axis], b[axis]), high = Math.max(a[axis], b[axis]), length = high - low;
    if (padded && length < 8) continue;
    const margin = padded ? Math.min(7, Math.max(4, length / 4)) : 0;
    const min = low + margin, max = high - margin;
    const p = [...a]; p[axis] = wallClamp(anchor[axis], min, max);
    const distance = Math.hypot(p[0] - anchor[0], p[1] - anchor[1]);
    if (!preferred || distance < preferred.distance) preferred = { segment: i, axis, position: p[axis], point: p, distance, length, min, max };
  }
  return preferred;
}

function axisStep(a,b) {
  return Math.abs(b[0]-a[0])>WIRE_EPS ? [Math.sign(b[0]-a[0]),0] :
    [0,Math.sign(b[1]-a[1])];
}

export function wireCorner(points, anchor, radius = WIRE_EPS) {
  let hit = null;
  for (let i=1; i+1<points.length; i++) {
    const p=points[i], a=axisStep(p,points[i-1]), b=axisStep(p,points[i+1]);
    const distance=Math.hypot(p[0]-anchor[0],p[1]-anchor[1]);
    if (a[0]*b[0]+a[1]*b[1] || !Math.hypot(...a) || !Math.hypot(...b) ||
        distance>radius || (hit && hit.distance<=distance)) continue;
    const axis=1-Math.abs(a[0]);
    hit={corner:i,segment:i,point:p,position:p[axis],axis,distance,length:drawnLength([points[i-1],p]),arms:[a,b]};
  }
  return hit;
}

export function projectJunction(points, anchor, cornerRadius = WIRE_EPS) {
  const segment=junctionProjection(points,anchor), corner=wireCorner(points,anchor,cornerRadius);
  // Snap to the true bend in the segment's otherwise protected end margin.
  return corner && (!segment || corner.distance<=segment.distance+WIRE_EPS) ? corner : segment;
}

export function cornerDeparture(corner, next) {
  if (!corner || !next) return false;
  const direction=axisStep(corner.point,next);
  return (next[0]===corner.point[0] || next[1]===corner.point[1]) && Math.hypot(...direction)>0 &&
    !corner.arms.some(a=>a[0]===direction[0] && a[1]===direction[1]);
}

export function sharedWireBranch(trunk, end, normal, obstacles, used, owner, budget, anchor = null, exact = null) {
  const preferred = anchor && (exact ?? projectJunction(trunk, anchor));
  const guarded = budget.manual ? trunk.slice(1).map((q, i) => {
    const p = trunk[i], g = 0.35;
    return [Math.min(p[0], q[0]) - g, Math.min(p[1], q[1]) - g, Math.max(p[0], q[0]) + g, Math.max(p[1], q[1]) + g];
  }) : [];
  const searchObstacles = guarded.length ? [...obstacles, ...guarded] : obstacles;
  if (anchor && !preferred) return null;
  let best = null, bestCost = Infinity;
  for (let i = 1; i < trunk.length; i++) {
    if (preferred && i !== preferred.segment && i !== preferred.corner+1) continue;
    const a = trunk[i - 1], b = trunk[i], h = a[1] === b[1], axis = h ? 0 : 1;
    const margin = preferred?.corner || exact ? 0 : preferred ? Math.min(7, Math.max(4, Math.abs(a[axis] - b[axis]) / 4)) : 7;
    const lo = Math.min(a[axis], b[axis]) + margin, hi = Math.max(a[axis], b[axis]) - margin;
    if (lo > hi) continue;
    const pos = k => Math.max(lo, Math.min(hi, k));
    const at = pos(end[axis]);
    const samples = preferred ? [preferred.point[axis]] : [at, pos(at - LEAD), pos(at + LEAD), pos(at - WIRE_PITCH), pos(at + WIRE_PITCH),
      pos(at - 4 * WIRE_PITCH - LEAD), pos(at + 4 * WIRE_PITCH + LEAD), lo, hi, (lo + hi) / 2];
    for (const k of new Set(samples)) for (const direction of [1, -1]) {
      const q = h ? [k, a[1]] : [a[0], k], tangent = h ? [0, direction] : [direction, 0];
      if (preferred?.corner && !cornerDeparture(preferred,[q[0]+tangent[0],q[1]+tangent[1]])) continue;
      const far = [10, 6].map(step => [q[0] + tangent[0] * step, q[1] + tangent[1] * step]).find(z => segmentClear(q, z, obstacles));
      if (!far || (!budget.manual && !dotIsClear(q, used, owner))) continue;
      const tail = exteriorLead(end, normal, obstacles);
      if (!tail) continue;
      const distance = Math.abs(end[0] - q[0]) + Math.abs(end[1] - q[1]);
      if (distance > bestCost) continue;
      const base = obstacleRoute(far, tail, tangent, normal, searchObstacles, used, owner, budget, 0);
      if (!base) continue;
      const body = compactOrthogonal([q, ...base, end]);
      if (!validManualConnector(body, tangent, normal, obstacles)) continue;
      const cost = drawnCost(body, used, owner);
      const on = (p, u, v, d) => p[d] >= Math.min(u[d], v[d]) - WIRE_EPS && p[d] <= Math.max(u[d], v[d]) + WIRE_EPS;
      const near = (p, z) => Math.abs(p[0] - z[0]) < WIRE_EPS && Math.abs(p[1] - z[1]) < WIRE_EPS;
      if (body.slice(1).some((z, j) => trunk.slice(1).some((v, n) => {
        const u = trunk[n], p = body[j], d = p[1] === z[1] ? 0 : 1, e = u[1] === v[1] ? 0 : 1;
        if (d !== e) {
          const x = d === 0 ? [u[0], p[1]] : [p[0], u[1]];
          return on(x, p, z, d) && on(x, u, v, e) && !near(x, q);
        }
        if (Math.abs(p[1 - d] - u[1 - d]) >= WIRE_EPS) return false;
        const lo2 = Math.max(Math.min(p[d], z[d]), Math.min(u[d], v[d]));
        const hi2 = Math.min(Math.max(p[d], z[d]), Math.max(u[d], v[d]));
        if (hi2 - lo2 > WIRE_EPS) return true;
        return hi2 >= lo2 - WIRE_EPS && Math.abs(lo2 - q[d]) >= WIRE_EPS;
      }))) continue;
      if (cost < bestCost) { bestCost = cost; best = { body, junction: q, segment: preferred?.corner ?? i }; }
    }
    if (!preferred && i === 10) break;
  }
  return best;
}

// Fast 2-elbow orthogonal preview used during 60fps interactive drag (avoids running A* on every pointermove)
export function fastDragRoute(ax, ay, bx, by, S, T) {
  const leadA = [ax + S[0] * 14, ay + S[1] * 14];
  const leadB = [bx + T[0] * 14, by + T[1] * 14];
  const midX = (leadA[0] + leadB[0]) / 2;
  return compactOrthogonal([[ax, ay], leadA, [midX, leadA[1]], [midX, leadB[1]], leadB, [bx, by]]);
}
