// Node 22+, Chromium (CHROMIUM) and Python (PYTHON). No user project,
// browser profile or commercial tools are opened. Run from the source tree.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const chromium=process.env.CHROMIUM??'chromium';
const py=process.env.PYTHON??'python3';
const sleep=t=>new Promise(r=>setTimeout(r,t));
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'dc-gesture-'));
async function port(){const s=net.createServer(); await new Promise(ok=>s.listen(0,'127.0.0.1',ok));const p=s.address().port;await new Promise(ok=>s.close(ok));return p;}
const web=await port(),debug=await port(),url='http://127.0.0.1:'+web;
const project=path.join(temp,'synthetic.canvas.json');
const sv=spawn(py,['-B','server.py','--port',String(web),'--project',project],{cwd:root,stdio:'ignore',windowsHide:true});
const br=spawn(chromium,['--headless','--no-first-run','--disable-extensions','--disable-background-networking','--disable-sync','--remote-debugging-address=127.0.0.1','--remote-debugging-port='+debug,'--user-data-dir='+path.join(temp,'profile'),'about:blank'],{stdio:'ignore',windowsHide:true});
const until=async(fn,why)=>{let last;for(let i=0;i<180;i++){try{last=await fn();if(last)return last;}catch(e){last=String(e);}await sleep(65);}throw Error('Timeout: '+why+' last '+JSON.stringify(last));};
let ws,call;const errors=[];
try {

 const SOURCES=[
   "module top(input A,output Y);\n// SENTINEL_TOP_RTL_4C1\nleaf u_leaf(.A(A), .Y(Y));\nendmodule\n",
   "(* keep_hierarchy = 1 *) module leaf(input A,output Y);\n// SENTINEL_LEAF_RTL_4C2\nassign Y = ~A;\nendmodule\n"
 ];
 const files=['C:\\secret_dir_A4\\private_rtl_A4.v','/secret_dir_B5/private_leaf_B5.sv'];
 const stdText="module STANDARD_BUF(input A,output Y);\n// SENTINEL_CELL_MODEL_4C3\nassign Y = A;\nendmodule\n";
 const manual="// SENTINEL_MANUAL_TEXT_4C4\nmodule leaf(input A,output Y);assign Y=~A;endmodule";
 const sentinels=['SENTINEL_TOP_RTL_4C1','SENTINEL_LEAF_RTL_4C2','SENTINEL_CELL_MODEL_4C3','SENTINEL_MANUAL_TEXT_4C4','private_rtl_A4.v','private_leaf_B5.sv','private_model_C6.v','private_edit_D7.sv'];
 async function get(p){const r=await fetch(url+'/api/'+p);const data=await r.json();assert.ok(r.ok,JSON.stringify(data));return data;}
 async function post(p,data){
   const rev=(await get('meta')).revision;
   const r=await fetch(url+'/api/'+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:rev,...data})});
   const result=await r.json();assert.ok(r.ok,JSON.stringify(result));return result;
 }
 await until(async()=>(await fetch(url+'/api/meta')).ok,'server');
 await post('import',{sources:SOURCES,source_names:files,top:'top'});
 assert.equal((await get('source?module=leaf')).source.file,'private_leaf_B5.sv');
 assert.match((await get('source?module=leaf')).source.text,/SENTINEL_LEAF_RTL_4C2/);
 await post('source-models',{files:[{file:'/secret_dir_C6/private_model_C6.v',text:stdText}],group:'demo_cells'});
 await post('ops',{module:'top',ops:[{op:'move',cell:'u_leaf',x:340,y:160}]});
 const original=await get('project');
 assert.ok(original.source_views.top&&original.source_views.leaf&&original.source_views.STANDARD_BUF);
 const originalScope=await get('view?module=top');
 const originalLeaf=await get('view?module=leaf');
 const beforeFile=await fs.readFile(project,'utf8');
 console.log('Imported actual RTL and simulation model');
 const dt=await until(async()=>(await (await fetch('http://127.0.0.1:'+debug+'/json/list')).json()).find(t=>t.type==='page'),'browser');
 ws=new WebSocket(dt.webSocketDebuggerUrl); await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
 let id=0;const jobs=new Map();
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&jobs.has(m.id)){jobs.get(m.id)(m);jobs.delete(m.id);}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);};
 call=async(method,params={})=>{const r=await new Promise((ok,reject)=>{const i=++id;const t=setTimeout(()=>{jobs.delete(i);reject(Error('CDP timeout: '+method));},5000);jobs.set(i,m=>{clearTimeout(t);ok(m);});ws.send(JSON.stringify({id:i,method,params}));});if(r.error)throw Error(JSON.stringify(r.error));return r.result;};
 async function ev(expression){const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;}
 await call('Runtime.enable');await call('Page.enable');
 const out=path.join(temp,'download');await fs.mkdir(out);
 await call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:out});
 await call('Page.navigate',{url});
 await until(()=>ev('document.querySelectorAll("#canvas [data-cell]").length===1'),'top rendered');
 const click=id=>ev("document.getElementById("+JSON.stringify(id)+").click()");
 // Two duplicate real filenames: preserve ordinal, real line, and original project on failure.
 await click('import');
 const offer=async(code)=>ev("(()=>{const f=document.getElementById('hdlFiles'), dt=new DataTransfer();dt.items.add(new File(["+JSON.stringify(code)+"],'same block.sv'));f.files=dt.files;f.dispatchEvent(new Event('change',{bubbles:true}));return f.files.length;})()");
 await offer('module ok;endmodule');
 await offer('module bad(input a);\nassign = a;\nendmodule');
 await click('submitImport');
 await until(()=>ev("!document.getElementById('importError').hidden"),'failed source error');
 const diagnostic=await ev("document.getElementById('importError').textContent");
 assert.match(diagnostic,/same block\.sv（第 2 项）:2/);
 assert.doesNotMatch(diagnostic,/\bdesign[01]\.sv\b/);
 assert.equal(await ev("document.querySelector('#hdlList [data-import-error-row=true]')===document.querySelector('#hdlList').children[1]"),true);
 await click('closeImport');
 const open=()=>ev('document.querySelector("#projectSaveDialog").open');
 const checked=()=>ev('document.querySelector("#includeProjectSource").checked');
 const capture=async()=>{
   await click('downloadProject');
   return await until(async()=>JSON.parse(await fs.readFile(path.join(out,'top.canvas.json'),'utf8')),'download');
 };
 await click('save'); assert.equal(await open(),true);assert.equal(await checked(),false);
 const lean=await capture();console.log('Downloaded graph-only JSON');
 assert.equal(lean.source_views,undefined);
 const leanText=JSON.stringify(lean);
 assert.ok(!/\"(?:src|cell_src|module_src)\":/.test(leanText),'source-location attributes absent (generated identifiers may still have offsets)');
 for(const token of sentinels)assert.ok(!leanText.includes(token),'unexpected token: '+token);
 assert.equal(lean.design.modules.leaf.attributes.keep_hierarchy,original.design.modules.leaf.attributes.keep_hierarchy);
 assert.deepEqual(lean.positions,original.positions);
 assert.deepEqual(lean.cell_groups,original.cell_groups);
 assert.deepEqual(lean.design.modules.top.cells.u_leaf.connections,original.design.modules.top.cells.u_leaf.connections);
 await fs.rename(path.join(out,'top.canvas.json'),path.join(out,'no-source.canvas.json'));

 const ctrlS=async()=>{
   await call('Input.dispatchKeyEvent',{type:'keyDown',key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:2});
   await call('Input.dispatchKeyEvent',{type:'keyUp',key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:2});
 };
 await ctrlS();assert.equal(await open(),true);assert.equal(await checked(),false);
 await click('includeProjectSource');assert.equal(await checked(),true);
 const rich=await capture();console.log('Downloaded JSON with code');
 assert.deepEqual(rich,original);
 assert.equal(await fs.readFile(project,'utf8'),beforeFile);
 assert.deepEqual(await get('project'),original);
 await ctrlS(); assert.equal(await checked(),false);await click('cancelProjectSave');assert.equal(await open(),false);

 await post('ops',{module:'top',ops:[{op:'source_view',target:'leaf',value:{file:'/secret_dir_D7/private_edit_D7.sv',text:manual}}]});
 const withManual=(await get('project-export?include_source=1')).source_views.leaf;
 assert.ok(withManual.text.includes('SENTINEL_MANUAL_TEXT_4C4'));assert.equal(withManual.origin,'manual');
 assert.ok(!JSON.stringify(await get('project-export?include_source=true')).includes('SENTINEL_MANUAL_TEXT_4C4'),'only explicit 1 opts in');
 // Use the real re-import endpoint, same one as the JSON file chooser.
 await post('project',{project:lean});
 assert.equal((await get('source?module=top')).source,null);assert.equal((await get('source?module=STANDARD_BUF')).source,null);
 for (const [module, before] of [['top',originalScope],['leaf',originalLeaf]]) {
   const after=await get('view?module='+module);
   delete before.revision;delete after.revision;assert.deepEqual(after,before);
 }
 await post('project',{project:rich}); assert.deepEqual((await get('project')).source_views,original.source_views);
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({rtlImports:2, modelImports:1, sourceViews:3, fileSave:true,ctrlS:true, checkboxResets:true, omissionVerified:true, originalUnchanged:true, manualAnnotated:true,reopenedViews:['top','leaf']}));
}finally{
 if(call&&ws?.readyState===1){try{ws.send(JSON.stringify({id:999999,method:'Browser.close'}));}catch{}}
 await sleep(350);sv.kill();if(br.exitCode==null)br.kill();await sleep(500);
 try{await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch{console.warn('Temporary test files retained under OS temp');}
}
