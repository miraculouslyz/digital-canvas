import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../ui/symbols.js",import.meta.url),"utf8").replace('"/ui/icons.js"',JSON.stringify(new URL("../ui/icons.js",import.meta.url).href));
class Node {constructor(tag){this.tag=tag;this.attrs={};this.children=[];}setAttribute(k,v){this.attrs[k]=String(v);}append(...v){this.children.push(...v);}}
globalThis.document={createElementNS:(_,tag)=>new Node(tag),createElement:()=>({getContext:()=>null})};
const {pinRows,cellPins,buildBusHub,busHubDimensions}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const ctx={paint:()=>"#222",cellStroke:()=>1.2,txt:(x,y,text,attrs)=>{const n=new Node("text");n.textContent=text;n.attrs={x,y,...attrs};return n;}};
for(const count of [2,3,5,16]){
 const dim=busHubDimensions(count);
 const pins=Array.from({length:count},(_,i)=>({name:"I"+(i+1),direction:"input",width:i+1})).reverse();
 pins.push({name:"Y",direction:"output",width:count*(count+1)/2});
 const c={name:"u_bus_hub_1",type:"DCV_BusHub",bus_hub:true,child:true,xy:[0,0],normalDim:dim,dim,pins};
 const rows=pinRows(c), placed=cellPins(c,rows);
 assert.equal(dim[0],56);assert.equal(dim[1],Math.max(36,20+16*(count-1)));
 assert.ok(dim[0]*dim[1]<.35*170*(48+20*count));
 assert.deepEqual(placed.slice(0,count).map(p=>p.p.name),Array.from({length:count},(_,i)=>"I"+(i+1)));
 assert.deepEqual(placed.slice(0,count).map(p=>[p.x,p.y]),Array.from({length:count},(_,i)=>[0,10+16*i]));
 assert.deepEqual([placed.at(-1).x,placed.at(-1).y],[56,dim[1]/2]);
 assert.ok(placed.every(x=>!x.label));
 const g=buildBusHub(c,false,rows,ctx);
 assert.equal(g.attrs["data-bus-hub"],"yes");assert.equal(g.attrs.fill,"none");
 assert.equal(g.children.filter(n=>n.attrs["data-role"]==="bus-hub-tap").length,count);
 assert.equal(g.children.filter(n=>n.attrs["data-role"]==="bus-hub-trunk").length,2);
 assert.equal(g.children.filter(n=>n.tag==="rect"&&n.attrs["data-editor-only"]!=="yes").length,0);
 assert.equal(g.children.find(n=>n.attrs["data-role"]==="bus-hub-width").textContent,String(count*(count+1)/2));
}
console.log("PASS compact hub 2/3/5/16 entries, order, true anchors, tap and thick bus glyph, invisible hitbox");
