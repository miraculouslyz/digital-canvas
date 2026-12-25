import {spawn} from "node:child_process";
import fs from "node:fs/promises";import os from "node:os";import {fileURLToPath} from "node:url";import path from "node:path";import net from "node:net";import assert from "node:assert/strict";
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),scratch=await fs.mkdtemp(path.join(os.tmpdir(),"dc-browser-qa-"));
const py=process.env.PYTHON||"python",chrome=process.env.CHROMIUM; if(!chrome)throw Error("Set CHROMIUM to a Chrome/Chromium executable");
const project=path.join(scratch,"synthetic.canvas.json");
const seed=spawn(py,["-B","-c",`import json,sys;sys.path.insert(0,'tests');import beta_b_bench as b;p,_,_,_=b.fixture(16);p['positions']['top']={k:[20*i,90] for i,k in enumerate(p['design']['modules']['top']['cells'])};open(sys.argv[1],'w').write(json.dumps(p))`,project],{cwd:repo,stdio:'inherit'});
assert.equal(await new Promise(r=>seed.on("exit",r)),0);
const listen=net.createServer();await new Promise(r=>listen.listen(0,"127.0.0.1",r));const port=listen.address().port;await new Promise(r=>listen.close(r));
const profile=path.join(scratch,"chrome-profile"),url="http://127.0.0.1:"+port;
const server=spawn(py,["-B","server.py","--port",String(port),"--project",project],{cwd:repo,windowsHide:true,stdio:"ignore"});
const browser=spawn(chrome,["--headless=new","--no-sandbox","--disable-gpu","--disable-background-networking","--no-first-run","--remote-debugging-port=0","--user-data-dir="+profile,"--window-size=1650,960","about:blank"],{windowsHide:true,stdio:"ignore"});
let ws;const delay=ms=>new Promise(r=>setTimeout(r,ms));async function until(f,desc){for(let i=0;i<300;i++){try{const a=await f();if(a)return a;}catch{}await delay(80)}throw Error("Timeout "+desc)}
try{
 await until(async()=> (await fetch(url+"/api/meta")).ok,"server");
 const debug=await until(async()=> (await fs.readFile(path.join(profile,"DevToolsActivePort"),"utf8")).split(/\r?\n/)[0],"Chrome");
 const tab=await until(async()=> (await (await fetch("http://127.0.0.1:"+debug+"/json/list")).json()).find(p=>p.type==="page"),"tab");
 ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
 let seq=0,pending=new Map(),errors=[];ws.onmessage=e=>{const x=JSON.parse(e.data);if(x.id){const p=pending.get(x.id);if(p){pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}}else if(x.method==="Runtime.exceptionThrown")errors.push(x.params.exceptionDetails.exception?.description||x.params.exceptionDetails.text)};
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const ev=async expression=>{let x=await cdp("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(x.exceptionDetails)throw Error(JSON.stringify(x.exceptionDetails));return x.result?.value};
 await cdp("Runtime.enable");await cdp("Page.enable");await cdp("Page.navigate",{url});
 await until(()=>ev("!!document.querySelector('[data-cell=u_00000]')"),"Canvas startup");
 const get=async()=>await (await fetch(url+'/api/project')).json();const before=await get();
 const mouseClick=async sel=>{const pt=await ev(`(()=>{const el=document.querySelector(${JSON.stringify(sel)});el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);await cdp('Input.dispatchMouseEvent',{type:'mousePressed',...pt,button:'left',buttons:1,clickCount:1});await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',...pt,button:'left',buttons:0,clickCount:1})};
 await mouseClick('#settings');await until(()=>ev("document.querySelector('#settingsDialog').open"),"settings dialog");
 await ev("document.querySelector('#layoutBackend').focus()");
 await cdp("Input.dispatchKeyEvent",{type:"keyDown",key:"End",code:"End",windowsVirtualKeyCode:35});await cdp("Input.dispatchKeyEvent",{type:"keyUp",key:"End",code:"End",windowsVirtualKeyCode:35});
 await until(()=>ev("document.querySelector('#layoutBackend').value==='fast' && localStorage.getItem('dc-layout-backend')==='fast'"),"layout selection");
 await mouseClick('#settingsForm [type=submit]');await until(()=>ev("!document.querySelector('#settingsDialog').open"),'done');
 await mouseClick('#layout');const p=await until(async()=>{const p=await get();return p.revision>before.revision?p:null},'saved new layout');
 assert.deepEqual(before.design,p.design);assert.notDeepEqual(before.positions,p.positions);
 await mouseClick('#undoCanvas');const back=await until(async()=>{const p2=await get();return p2.revision>p.revision?p2:null},'undo layout');
 assert.deepEqual(back.positions,before.positions);assert.deepEqual(back.design,before.design);
 assert.deepEqual(errors,[]);console.log('PASS real Chromium: settings → native fast engine picker → layout → changed positions → unchanged netlist → undo restored original');
}catch(err){console.error(err);if(ws?.readyState===1){console.error("Browser error during synthetic QA");}process.exitCode=1}
finally{ws?.close();browser.kill();server.kill();}
