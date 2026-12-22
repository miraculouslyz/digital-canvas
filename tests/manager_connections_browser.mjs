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
const orig=JSON.parse(await fs.readFile(path.join(root,'examples','manager_demo.canvas.json'),'utf8'));orig.design.modules.demo_top.cells.u_secondary=structuredClone(orig.design.modules.demo_top.cells.u_clock);orig.positions.demo_top.u_secondary=[500,150];await fs.writeFile(project,JSON.stringify(orig));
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
const categories=()=>ev("[...document.querySelectorAll('.pm-object-kind')].map(x=>x.textContent)");
await find('#portManager button[aria-label="按类别排序"]');
const first=await categories();assert.equal(new Set(first).size,2);assert.ok(first.slice(1).some(x=>x!==first[0]));
await find('#portManager button[aria-label="按类别排序"]');
const second=await categories();assert.notEqual(second[0],first[0]);
await find('#portManager button[aria-label="按方向排序"]');
const edit=async ops=>{const meta=await (await fetch(url+'/api/meta')).json();const r=await fetch(url+'/api/ops',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({module:'demo_top',revision:meta.revision,ops})});assert.equal(r.status,200,await r.text());};
const table=()=>ev("document.querySelector('#portManager .pm-body').innerText");
await edit(['data_in','enable'].flatMap(pin=>['u_clock','u_secondary'].map(cell=>({op:'connect',cell,pin,net:''}))));
await until(async()=>{const v=await table();return v.includes('未接到实例 · 无负载')&&v.includes('悬空 · 未连接')},'disconnected boundary and pin states');
await edit(['data_in','enable'].flatMap(pin=>['u_clock','u_secondary'].map(cell=>({op:'connect',cell,pin,net:pin}))));
await until(async()=>{const v=await table();return v.includes('已连接')&&!v.includes('悬空 · 未连接')&&!v.includes('无负载')},'reconnected states');
await find('[data-scope-cell="u_clock"]');
await ev("[...document.querySelectorAll('#selection button')].find(x=>x.textContent.includes('进入子模块')).click()");
await until(()=>ev("document.querySelector('#portManager .pm-meta').textContent.includes('clock_block') && document.querySelector('#portManager .pm-body').innerText.includes('u_pipe.Y')"),'scope synchronization');
const bodySize=await ev("document.querySelector('#portManager .pm-body').getBoundingClientRect().height"); assert.ok(bodySize>=55,'rows visible at 800x600: '+bodySize);
await find('#portManager [data-view="checks"]');
await until(()=>ev("document.querySelector('#portManager .pm-body').innerText.includes('UNCONNECTED_INPUT')"),'floating check');
await find('#portManager .pm-hit');
assert.equal(await ev("!!document.querySelector('#canvas .pm-selected-pin[data-pin=\"u_gate.B\"]')"),true);
await find('#portManager [data-view="table"]');
await until(()=>ev("document.querySelector('#portManager .pm-body').innerText.includes('u_pipe.Y')"),'rows');
await ev("[...document.querySelectorAll('#portManager .pm-row')].find(x=>x.innerText.includes('u_pipe.Y')&&x.querySelector('strong').textContent==='u_pipe.Y').lastElementChild.lastElementChild.click()");
await until(()=>ev("!!document.querySelector('#portManager input[aria-label=\"新端口名\"]')"),'confirm');
await ev("document.querySelector('#portManager .pm-body input').value='data_in'; [...document.querySelectorAll('#portManager .pm-body button')].find(x=>x.textContent==='确认引出').click()");
// Duplicate name is a real rejected transaction, not a synthetic DOM message.
await until(()=>ev("document.querySelector('#status').classList.contains('err')"),'engine error');
await find('#portManager [data-view="messages"]');
await ready('#portManager .pm-message time');
await ev("[...document.querySelectorAll('#portManager footer button')].find(x=>x.textContent==='清空').click()");
assert.equal(await ev("document.querySelectorAll('#portManager .pm-message').length"),0);
await find('#portManager [data-view="table"]');
await until(()=>ev("document.querySelector('#portManager .pm-body').innerText.includes('u_pipe.Y')"),'return table');
await ev("[...document.querySelectorAll('#portManager .pm-row')].find(x=>x.querySelector('strong').textContent==='u_pipe.Y').lastElementChild.lastElementChild.click()");
await until(()=>ev("!!document.querySelector('#portManager input[aria-label=\"新端口名\"]')"),'confirm again');
await ev("document.querySelector('#portManager input[aria-label=\"新端口名\"]').value='observed_out';[...document.querySelectorAll('#portManager .pm-body button')].find(x=>x.textContent==='确认引出').click()");
await until(async()=>!!JSON.parse(await fs.readFile(project,'utf8')).design.modules.clock_block.ports.observed_out,'promoted');
let p=JSON.parse(await fs.readFile(project,'utf8'));
assert.equal(p.design.modules.clock_block.ports.observed_out.direction,'output');assert.equal(p.design.modules.clock_block.ports.observed_out.bits.length,4);for(const n of ['u_clock','u_secondary'])assert.ok(!('observed_out' in p.design.modules.demo_top.cells[n].connections));const view=await (await fetch(url+'/api/view?module=demo_top')).json();for(const n of ['u_clock','u_secondary']) assert.equal(view.cells.find(c=>c.name===n).pins.find(p=>p.name==='observed_out')?.width,4);
await find('#portManager [data-view="wrapper"]');await until(()=>ev("!!document.querySelector('#portManager pre') && document.querySelector('#portManager pre').innerText.includes('observed_out')"),'scope RTL preview');
assert.equal(await ev("document.querySelector('#portManager').parentElement.id"),'managerDock');
const height=await ev("document.querySelector('#managerDock').getBoundingClientRect().height");
const grip=await ev("(()=>{const r=document.querySelector('#managerGrip').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
await call('Input.dispatchMouseEvent',{type:'mousePressed',...grip,button:'left',clickCount:1});
await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:grip.x,y:grip.y-40,button:'left',buttons:1});
await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:grip.x,y:grip.y-40,button:'left',clickCount:1});
assert.ok(await ev("document.querySelector('#managerDock').getBoundingClientRect().height")>height);
const beforeResizeSave=await fs.readFile(project,'utf8');await find('#managerBar');assert.ok(await ev("document.querySelector('#portManager').hidden && document.querySelector('#managerBar').getBoundingClientRect().height>0"));
await find('#managerBar');assert.ok(await ev("!document.querySelector('#portManager').hidden && document.querySelector('#viewport').getBoundingClientRect().height>100"));
assert.equal(await fs.readFile(project,'utf8'),beforeResizeSave);assert.ok(await ev("document.querySelector('#portManager .pm-meta').textContent.includes('clock_block')"));await find('#managerBar');await find('#undoCanvas');await until(async()=>!JSON.parse(await fs.readFile(project,'utf8')).design.modules.clock_block.ports.observed_out,'undo');
assert.deepEqual(JSON.parse(await fs.readFile(project,'utf8')).design,orig.design);const undone=await (await fetch(url+'/api/view?module=demo_top')).json();for(const n of ['u_clock','u_secondary']) assert.ok(!undone.cells.find(c=>c.name===n).pins.some(p=>p.name==='observed_out'));
assert.deepEqual(errors,[]);console.log('PASS: table / scope / issue to exact pin / 4-bit promotion / unchanged parent / current-layer RTL / undo / no JS errors');
}finally{
 if(call&&ws?.readyState===1){try{ws.send(JSON.stringify({id:999999,method:'Browser.close'}));}catch{}}
 await sleep(350);sv.kill();if(br.exitCode==null)br.kill();await sleep(500);
 try{await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch{console.warn('Temporary test files retained under OS temp');}
}
