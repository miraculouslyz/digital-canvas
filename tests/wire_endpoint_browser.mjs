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
const top={ports:{A:{direction:"input",bits:[2]},B:{direction:"input",bits:[4]},WIDE:{direction:"input",bits:[5,6]}},cells:{},netnames:{},attributes:{}};
for(let i=0;i<5;i++)top.cells["u"+i]={type:"DCV_AND",hide_name:0,attributes:{},parameters:{},connections:{...(i<3?{A:[i===2?4:2]}:i===4?{A:[5]}:{}),Y:[8+i]},port_directions:{A:"input",B:"input",Y:"output"}};
await fs.writeFile(project,JSON.stringify({version:1,revision:0,top:"top",design:{modules:{top}},positions:{top:{u0:[740,100],u1:[500,260],u2:[740,455],u3:[470,560],u4:[700,620]}},port_positions:{top:{A:[140,126],B:[140,470],WIDE:[140,660]}}}));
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
 await until(()=>ev('document.querySelectorAll("#canvas [data-cell]").length===5'),'drawn');
 const app=async method=>(await (await fetch(url+'/api/'+method)).json());
 const p=()=>app('project'), bits=(d,k)=>d.design.modules.top.cells[k].connections.A;
 const ep=(port,cell)=>[['p',port,port],['c',cell,'A']], key=(port,cell)=>JSON.stringify(ep(port,cell));
 const routePoint=async(port,cell,fract=[.55,.48,.61,.36,.72,.28,.8,.19,.9])=>ev(`(()=>{
    const key=${JSON.stringify(key(port,cell))};
    const nodes=[...document.querySelectorAll("[data-route-hit],[data-route]")].filter(p=>(p.dataset.routeHit||p.dataset.route)===key);
    for(const node of nodes.sort((a,b)=>b.getTotalLength()-a.getTotalLength()))
      for(const t of ${JSON.stringify(fract)}) {
        const q=node.getPointAtLength(node.getTotalLength()*t).matrixTransform(node.getScreenCTM());
        const hit=document.elementFromPoint(q.x,q.y);
        if((hit?.dataset.routeHit||hit?.dataset.route)===key) return {x:q.x,y:q.y};
      }
    return null;
 })()`);
 const at=(selector,attr=false)=>ev(`(()=>{
    const node=document.querySelector(${JSON.stringify(selector)});
    if(!node)return null;
    const p=attr?new DOMPoint(+node.getAttribute("cx"),+node.getAttribute("cy")).matrixTransform(node.getScreenCTM()):null;
    if(p)return {x:p.x,y:p.y};
    const rc=node.getBoundingClientRect();return {x:rc.x+rc.width/2,y:rc.y+rc.height/2};
 })()`.replace("const p=attr?",`const p=${JSON.stringify(attr)}?`));
 const mouse=async(type,q,buttons=0)=>{assert.ok(q,'visible hit point');return await call('Input.dispatchMouseEvent',{type,...q,button:type==='mouseMoved'?'none':'left',buttons,clickCount:1});};
 const click=async q=>{await mouse('mouseMoved',q);await mouse('mousePressed',q,1);await mouse('mouseReleased',q);};
 const realKey=async(k,modifiers=0)=>{for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:k,code:/^[0-9]$/.test(k)?'Digit'+k:'Key'+k.toUpperCase(),modifiers,windowsVirtualKeyCode:k.length===1?k.toUpperCase().charCodeAt(0):27});};
 const handle=(side,atPin=false)=>at(`[${atPin?"data-wire-end-anchor-hit":"data-wire-end-hit"}=${side}]`,true);
 const hitIs=(q,side)=>ev(`document.elementFromPoint(${q.x},${q.y})?.closest("[data-wire-end-handle]")?.dataset.wireEndHandle===${JSON.stringify(side)}`);
 const focusNets=()=>ev('Array.from(document.querySelectorAll("[data-selected-net-wire]"),e=>e.dataset.selectedNetWire)');
 const focusPins=()=>ev('Array.from(document.querySelectorAll("[data-selected-net-pin]"),e=>JSON.parse(e.dataset.selectedNetPin).slice(1).join("."))');
 const drag=async(side,to,atPin=false)=>{
   const from=await handle(side,atPin);assert.ok(from,'visible '+side+' handle'+(atPin?' over actual terminal':''));
   assert.ok(await hitIs(from,side),'real pointer hit belongs to '+side+', not port/cell');
   await mouse('mouseMoved',from);await mouse('mousePressed',from,1);
   await mouse('mouseMoved',to,1);
   await until(()=>ev('Boolean(document.querySelector("[data-wire-end-preview]"))'),'endpoint ghost');
   await mouse('mouseReleased',to);
 };
 const selected=()=>ev('Array.from(document.querySelectorAll("[data-selected-wire]"),e=>e.dataset.route)');
 const marks=()=>ev('Array.from(document.querySelectorAll("[data-marked-wire]"),e=>e.dataset.route)');
 const confirm=async()=>{
   await until(()=>ev('document.querySelector("dialog[open]")?.textContent.includes("只修改这条线")'),'confirm the changed net');
   await ev('document.querySelector("dialog[open] [type=submit]").click()');
 };
 const start=await p();
 await click(await routePoint('A','u1'));
 assert.deepEqual(await selected(),[key('A','u1')]);
 assert.ok(await handle('source'));assert.ok(await handle('load'));
 assert.deepEqual((await focusNets()).sort(),[key('A','u0'),key('A','u1')].sort());
 assert.deepEqual((await focusPins()).sort(),['A.A','u0.A','u1.A']);
 assert.equal(await ev('document.querySelector("[data-selected-net-wire]").getAttribute("pointer-events")||document.querySelector("[data-selected-net-wire]").parentNode.getAttribute("pointer-events")'),'none');

 await realKey('9');assert.deepEqual((await marks()).sort(),[key('A','u0'),key('A','u1')].sort());
 assert.deepEqual(await selected(),[key('A','u1')]);assert.equal((await focusNets()).length,2);
 await realKey('0');assert.deepEqual(await marks(),[]);assert.equal((await focusNets()).length,2);
 // The independent portable SVG must omit transient net and endpoint overlays.
 await ev("window.__capture=URL.createObjectURL;URL.createObjectURL=b=>{window.__svg=b;return __capture(b);};");
 await call('Browser.setDownloadBehavior',{behavior:'deny'});
 await ev('document.getElementById("exportSVG").click()');
 const svg=await ev('window.__svg.text()');
 assert.ok(!svg.includes('data-selected-net-wire')&&!svg.includes('data-wire-end-handle'));
 // Aim precisely at the real shared port, not a synthetic SVG target.
 await drag('source',await routePoint('A','u0',[.35,.45,.5,.56,.65,.7]),true);
 await until(()=>ev('document.getElementById("status").textContent.includes("已吸附到同网线段")'),'same-net attachment');
 const joined=await p();assert.deepEqual(joined.design,start.design);assert.ok(!(await ev('document.querySelector("dialog[open]")!==null')));
 await ev('document.getElementById("zoomOut").click()');
 await sleep(340);
 for(const side of ['source','load']){
   const p=await handle(side), px=await ev(`document.querySelector("[data-wire-end-hit=${side}]").getBoundingClientRect().width`);
   assert.ok(px>=23&&px<=25,`24px hit at zoom-out, measured ${px}`);assert.ok(await hitIs(p,side));
 }
 await drag('source',await routePoint('B','u2'));
 await confirm();
 await until(()=>ev('document.getElementById("status").textContent.includes("已更换所选线的起点")'),'new driver stored');
 await until(async()=>Boolean(await handle('load')),'handles follow the moved branch');
 const a2=await p();
 assert.deepEqual(bits(a2,'u0'),[2]);assert.deepEqual(bits(a2,'u1'),[4]);assert.deepEqual(bits(a2,'u2'),[4]);
 assert.ok(!a2.wire_junctions?.top?.[key('A','u1')]);
 // Trying to connect the receiving end to another driven wire is inert.
 await drag('load',await routePoint('A','u0'));assert.equal((await p()).revision,a2.revision);
 assert.equal(await ev('document.querySelector("dialog[open]")!==null'),false);
 // A real free pin on another instance is a safe sink.
 const end=await at('[data-pin="u3.A"] [data-role=terminal-mark]',true);
 await drag('load',end,true);await confirm();
 await until(()=>ev('document.getElementById("status").textContent.includes("已更换所选线的终点")'),'new load stored');
 const a3=await p();assert.equal(bits(a3,'u1'),undefined);assert.deepEqual(bits(a3,'u3'),[4]);assert.deepEqual(bits(a3,'u2'),[4]);
 assert.equal(await ev('document.activeElement.id'),'canvas');
 await realKey('z',2);
 await until(async()=>((await p()).revision>a3.revision),'undo persisted');
 const u=await p();assert.deepEqual(bits(u,'u1'),[4]);assert.equal(bits(u,'u3'),undefined);
 // Partial bus edges show a reason at their handles and do not select the connected port.
 await until(()=>ev('document.getElementById("status").textContent.includes("已撤销")'),'undo UI settled');
 await click(await routePoint('WIDE','u4'));
 const partial=await handle('source',true);assert.ok(await hitIs(partial,'source'));
 await click(partial);assert.deepEqual(await selected(),[key('WIDE','u4')]);
 assert.match(await ev('document.getElementById("status").textContent'),/位选|拼接/);
 // Close-up geometry adapts to the zoom-in and exposes a true SVG hit target.
 await ev('document.getElementById("zoomIn").click()');await sleep(320);
 assert.ok(await hitIs(await handle('source'),'source'));
 assert.deepEqual(errors,[]);
 console.log('PASS: one selected shared branch and transient verified net/pins independent of 9/0; shared port/cell pin real-pointer hit and constant zoom size; direct source to same-net junction and new driver; reject sink to wire; direct sink to free compatible input; undo');
}finally{
 if(call&&ws?.readyState===1){try{ws.send(JSON.stringify({id:999999,method:'Browser.close'}));}catch{}}
 await sleep(350);sv.kill();if(br.exitCode==null)br.kill();await sleep(500);
 try{await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch{console.warn('Temporary test files retained under OS temp');}
}
