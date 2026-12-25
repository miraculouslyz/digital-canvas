// Optional local benchmark adapter. No package/network downloads at runtime.
const fs=require('node:fs'),ELK=require(process.env.DCV_BENCH_ELK);
const [sizes,edges]=JSON.parse(fs.readFileSync(0,'utf8'));
const g={id:'root',layoutOptions:{'elk.algorithm':'layered','elk.direction':'RIGHT','elk.spacing.nodeNode':'58',
  'elk.layered.spacing.nodeNodeBetweenLayers':'84','elk.edgeRouting':'POLYLINE'},
  children:Object.entries(sizes).map(([id,[width,height]])=>({id,width,height})),
  edges:edges.map(([u,v],i)=>({id:'e'+i,sources:[u],targets:[v]}))};
new ELK().layout(g).then(p=>console.log(JSON.stringify(Object.fromEntries(p.children.map(n=>[n.id,[230+n.x,60+n.y]]))))).catch(e=>{console.error(e);process.exitCode=1;});
