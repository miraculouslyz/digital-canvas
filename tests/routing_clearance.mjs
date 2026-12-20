// Node 22+. All coordinates in SVG user units. No KDB, editor project or server.
import assert from "node:assert/strict";
import { fixedOccupancy, manualTaps, routeConflict, sharedConflict } from "../ui/fixed-routes.js";
import { autoConnector, sharedWireBranch, rememberRoute, reserveTerminal, pathCrowding,
         segmentClear, isWireT, routeLegs, routeBody, compactOrthogonal } from "../ui/routing.js";

const L = [-1,0], R = [1,0], U = [0,-1], D = [0,1];

// The same candidate may be too close for auto-routing and perfectly
// legitimate to place by hand. Neither a same-net overlap nor a cross-net
// intersection grants authority to invent a new tap.
{
  const used=[], owner="rst";
  rememberRoute(used,[[0,100],[80,100]],owner);
  rememberRoute(used,[[43,0],[43,200]],"other");
  reserveTerminal(used,[45,135],L);
  const prior={path:[[0,0],[40,0],[40,160],[100,160]],taps:[]};
  const plan={prior,used,owner,peers:[{path:[[0,100],[80,100]]}],children:[],protectedDots:[]};
  for (const path of [[[0,0],[43,0],[43,160],[100,160]],
                      [[0,0],[44,0],[44,100],[65,100],[65,160],[100,160]]]) {
    assert.ok(routeConflict(plan,path));
    assert.equal(sharedConflict(plan,path,true),"");
    assert.deepEqual(manualTaps(plan,path),[]);
  }
  console.log("PASS free placement without inferred junctions, automatic clearances still active");
}

// Replacing a driver may share the new driver's trunk. It must not turn
// an existing tee into a four-way crossing, which erases its dot.
{
  const src = ["p","A","A"], alt = ["p","B","B"], dst = ["c","u","D"];
  const routes = new Map();
  function add(edge, owner, path) {
    const key = JSON.stringify(edge);
    routes.set(key,{edge, key, owner, whole:true, w:1, path});
    return key;
  }
  const selected = add([src,dst],"A",[[0,20],[160,20]]);
  add([alt,["c","v","D"]],"B",[[0,60],[200,60]]);
  add([alt,["c","w","D"]],"B",[[80,60],[80,120]]);
  const plan = fixedOccupancy({routes,pins:new Map(),dots:[{point:[80,60],owner:"B"}]},selected,[alt,dst]);
  assert.match(routeConflict(plan,[[0,60],[80,60],[80,20],[160,20]]),/公共接点/);
  assert.equal(routeConflict(plan,[[0,60],[110,60],[110,20],[160,20]]),"");
  console.log("PASS preserve the destination net's tee during driver replacement");
}
const trunk = [[20,50],[400,50]], obstacle = [[307,77,470,353]];
const branch = (used, x, y, owner) => sharedWireBranch(trunk,[x,y],L,obstacle,used,owner,{remaining:0,branch:true});
function row(used) {
  for (let i=0; i<12; i++) {
    const y=100+i*20, tip=[300.75,y], key="data"+i;
    // Every other pin is open. None has a drawable route yet.
    reserveTerminal(used, tip, L, i%2 ? new Set([key]) : undefined);
    if (i%2) rememberRoute(used,[tip,[285.75,y]],key,true);
  }
}

const book=[];
row(book);
const b=branch(book,320,410,"rst");
assert.ok(b);
assert.equal(pathCrowding(b.body,book,"rst"),0);
assert.ok(pathCrowding([[310,50],[310,60],[305,60],[305,410],[320,410]],book,"rst")>10000);
console.log("12-pin boundary reproduction", JSON.stringify(b.body));

function fanout() {
  const used=[], paths=[];
  row(used);
  let minGap=Infinity;
  for (const [name, offset] of [["rst",0],["clk",10]]) {
    const main=trunk.map(([x,y])=>[x,y-offset]);
    rememberRoute(used,main,name);
    for (let i=0; i<64; i++) {
      const end=[315+(i%5)*3,410+40*i+offset*2];
      reserveTerminal(used,end,L,new Set([name]));
      const route=sharedWireBranch(main,end,L,obstacle,used,name,{remaining:0,branch:true});
      assert.ok(route, name+i);
      const path=route.body;
      assert.deepEqual(path.at(-1),end);
      assert.equal(path[0][1],50-offset);
      let crossings=0;
      for (let j=1; j<path.length; j++) {
        const p=path[j-1], q=path[j];
        assert.ok(segmentClear(p,q,obstacle), JSON.stringify(path));
        if (p[0]!==q[0]) continue;
        for (let k=0;k<12;k++) {
          const y=100+20*k;
          if (Math.min(p[1],q[1])<=y && y<=Math.max(p[1],q[1])) {
            const gap=285.75-p[0];
            assert.ok(gap>=8, name+i+" gap "+gap+" "+JSON.stringify(path));
            minGap=Math.min(minGap,gap);
            crossings++;
          }
        }
      }
      assert.equal(crossings,12);
      paths.push(path);
      rememberRoute(used,path,name);
    }
  }
  return {paths,minGap};
}
const result=fanout();
assert.deepEqual(fanout(),result);
console.log("2 x 64 branches, identical replay, minimum gap beyond 15-unit lead:", result.minGap);

function connect(a,b,s,t,used=[],rects=[],tight=rects) {
  return autoConnector(a,b,s,t,a,b,rects,tight,used,"clock",{remaining:12000},0);
}
for (const [a,b,s,t] of [[[25,25],[250,25],R,L], [[100,0],[100,210],D,U], [[0,0],[19,0],R,L]]) {
  const used=[];
  reserveTerminal(used,a,s,new Set(["clock"]));
  reserveTerminal(used,b,t,new Set(["clock"]));
  assert.deepEqual(connect(a,b,s,t,used).body,[a,b]);
}
for (const normal of [L,R,U,D]) {
  const used=[];
  const horizontal = normal[1]!==0;
  const a=horizontal ? [0,100] : [100,0], b=horizontal ? [200,100] : [100,200];
  const s=horizontal ? R : D, t=horizontal ? L : U;
  reserveTerminal(used,[100,100],normal,undefined,35);
  const {body,blocked}=connect(a,b,s,t,used);
  assert.equal(blocked,null);
  assert.ok(body.length>2);
  assert.equal(pathCrowding(body,used,"clock"),0, JSON.stringify(body));
}
const wall=[[85,70,140,150]];
const detour=connect([0,100],[220,100],R,L,[],wall);
assert.ok(detour.body.length>=4);
assert.ok(detour.body.slice(1).every((q,i)=>segmentClear(detour.body[i],q,wall)));
assert.ok(connect([100,100],[220,100],R,L,[],wall).blocked);

for (const [net,leg,expected] of [
  ["rst",[[60,50],[60,100]],true],        // T
  ["rst",[[60,20],[60,100]],false],       // same-net through-crossing
  ["data",[[60,20],[60,100]],false],      // other-net crossing
  ["data",[[60,50],[60,100]],false],      // other-net endpoint
  ["rst",[[20,50],[60,50],[60,100]],true] // materialized branch
]) {
  const used=[];
  rememberRoute(used,trunk,"rst");
  rememberRoute(used,leg,net,true);
  assert.equal(isWireT([60,50],used,"rst"),false);
  rememberRoute(used,leg,net);
  assert.equal(isWireT([60,50],used,"rst"),expected);
  rememberRoute(used,[[60,0],[60,90]],"other");
  assert.equal(isWireT([60,50],used,"rst"),false);
}

for (const body of [[[0,0],[8,0]],compactOrthogonal(routeBody(0,0,300,180,{first:"h",tracks:[30,30,80,60,120,90,150,120,180]})),
                    [[0,0],[200,0]],[[0,0],[0,220]],[[0,0],[80,0],[80,100],[220,100]],
                    [[0,0],[0,80],[90,80],[90,200],[180,200]]]) {
  for (const leg of routeLegs(body)) {
    const {axis,index,base,spec}=structuredClone(leg.move);
    const rebuild=()=>compactOrthogonal(routeBody(...body[0],...body.at(-1),spec));
    assert.deepEqual(rebuild(),body);
    spec.tracks[index]=base+10;
    const moved=rebuild();
    assert.deepEqual(moved[0],body[0]);
    assert.deepEqual(moved.at(-1),body.at(-1));
    assert.ok(moved.some((p,i)=>i && p[axis]===base+10 && moved[i-1][axis]===p[axis]));
  }
}
console.log("PASS straight, four port orientations, hard obstacle, T versus X, drag tracks and anchors");
