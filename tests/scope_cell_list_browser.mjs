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
const xy={};
for(let i=0;i<n;i++){top.cells['u'+i]=mkCell(i===0?'leaf':'DCV_NOT',2+i,3+i);xy['u'+i]=[260+260*(i%12),130+140*Math.floor(i/12)];}
await fs.writeFile(project,JSON.stringify({version:1,revision:0,top:'top',design:{modules:{top,leaf}},positions:{top:xy,leaf:{u2:[300,80]}}}));
const snapshot=path.join(temp,'fixture.zip');
const makeSnapshot=`import sys, json
from zipfile import ZipFile
import engine
from offline_kdb import FORMAT
data=json.load(open(sys.argv[1],encoding="utf-8"))
def entry(name, definition):
    return dict(scope="top."+name,name=name,definition=definition)
def scope(path,module,entries=(),report=None):
    return dict(scope=path,definition=module,entries=entries,view=engine.view(data,module),report=report or dict(read_only=True))
scopes={"top":"scopes/0000.json","top.u0":"scopes/0001.json","top.u1":"scopes/0002.json"}
with ZipFile(sys.argv[2],"w") as z:
    z.writestr("manifest.json",json.dumps(dict(format=FORMAT,root="top",scopes=scopes,omitted={},summaries={"top.u1":"summary"})))
    z.writestr(scopes["top"],json.dumps(scope("top","top",[entry("u0","leaf"),entry("u1","summary")])))
    z.writestr(scopes["top.u0"],json.dumps(scope("top.u0","leaf")))
    out=scope("top.u1","leaf", report=dict(read_only=True,hierarchy_only=True,counts={}))
    out["view"].update(cells=[],edges=[],wire_signals=[])
    z.writestr(scopes["top.u1"],json.dumps(out))
`;
const builder=spawn(py,['-B','-c',makeSnapshot,project,snapshot],{cwd:root,stdio:'inherit',windowsHide:true});
assert.equal(await new Promise((resolve,reject)=>{builder.on('exit',resolve);builder.on('error',reject)}),0);
const sv=spawn(py,['-B','server.py','--port',String(web),'--project',project,'--offline-kdb',snapshot],{cwd:root,stdio:'ignore',windowsHide:true});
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
 const rows=()=>ev("[...document.querySelectorAll('[data-scope-cell]')].map(e=>e.dataset.scopeCell)");
 const ready=async names=>until(async()=>JSON.stringify(await rows())===JSON.stringify(names),'scope rows '+names);
 const locate=async(name,overview=false)=>{
   const sel='[data-scope-cell="'+name+'"]';
   const screen=await ev("(()=>{const b=document.querySelector("+JSON.stringify(sel)+");b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
   assert.equal(await ev("document.elementFromPoint("+screen.x+","+screen.y+").closest('[data-scope-cell]')?.dataset.scopeCell"),name);
   const before=await ev("document.querySelector('#canvas').viewBox.baseVal.width");
   for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,...screen,button:'left',clickCount:1});
   const result=await ev(`(()=>{
      const canvas=document.querySelector('#canvas'), target=document.querySelector(${JSON.stringify(overview?'[data-large-cell="'+name+'"]':'[data-cell="'+name+'"] [data-hit]')});
      const r=canvas.getBoundingClientRect(), p=target.getBoundingClientRect();
      const body=${overview}?target:target.parentElement.querySelector('[data-role=symbol-body], [data-role=module-outline]');
      return {selection:document.querySelector('#selection').dataset.current,dx:Math.abs(r.x+r.width/2-p.x-p.width/2),dy:Math.abs(r.y+r.height/2-p.y-p.height/2),zoom:canvas.viewBox.baseVal.width,
        selectedStroke:body?.getAttribute('stroke'),pressed:document.querySelector(${JSON.stringify(sel)}).getAttribute('aria-pressed')};
    })()`);
   assert.equal(result.selection,name);
   assert.equal(result.pressed,'true');
   assert.ok(result.dx<1 && result.dy<1,JSON.stringify(result));
   assert.ok(Math.abs(result.zoom-before)<0.001,JSON.stringify(result));
   assert.ok(result.selectedStroke,JSON.stringify(result));
 };
 const projectBefore=await (await fetch(url+'/api/project')).text();
 await ready(Object.keys(top.cells).sort());
 await ev("window.__first=document.querySelector('#canvas [data-route]');window.__stable=document.querySelector('[data-cell=\"u2\"]');window.__beforeStroke=document.querySelector('[data-cell=\"u2\"] [data-role=\"symbol-body\"]').getAttribute('stroke')");
 await locate('u2');
 assert.ok(await ev("__first.isConnected&&__stable.isConnected&&__beforeStroke!==__stable.querySelector('[data-role=\"symbol-body\"]').getAttribute('stroke')"));
 await ev("document.querySelector('#scopeCellQuery').value='leaf';document.querySelector('#scopeCellQuery').dispatchEvent(new Event('input'))");
 await ready(['u0']);await locate('u0');
 await ev("[...document.querySelectorAll('#selection button')].find(b=>b.textContent==='进入子模块').click()");
 await ready(['u2']);assert.equal(await ev("document.querySelector('#scopeCellQuery').value"),'');
 await locate('u2');
 await ev("document.querySelector('#canvas').focus()");
 await call('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'e',code:'KeyE',windowsVirtualKeyCode:69,modifiers:2});
 await ready(Object.keys(top.cells).sort());
 assert.equal(await (await fetch(url+'/api/project')).text(),projectBefore);
 await call('Page.navigate',{url:url+'/workspace/verdi'});
 await until(()=>ev("document.querySelector('#submitLiveKdb')?.textContent.includes('快照')&&!document.querySelector('#submitLiveKdb').disabled"),'offline picker ready');
 await ev("document.querySelector('#submitLiveKdb').click()");
 await ready(Object.keys(top.cells).sort());await locate('u0');
 await ev("document.querySelector('[data-live-scope=\"top.u0\"] > .hierarchy-row > .hierarchy-label').click()");
 await ready(['u2']);await locate('u2');
 await ev("document.querySelector('[data-live-scope=\"top.u1\"] > .hierarchy-row > .hierarchy-label').click()");
 await ready([]);
 assert.match(await ev("document.querySelector('#scopeCellNote').textContent"),/未绘制单元/);
 assert.equal(await (await fetch(url+'/api/project')).text(),projectBefore);
 assert.deepEqual(errors,[]);
 console.log('PASS scope list, filter, repeated names, selection, camera centering/zoom, stable scene, offline snapshots and hierarchy summary, no project mutations');
}finally{
 if(call&&ws?.readyState===1){try{ws.send(JSON.stringify({id:999999,method:'Browser.close'}));}catch{}}
 await sleep(350);sv.kill();if(br.exitCode==null)br.kill();await sleep(500);
 try{await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch{console.warn('Temporary test files retained under OS temp');}
}
