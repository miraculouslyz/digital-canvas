import assert from "node:assert/strict";
import {textFrame,layoutTextAnnotation,fitTextAnnotation,TEXT_PAD_X,TEXT_PAD_Y} from "../ui/text-annotation.js";
const metric=(s,size)=>({width:Array.from(s).reduce((n,ch)=>n+(ch.codePointAt(0)>255?size:size*.6),0),ascent:size*.9,descent:size*.24});
for(const rotation of [0,90,180,270]){
  const f={kind:"text",x:125.5,y:-44,width:70,height:45,fontSize:24,rotation,text:"数字电路\nHello world\n1234567890"};
  const tight=layoutTextAnnotation(f,metric);assert.ok(tight.overflow);
  const r=fitTextAnnotation(f,metric),l=layoutTextAnnotation(r,metric);
  assert.equal(r.x,f.x);assert.equal(r.y,f.y);assert.equal(r.fontSize,24);
  assert.equal(l.visibleRows>=l.lines.length,true);
  assert.equal(l.overflow,false);
  assert.ok(l.lines.every(line=>metric(line,l.size).width<=l.innerWidth));
  assert.ok(l.baseline+(l.lines.length-1)*l.lineHeight+24*.24<=l.innerHeight+1e-6);
  const c=textFrame(r);
  // Rotate the same inner viewport around the box center. Its four corners
  // remain within the unrotated physical selection rectangle at every angle.
  const rad=rotation*Math.PI/180;
  for(const xx of [c.x+TEXT_PAD_X,c.x+c.width-TEXT_PAD_X])for(const yy of [c.y+TEXT_PAD_Y,c.y+c.height-TEXT_PAD_Y]){
    const u=c.cx+(xx-c.cx)*Math.cos(rad)-(yy-c.cy)*Math.sin(rad);
    const v=c.cy+(xx-c.cx)*Math.sin(rad)+(yy-c.cy)*Math.cos(rad);
    assert.ok(u>=r.x-1e-6&&u<=r.x+r.width+1e-6&&v>=r.y-1e-6&&v<=r.y+r.height+1e-6);
  }
  assert.deepEqual(fitTextAnnotation(r,metric),r);
}
const single={kind:"text",x:0,y:0,width:8,height:8,fontSize:144,text:"中"};
const grown=fitTextAnnotation(single,metric);assert.ok(grown.width>=154&&grown.height>144);
const long={kind:"text",x:0,y:0,width:200,height:80,fontSize:14,text:"A\n\nB"};
assert.deepEqual(layoutTextAnnotation(long,metric).lines,["A","","B"]);
assert.deepEqual(fitTextAnnotation({kind:"rect",x:0,y:0,width:30,height:40},metric),{kind:"rect",x:0,y:0,width:30,height:40});
console.log("PASS CJK/Latin, multiline/blank lines, narrow/large fonts, 0/90/180/270° bounds, automatic height and idempotence");
