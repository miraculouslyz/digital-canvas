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
const top={ports:{A:{direction:"input",bits:[2,3]},B:{direction:"input",bits:[4]}},cells:{},netnames:{},attributes:{}};
for(let i=0;i<3;i++)top.cells["u"+i]={type:"DCV_AND",hide_name:0,attributes:{},parameters:{},connections:{A:[i===2?3:2],B:[4],Y:[8+i]},port_directions:{A:"input",B:"input",Y:"output"}};
await fs.writeFile(project,JSON.stringify({version:1,revision:0,top:"top",design:{modules:{top}},positions:{top:{u0:[470,42],u1:[470,158],u2:[470,270]}}}));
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
 await call('Emulation.setDeviceMetricsOverride',{width:1600,height:920,deviceScaleFactor:1,mobile:false});

 await call('Page.navigate',{url});
 await until(()=>ev('document.querySelectorAll("#canvas [data-cell]").length===3'),'drawn');
 const p=(await (await fetch(url+'/api/project')).json());
 const view=(await (await fetch(url+'/api/view?module=top')).json());
 const keysForName=name=>view.edges.flatMap(([a,b],i)=>b[0]==="c"&&b[1]===name&&b[2]==="A"?[i]:[]);
 const [i0]=keysForName("u0"),[i1]=keysForName("u1"),[i2]=keysForName("u2");
 const net=i=>view.wire_signals[i].id;
 assert.equal(net(i0),net(i1),"fanout shares same electrical ID");
 assert.notEqual(net(i0),net(i2),"other bus bit has separate ID");
 const path=(i)=>"[data-route="+JSON.stringify(JSON.stringify(view.edges[i].slice(0,2)))+"]";
 const pick=async i=>ev("(()=>{const e=document.querySelector("+JSON.stringify(path(i))+");if(!e)return false;document.querySelector('#canvas').focus();e.dispatchEvent(new PointerEvent('pointerdown',{button:0,bubbles:true}));return true;})()");
 const pressed=async k=>{
   const vk=k.toUpperCase().charCodeAt(0);
   for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:k,code: /^[0-9]$/.test(k)?"Digit"+k:"Key"+k.toUpperCase(),windowsVirtualKeyCode:vk});
 };
 const data=pin=>ev("document.querySelector("+JSON.stringify("[data-pin="+JSON.stringify(pin)+"]")+")?.querySelector('[data-pin-marks]')?.dataset.pinMarks??''");
 const shape=pin=>ev("document.querySelector("+JSON.stringify("[data-pin="+JSON.stringify(pin)+"]")+")?.querySelector('[data-role=terminal-mark]')?.outerHTML");
 const click=id=>ev("document.getElementById("+JSON.stringify(id)+").click()");
 // Terminal circle and gate lead expose the identical human-readable net tooltip.
 const hover=async(sel)=>ev("(()=>{const el=document.querySelector("+JSON.stringify(sel)+");if(!el)throw Error('missing hover target');el.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',bubbles:true,clientX:300,clientY:130}));return document.querySelector('#wireTooltip').textContent;})()");
 const pinInfo=await hover('[data-pin="u0.A"] circle');
 assert.match(pinInfo,/引脚：A\n所属网络：A\[0\]\n输入 · 1 位\n实例：u0/);
 assert.equal(await hover('[data-cell="u0"] [data-pin-lead="A"]'),pinInfo);
 assert.match(await hover('[data-module-port="A"]'),/模块端口：A\n所属网络：A/);
 assert.match(await hover(path(i0)),/所属网络：A\[0\]\n起点：/);
 const alpha=await shape("u0.B");
 const branches=await ev("document.querySelectorAll('#canvas [data-wire-branch]').length");
 assert.ok(await pick(i0));await pressed('9');
 const red=await data('u0.A');assert.equal(red,'#e9434e');assert.equal(await data('u1.A'),red);
 assert.equal(await data('u2.A'),'');assert.equal(await shape('u0.B'),alpha);assert.equal(await data('u0.B'),'');
 assert.ok(await pick(i2));await pressed('9');
 const green=await data('u2.A');assert.equal(green,'#31a879');
 const shared=[red,green].join(',');
 assert.equal(await data('p:A'),shared);
 // Navigation-independent rendering changes preserve colors and the base terminal shape.
 await click('theme');assert.equal(await data('p:A'),shared);
 await click('theme');assert.equal(await data('p:A'),shared);
 // Hiding the shared port's rendered edges parks both colors, then restores them.
 await ev("document.querySelector('#ports [data-signal-name=A]').click()");
 await click('toggleSignalVisibility');assert.equal(await data('p:A'),'');assert.equal(await data('u0.A'),'');
 await click('restoreSignalVisibility');assert.equal(await data('p:A'),shared);
 await ev("window.__toBlob=URL.createObjectURL;URL.createObjectURL=b=>{window.__svg=b;return __toBlob(b);};");
 await call('Browser.setDownloadBehavior',{behavior:'deny'});
 await click('exportSVG');
 const svg=await ev("window.__svg.text()");
 assert.ok(svg.includes("<svg"));assert.ok(!svg.includes('data-pin-marks'));
 // Remapping 9/0 uses same actions; old keys no longer affect the marks.
 await click('canvasKeys');
 await ev("document.querySelector('[data-shortcut-action=mark] [data-shortcut-record]').click()");
 await pressed('h');
 await ev("document.querySelector('[data-shortcut-action=unmark] [data-shortcut-record]').click()");
 await pressed('j');
 await click('closeShortcuts');
 assert.ok(await pick(i2));await pressed('0');assert.equal(await data('u2.A'),green);
 await pressed('j');assert.equal(await data('p:A'),red);assert.equal(await data('u2.A'),'');assert.equal(await data('u1.A'),red);
 await pressed('h');assert.equal(await data('p:A'),shared);
 assert.ok(await pick(i0));await pressed('j');assert.equal(await data('u0.A'),'');assert.equal(await data('u1.A'),'');assert.equal(await data('p:A'),green);
 assert.ok(await pick(i2));await pressed('j');assert.equal(await data('p:A'),'');assert.equal(await shape('u0.B'),alpha);
 const after=(await (await fetch(url+'/api/project')).json());
 assert.deepEqual(after,p,"marks are display-only, no change to engineering data");
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({fanoutPins:true,drawnBranches:branches,unrelatedUnchanged:true,twoColorsOnSharedBus:true,hideRestore:true,theme:true,exportStopsPinOverlay:true,clearOneRemains:true,remappedMarkUnmark:true,projectUnchanged:true}));
}finally{
 if(call&&ws?.readyState===1){try{ws.send(JSON.stringify({id:999999,method:'Browser.close'}));}catch{}}
 await sleep(350);sv.kill();if(br.exitCode==null)br.kill();await sleep(500);
 try{await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch{console.warn('Temporary test files retained under OS temp');}
}
