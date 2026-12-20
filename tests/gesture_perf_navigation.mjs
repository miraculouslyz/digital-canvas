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
const n=Number(process.env.DC_TEST_CELLS??192);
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
 await call('Page.addScriptToEvaluateOnNewDocument',{source: "try{localStorage.setItem('dc-theme','light');localStorage.setItem('dc-smart-guide','off');localStorage.setItem('dc-snap-grid','off');}catch{}"});
 await call('Page.navigate',{url});
 await until(()=>ev('document.querySelectorAll("#canvas [data-cell]").length==='+n),'cells rendered');
 await ev("window.__first=document.querySelector('#canvas [data-route]');window.__other=document.querySelector('[data-cell=\"u2\"]');window.__sketches=0;window.__length=0;window.__o=new MutationObserver(rs=>{for(const r of rs){if(r.target.id==='canvas'&&r.removedNodes.length>30)window.__sketches++;}});__o.observe(document.querySelector('#canvas'),{childList:true});new PerformanceObserver(l=>{for(const e of l.getEntries())if(e.name==='pointerdown')window.__length=Math.max(window.__length,e.duration);}).observe({type:'event',durationThreshold:16});");
 async function cell(sel){return ev("(()=>{const el=document.querySelector("+JSON.stringify(sel)+");const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");}
 async function mouse(type,p,pressed=false){await call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...(type==='mouseMoved'?{buttons:pressed?1:0}:{button:'left',buttons:type==='mousePressed'?1:0,clickCount:1})});}
 async function key(key,modifiers=0){const cc=key==='Escape'?27:key.toUpperCase().charCodeAt(0);await call('Input.dispatchKeyEvent',{type:'rawKeyDown',key,code:key==='Escape'?'Escape':'Key'+key.toUpperCase(),windowsVirtualKeyCode:cc,modifiers});await call('Input.dispatchKeyEvent',{type:'keyUp',key,windowsVirtualKeyCode:cc,modifiers});}
 const proj=async()=>(await(await fetch(url+'/api/project')).json());
 const pt=await cell('[data-cell="u0"] [data-hit]');const start=performance.now();
 await mouse('mousePressed',pt);
 assert.equal(await ev("document.querySelector('#selection').dataset.current"),'u0');
 const selectMs=performance.now()-start;
 const near={x:pt.x+10,y:pt.y+8};await mouse('mouseMoved',near,true);
 await until(()=>ev("!!document.querySelector('[data-drag-tails]')"),'drag preview');
 const preview=await ev("({sketches:__sketches, stable:__first===document.querySelector('#canvas [data-route]')&&__other===document.querySelector('[data-cell=\"u2\"]'), body:document.querySelector('[data-cell=\"u0\"]').getAttribute('transform'), pin:document.querySelector('[data-pin=\"u0.A\"]').getAttribute('transform'), tails:document.querySelector('[data-drag-tails]').getAttribute('d')})");
 assert.equal(preview.sketches,0);assert.ok(preview.stable);assert.match(preview.body,/translate/);assert.match(preview.pin,/translate/);assert.ok(preview.tails.length);
 assert.equal((await proj()).revision,0);
 await mouse('mouseReleased',near);
 await until(async()=>(await proj()).revision===1,'single commit');await until(()=>ev("!document.querySelector('[data-drag-tails]')"),'fresh graph');
 const moved=(await proj()).positions.top.u0;assert.notDeepEqual(moved,xy.u0);
 const stableRoutes=()=>ev("Array.from(document.querySelectorAll('#canvas [data-route]')).map(p=>[p.dataset.route,p.getAttribute('d')])");
 const routesAtDrop=await stableRoutes();
 await ev("document.querySelector('#theme').click();document.querySelector('#theme').click()");
 assert.deepEqual(await stableRoutes(),routesAtDrop,'authoritative full redraw at same geometry must give identical routes');
 const saved=await proj();assert.deepEqual(saved.design.modules.top.cells,top.cells);
 const ver=await(await fetch(url+'/api/verilog')).json();assert.ok(ver.verilog.includes('module top'),'Verilog export remains usable');

 await key('z',2);await until(async()=>JSON.stringify((await proj()).positions.top.u0)===JSON.stringify(xy.u0),'undo exact position');await until(()=>ev("document.querySelector('#status').textContent.includes('\u5df2\u64a4\u9500')"),'undo painted');

 // Moving a port must translate its marker and use a distinct move_port op.
 const pp=await cell('[data-module-port="A"] [data-role="terminal-mark"]');
 const r0=(await proj()).revision;
 await mouse('mousePressed',pp);await mouse('mouseMoved',{x:pp.x+18,y:pp.y+10},true);
 await until(()=>ev("document.querySelector('[data-module-port=\"A\"]').hasAttribute('transform')"),'port translation');
 assert.equal((await proj()).revision,r0);
 await mouse('mouseReleased',{x:pp.x+18,y:pp.y+10});
 await until(async()=>!!(await proj()).port_positions?.top?.A,'port position saved');
 await until(()=>ev("!document.querySelector('[data-drag-tails]')"),'port painted');
 await key('z',2);await until(async()=>(await proj()).revision===r0+2,'port undo');
 await until(()=>ev("document.querySelector('#status').textContent.includes('\u5df2\u64a4\u9500')"),'port undo painted');
 const pt2=await cell('[data-cell="u0"] [data-hit]');await mouse('mousePressed',pt2);await mouse('mouseMoved',{x:pt2.x+17,y:pt2.y+9},true);await until(()=>ev("!!document.querySelector('[data-drag-tails]')"),'cancel preview');
 const rev=(await proj()).revision;await key('Escape');await mouse('mouseReleased',pt2);assert.equal((await proj()).revision,rev);
 await until(()=>ev("!document.querySelector('[data-drag-tails]')"),'cancel cleanup');
 const pt3=await cell('[data-cell="u0"] [data-hit]');await mouse('mousePressed',pt3);await mouse('mouseReleased',pt3);
 await key('e');await until(()=>ev("document.querySelector('#title').textContent==='leaf'&&!!document.querySelector('[data-cell=\"inv\"]')"),'enter module via E');
 async function checkReturn(theme){
  await ev("window.__frames=[];window.__run=true;window.__frame=()=>{const c=document.querySelector('#canvas'),v=document.querySelector('#viewport');__frames.push([getComputedStyle(c).backgroundColor,getComputedStyle(v).backgroundColor,getComputedStyle(c).opacity,document.documentElement.dataset.theme]);if(__run)requestAnimationFrame(__frame)};requestAnimationFrame(__frame);document.querySelector('#canvas').focus()");
  await key('e',2);await until(()=>ev("document.querySelector('#title').textContent==='top'&&!!document.querySelector('[data-cell=\"u0\"]')"),'return via Ctrl+E');
  await sleep(140);const rows=await ev('window.__run=false;__frames');const color=theme==='light'?'rgb(255, 255, 255)':'rgb(16, 18, 25)';
  assert.ok(rows.length>1);assert.ok(rows.every(([a,b,o,t])=>a===color&&b===color&&o==='1'&&t===theme),JSON.stringify(rows));
  return rows.length;
 }
 const lightFrames=await checkReturn('light');
 await ev("document.querySelector('#theme').click()");
 const last=await cell('[data-cell="u0"] [data-hit]');await mouse('mousePressed',last);await mouse('mouseReleased',last);await key('e');await until(()=>ev("!!document.querySelector('[data-cell=\"inv\"]')"),'enter dark');
 const darkFrames=await checkReturn('dark');
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({cells:n,selectionToInspectorMs:Math.round(selectMs),reroutesDuringSelectAndDrag:preview.sketches,untouchedRouteStable:preview.stable,singleCommit:true,undo:true,escapeCancel:true,lightFrames,darkFrames,verified:'computed surface color; not Kylin pixel capture'}));
}finally{
 if(call&&ws?.readyState===1){try{ws.send(JSON.stringify({id:999999,method:'Browser.close'}));}catch{}}
 await sleep(350);sv.kill();if(br.exitCode==null)br.kill();await sleep(500);
 try{await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch{console.warn('Temporary test files retained under OS temp');}
}
