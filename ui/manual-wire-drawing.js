// A hand-drawn draft has no electrical meaning until two valid ends are bound.
import {compactOrthogonal} from "./routing.js";
export function appendWirePoint(points,target,side="right") {
  let p=points.at(-1), prev=points.at(-2);
  if(!target || p[0]===target[0] && p[1]===target[1]) return points;
  const horizontal=prev ? prev[1]!==p[1] : side==="left" || side==="right";
  return compactOrthogonal([...points,horizontal?[target[0],p[1]]:[p[0],target[1]],target]);
}
// Reattach geometry to its own trunk only. Moving a line is never permission
// to convert a visual branch back into a second wire drawn out of the pin.
export function rebaseBranch(path,trunk,end){
  if(!trunk?.length || !path?.length)return null;
  const old=path[0];let best=null;
  for(let i=1;i<trunk.length;i++){
    const a=trunk[i-1],b=trunk[i],h=a[1]===b[1],axis=h?0:1,len=Math.abs(a[axis]-b[axis]);
    if(len<0.001)continue;
    const lo=Math.min(a[axis],b[axis]),hi=Math.max(a[axis],b[axis]),m=Math.min(1,len/3);
    const q=a.slice(); q[axis]=Math.max(lo+m,Math.min(hi-m,old[axis]));
    const d=Math.hypot(q[0]-old[0],q[1]-old[1]);
    if(!best||d<best.d)best={q,d,h};
  }
  if(!best)return null;
  const {q,h}=best;
  const next=path.find(v=>v[h?1:0]!==q[h?1:0])||end;
  const axis=h?1:0;
  const lead=q.slice();lead[axis]+=Math.sign(next[axis]-q[axis]||1)*Math.min(8,Math.abs(next[axis]-q[axis])||8);
  let pts=[q,lead];
  for(const v of path.slice(1,-1)) pts=appendWirePoint(pts,v);
  return appendWirePoint(pts,end);
}
// Cut the borrowed source-to-junction prefix off a recomputed full path.
export function cutBranch(path,trunk,old) {
  let best=null;
  for(let i=0;i+1<path.length;i++){
    const a=path[i],b=path[i+1],h=a[1]===b[1];
    for(let j=1;j<trunk.length;j++){
      const c=trunk[j-1],d=trunk[j],cross=h?[c[0],a[1]]:[a[0],c[1]];
      if((c[1]===d[1])===h)continue;
      if([0,1].some(k=>cross[k]<Math.min(a[k],b[k])||cross[k]>Math.max(a[k],b[k])||cross[k]<Math.min(c[k],d[k])||cross[k]>Math.max(c[k],d[k])))continue;
      if(cross[0]===trunk[0][0]&&cross[1]===trunk[0][1])continue;
      let dist=Math.hypot(old[0]-cross[0],old[1]-cross[1]);
      if(!best||dist<best.dist)best={dist,path:compactOrthogonal([cross,...path.slice(i+1)])};
    }
  }
  if(best?.path.length>=2)return best.path;
  let nearest=1;
  for(let i=1;i<path.length-1;i++)if(Math.hypot(path[i][0]-old[0],path[i][1]-old[1])<Math.hypot(path[nearest][0]-old[0],path[nearest][1]-old[1]))nearest=i;
  return rebaseBranch([old,...path.slice(nearest)],trunk,path.at(-1));
}
