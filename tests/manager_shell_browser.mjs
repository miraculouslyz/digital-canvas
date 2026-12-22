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
await fs.copyFile(path.join(root,'examples','manager_demo.canvas.json'),project);
const sv=spawn(py,['-B','server.py','--port',String(web),'--project',project],{cwd:root,stdio:'inherit',windowsHide:true});
const br=spawn(chromium,['--headless','--no-first-run','--disable-extensions','--disable-background-networking','--disable-sync','--remote-debugging-address=127.0.0.1','--remote-debugging-port='+debug,'--user-data-dir='+path.join(temp,'profile'),'about:blank'],{stdio:'ignore',windowsHide:true});
const until=async(fn,why)=>{let last;for(let i=0;i<180;i++){try{last=await fn();if(last)return last;}catch(e){last=String(e);}await sleep(65);}throw Error('Timeout: '+why+' last '+JSON.stringify(last));};
let ws,call;const errors=[];
try {
 await until(async()=>(await fetch(url+'/api/meta')).ok,'server');
 const dt=await until(async()=>(await (await fetch('http://127.0.0.1:'+debug+'/json/list')).json()).find(t=>t.type==='page'),'browser');
 ws=new WebSocket(dt.webSocketDebuggerUrl); await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
 let id=0;const jobs=new Map();
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&jobs.has(m.id)){jobs.get(m.id)(m);jobs.delete(m.id);}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);};
 call=async(method,params={})=>{const r=await new Promise(ok=>{const i=++id;jobs.set(i,ok);ws.send(JSON.stringify({id:i,method,params}));});if(r.error)throw Error(JSON.stringify(r.error));return r.result;};
 async function ev(expression){const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;}
 await call('Runtime.enable');await call('Page.enable');
 await call('Emulation.setDeviceMetricsOverride',{width:1600,height:920,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source: "try{localStorage.setItem('dc-theme','light');localStorage.setItem('dc-smart-guide','off');localStorage.setItem('dc-snap-grid','off');}catch{}"});

 await call('Page.navigate',{url});
const find=s=>ev("document.querySelector("+JSON.stringify(s)+")?.click()");
const ready=s=>until(()=>ev("Boolean(document.querySelector("+JSON.stringify(s)+"))"),s);
await ready('[data-scope-cell="u_clock"]');
await find('#newEditableShell');
await ev("document.querySelector('dialog[open] [name=def]').value='filter_core';document.querySelector('dialog[open] [name=inst]').value='u_filter';(()=>{const d=document.querySelector('dialog[open]');d.querySelector('[data-add]').click();d.querySelector('[data-add]').click();const rows=[...d.querySelectorAll('[data-pins] tr')];const ports=[['input','clk',1,'wire'],['output','data_o',8,'reg'],['input','data_i',8,'wire'],['inout','pad',1,'wire']];rows.forEach((r,i)=>{for(const [k,v] of [['direction',ports[i][0]],['pin',ports[i][1]],['width',ports[i][2]],['kind',ports[i][3]]]){const el=r.querySelector('[data-'+k+']');el.value=v;el.dispatchEvent(new Event('change'));}});d.querySelector('form').requestSubmit()})()");
await ready('[data-scope-cell="u_filter"]');
await find('[data-scope-cell="u_filter"]');
await ev("[...document.querySelectorAll('#selection button')].find(x=>x.textContent.includes('进入子模块')).click()");
await until(()=>ev("document.querySelector('#counts').innerText.includes('4')"),'entered');
const meta=await (await fetch(url+'/api/meta')).json();
const r=await fetch(url+'/api/ops',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({module:'demo_top',revision:meta.revision,ops:[{op:'connect',cell:'u_filter',pin:'data_i',net:'data_in'}]})});
assert.equal(r.status,400,'wrong parent width rejected');
const r2=await fetch(url+'/api/ops',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({module:'demo_top',revision:meta.revision,ops:[{op:'connect',cell:'u_filter',pin:'clk',net:'enable'}]})});
assert.equal(r2.status,200,await r2.text());
await until(()=>ev("!document.querySelector('#fillEditableShell').disabled"),'fill enabled');
async function fill(source){
 await find('#fillEditableShell');
 await ev("(()=>{const d=document.querySelector('dialog[open]');const t=new DataTransfer();t.items.add(new File(["+JSON.stringify(source)+"],'filter.v',{type:'text/plain'}));d.querySelector('[name=files]').files=t.files;d.querySelector('form').requestSubmit()})()");
}
const wrapper=await (await fetch(url+'/api/verilog?mode=rtl&root=filter_core&parts=top')).json();
assert.match(wrapper.verilog,/output\s+wire\s+\[7:0\]\s+data_o/);
await sleep(1800);
await fill('module filter_core(input clk,input [3:0] data_i,output [7:0] data_o,inout pad);assign data_o=0;endmodule');
await until(()=>ev("!!document.querySelector('dialog[open] output')"),'width mismatch rejected in editor');
let saved=JSON.parse(await fs.readFile(project,'utf8'));assert.deepEqual(saved.design.modules.demo_top.cells.u_filter.connections.clk,[6]);
await ev("document.querySelector('dialog[open] [data-close]').click()");
await fill('module filter_core(input clk,input [7:0] data_i,output [7:0] data_o,inout pad);assign data_o=~data_i;endmodule');
await until(async()=>Object.keys(JSON.parse(await fs.readFile(project,'utf8')).design.modules.filter_core.cells).length,'RTL filled').catch(async e=>{console.error(await ev("document.querySelector('#status').textContent"));throw e;});
saved=JSON.parse(await fs.readFile(project,'utf8'));assert.deepEqual(saved.design.modules.demo_top.cells.u_filter.connections.clk,[6]);
await call('Page.navigate',{url});await ready('[data-scope-cell="u_filter"]');
assert.deepEqual(errors,[]);console.log('PASS structured input/output/inout, output reg intent exports wire; shell create/place/enter, incompatible RTL rejected, compatible fill preserves wired parent, persistence across reload');
}finally{
 if(call&&ws?.readyState===1){try{ws.send(JSON.stringify({id:999999,method:'Browser.close'}));}catch{}}
 await sleep(350);sv.kill();if(br.exitCode==null)br.kill();await sleep(500);
 try{await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch{console.warn('Temporary test files retained under OS temp');}
}
