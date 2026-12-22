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
const orig=JSON.parse(await fs.readFile(path.join(root,'examples','manager_demo.canvas.json'),'utf8'));orig.design.modules.demo_top.cells.u_secondary=structuredClone(orig.design.modules.demo_top.cells.u_clock);orig.positions.demo_top.u_secondary=[500,150];delete orig.design.modules.demo_top.cells.u_clock.connections.data_in;await fs.writeFile(project,JSON.stringify(orig));
const sv=spawn(py,['-B','server.py','--port',String(web),'--project',project],{cwd:root,stdio:'ignore',windowsHide:true});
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
 await call('Emulation.setDeviceMetricsOverride',{width:800,height:600,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source: "try{localStorage.setItem('dc-theme','light');localStorage.setItem('dc-smart-guide','off');localStorage.setItem('dc-snap-grid','off');}catch{}"});

 await call('Page.navigate',{url});
const find=s=>ev("document.querySelector("+JSON.stringify(s)+")?.click()");
const ready=s=>until(()=>ev("Boolean(document.querySelector("+JSON.stringify(s)+"))"),s);
await ready('[data-scope-cell="u_clock"]');await find('#connectionManager');
await until(()=>ev("document.querySelector('#portManager .pm-body')?.innerText.includes('u_clock.data_in')"),'root table');
const pick=(key,name)=>ev("(()=>{const row=[...document.querySelectorAll('#portManager .pm-row')].find(r=>r.querySelector('strong')?.textContent==="+JSON.stringify(name)+");row.querySelector('[data-pm-pick="+key+"]').click()})()");
const go=()=>find('[data-pm-connect]');
const persisted=async()=>JSON.parse(await fs.readFile(project,'utf8'));
await pick('source','enable');await pick('target','u_clock.data_in');await go();
assert.ok(await ev("document.querySelector('.pm-wiring').textContent.includes('位宽')"));assert.deepEqual((await persisted()).design,orig.design);
await pick('source','data_in');await pick('target','u_clock.data_in');await go();await until(async()=>JSON.stringify((await persisted()).design.modules.demo_top.cells.u_clock.connections.data_in)==='[2,3,4,5]','save wire to project');
await until(()=>ev("[...document.querySelectorAll('[data-route]')].some(x=>x.dataset.route.includes('u_clock')&&x.dataset.route.includes('data_in'))"),'wire visible in SVG'); 
await until(()=>ev("document.querySelectorAll('#portManager .pm-row').length>0"),'updated table');
const rtl=await (await fetch(url+'/api/verilog?mode=rtl&parts=top&root=demo_top')).json();assert.match(rtl.verilog||rtl.text,/\.\s*data_in\s*\(\s*data_in\s*\)/);
await pick('source','data_in');await pick('target','u_clock.data_in');await go();assert.ok(await ev("document.querySelector('.pm-wiring').textContent.includes('同一网络')"));await find('#undoCanvas');await until(async()=>!(await persisted()).design.modules.demo_top.cells.u_clock.connections.data_in,'undo restores disconnected pin');assert.deepEqual((await persisted()).design,orig.design);assert.deepEqual(errors,[]);console.log('PASS: Edge manager source/target, width refusal, save, live schematic route, scoped RTL connection, duplicate refusal, one undo.');
}finally{
 if(call&&ws?.readyState===1){try{ws.send(JSON.stringify({id:999999,method:'Browser.close'}));}catch{}}
 await sleep(350);sv.kill();if(br.exitCode==null)br.kill();await sleep(500);
 try{await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch{console.warn('Temporary test files retained under OS temp');}
}
