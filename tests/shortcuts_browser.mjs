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
const n=18;
const mkCell=(type,A,Y)=>({type,hide_name:0,attributes:{},parameters:{},connections:{A:[A],Y:[Y]},port_directions:{A:'input',Y:'output'}});
const mkPort=(bit,direction)=>({bits:[bit],direction});
const leaf={ports:{A:mkPort(2,'input'),Y:mkPort(3,'output')},cells:{inv:mkCell('DCV_NOT',2,3)},netnames:{},attributes:{}};
const top={ports:{A:mkPort(2,'input'),Y:mkPort(n+2,'output')},cells:{},netnames:{},attributes:{}};
const xy={};
for(let i=0;i<n;i++){top.cells['u'+i]=mkCell(i===0?'leaf':'DCV_NOT',2+i,3+i);xy['u'+i]=[260+260*(i%12),130+140*Math.floor(i/12)];}
await fs.writeFile(project,JSON.stringify({version:1,revision:0,top:'top',design:{modules:{top,leaf}},positions:{top:xy,leaf:{inv:[300,80]}}}));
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

 await call('Page.addScriptToEvaluateOnNewDocument',{source:"try{localStorage.setItem('dc-motion','off')}catch{}"});
 await call('Page.navigate',{url});
 await until(()=>ev('document.querySelectorAll("#canvas [data-cell]").length===18'),'top drawn');
 const el=id=>"document.getElementById("+JSON.stringify(id)+")";
 const click=id=>ev(el(id)+".click()");
 const dialog=()=>ev(el("shortcutDialog")+".open");
 const row=id=>JSON.stringify('[data-shortcut-action="'+id+'"]');
 const control=(id,kind)=>"document.querySelector("+row(id)+").querySelector('[data-shortcut-"+kind+"]')";
 const effective=id=>ev(control(id,"effective")+".textContent");
 const record=id=>ev(control(id,"record")+".click()");
 const clear=id=>ev(control(id,"clear")+".click()");
 const focusCanvas=()=>ev(el("canvas")+".focus()");
 async function key(k,{ctrl=false,text}={}){
   const codes={Escape:27,Delete:46,ArrowRight:39};
   const vk=codes[k]||k.toUpperCase().charCodeAt(0);
   const code=k.length===1?"Key"+k.toUpperCase():k;
   await call('Input.dispatchKeyEvent',{type:'keyDown',key:k,code,windowsVirtualKeyCode:vk,modifiers:ctrl?2:0,...(text!==undefined?{text}: {})});
   await call('Input.dispatchKeyEvent',{type:'keyUp',key:k,code,windowsVirtualKeyCode:vk,modifiers:ctrl?2:0});
 }
 await click('settings');assert.equal(await ev(el("settingsDialog")+".open"),true);
 await click('editShortcuts');assert.equal(await dialog(),true);
 assert.equal(await effective("wire"),"W");
 await record("wire");await key("g");assert.equal(await effective("wire"),"G");
 await record("wire");await key("e");assert.match(await ev(el("shortcutNotice")+".textContent"),/已分配/);
 await key("Escape");assert.equal(await effective("wire"),"G");assert.equal(await dialog(),true);
 await record("enter");await key("j");assert.equal(await effective("enter"),"J");
 await clear("ellipse");assert.equal(await effective("ellipse"),"未设置");
 await click("closeShortcuts");await click("pointer");await focusCanvas();
 const wire=()=>ev(el("wire")+".classList.contains('active')");
 await key("w");assert.equal(await wire(),false);
 await key("g");assert.equal(await wire(),true);await click("pointer");
 await ev("const i=document.createElement('input');i.id='shortcutTypingTest';document.body.append(i);i.focus()");
 await key("g",{text:"g"});assert.equal(await ev(el("shortcutTypingTest")+".value"),"g");assert.equal(await wire(),false);
 // Click a rendered child using native pointer input, then test navigation key ownership.
 async function enterWith(k){
   const pt=await ev("(()=>{const r=document.querySelector('[data-cell=u0]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
   for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,...pt,button:'left',clickCount:1});
   await key("e");assert.ok(await ev("Boolean(document.querySelector('[data-cell=u0]'))"));
   await key(k);await until(()=>ev("Boolean(document.querySelector('[data-cell=inv]'))"),"opened leaf with remapped key");
 }
 await enterWith("j");
 await focusCanvas();await key("e",{ctrl:true});
 await until(()=>ev("Boolean(document.querySelector('[data-cell=u0]'))"),"parent unchanged");
 await call('Page.reload',{ignoreCache:true});
 await until(()=>ev('document.querySelectorAll("#canvas [data-cell]").length===18'),'reloaded');
 await click('canvasKeys');assert.equal(await effective("wire"),"G");assert.equal(await effective("enter"),"J");
 assert.equal(await effective("ellipse"),"未设置");
 await click('resetShortcuts');assert.equal(await effective("wire"),"W");assert.equal(await effective("enter"),"E");assert.equal(await effective("ellipse"),"O");
 await click('closeShortcuts');await focusCanvas();await key("w");assert.equal(await wire(),true);
 await click('pointer');await focusCanvas();await key("s",{ctrl:true});
 assert.equal(await ev(el("projectSaveDialog")+".open"),true);assert.equal(await ev(el("includeProjectSource")+".checked"),false);
 await click('cancelProjectSave');
 await call('Page.reload',{ignoreCache:true});
 await until(()=>ev('document.querySelectorAll("#canvas [data-cell]").length===18'),'reloaded defaults');
 await click('canvasKeys');assert.equal(await effective("wire"),"W");assert.equal(await effective("enter"),"E");
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({settingsEntry:true,copyPasteTypingGuard:true,editingRemap:'W to G',hierarchyRemap:'E to J',duplicateRejected:true,escapeCancel:true,clearSaved:true,persistentAfterReload:true,resetPersisted:true,defaultParent:true,jsonOptionsRetained:true}));
}finally{
 if(call&&ws?.readyState===1){try{ws.send(JSON.stringify({id:999999,method:'Browser.close'}));}catch{}}
 await sleep(350);sv.kill();if(br.exitCode==null)br.kill();await sleep(500);
 try{await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch{console.warn('Temporary test files retained under OS temp');}
}
