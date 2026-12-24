// One layout calculation for SVG rendering, inline editor and resize.
export const TEXT_FONT="Cascadia Mono, Consolas, monospace";
export const TEXT_PAD_X=5, TEXT_PAD_Y=4;
export const textAnnotationSize=f=>Number.isFinite(f.fontSize)?Math.max(6,Math.min(144,f.fontSize)):12.5;
let measureContext;
function measure(text,size){
  if(measureContext===undefined)measureContext=document.createElement("canvas").getContext("2d")||null;
  if(!measureContext)return {width:Array.from(text).reduce((a,c)=>a+(c.codePointAt(0)>255?size:size*.62),0),ascent:size,descent:size*.3};
  measureContext.font=size+"px "+TEXT_FONT;
  const m=measureContext.measureText(text);
  return {width:Math.max(m.width,m.actualBoundingBoxRight||0)+(Math.max(0,m.actualBoundingBoxLeft||0)),
    ascent:m.actualBoundingBoxAscent||0,descent:m.actualBoundingBoxDescent||0};
}
export function textFrame(f){
  const rotation=f.rotation||0,vertical=rotation%180!==0;
  const width=vertical?f.height:f.width,height=vertical?f.width:f.height;
  return {rotation,vertical,width,height,x:f.x+(f.width-width)/2,y:f.y+(f.height-height)/2,
    cx:f.x+f.width/2,cy:f.y+f.height/2,innerWidth:Math.max(0,width-2*TEXT_PAD_X),innerHeight:Math.max(0,height-2*TEXT_PAD_Y)};
}
const cache=new Map();
export function layoutTextAnnotation(f,metric=measure){
  const frame=textFrame(f),size=textAnnotationSize(f),text=String(f.text||"").replace(/\r\n?/g,"\n").replace(/\t/g,"    ");
  const key=JSON.stringify([text,size,frame.innerWidth]);
  let content=metric===measure?cache.get(key):null;
  if(!content){
    let lines=[], minGlyph=0;
    const units=typeof Intl.Segmenter==="function"?new Intl.Segmenter(undefined,{granularity:"grapheme"}):null;
    for(const paragraph of text.split("\n")){
      let row="";
      for(const ch of units?Array.from(units.segment(paragraph),x=>x.segment):Array.from(paragraph)){
        minGlyph=Math.max(minGlyph,metric(ch,size).width);
        if(row&&metric(row+ch,size).width>frame.innerWidth){lines.push(row);row="";}
        row+=ch;
      }
      lines.push(row);
    }
    let ascent=size*.95,descent=size*.25;
    for(const line of lines){const m=metric(line,size);ascent=Math.max(ascent,m.ascent||0);descent=Math.max(descent,m.descent||0);}
    const lineHeight=Math.ceil(Math.max(size*1.36,ascent+descent+1)),baseline=(lineHeight-ascent-descent)/2+ascent;
    content={lines,lineHeight,baseline,requiredHeight:2*TEXT_PAD_Y+lines.length*lineHeight,minWidth:Math.ceil(2*TEXT_PAD_X+Math.max(size*.7,minGlyph))};
    if(metric===measure){if(cache.size>=512)cache.clear();cache.set(key,content);}
  }
  const visibleRows=Math.max(0,Math.floor((frame.innerHeight+1e-6)/content.lineHeight));
  return {...frame,...content,size,visibleRows,overflow:visibleRows<content.lines.length||frame.width<content.minWidth};
}
export function fitTextAnnotation(f,metric=measure){
  if(f.kind!=="text")return f;
  let result={...f},l=layoutTextAnnotation(result,metric);
  // Preserve user-chosen wrapping width except when even a single glyph cannot fit.
  const widthKey=l.vertical?"height":"width",heightKey=l.vertical?"width":"height";
  result[widthKey]=Math.min(10000,Math.max(result[widthKey],l.minWidth));
  l=layoutTextAnnotation(result,metric);
  result[heightKey]=Math.min(10000,Math.max(result[heightKey],l.requiredHeight));
  return result;
}
