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
const sv=spawn(py,['-B','tests/kdb_display_fixture.py',String(web),project],{cwd:root,stdio:'ignore',windowsHide:true});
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


 await call('Page.navigate',{url:url+'/?verdi-live=1'});
 const f='document.querySelector("#verdiWorkspace iframe")';
 const doc=f+'.contentDocument';
 const inside=(fn)=>ev('((d)=>{'+fn+'})('+doc+')');
 await until(()=>inside('return d.querySelector("#submitLiveKdb")?.disabled===false'),"picker");
 const open=async(name)=>{
  await inside('d.getElementById("liveKdbDir").value='+JSON.stringify(name)+';d.getElementById("liveKdbRoot").value="root";d.getElementById("submitLiveKdb").click()');
  await until(()=>inside('return d.querySelectorAll("[data-route]").length>0&&!d.querySelector("dialog[open]")'),"KDB");
 };
 await open('now');
 assert.equal(await inside('return [...d.querySelectorAll("[data-native-kind]")].find(x=>x.dataset.nativeKind==="Logical AND")?.dataset.symbol'),"AND");
 const realKey=async k=>{for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:k,code:/^[0-9]$/.test(k)?'Digit'+k:'Key'+k.toUpperCase(),windowsVirtualKeyCode:k.toUpperCase().charCodeAt(0)});};
 async function pick(portName){
  const point=await inside('const f=d.defaultView.frameElement.getBoundingClientRect();'+
  'for(const path of d.querySelectorAll("[data-route-hit],[data-route]")){const key=path.dataset.routeHit||path.dataset.route;const [a,b]=JSON.parse(key);if(!(a[0]==="p"&&a[1]==='+JSON.stringify(portName)+'))continue; const len=path.getTotalLength();for(const t of [.5,.4,.3,.75,.2,.9,.15]){const p=path.getPointAtLength(len*t).matrixTransform(path.getScreenCTM()),hit=d.elementFromPoint(p.x,p.y);if((hit?.dataset.route||hit?.dataset.routeHit)===key)return {x:f.x+p.x,y:f.y+p.y};}}return null;');assert.ok(point,'wire inside canvas '+portName);
  for(const type of ['mouseMoved','mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,...point,button:type==='mouseMoved'?'none':'left',buttons:type==='mousePressed'?1:0,clickCount:1});
 }
 const strokes=()=>inside('return [...d.querySelectorAll("[data-route]")].map(n=>[JSON.parse(n.dataset.route)[0][1],n.getAttribute("stroke")]);');
 const pinInks=()=>inside('return [...d.querySelectorAll("[data-pin-marks]")].map(n=>[n.closest("[data-pin]").dataset.pin,n.dataset.pinMarks]);');
 for(const name of ['now','legacy']){
   if(name==='legacy'){await inside('d.getElementById("changeLiveKdb").click()');await until(()=>inside('return d.querySelector("#submitLiveKdb")?.disabled===false'),"picker again");await open('legacy');}
   const hover=await inside('const el=[...d.querySelectorAll("[data-endpoint-key]")].find(e=>JSON.parse(e.dataset.endpointKey)[0]==="p"&&JSON.parse(e.dataset.endpointKey)[1]==="clk");if(!el)return null; const r=el.getBoundingClientRect(),f=d.defaultView.frameElement.getBoundingClientRect();return {x:f.x+r.x+r.width/2,y:f.y+r.y+r.height/2};');
   assert.ok(hover,'clock port hit area');
   await call('Input.dispatchMouseEvent',{type:'mouseMoved', ...hover,button:'none',buttons:0});
   const hint=await until(()=>inside('const e=d.getElementById("wireTooltip");return e&&!e.hidden&&e.textContent'),'clock port hover');
   assert.match(hint,/模块端口：clk\n所属网络：clk/);
   await inside('d.getElementById("netQuery").focus()');
   await pick('clk');await realKey('9');
   let lines=(await strokes()).filter(x=>x[0]==='clk');assert.ok(lines.length>=2);assert.ok(lines.every(x=>x[1]==='#e9434e'),JSON.stringify(lines));
   let pins=(await pinInks());assert.ok(pins.some(x=>x[0]==='p:clk'&&x[1]==='#e9434e'));
   assert.ok(pins.filter(x=>x[1]==='#e9434e').length>=3);
   await pick('rstn');await realKey('9');
   assert.ok((await strokes()).some(x=>x[0]==='rstn'&&x[1]==='#31a879'));
   await realKey('0');assert.ok((await strokes()).every(x=>x[0]!=='rstn'||x[1]!=='#31a879'));
   assert.ok((await pinInks()).some(x=>x[1]==='#e9434e'));
 }
 assert.deepEqual(errors,[]); console.log('PASS KDB iframe: native typed SigOp; real pointer + physical 9/0 from filter focus; independent nets, complete fanout and pins; legacy payload without wire_signals');
}finally{
 if(call&&ws?.readyState===1){try{ws.send(JSON.stringify({id:999999,method:'Browser.close'}));}catch{}}
 await sleep(350);sv.kill();if(br.exitCode==null)br.kill();await sleep(500);
 try{await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch{console.warn('Temporary test files retained under OS temp');}
}
