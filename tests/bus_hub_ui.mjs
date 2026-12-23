import assert from "node:assert/strict";
import { mountBusHub } from "../ui/bus-hub.js";
const call=new Map(), down=new Set(), flag=new Map(), writes=[], notes=[];
const canvas={dataset:{},addEventListener:(k,v)=>call.set(k,v),focus(){}};
const button={classList:{add:k=>down.add(k),remove:k=>down.delete(k)},setAttribute:(k,v)=>flag.set(k,v)};
const ctx={editable:true,module:"top",revision:2};
globalThis.document={body:{}};
globalThis.MutationObserver=class {observe(){}};
const ui=mountBusHub({button,canvas,state:()=>ctx,point:()=>[60,80],pick:e=>e.net,
  setMode:k=>assert.equal(k,"pointer"), status:m=>notes.push(m), refresh(){},
  ops:async x=>{writes.push(x);return true;}});
const click=(net,target=canvas)=>call.get("click")({button:0,net,target,preventDefault(){},stopImmediatePropagation(){}});
const wire=(name,w,binding)=>({netMeta:{name,id:name},binding,w});
const a=wire("a",1,{edge:[["p","a","a"],["p","s","s"]]}), b=wire("b",3,{stub:"stub_b"});
button.onclick();
assert.equal(flag.get("aria-pressed"),"true");
await click(a);await click(a);await click(b);
assert.equal(ui.session.mapping,"[3]=a，[2:0]=b");
ui.pop();assert.equal(ui.session.width,1);
await click(b);ui.arm();
await click(null,{hasAttribute:()=>false});assert.equal(writes.length,0);
await click(null);assert.deepEqual(writes,[[{op:"add_bus_hub",sources:[a.binding,b.binding],center:[60,80]}]]);
assert.equal(ui.session,null);assert.equal(flag.get("aria-pressed"),"false");
assert.match(notes.at(-1),/4 位总线.*TAG/);
button.onclick();ctx.revision++;
await click(a);assert.equal(ui.session,null);assert.equal(writes.length,1);
console.log("PASS hub click order, duplicate selection, pop, placement, revision guard");
