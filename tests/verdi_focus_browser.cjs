const {chromium}=require(process.env.DIGITAL_CANVAS_PLAYWRIGHT||'playwright');
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),A=require('node:assert/strict');
const base=path.resolve(__dirname,'..');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));const calls=[];
const domains={demo:{kids:['demo.oversized','demo.normal']},'demo.oversized':{kids:[],fallback:true},'demo.normal':{kids:[]}};
const entry=scope=>({scope,name:scope.split('.').at(-1),definition:scope});
const mk=(scope)=>({session:'readtoken',revision:'r1',root:'demo',scope,entries:domains[scope].kids.map(entry),report:domains[scope].fallback?{hierarchy_only:true,fallback_reason:'child_limit',scope_summary:{objects:640,rtl_objects:640,scanned_objects:640,shown_hierarchy:0,hierarchical_children:0,hierarchy_exact:true,objects_exact:true,port_count:2}}:{omissions:[]},view:{module:scope,top:'demo',revision:0,cells:[],ports:[],nets:[],edges:[],unknown:[],wire_signals:[],figures:{},wire_tracks:{},wire_routes:{},types:[],modules:[],submodule_types:[],child_module_types:[],generic_cell_types:[],standard_cell_types:[],standard_cell_origins:{},symbol_types:{},cell_groups:{},symbols:{},verdi_snapshot:true}});
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://localhost'),p=u.pathname;
 if(!p.startsWith('/api/')){
  const filename=p==='/workspace/verdi'||p==='/'?'index.html':p.slice(1);
  const mime=filename.endsWith('.html')?'text/html':filename.endsWith('.css')?'text/css':'text/javascript';
  try{res.writeHead(200,{'Content-Type':mime+'; charset=utf-8'});res.end(fs.readFileSync(path.join(base,filename)));}catch{res.end('');}
  return;
 }
 const parts=[];for await(const c of req)parts.push(c);
 const b=parts.length?JSON.parse(Buffer.concat(parts)):null;
 calls.push([p,b]);const json=(o,n=200)=>{res.writeHead(n,{'Content-Type':'application/json'});res.end(JSON.stringify(o));};
 if(p.endsWith('/status'))return json({available:true});
 if(p.endsWith('/open'))return json(mk('demo'));
 if(p.endsWith('/scope'))return json(mk(b.scope));
 if(!p.endsWith('/focus'))return json({error:'Unexpected API'},404);
 A.deepEqual(Object.keys(b).sort(),['net','revision','scope','session']);
 A.equal(b.session,'readtoken');A.equal(b.revision,'r1');
 const leaf=b.net.slice(b.scope.length+1);
 if(leaf==='late')await sleep(650);
 if(leaf==='missing')return json({error:'未找到完整声明网络'},404);
 const complete=['bus','late'].includes(leaf),partial=leaf==='partial';
 const endpoint=(pin)=>({path:b.scope+'.<b>SAFE</b>.'+pin,owner:b.scope+'.u_test',pin,direction:'input',range:[0,7],width:8});
 return json({session:b.session,revision:b.revision,scope:b.scope,root:'demo',net:{path:b.net,range:[0,7],width:8},drivers:complete?[endpoint('out')]:[],loads:complete?[endpoint('in')]:[],observed:{driver:complete?1:0,load:complete||partial?1:0},omissions:partial?[{reason:'unverified slice',count:1}]:[],read_only:true});
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const b=await chromium.launch({executablePath:process.env.DIGITAL_CANVAS_CHROMIUM||undefined,headless:true});
 try{
  const p=await b.newPage({viewport:{width:1400,height:900}}),errors=[];
  p.on('pageerror',x=>errors.push(x.message));
  await p.goto('http://127.0.0.1:'+server.address().port+'/workspace/verdi');
  await p.locator('#liveKdbDir').fill('demo/simv.daidir');await p.locator('#liveKdbRoot').fill('demo');await p.locator('#submitLiveKdb').click();
  const inScope=async scope=>{await p.locator('[data-live-scope="'+scope+'"] > .hierarchy-row > .hierarchy-label').click();await p.waitForFunction(s=>document.querySelector('#scopePath').textContent===s,scope);};
  await inScope('demo.oversized');
  A.equal(await p.locator('#liveFocusFromFallback').isVisible(),true);
  await p.locator('#liveFocusFromFallback').click();
  A.equal(await p.locator('#liveFocusNet').evaluate(n=>document.activeElement===n),true);
  const submit=async net=>{await p.locator('#liveFocusNet').fill(net);await p.locator('#liveFocusSubmit').click();};
  async function result(msg){await p.waitForFunction(s=>document.querySelector('#liveFocusResult').textContent.includes(s),msg);}
  await submit('bus');await result('demo.oversized.bus');await result('[0:7] · 8 位');A.equal(await p.locator('#liveFocusResult b').count(),0);
  A.ok((await p.locator('#liveFocusResult').textContent()).includes('<b>SAFE</b>'));
  const prev=calls.length;await submit('demo.other.bus');A.equal(calls.length,prev);A.ok((await p.locator('#liveFocusStatus').textContent()).includes('不支持其他层'));
  await submit('bus[0]');A.equal(calls.length,prev);
  await submit('demo.oversized.empty');await result('本次查询未观察到驱动端');
  await submit('partial');await result('不能据此判断网络没有此类端点');await result('unverified slice');
  await submit('missing');await p.waitForFunction(()=>document.querySelector('#liveFocusStatus').textContent==='未找到完整声明网络');
  await submit('late');await inScope('demo.normal');await sleep(800);
  A.equal(await p.locator('#liveFocusResult').isVisible(),false);A.equal(await p.locator('#liveFocusNet').inputValue(),'');
  await submit('bus');await result('demo.normal.bus');
  A.ok(calls.every(([route])=>route.startsWith('/api/verdi-live/')));
  A.deepEqual(errors,[]);
  console.log('PASS Chromium: oversized shortcut, local/full exact path, widths, escaping, empty vs unverified, omission, not-found, stale response suppression, no editor API');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
