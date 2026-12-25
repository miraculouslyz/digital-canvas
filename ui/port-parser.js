// Paste-to-form only. Reject the entire input when its direction or bit indexing is ambiguous.
const IDENT = /^[A-Za-z_][A-Za-z0-9_$]*$/;
const RESERVED = new Set(("input output inout wire reg logic signed unsigned var tri uwire wand wor integer int bit byte shortint longint module endmodule interface endinterface assign always always_ff always_comb initial begin end generate endgenerate if else case endcase for while parameter localparam function task default event time automatic static supply0 supply1 class struct enum typedef real realtime void const alias and or not xor nand nor xnor buf").split(" "));
const names = s => IDENT.test(s) && !RESERVED.has(s);
const DIRECTION = new Map(Object.entries({input:"input",in:"input",i:"input","输入":"input",output:"output",out:"output",o:"output","输出":"output",inout:"inout",io:"inout",bidir:"inout","双向":"inout"}));
const HEAD = new Map(Object.entries({name:"name",port:"name",signal:"name","端口":"name","信号":"name","引脚":"name",dir:"dir",direction:"dir","方向":"dir",kind:"kind",type:"kind","类型":"kind",width:"width",bits:"width",range:"range","位宽":"width","范围":"range"}));
const bad = message => { throw Error(message); };
function dimension(value) {
  const literal = /^\[\s*(-?\d+)\s*:\s*(-?\d+)\s*\]$/.exec(value);
  if (literal) {
    const [left,right] = literal.slice(1).map(Number), width=Math.abs(left-right)+1;
    if ([left,right].every(Number.isSafeInteger) && width<=4096) return {width,range:"["+left+":"+right+"]"};
  } else if (/^\d+(?:b|bits?)?$/i.test(value)) {
    const width = Number.parseInt(value,10);
    if(width>=1 && width<=4096) return {width,range:width===1?"":"["+(width-1)+":0]"};
  }
  bad("位宽必须为 1–4096 或明确的字面范围（如 [0:7]），不能使用参数表达式。");
}
function port(name,direction,type,dim={width:1,range:""}) {
  if (!names(name)) bad("无效或保留的端口名："+name);
  if (!direction) bad("端口 "+name+" 缺少明确方向。");
  if (!["","wire","logic","reg"].includes(type)) bad("不支持端口类型："+type);
  if (type==="reg" && direction!=="output") bad("只有 output 端口支持 reg 类型："+name);
  return {name,direction,kind:direction==="output" && (type==="logic"||type==="reg")?"reg":"wire",...dim};
}
function parseHdl(input) {
  let src=input;
  if (/^module\b/.test(src)) {
    const wrapper=/^module\s+[A-Za-z_][\w$]*\s*\(([^()]*)\)\s*;\s*(?:endmodule\s*)?$/.exec(src);
    if (!wrapper) bad("请仅粘贴 ANSI 端口声明，不含参数头、模块实现或非 ANSI 定义。");
    src=wrapper[1];
  }
  const rows=[];
  // A semicolon terminates inherited attributes; commas may introduce another direction.
  for(const stmt of src.split(";").map(s=>s.trim()).filter(Boolean)){
    let group=null;
    const chunks=stmt.split(",");
    for(let n=0;n<chunks.length;n++){
      const field=chunks[n].trim();
      if (!field && n===chunks.length-1 && n>0) continue; // selected trailing delimiter
      const fresh=/^(input|output|inout)\b\s*(?:(wire|reg|logic)\b\s*)?(\[[^\]]*\])?\s*([A-Za-z_][\w$]*)$/.exec(field);
      if(fresh){group={dir:fresh[1],kind:fresh[2]||"",dim:fresh[3]?dimension(fresh[3]):undefined};rows.push(port(fresh[4],group.dir,group.kind,group.dim));}
      else if(group && names(field)) rows.push(port(field,group.dir,group.kind,group.dim));
      else bad("不支持或不完整的端口声明："+field.slice(0,90)+"。请使用单一字面范围；不支持 signed、表达式、数组和初始化。");
    }
  }
  return rows;
}
function parseTable(lines) {
  const delim=lines[0].includes("\t")?"\t":",";
  let header=null;
  const rows=[];
  for(let i=0;i<lines.length;i++){
    const cols=lines[i].split(delim).map(x=>x.trim());
    if(!header && i===0 && cols.every(x=>HEAD.has(x.toLowerCase()))){
      header=cols.map(x=>HEAD.get(x.toLowerCase()));
      if(!header.includes("name")||!header.includes("dir")||new Set(header).size!==header.length)bad("表头需要唯一的名称和方向列。");
      continue;
    }
    let name,dir,kind="",dim;
    if(header){
      if(cols.length!==header.length)bad("表格第 "+(i+1)+" 行列数不匹配。");
      const v=Object.fromEntries(header.map((h,n)=>[h,cols[n]]));
      name=v.name;dir=DIRECTION.get(v.dir.toLowerCase());kind=(v.kind||"").toLowerCase();
      if(v.width)dim=dimension(v.width);
      if(v.range){const range=dimension(v.range);if(!v.range.startsWith("[") || (dim && (dim.width!==range.width || v.width.trim().startsWith("[") && dim.range!==range.range)))bad("范围与位宽不一致。");dim=range;}
    }else{
      // Documented name,dir and direction,name forms. For ambiguous aliases ("i"/"o") prefer a full direction.
      let k=cols.findIndex(x=>/^(input|output|inout|输入|输出|双向)$/i.test(x));
      if(k<0)k=DIRECTION.has((cols[1]||"").toLowerCase())?1:cols.findIndex(x=>DIRECTION.has(x.toLowerCase()));
      if(k<0)bad("表格第 "+(i+1)+" 行缺少方向。");
      dir=DIRECTION.get(cols[k].toLowerCase());
      for(let n=0;n<cols.length;n++){
        const v=cols[n];if(n===k||!v)continue;
        if(/^(reg|wire|logic)$/i.test(v)&&!kind)kind=v.toLowerCase();
        else if(/^(?:\[|-?\d)/.test(v)&&!dim)dim=dimension(v);
        else if(!name && names(v) && !/^(input|output|inout)$/i.test(v))name=v;
        else bad("表格第 "+(i+1)+" 行包含未知或重复字段："+v);
      }
    }
    rows.push(port(name||"",dir,kind,dim));
  }
  return rows;
}
export function parsePortSnippet(text,{maxRows=64}={}) {
  try{
    const src=String(text??"").replace(/\/\*[\s\S]*?\*\//g," ").replace(/\/\/[^\n]*/g,"").trim();
    if(!src)bad("请先粘贴 Verilog 端口声明或 CSV/TSV 端口表。");
    const lines=src.split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!s.startsWith("#"));
    if(!lines.length)bad("未识别到端口。");
    const first=lines[0];
    const hdl=/^module\b/.test(first)||(/^(?:input|output|inout)\b(?!\s*,)/.test(first) && (!first.includes("\t") || /[;,]\s*$/.test(first) || !lines.every(s=>s.includes("\t"))));
    let rows;
    if(hdl)rows=parseHdl(src);
    else if (/^(input|output|inout)\s/.test(first) && first.includes("\t")) {
      try { rows=parseHdl(src); } catch { rows=parseTable(lines); }
    }else rows=parseTable(lines);
    if(!rows.length)bad("未识别到端口。");
    const seen=new Set();
    for(const row of rows){if(seen.has(row.name))bad("端口重名，请核对后重试："+row.name);seen.add(row.name);}
    if(rows.length>maxRows)bad("本次最多可添加 "+maxRows+" 个端口，请分批粘贴。");
    return {rows,errors:[]};
  } catch(e){return {rows:[],errors:[e.message]};}
}
