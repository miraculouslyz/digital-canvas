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
const n=6;
const mkCell=(type,A,Y)=>({type,hide_name:0,attributes:{},parameters:{},connections:{A:[A],Y:[Y]},port_directions:{A:'input',Y:'output'}});
const mkPort=(bit,direction)=>({bits:[bit],direction});
const leaf={ports:{A:mkPort(2,'input'),Y:mkPort(3,'output')},cells:{u2:mkCell('DCV_NOT',2,3)},netnames:{},attributes:{}};
const top={ports:{A:mkPort(2,'input'),Y:mkPort(n+2,'output')},cells:{},netnames:{},attributes:{}};
top.netnames.shared={bits:[4],hide_name:0,attributes:{}};
const xy={};
for(let i=0;i<n;i++){top.cells['u'+i]=mkCell(i===0?'leaf':'DCV_NOT',2+i,3+i);xy['u'+i]=[260+260*(i%12),130+140*Math.floor(i/12)];}
await fs.writeFile(project,JSON.stringify({version:1,revision:0,top:'top',design:{modules:{top,leaf}},positions:{top:xy,leaf:{u2:[300,80]}}}));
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
 const projectNow=async()=>await(await fetch(url+'/api/project')).json();
 const verilog=async()=>JSON.stringify(await(await fetch(url+'/api/verilog')).json());
 const geometry=async()=>ev(`[...document.querySelectorAll('#canvas [data-route]')].map(p=>[p.dataset.route,p.getAttribute('d')])`);
 await until(()=>ev('document.querySelectorAll("#canvas [data-cell]").length===6'),'editor');
 await call('Runtime.evaluate',{expression:"localStorage.setItem('dc-animations','off')"});
 const baseline=await projectNow(), beforeVerilog=await verilog(), beforeGeometry=await geometry();
 const clickButton=id=>ev(`document.querySelector('#${id}').click()`);
 const select=async(x,y,n=1)=>{
    for(let i=1;i<=n;i++)for(const type of ['mousePressed','mouseReleased'])
      await call('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:i});
 };
 const blank=async()=>ev(`(()=>{const r=document.querySelector('#canvas').getBoundingClientRect();
    for(let x=r.x+r.width*.25;x<r.x+r.width*.7;x+=13)for(let y=r.y+r.height*.35;y<r.y+r.height*.65;y+=13){
      if(document.elementFromPoint(x,y)?.hasAttribute('data-blank'))return [x,y];
    }throw Error('no blank hit')})()`);
 const wire=async()=>ev(`(()=>{for(const path of document.querySelectorAll('#canvas [data-route]')){
    const key=path.dataset.route;
    if(!key.includes('"u2","A"'))continue;
    for(const f of [.5,.4,.6,.7,.3,.2,.8]){
      const p=path.getPointAtLength(path.getTotalLength()*f).matrixTransform(path.getScreenCTM());
      const e=document.elementFromPoint(p.x,p.y);
      if(e?.dataset.route===key||e?.dataset.routeHit===key||e?.dataset.wireTap===key)return [p.x,p.y];
    }}throw Error('no wire hit')})()`);
 const tag=id=>ev(`(()=>{const g=document.querySelector('[data-module-port="@marker_${id}"]');if(!g)return null;
   const pin=g.querySelector('[data-role=terminal-mark]'), o=g.querySelector('[data-role=tag-outline]'),t=o.getBoundingClientRect();
   return {dir:g.dataset.tagOrientation, unbound:g.dataset.tagUnbound==='yes',
     x:+pin.getAttribute('cx'),y:+pin.getAttribute('cy'),
     bx:+o.getAttribute('x')+ +o.getAttribute('width')/2,by:+o.getAttribute('y')+ +o.getAttribute('height')/2,
     label:g.querySelector('[data-role=tag-label]').textContent,click:[t.x+t.width/2,t.y+t.height/2]};
 })()`);
 await clickButton('placeTag');await select(...await blank());
 assert.equal((await projectNow()).revision,baseline.revision,'single click is preview only');
 await call('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await clickButton('placeTag');await select(...await blank(),2);
 const pending=await until(async()=>{const t=await tag(1);return t?.unbound&&t},'durable pending tag');
 assert.match(pending.label,/未绑定/);
 const written=await projectNow(), saved=written.net_markers.top['@marker_1'];
 assert.equal(saved.width,0);assert.equal(saved.label,'');assert.deepEqual(saved.ends,[]);
 assert.deepEqual(written.design,baseline.design);assert.equal(await verilog(),beforeVerilog);
 assert.deepEqual(await geometry(),beforeGeometry);
 for(const dir of ['down','left','up','right','down']){
   assert.equal(await ev('!!document.querySelector("#tagOrientation")'),false);
   await clickButton('rotateTag');
   const got=await until(async()=>{const t=await tag(1);return t?.dir===dir&&t},'rotate to '+dir);
   assert.equal(got.x,pending.x);assert.equal(got.y,pending.y);
   assert.ok(({right:got.bx>got.x,left:got.bx<got.x,down:got.by>got.y,up:got.by<got.y})[dir]);
 }
 await call('Page.reload');const reloaded=await until(async()=>{const t=await tag(1);return t?.dir==='down'&&t},'reload pending + orientation');
 await select(...reloaded.click);
 assert.equal(await ev('!!document.querySelector("#bindTagWire")'),true);
 await clickButton('bindTagWire');await select(...await wire());
 const bound=await until(async()=>{const t=await tag(1);return t&&!t.unbound&&t},'deferred wire bind');
 assert.equal(bound.dir,'down');assert.equal(bound.label,'shared');assert.equal(bound.x,pending.x);assert.equal(bound.y,pending.y);
 assert.deepEqual((await projectNow()).design,baseline.design);
 assert.deepEqual(await geometry(),beforeGeometry);
 // Undo must restore the same unbound marker, not delete or move it.
 await ev("document.querySelector('#canvas').focus()");
 await call('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'z',code:'KeyZ',windowsVirtualKeyCode:90,modifiers:2});
 await until(async()=>(await tag(1))?.unbound,'undo bind');assert.equal((await tag(1)).x,pending.x);
 await clickButton('placeTag');await select(...await blank());await select(...await wire());
 await until(async()=>{const t=await tag(2);return t?.label==='shared'},'legacy two-click bind');
 assert.deepEqual(await geometry(),beforeGeometry);assert.deepEqual((await projectNow()).design,baseline.design);
 assert.deepEqual(errors,[]);
 console.log('PASS real editor: double click saves unbound; one click is preview; rotation button and fixed anchor; reload; deferred wire bind and Ctrl+Z; legacy wire bind; project connectivity, routes and pending Verilog export unchanged');
}finally{
 if(call&&ws?.readyState===1){try{ws.send(JSON.stringify({id:999999,method:'Browser.close'}));}catch{}}
 await sleep(350);sv.kill();if(br.exitCode==null)br.kill();await sleep(500);
 try{await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch{console.warn('Temporary test files retained under OS temp');}
}
