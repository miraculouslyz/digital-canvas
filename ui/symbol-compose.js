import { sv } from "/ui/icons.js";
import { buildLogicSymbol, CATALOG_GATES, DEFAULT_WIDTH, DFF_VARIANTS, pinRows } from "/ui/symbols.js";

export const MAX_SYMBOL_PATHS = 48;
const same = (a,b) => a[0]===b[0] && a[1]===b[1];
const round = n => Math.round(n*100)/100;

export function reusableSymbols(scene) {
  if (!scene) return [];
  const builtins=[...new Set(scene.generic_cell_types??[])].filter(t=>CATALOG_GATES.has(t.slice(4))).sort()
    .map(t=>({type:t, label:t.slice(4), kind:t.slice(4)}));
  const project=Object.entries(scene.symbol_types??{}).sort(([a],[b])=>a.localeCompare(b))
    .map(([type,pins])=>({type,pins, label:type, kind:scene.symbols?.[type]?.kind??"box", definition:scene.symbols?.[type]}));
  return [["内置符号",builtins],["当前工程 · 标准单元",project]];
}

function presetPins(kind) {
  const mul = /^MUX(4|8|16)$/.exec(kind);
  const gate = /[34]$/.exec(kind);
  const a = DFF_VARIANTS[kind]?.pins ??
    (kind==="MUX" ? ["A","B","S"] :
     mul ? [...Array.from({length:Number(mul[1])},(_,i)=>"A"+i),"S"] :
     ["AOI21","OAI21"].includes(kind) ? ["A","B","C"] :
     kind==="DFFR" ? ["D","CLK","RST_N"] :
     kind==="DFF" ? ["D","CLK"] :
     ["NOT","BUF"].includes(kind) ? ["A"] :
     gate ? Array.from({length:Number(gate[0])},(_,i)=>"A"+i) : ["A","B"]);
  return [...a.map(name=>({name,direction:"input"})),{name:(kind.startsWith("DFF")?"Q":"Y"),direction:"output"}];
}

function pathPoints(el) {
  // Exact vertices for application-generated straight paths (MUX, clock symbol).
  // Rounded outlines, arcs and bubbles are sampled using native SVG geometry.
  if(el.tagName.toLowerCase()==="path"){
    const d=el.getAttribute("d");
    if(d && !/[a-zACQSTacqstv]/.test(d) && (d.match(/M/g)||[]).length===1) {
      const values=d.match(/[MLHVZ]|-?(?:\d+\.\d+|\d+|\.\d+)/g)??[];
      const points=[];let x=0,y=0,cmd="";
      for(let i=0;i<values.length;){
        if(/^[MLHVZ]$/.test(values[i]))cmd=values[i++];
        if(cmd==="Z"){if (points.length)points.push(points[0]);break;}
        const v=Number(values[i++]);
        if(cmd==="M"||cmd==="L"){x=v;y=Number(values[i++]);cmd="L";}
        else if(cmd==="H")x=v;else if(cmd==="V")y=v;else break;
        points.push([x,y]);
      }
      if(points.length>1&&points.every(a=>a.every(Number.isFinite)))return points;
    }
  }
  const length=el.getTotalLength?.();
  if(!Number.isFinite(length)||length<=0)return [];
  const n=Math.max(12,Math.min(47,Math.ceil(length/5)));
  return Array.from({length:n+1},(_,i)=>{const p=el.getPointAtLength(length*i/n);return [p.x,p.y];});
}

export function libraryGeometry(source) {
  if (!source) return [];
  if (source.kind==="box") return [[[20,20],[80,20],[80,80],[20,80],[20,20]]];
  if (source.kind==="custom") {
    const { paths=[], placement } = source.definition;
    const pins = source.pins??[], count = pins.filter(p=>p.direction==="output").length;
    const h = Math.max(70,48+20*Math.max(count,pins.length-count));
    return paths.map(line=>line.map(([x,y])=>placement==="exact" ? [x,y] :
      [(27+1.16*x)*100/170,(36+(h-45)*y/100)*100/h]));
  }
  if (!CATALOG_GATES.has(source.kind)) return [];
  const pins=source.pins?.length ? source.pins : presetPins(source.kind);
  const cell={type:source.type,xy:[0,0],pins,symbol:{kind:source.kind}};
  const rows=pinRows(cell);
  const height=Math.max(70,48+20*Math.max(rows.left.length,rows.right.length));
  cell.dim=cell.normalDim=[DEFAULT_WIDTH,height];
  const shape=buildLogicSymbol(cell,false,rows,{
    paint:()=>"#000",txt:(x,y,t)=>sv("text",{x,y},t),cellStroke:()=>1,monochrome:true,light:true
  });
  if(!shape)return [];
  const svg=sv("svg",{width:170,height,viewBox:"0 0 170 "+height,"aria-hidden":"true",style:"position:fixed; left:-10000px; pointer-events:none"});
  svg.append(shape);document.body.append(svg);
  try{
    const elements=[...shape.querySelectorAll("[data-role=symbol-body],[data-role=clock-edge],[data-role=xor-arc],[data-role$=-bubble]")];
    return elements.map(el=>pathPoints(el).map(([x,y])=>[100*x/170,100*y/height])).filter(a=>a.length>=2);
  } finally {svg.remove();}
}

export function placeLibraryGeometry(source, existing) {
  const outline=libraryGeometry(source);
  if(!outline.length)return [];
  const points=outline.flat();
  const x=Math.min(...points.map(p=>p[0])), y=Math.min(...points.map(p=>p[1]));
  const w=Math.max(1,Math.max(...points.map(p=>p[0]))-x), h=Math.max(1,Math.max(...points.map(p=>p[1]))-y);
  const scale=Math.min((existing.length?32:62)/w,(existing.length?34:62)/h);
  const ww=w*scale,hh=h*scale;
  const centers=existing.length ? [[25,26],[75,26],[25,74],[75,74],[50,20],[50,80],[50,50]] : [[50,50]];
  const oldBounds=existing.map(line=>[
    Math.min(...line.map(p=>p[0])),Math.min(...line.map(p=>p[1])),
    Math.max(...line.map(p=>p[0])),Math.max(...line.map(p=>p[1]))
  ]);
  const total=([cx,cy])=>oldBounds.reduce((acc,[a,b,c,d])=>acc+
    Math.max(0,Math.min(c+2,cx+ww/2)-Math.max(a-2,cx-ww/2)) *
    Math.max(0,Math.min(d+2,cy+hh/2)-Math.max(b-2,cy-hh/2)),0);
  centers.sort((a,b)=>total(a)-total(b));
  const [cx,cy]=centers[0];
  return outline.map(line=>line.map(([px,py])=>[round(cx+(px-x)*scale-ww/2),round(cy+(py-y)*scale-hh/2)])
    .filter((p,i,a)=>!i||!same(a[i-1],p))).filter(a=>a.length>=2);
}
