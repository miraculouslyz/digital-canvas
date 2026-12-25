import assert from 'node:assert/strict';
import {mountEnvironmentDoctor} from '../ui/environment-doctor.js';
class Element {constructor(){this.textContent='';this.disabled=false;this.items=[];}
 append(...xs){this.items.push(...xs);}replaceChildren(...xs){this.items=xs;this.textContent='';}}
const ids=Object.fromEntries(['doctorCheck','doctorResult','doctorDownload'].map(k=>[k,new Element()]));
const doc={getElementById:id=>ids[id],createElement:()=>new Element()};
const data={version:'0.5.6-Beta-D',host:{system:'Linux',arch:'x86_64',python:'3.11',libc:'glibc 2.31'},tools:[{name:'Graphviz dot',label:'配置无效',purpose:'布局',guidance:'设置环境'}]};
let response,fail=false,saves=[];
mountEnvironmentDoctor(doc,()=>new Promise((resolve,reject)=>{response=()=>fail?reject(Error('down')):resolve(data);}),(...args)=>saves.push(args));
const wait=ids.doctorCheck.onclick();assert.equal(ids.doctorCheck.disabled,true);assert.equal(ids.doctorDownload.disabled,true);
response();await wait;assert.equal(ids.doctorResult.items[1].items[0].textContent,'Graphviz dot：配置无效');ids.doctorDownload.onclick();
assert.equal(saves[0][0],'digital-canvas-environment.json');assert.deepEqual(JSON.parse(saves[0][1]),data);
fail=true;const wait2=ids.doctorCheck.onclick();response();await wait2;assert.equal(ids.doctorDownload.disabled,true);
ids.doctorDownload.onclick();assert.equal(saves.length,1);assert.ok(ids.doctorResult.textContent.includes('无法读取'));assert.equal(ids.doctorCheck.disabled,false);
console.log('PASS: passive display, pending state, safe export, failed refresh cannot download stale report.');
