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
const type='SYMBOL_DEST', source='SYMBOL_SOURCE';
const pin=(direction,bits)=>({direction,bits});
const cell=(type)=>({type,hide_name:0,attributes:{},parameters:{},connections:{A:[2],Y:[3]},port_directions:{A:'input',Y:'output'}});
const top={ports:{I:pin('input',[2]),O:pin('output',[3])},cells:{u_dest:cell(type)},netnames:{},attributes:{}};
const definition={ports:{A:pin('input',[2]),Y:pin('output',[3])},netnames:{},cells:{},attributes:{blackbox:'1',dcv_standard_cell:'1'}};
const anchors={A:{side:'left',offset:34,x:26,y:38},Y:{side:'right',offset:73,x:74,y:62}};
const starter={kind:'custom',placement:'exact',paths:[[[18,18],[30,25],[18,36],[18,18]]],anchors};
const imported={kind:'custom',placement:'exact',paths:[[[15,20],[49,45]],[[49,45],[75,60],[38,73]]],anchors};
await fs.writeFile(project,JSON.stringify({version:1,revision:0,top:'top',design:{modules:{top,[type]:definition,[source]:definition}},positions:{top:{u_dest:[320,100]}},symbols:{[type]:starter,[source]:imported}}));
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
 await until(()=>ev('document.querySelectorAll("#canvas [data-cell]").length===1'),'drawn');
 const get=async()=>await (await fetch(url+'/api/project')).json();
 const click=id=>ev("document.getElementById("+JSON.stringify(id)+").click()");
 const importedBefore=(await get()).symbols[source];
 const destinationBefore=(await get()).design.modules[type];
 const topBefore=(await get()).design.modules.top;
 function chooseSource(t){return ev("(()=>{const e=document.querySelector('#symbolSource'); e.value=[...e.options].find(x=>x.value.endsWith(':"+t+"')).value;e.dispatchEvent(new Event('change',{bubbles:true}));return !document.querySelector('#insertSymbolComponent').disabled;})()");}
 const shapes=()=>ev('document.querySelectorAll("#symbolPreview [data-shape-index]").length');
 async function openSymbol(){
  await ev("(()=>{const e=document.querySelector('#stdTypes');e.value='"+type+"';e.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await click('symbolLibrary');
  await until(()=>ev("document.querySelector('#symbolDialog').open"),'symbol open');
 }
 await openSymbol();
 assert.equal(await shapes(),1);
 assert.equal(await chooseSource('DCV_MUX'),true); await click('insertSymbolComponent');
 assert.equal(await shapes(),2); // MUX is one editable trapezoid.
 assert.equal(await chooseSource('DCV_DFFR'),true); await click('insertSymbolComponent');
 assert.equal(await shapes(),5); // DFF body, triangle, reset bubble.
 assert.equal(await chooseSource('DCV_XNOR'),true); await click('insertSymbolPieces');
 assert.equal(await shapes(),8); // main lens, parallel arc and inversion bubble.
 assert.equal(await chooseSource(source),true); await click('insertSymbolComponent');
 assert.equal(await shapes(),10);
 assert.deepEqual((await get()).symbols[type],starter,"draft does not autosave");
 assert.equal(await ev("document.querySelector('#symbolSplitComponent').disabled"),false);
 await click('symbolSplitComponent');
 assert.equal(await ev("document.querySelector('#symbolSplitComponent').disabled"),true);
 await click('symbolUndo');
 assert.equal(await shapes(),10);
 assert.match(await ev("document.querySelector('#symbolComposeNote').textContent"),/3 个组件/);
 await click('symbolRedo');
 assert.match(await ev("document.querySelector('#symbolComposeNote').textContent"),/2 个组件/);

 // Move the DFF component using real browser input on its visible body stroke.
 const location=await ev("(()=>{const e=document.querySelector('#symbolPreview [data-shape-index=\"3\"]');const point=e.getPointAtLength(e.getTotalLength()*0.45).matrixTransform(e.getScreenCTM());return {x:point.x,y:point.y,hit:document.elementFromPoint(point.x,point.y)?.getAttribute('data-shape-index')};})()");
 assert.equal(location.hit,"3");
 const attributes=()=>ev("Array.from(document.querySelectorAll('#symbolPreview [data-shape-index]'),e=>e.getAttribute('points'))");
 const before=await attributes();
 const dx=14,dy=10;
 const mouse=(type,p,down)=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:type==='mouseMoved'?'none':'left',buttons:down?1:0,clickCount:type==='mouseMoved'?0:1});
 await mouse('mouseMoved',location,false); await mouse('mousePressed',location,true);
 await mouse('mouseMoved',{x:location.x+dx,y:location.y+dy},true); await mouse('mouseReleased',{x:location.x+dx,y:location.y+dy},false);
 const after=await attributes();
 for(const i of [2,3,4])assert.notEqual(before[i],after[i],"each DFF component stroke moves together");
 assert.equal(before[1],after[1],"MUX component not moved");
 await click('saveSymbol');
 await until(()=>ev("!document.querySelector('#symbolDialog').open"),'saved');
 const saved=await get();
 assert.equal(saved.symbols[type].paths.length,10);
 assert.equal(saved.symbols[type].components.length,2);
 assert.deepEqual(saved.symbols[type].anchors,anchors);
 assert.deepEqual(saved.symbols[source],importedBefore);
 assert.deepEqual(saved.design.modules[type],destinationBefore);
 assert.deepEqual(saved.design.modules.top,topBefore);
 assert.equal(await ev('document.querySelectorAll("#canvas [data-cell=u_dest] [data-role=symbol-body]").length'),10);
 await call('Page.reload');
 await until(()=>ev('document.querySelectorAll("#canvas [data-cell]").length===1'),'reopened');
 await openSymbol(); assert.equal(await shapes(),10);
 assert.match(await ev("document.querySelector('#symbolComposeNote').textContent"),/2 个组件/);
 assert.deepEqual(errors,[]);
 console.log('PASS: MUX, DFF, XNOR and custom reuse, group move and split, undo/redo, save+reopen, no electrical or source mutations.');
}finally{
 if(call&&ws?.readyState===1){try{ws.send(JSON.stringify({id:999999,method:'Browser.close'}));}catch{}}
 await sleep(350);sv.kill();if(br.exitCode==null)br.kill();await sleep(500);
 try{await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch{console.warn('Temporary test files retained under OS temp');}
}
