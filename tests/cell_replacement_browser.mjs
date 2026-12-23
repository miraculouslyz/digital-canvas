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
const data=JSON.parse(await fs.readFile(path.join(root,'examples','manager_demo.canvas.json'),'utf8'));
const scope=data.design.modules[data.top];
const cell=(type,connections)=>({type,connections,port_directions:{},parameters:{},attributes:{},hide_name:0});
scope.cells.u_buf1=cell('DCV_BUF',{A:[6],Y:[99]});
scope.cells.u_reg1=cell('DCV_DFF',{D:[99],CLK:[6],Q:[100]});
data.positions[data.top].u_buf1=[300,300];data.positions[data.top].u_reg1=[525,300];
await fs.writeFile(project,JSON.stringify(data));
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
const find=s=>ev("document.querySelector("+JSON.stringify(s)+")?.click()");
const ready=s=>until(()=>ev("Boolean(document.querySelector("+JSON.stringify(s)+"))"),s);

await ready('[data-cell="u_buf1"]');
const graph=async()=>await (await fetch(url+'/api/project')).json();
const post=async(path,body)=>{const r=await fetch(url+'/api/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const v=await r.json();return [r.status,v];};
let original=await graph(), mod=original.top;
const [importCode,importResult]=await post('source-models',{revision:original.revision,group:'Synthetic process',
 files:[{file:'synthetic_cells.v',text:'module FAB_BUF_X1(input I,output Z); assign Z=I; endmodule\nmodule FAB_DFF_X1(input DI,CP, output reg QO); always @(posedge CP) QO<=DI; endmodule\n'}]});
assert.equal(importCode,200,JSON.stringify(importResult));original=await graph();
let current=await graph();
const [code]=await post('ops',{module:mod,revision:current.revision,ops:[{op:'replace_generic_cell',cell:'u_buf1',target:'FAB_BUF_X1',confirmed:true,mapping:{A:'Z',Y:'I'}}]});
assert.equal(code,400);assert.deepEqual(await graph(),current);
await call('Page.navigate',{url});
await ready('[data-cell="u_buf1"]');
const click=async sel=>{
 const p=await ev('(()=>{const r=document.querySelector('+JSON.stringify(sel)+').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
 for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,...p,button:'left',clickCount:1});
};
const change=(sel,val)=>ev('(()=>{let n=document.querySelector('+JSON.stringify(sel)+');n.value='+JSON.stringify(val)+';n.dispatchEvent(new Event("change",{bubbles:true}));})()');
for(const [instance,target,map] of [['u_buf1','FAB_BUF_X1',{A:'I',Y:'Z'}],['u_reg1','FAB_DFF_X1',{D:'DI',CLK:'CP',Q:'QO'}]]){
 await click('[data-scope-cell="'+instance+'"]');
 await ready('#replaceSelectedCell');await click('#replaceSelectedCell');
 await ready('#replace-cell-dialog[open]');
 assert.equal(await ev("document.querySelector('#replace-cell-dialog button[type=submit]').disabled"),true);
 if(instance==='u_buf1') {
   const groups=await ev("Array.from(document.querySelectorAll('#replace-cell-dialog optgroup'),g=>[g.label,...Array.from(g.children,o=>o.value)])");
   assert.deepEqual(groups[0],['2 个引脚','DCV_NOT','FAB_BUF_X1']);
   assert.equal(await ev("document.querySelector('#replace-cell-confirm-equivalence').closest('label').hidden"),true);
 }
 await change('#replace-cell-dialog select[aria-label="目标库单元"]',target);
 for(const [a,b] of Object.entries(map))await change('#replace-cell-dialog select[aria-label="'+a+' 的目标引脚"]',b);
 await click('#replace-cell-confirm-equivalence');
 await click('#replace-cell-dialog button[type=submit]');
 await until(()=>ev("!document.querySelector('#replace-cell-dialog[open]')"),'replacement committed');
 const updated=(await graph()).design.modules[mod].cells[instance],old=original.design.modules[mod].cells[instance];
 assert.equal(updated.type,target);assert.deepEqual(updated.connections,Object.fromEntries(Object.entries(old.connections).map(([a,v])=>[map[a],v])));
}
const undoId=await ev("[...document.querySelectorAll('button[id]')].find(x=>x.id==='undoCanvas')?.id");
assert.ok(undoId);await click('#'+undoId);
await until(async()=>(await graph()).design.modules[mod].cells.u_reg1.type==='DCV_DFF','undo restored DFF');
assert.deepEqual(errors,[]);console.log('PASS: Edge inspector replacement of two real imported synthetic models, explicit mapping, Undo');

}finally{
 if(call&&ws?.readyState===1){try{ws.send(JSON.stringify({id:999999,method:'Browser.close'}));}catch{}}
 await sleep(350);sv.kill();if(br.exitCode==null)br.kill();await sleep(500);
 try{await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch{console.warn('Temporary test files retained under OS temp');}
}
