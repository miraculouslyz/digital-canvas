import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../ui/symbols.js",import.meta.url),"utf8")
 .replace('"/ui/icons.js"',JSON.stringify(new URL("../ui/icons.js",import.meta.url).href));
class Node {constructor(tag){this.tag=tag;this.attrs={};this.children=[];}setAttribute(k,v){this.attrs[k]=String(v);}append(...v){this.children.push(...v);}}
globalThis.document={createElementNS:(_,tag)=>new Node(tag),createElement:()=>({getContext:()=>null})};
const {pinRows,cellPins,buildModuleBox}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const c={name:"u",type:"child",child:true,missing_definition:true,xy:[0,0],normalDim:[170,108],dim:[200,120],
    pins:[{name:"D",direction:"input",width:4},{name:"Q",direction:"output",width:4},{name:"RST",direction:"unknown",width:1}],
    pin_layout:{D:{side:"top",offset:25},Q:{side:"right",offset:50},RST:{side:"bottom",offset:60}}};
const pins=Object.fromEntries(cellPins(c,pinRows(c)).map(x=>[x.p.name,x]));
assert.deepEqual([pins.D.x,pins.D.y,pins.D.edge],[50,0,"top"]);
assert.deepEqual([pins.Q.x,pins.Q.y,pins.Q.edge],[200,60,"right"]);
assert.deepEqual([pins.RST.x,pins.RST.y,pins.RST.edge],[120,120,"bottom"]);
assert.ok(pins.D.label.dy<0&&pins.RST.label.dy>0);
assert.equal(buildModuleBox(c,false,{paint:()=>"#222",cellStroke:()=>1}).attrs["stroke-dasharray"],"6 3");
console.log("PASS module pin geometry, labels and dashed missing module box");
