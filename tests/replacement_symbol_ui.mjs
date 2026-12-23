// Render the actual SVG code in a tiny DOM substitute; inspect glyph/polarity nodes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source=readFileSync(new URL("../ui/symbols.js",import.meta.url),"utf8")
  .replace('"/ui/icons.js"',JSON.stringify(new URL("../ui/icons.js",import.meta.url).href));
import { sv } from "../ui/icons.js";
class Node {
  constructor(tag) { this.tag=tag;this.attrs={};this.children=[]; }
  setAttribute(k,v) { this.attrs[k]=String(v); }
  append(...v) { this.children.push(...v); }
}
globalThis.document={createElementNS:(_,tag)=>new Node(tag),createElement:()=>({getContext:()=>null})};
const { pinRows, buildLogicSymbol }=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));

const ctx={paint:()=>"#112233",txt:(x,y,label,attrs)=>sv("text",{x,y,...attrs},label),cellStroke:()=>1.5,monochrome:false,light:true};
const c={name:"ff",type:"TECH_DFF",xy:[0,0],dim:[170,108],symbol:{kind:"DFFR"},
  rtl_symbol:{kind:"DFFR",inputs:["D_IN","CLOCK_X","RN_B"],pin_roles:{D_IN:"D",CLOCK_X:"CLK",RN_B:"RST_N",Q_OUT:"Q"}},
  pins:[{name:"RN_B",direction:"input"},{name:"Q_OUT",direction:"output"},{name:"D_IN",direction:"input"},{name:"CLOCK_X",direction:"input"}]};
const rows=pinRows(c),g=buildLogicSymbol(c,false,rows,ctx);
assert.deepEqual(rows.left.map(p=>p.name),["D_IN","CLOCK_X","RN_B"]);
assert.equal(g.attrs["data-symbol"],"DFFR");
assert.equal(g.children.find(node=>node.attrs["data-role"]==="reset-bubble").attrs.cy,"87");
assert.match(g.children.find(node=>node.attrs["data-role"]==="clock-edge").attrs.d,/M28 61 L38 67 L28 73/);
console.log("PASS real SVG builder renders the original DFF shape, bubble and edge on renamed target pins");
