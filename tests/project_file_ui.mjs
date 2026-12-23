import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
import {readNativeProject,bindProjectFile,saveBoundProject,saveAsProject} from "../ui/project-file.js";
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const initial={version:1,top:"A",design:{modules:{}},source_views:{A:{text:"module A;endmodule"}}};
const handle={
 name:"original.canvas.json", contents:JSON.stringify(initial), permission:"prompt", created:0,
 async getFile(){const f=new Blob([this.contents]);Object.defineProperty(f,"name",{value:this.name});return f;},
 async queryPermission(){return this.permission;},async requestPermission(){this.permission="granted";return this.permission;},
 async createWritable(){this.created++;let staged="";return {write:async blob=>{staged=await blob.text();},close:async()=>{this.contents=staged;},abort:async()=>{}}}
};
const opened=await readNativeProject({showOpenFilePicker:async()=>[handle]});
let binding=bindProjectFile(opened,"id-1",12);
assert.equal(binding.includeSource,true);
const updated={...initial,revision:13,positions:{A:{u:[5,6]}}};
binding=await saveBoundProject(binding,async(include,id)=>{assert.equal(include,true);assert.equal(id,"id-1");return updated;});
assert.equal(JSON.parse(handle.contents).positions.A.u[0],5);
assert.equal(binding.savedRevision,13);
handle.contents="external";
await assert.rejects(()=>saveBoundProject(binding,async()=>updated),/其他窗口/);
assert.equal(handle.contents,"external");assert.equal(handle.created,1);
const other={...handle,name:"new.canvas.json",contents:"",permission:"granted",created:0};
const saved=await saveAsProject(other,updated,"id-1",false);
assert.equal(saved.name,"new.canvas.json");assert.equal(saved.includeSource,false);
assert.equal(saved.savedRevision,13);assert.equal(handle.contents,"external");
const raw=await readNativeProject({showOpenFilePicker:async()=>[{...handle,contents:'{"modules":{}}'}]});
assert.equal(bindProjectFile(raw,"id-1",1),null);
console.log("PASS native handle open/edit/write/readback, source setting, conflict, separate Save As, raw JSON guard");
