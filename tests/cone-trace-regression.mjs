import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../ui/cone-trace.js',import.meta.url));
const {createConeTracer}=await import('data:text/javascript;base64,'+source.toString('base64'));
const el=()=>({hit:false,setAttribute(){this.hit=true;},removeAttribute(){this.hit=false;}});
function fixture(names,ports,edgeData,types={}){
  const P=(n)=>["p",n,n], C=(n,p)=>["c",n,p];
  const endpoint=s=>s.includes(".")?C(...s.split(".")):P(s);
  const cs=names.map(n=>({name:n,type:types[n]||"DCV_BUF",pins:[{name:"I",direction:"input"},{name:"Q",direction:"output"}]}));
  const ps=Object.entries(ports).map(([name,direction])=>({name,direction}));
  const scene={cells:cs,ports:ps}, renderedCells=new Map(cs.map(c=>[c.name,{groupEl:el()}]));
  const renderedPinEls=new Map(),renderedEdges=new Map(edgeData.map(([a,b,id],i)=>{
    const u=endpoint(a),v=endpoint(b); [u,v].forEach(e=>renderedPinEls.set(JSON.stringify(e),{el:el()}));
    return [i,{a:u,b:v,netMeta:{id},readGroup:el(),pathEl:el()}];}));
  const view={renderedEdges,renderedCells,renderedPinEls},canvas={dataset:{}};
  const tracer=createConeTracer({canvas,getScene:()=>scene,getRendered:()=>view});
  const hits=m=>[...m].filter(([,v])=>(v.pathEl||v.groupEl).hit).map(([k])=>k);
  function run(kind,id,d,depth){tracer.start({kind,id},d,depth);return [hits(renderedCells),hits(renderedEdges)];}
  return {run,tracer,scene,view,canvas};
}
const f=fixture(['a','b','c','r','after'],{I:'input',O:'output'},[['I','a.I','1'],['a.Q','b.I','2'],['a.Q','c.I','2'],['b.Q','r.I','3'],['r.Q','after.I','4'],['after.Q','O','5']],{r:'DCV_DFFR'});
assert.deepEqual(f.run('cell','b','fanin',1),[['a','b'],[1]]);
assert.deepEqual(f.run('cell','a','fanout',1),[['a','b','c'],[1,2]]);
assert.deepEqual(f.run('cell','b','fanout','reg'),[['b','r'],[3]]);
assert.deepEqual(f.run('port','I','fanin',2),[[],[]]);
assert.deepEqual(f.run('port','O','fanout',2),[[],[]]);
assert.deepEqual(f.run('net','2','fanin',1),[['a'],[1,2]]);
assert.deepEqual(f.run('net','2','fanout',1),[['b','c'],[1,2]]);
assert.deepEqual(f.run('cell','after','fanin',2),[['b','r','after'],[3,4]]);
f.tracer.clear();assert.deepEqual(f.canvas.dataset,{});assert.equal(f.view.renderedEdges.get(4).pathEl.hit,false);
const many=Array.from({length:100},(_,i)=>'a'+i);
const chain=fixture(many,{},many.slice(1).map((n,i)=>[many[i]+'.Q',n+'.I','n'+i]));
assert.equal(chain.run('cell','a0','fanout','all')[0].length,100);
const cycle=fixture(['a','b'],{},[['a.Q','b.I','1'],['b.Q','a.I','2']]);assert.equal(cycle.run('cell','a','fanout','all')[0].length,2);
const tag=fixture(['a','b'],{T:'input'},[['T','b.I','7']]);Object.assign(tag.scene.ports[0],{marker:true,marker_kind:'tag',signal_id:'7'});tag.scene.cells[0].pins[1].bits=[7];assert.deepEqual(tag.run('cell','b','fanin',1),[['a','b'],[0]]);
const unk=fixture(['x','a'],{},[['x.Q','a.I','8']]);unk.scene.cells[0].pins[1].direction='unknown';assert.deepEqual(unk.run('cell','x','fanout',1),[['x'],[]]);
assert.deepEqual(unk.run('cell','a','fanin',2),[['a'],[]]);
const aliased=fixture(['drv','alpha','beta'],{},[['drv.Q','alpha.I','9'],['drv.Q','beta.I','9']]);assert.deepEqual(aliased.run('cell','alpha','fanin',1),[['drv','alpha'],[0]]);
const clocked=fixture(['drv','child','tail'],{},[['drv.Q','child.I','1'],['child.Q','tail.I','2']]);clocked.scene.cells[1].child=true;clocked.scene.cells[1].pins.push({name:'CLK',direction:'input'});assert.equal(clocked.run('cell','drv','fanout','reg')[0].length,3);
const undriven=fixture(['cell0'],{p:'output'},[['cell0.Q','p','4']]);assert.deepEqual(undriven.run('port','p','fanin',1),[['cell0'],[0]]);
console.log('cone release regression assertions passed');
