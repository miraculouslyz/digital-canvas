import {spawn} from "node:child_process";
import fs from "node:fs/promises";import os from "node:os";import {fileURLToPath} from "node:url";import path from "node:path";import net from "node:net";import assert from "node:assert/strict";
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),scratch=await fs.mkdtemp(path.join(os.tmpdir(),"dc-browser-qa-"));
const py=process.env.PYTHON||"python",chrome=process.env.CHROMIUM; if(!chrome)throw Error("Set CHROMIUM to a Chrome/Chromium executable");
const project=path.join(scratch,"synthetic.canvas.json");
const seed=spawn(py,["-B","-c",`import engine as e,json,sys;p=e.blank();e.apply(p,'top',[dict(op='create_shell',name='source_unit',instance='u_src',center=[320,200],ports=[dict(name='Y',direction='output',range='[7:0]')]),dict(op='create_shell',name='sink_unit',instance='u_dst',center=[680,200],ports=[dict(name='D',direction='input',range='[7:0]')]),dict(op='annotation',id='note',value=dict(kind='text',x=300,y=350,width=160,height=85,fontSize=18,showFrame=False,text='数字电路 / RTL',stroke=2,style='solid'))]);open(sys.argv[1],'w',encoding='utf8').write(json.dumps(p))`,project],{cwd:repo,windowsHide:true,stdio:"inherit"});
assert.equal(await new Promise(r=>seed.on("exit",r)),0);
const listen=net.createServer();await new Promise(r=>listen.listen(0,"127.0.0.1",r));const port=listen.address().port;await new Promise(r=>listen.close(r));
const profile=path.join(scratch,"chrome-profile"),url="http://127.0.0.1:"+port;
const server=spawn(py,["-B","server.py","--port",String(port),"--project",project],{cwd:repo,windowsHide:true,stdio:"ignore"});
const browser=spawn(chrome,["--headless=new","--disable-gpu","--disable-background-networking","--no-first-run","--remote-debugging-port=0","--user-data-dir="+profile,"--window-size=1650,960","about:blank"],{windowsHide:true,stdio:"ignore"});
let ws;const delay=ms=>new Promise(r=>setTimeout(r,ms));async function until(f,desc){for(let i=0;i<100;i++){try{const a=await f();if(a)return a;}catch{}await delay(80)}throw Error("Timeout "+desc)}
try{
 await until(async()=> (await fetch(url+"/api/meta")).ok,"server");
 const debug=await until(async()=> (await fs.readFile(path.join(profile,"DevToolsActivePort"),"utf8")).split(/\r?\n/)[0],"Chrome");
 const tab=await until(async()=> (await (await fetch("http://127.0.0.1:"+debug+"/json/list")).json()).find(p=>p.type==="page"),"tab");
 ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
 let seq=0,pending=new Map(),errors=[];ws.onmessage=e=>{const x=JSON.parse(e.data);if(x.id){const p=pending.get(x.id);if(p){pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}}else if(x.method==="Runtime.exceptionThrown")errors.push(x.params.exceptionDetails.exception?.description||x.params.exceptionDetails.text)};
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const ev=async expression=>{let x=await cdp("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(x.exceptionDetails)throw Error(JSON.stringify(x.exceptionDetails));return x.result?.value};
 await cdp("Runtime.enable");await cdp("Page.enable");await cdp("Page.navigate",{url});
 await until(()=>ev("document.querySelector('[data-cell=u_src]')!==null && document.querySelector('#addPortToolbar')!==null"),"Canvas startup");
 const meta=async()=>await (await fetch(url+"/api/project")).json();
 await ev("document.querySelector('#addPortToolbar').click()");await until(()=>ev("document.querySelector('#createPortDialog').open"),"port dialog");
 await ev(`document.querySelector('#portPasteBox').open=true;document.querySelector('#portPasteInput').value='input [0:7] rising; output [15:8] shifted;';document.querySelector('#portPasteApply').click();true`);
 assert.deepEqual(await ev("Array.from(document.querySelectorAll('[data-port-field=range]')).map(x=>x.value)"),["[0:7]","[15:8]"]);
 await ev("document.querySelector('#createPortForm [type=submit]').click()");
 let p=await until(async()=>{const p=await meta();return p.design.modules.top.ports.rising&&p.design.modules.top.ports.shifted?p:null},"port commit");
 assert.equal(p.design.modules.top.ports.rising.upto,1);assert.equal(p.design.modules.top.ports.shifted.offset,8);
 console.log("PASS real browser pasted literal ranges and saved exact order");
 // Try actual mouse drag on the rendered buses, using terminal mark coordinates.
 await until(()=>ev("document.querySelector('[data-pin=\\\"u_src.Y\\\"] [data-role=terminal-mark]')!==null"),"pin geometry");
 const coord=sel=>ev(`(()=>{let r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 const a=await coord('[data-pin="u_src.Y"] [data-role=terminal-mark]'),b=await coord('[data-pin="u_dst.D"] [data-role=terminal-mark]');
 await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",x:a.x,y:a.y,button:"none",buttons:0});
 await cdp("Input.dispatchMouseEvent",{type:"mousePressed",x:a.x,y:a.y,button:"left",buttons:1,clickCount:1});
 await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",x:a.x+20,y:a.y,button:"left",buttons:1});
 await delay(80);await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",x:b.x,y:b.y,button:"left",buttons:1});
 await cdp("Input.dispatchMouseEvent",{type:"mouseReleased",x:b.x,y:b.y,button:"left",buttons:0,clickCount:1});
 p=await until(async()=>{const m=(await meta()).design.modules.top;return m.cells.u_src.connections.Y?.length===8&&m.cells.u_dst.connections.D?.length===8?m:null},"8-bit quick wiring");
 assert.deepEqual(p.cells.u_src.connections.Y,p.cells.u_dst.connections.D);
 console.log("PASS actual 8-bit pin drag created matching conductors");
 // Quick place A key. Search and select a gate.
 await until(()=>ev("document.querySelector('#pointer').getAttribute('aria-pressed')==='true' && !document.querySelector('dialog[open]')"),"return to select"); await delay(300); await ev("document.querySelector('#canvas').focus(); true"); await cdp("Input.dispatchKeyEvent",{type:"keyDown",key:"a",code:"KeyA",windowsVirtualKeyCode:65,text:"a"}); await cdp("Input.dispatchKeyEvent",{type:"keyUp",key:"a",code:"KeyA",windowsVirtualKeyCode:65});
 await until(()=>ev("document.querySelector('#quickPlacePopover')&&!document.querySelector('#quickPlacePopover').hidden"),"quick place");
 await ev("(()=>{const i=document.querySelector('#quickPlaceInput');i.value='AND';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return true})()");
 await until(async()=>Object.values((await meta()).design.modules.top.cells).some(c=>c.type==="DCV_AND"),"quick place commit");
 console.log("PASS quick place A search and insertion");
 assert.equal(await ev("(()=>{let g=document.querySelector('[data-figure=note]'),r=g.querySelector('rect').getBoundingClientRect(),v=g.querySelector('[data-role=annotation-text-viewport]').getBoundingClientRect();return v.left>=r.left-.5&&v.top>=r.top-.5&&v.right<=r.right+.5&&v.bottom<=r.bottom+.5})()"),true);
 console.log("PASS real SVG text viewport inside frame");
 assert.deepEqual(errors,[]);console.log("PASS no uncaught JS errors");
}catch(err){console.error(err);if(ws?.readyState===1){console.error("Browser error during synthetic QA");}process.exitCode=1}
finally{ws?.close();browser.kill();server.kill();}
