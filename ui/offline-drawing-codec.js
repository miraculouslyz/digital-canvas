// Offline KDB display-only sidecar. No snapshot, RTL, or electrical edits.
const MAX = 16*1024*1024, encoder=new TextEncoder();
function check(ok){if(!ok)throw Error("绘图文件格式或数据范围无效。");}
const own=(o,k)=>Object.hasOwn(o,k);
function plain(o){check(o && (Object.getPrototypeOf(o)===Object.prototype || Object.getPrototypeOf(o)===null));}
function str(s,n=4096){check(typeof s==="string" && s.length>0 && s.length<=n);return s;}
function key(s){str(s);check(!["__proto__","constructor","prototype"].includes(s)&&!/[\u0000-\u001f]/.test(s));return s;}
function num(x){check(Number.isFinite(x)&&Math.abs(x)<=1e8);return x;}
function range(x,a,b){num(x);check(x>=a&&x<=b);return x;}
function arr(x,n,fn){check(Array.isArray(x)&&x.length<=n);for(const e of x)fn(e);}
function pos(p){check(Array.isArray(p)&&p.length===2);p.forEach(num);}
function bool(x){check(typeof x==="boolean");}
function one(x,...opts){check(opts.includes(x));}
function shape(x,fields,required=[]){plain(x);for(const k of Object.keys(x)){check(own(fields,k));fields[k](x[k]);}for(const k of required)check(own(x,k));}
function dict(x,n,fn){plain(x);const ks=Object.keys(x);check(ks.length<=n);for(const k of ks){key(k);fn(x[k]);}}
function nullable(fn){return x=>{if(x!==null)fn(x);};}
function pairs(x){const seen=new Set();arr(x,20000,p=>{check(Array.isArray(p)&&p.length===2);key(p[0]);check(!seen.has(p[0]));seen.add(p[0]);pos(p[1]);});}
function taps(x){arr(x,2048,i=>{check(Number.isInteger(i));range(i,0,2047);});}
function endpoint(p){check(Array.isArray(p)&&p.length===3);one(p[0],"c","p");key(p[1]);key(p[2]);}
function edge(e){check(Array.isArray(e)&&e.length===2);e.forEach(endpoint);}
function bend(b){shape(b,{first:x=>one(x,"h","v"),tracks:x=>arr(x,256,num),free:bool,taps},["first","tracks"]);}
function path(p){arr(p,2048,pos);check(p.length>=2);}
function stubs(p){arr(p,4,pos);check(p.length===4);}
function layout(x,base=false){
 const f={path,stubs,taps,relaxed:bool};
 if(!base)Object.assign(f,{trunk:edge,manual:bool,frozen:bool,free:bool,base:y=>layout(y,true)});
 shape(x,f);check(own(x,"stubs")!==own(x,"path"));
 if(x.base)check(own(x,"stubs")===own(x.base,"stubs"));
 if(x.taps)check(x.path && x.taps.every(i=>i<x.path.length));
}
function color(c){check(typeof c==="string"&&/^#[0-9a-f]{6}$/i.test(c));}
function figure(f){
 const typography=f?.kind==="text"?{fontSize:x=>range(x,6,144),showFrame:bool}:{};
 shape(f,{...typography,kind:x=>one(x,"line","rect","ellipse","text"),x:num,y:num,width:num,height:num,stroke:x=>range(x,0.5,12),style:x=>one(x,"solid","dash","dot"),text:x=>check(typeof x==="string"&&x.length<=1000),color},["kind","x","y","width","height"]);}
function geometry(g){shape(g,{cells:pairs,ports:pairs,reroute:bool,clearRoutes:bool,figures:x=>dict(x,10000,figure),wireLayout:x=>dict(x,50000,y=>layout(y)),routes:x=>dict(x,50000,nullable(bend)),junctions:x=>dict(x,50000,nullable(y=>shape(y,{trunk:edge,anchor:pos},["trunk","anchor"])))});}
function ref(r){shape(r,{kind:x=>one(x,"pin","wire"),key,t:x=>range(x,0,1)},["kind","key"]);check((r.kind==="wire")===own(r,"t"));}
function picture(p){shape(p,{routes:xs=>arr(xs,512,r=>shape(r,{a:ref,b:ref,bends:x=>arr(x,54,pos),style:s=>shape(s,{color,width:x=>range(x,.5,12),pattern:x=>one(x,"solid","dash")},["color","width","pattern"])},["a","b","bends"])),hidden:xs=>arr(xs,512,key)},["routes","hidden"]);}
function validate(f,expected){
 shape(f,{format:x=>one(x,"digital-canvas.offline-drawing"),version:x=>one(x,1),fingerprint:x=>{check(typeof x==="string"&&/^[a-f0-9]{64}$/i.test(x));if(x!==expected)throw Error("绘图文件与当前离线快照不匹配。");},scopes:x=>dict(x,8192,s=>shape(s,{geometry,picture})),bookmarks:xs=>arr(xs,12,b=>shape(b,{name:n=>str(n,200),scope:key,x:num,y:num,scale:n=>{num(n);check(n>0&&n<=1e5);}},["name","scope","x","y","scale"]))},["format","version","fingerprint","scopes","bookmarks"]);
}
export function decodeDrawing(text,fingerprint){
 if(typeof text!=="string"||text.length>MAX||encoder.encode(text).length>MAX)throw Error("绘图文件超过 16 MiB 或不是文本。");
 const f=JSON.parse(text);validate(f,fingerprint);return {scopes:f.scopes,bookmarks:f.bookmarks};
}
export function encodeDrawing(fingerprint,scopes,bookmarks){
 const text=JSON.stringify({format:"digital-canvas.offline-drawing",version:1,fingerprint,scopes,bookmarks});decodeDrawing(text,fingerprint);return text;
}
