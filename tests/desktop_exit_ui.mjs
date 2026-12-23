import assert from "node:assert/strict";
import {mountDesktopExit} from "../ui/desktop-exit.js";

class Element extends EventTarget {
  hidden=true; disabled=false;textContent="";
  append() {}
  replaceChildren() {}
  showModal(){this.open=true;}
  close(){this.open=false;}
}
const children=Object.fromEntries(["desktopExitDialog","desktopExitButton","desktopExitSave","desktopExitDiscard",
    "desktopExitCancel","desktopExitError","desktopExitMessage"].map(id=>[id,new Element()]));
globalThis.document={body:new Element(),getElementById:id=>children[id],createElement:()=>new Element()};
const root=new EventTarget(), child={location:new URL("http://127.0.0.1:8765"),frames:[]};
root.location=child.location;root.frames=[child];root.top=root;
globalThis.window=root;globalThis.location=child.location;
const requests=[],beacons=[];
globalThis.fetch=async (path,opts)=>{
    requests.push([path,opts?.body&&JSON.parse(opts.body)]);
    return {ok:true,json:async()=>path==="/api/desktop-session"?{enabled:true}:{ok:true,saved:["drawing.zip"]}};
};
Object.defineProperty(globalThis,"navigator",{configurable:true,value:{sendBeacon:(p,b)=>{beacons.push([p,b]);return true;}}});
root.digitalCanvasExitState=()=>({dirty:false});
let state={dirty:false};child.digitalCanvasExitState=()=>state;
await mountDesktopExit();
assert.equal(children.desktopExitButton.hidden,false);
const unload=()=>root.dispatchEvent(new Event("beforeunload",{cancelable:true}));
assert.equal(unload(),true);
const drawing={format:"digital-canvas.offline-drawing",version:1,fingerprint:"f".repeat(64),scopes:{},bookmarks:[]};
state={dirty:true,drawing:()=>JSON.stringify(drawing)};
assert.equal(unload(),false);
children.desktopExitButton.onclick();
assert.equal(children.desktopExitDialog.open,true);
assert.equal(children.desktopExitSave.hidden,false);
children.desktopExitCancel.onclick();
assert.equal(children.desktopExitDialog.open,false);
assert(!requests.some(([p])=>p.endsWith("quit")));
root.dispatchEvent(new Event("pagehide"));
assert.equal(beacons[0][0],"/api/desktop-leave");
assert.equal(JSON.parse(await beacons[0][1].text()).client,requests[1][1].client);
root.dispatchEvent(Object.assign(new Event("pageshow"),{persisted:true}));
await new Promise(resolve=>setImmediate(resolve));
assert.notEqual(requests[1][1].client,requests.at(-1)[1].client);
children.desktopExitButton.onclick();
await children.desktopExitSave.onclick();
assert.deepEqual(requests.at(-1)[1].drawings,[drawing]);
assert.equal(unload(),true);
console.log("PASS native close guard, release on pagehide, resume, cancel, save and quit");
