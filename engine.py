"""Local editor model built on Yosys JSON and Graphviz dot."""
import copy, json, os, re, shutil, subprocess, tempfile
from pathlib import Path

MAX = 64 * 1024 * 1024
GATES = {
    "DCV_AND": ("A B", "Y", "assign Y = A & B;"),
    "DCV_OR": ("A B", "Y", "assign Y = A | B;"),
    "DCV_XOR": ("A B", "Y", "assign Y = A ^ B;"),
    "DCV_XNOR": ("A B", "Y", "assign Y = ~(A ^ B);"),
    "DCV_AOI21": ("A1 A2 B", "Y", "assign Y = ~((A1 & A2) | B);"),
    "DCV_OAI21": ("A1 A2 B", "Y", "assign Y = ~((A1 | A2) & B);"),
    "DCV_NAND": ("A B", "Y", "assign Y = ~(A & B);"),
    "DCV_NOR": ("A B", "Y", "assign Y = ~(A | B);"),
    "DCV_NOT": ("A", "Y", "assign Y = ~A;"),
    "DCV_BUF": ("A", "Y", "assign Y = A;"),
    "DCV_MUX": ("A B S", "Y", "assign Y = S ? B : A;"),
    "DCV_DFF": ("D CLK", "Q", "always @(posedge CLK) Q <= D;"),
    "DCV_DFFR": ("D CLK RST_N", "Q", "always @(posedge CLK or negedge RST_N) if (!RST_N) Q <= 1'b0; else Q <= D;"),
    # Generic functional models, not timing or foundry models.
    "DCV_DFFN": ("D CLK", "Q", "always @(negedge CLK) Q <= D;"),
    "DCV_DFFE": ("D CLK EN", "Q", "always @(posedge CLK) if (EN) Q <= D;"),
    "DCV_DFFSYNC": ("D CLK RST_N", "Q", "always @(posedge CLK) if (!RST_N) Q <= 1'b0; else Q <= D;"),
    "DCV_DFFSET": ("D CLK SET_N", "Q", "always @(posedge CLK or negedge SET_N) if (!SET_N) Q <= 1'b1; else Q <= D;"),
    "DCV_DFFRH": ("D CLK RST", "Q", "always @(posedge CLK or posedge RST) if (RST) Q <= 1'b0; else Q <= D;"),
    "DCV_DFFRS": ("D CLK RST_N SET_N", "Q",
                  "reg set_active;\n"
                  "  always @* set_active = RST_N & ~SET_N;\n"
                  "  always @(posedge CLK or negedge RST_N or posedge set_active)\n"
                  "    if (!RST_N) Q <= 1'b0; else if (set_active) Q <= 1'b1; else Q <= D;"),
    "DCV_DFFSCAN": ("D CLK SI SE", "Q", "always @(posedge CLK) Q <= SE ? SI : D;"),
}
# Generic unsigned, scalar comparison models for the palette. Imported RTL
# operators still use their original widths, signedness and parameters.
for _name,_op in (("EQ","=="),("NE","!="),("LT","<"),("LE","<="),("GT",">"),("GE",">=")):
    GATES["DCV_CMP_"+_name]=("A B","Y",f"assign Y = A {_op} B;")
# Expanded generic gates use the same editable netlist and symbol pipeline.
GENERIC_WIDTHS = {}
for _family,_op,_negate,_arities in (
    ("AND","&",False,(3,4)),("NAND","&",True,(3,4)),
    ("OR","|",False,(3,4)),("NOR","|",True,(3,4)),
    ("XOR","^",False,(3,)),("XNOR","^",True,(3,))
):
    for _n in _arities:
        _pins=list("ABCD"[:_n])
        _expr=(" "+_op+" ").join(_pins)
        if _negate: _expr="~("+_expr+")"
        GATES[f"DCV_{_family}{_n}"]=(" ".join(_pins),"Y","assign Y = "+_expr+";")
for _bits in (2,3,4):
    _n=1<<_bits
    _type=f"DCV_MUX{_n}"
    _data=[f"D{i}" for i in range(_n)]
    GATES[_type]=(" ".join([*_data,"S"]),"Y",
        f"wire [{_n-1}:0] data = {{"+", ".join(reversed(_data))+"};\n  assign Y = data[S];")
    GENERIC_WIDTHS[_type]={"S":_bits}
NAME = re.compile(r"[A-Za-z_][A-Za-z0-9_$]*\Z")
BIT = re.compile(r"(.+?)\[(-?\d+)(?::(-?\d+))?\]\Z")
def name(s):
    if not isinstance(s,str) or not NAME.fullmatch(s): raise ValueError("Use a Verilog identifier: "+str(s))
    return s
def run(args, cwd, timeout=90):
    try:
        out=subprocess.run(args, cwd=cwd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                           timeout=timeout, check=False, encoding="utf-8", errors="replace")
    except FileNotFoundError as e: raise ValueError("Dependency not found: "+str(args[0])) from e
    except subprocess.TimeoutExpired as e: raise ValueError("Tool exceeded "+str(timeout)+" seconds") from e
    if out.returncode: raise ValueError((out.stderr.strip()[-5000:]+"\n"+out.stdout.strip()[-4200:]).strip())
    return out.stdout
def yosys(script, cwd):
    cmd=os.environ.get("DIGITAL_CANVAS_YOSYS") or shutil.which("yosys") or shutil.which("yowasp-yosys")
    if not cmd: raise ValueError("Install Yosys or pip install yowasp-yosys")
    return run([cmd,"-Q","-T","-p",script],cwd)
def pad():
    return {"attributes":{},"ports":{},"cells":{},"netnames":{}}
def blank():
    return {"version":1,"top":"top","design":{"modules":{"top":pad()}},"positions":{},"revision":0}
import module_interface as mi
def design_module(m):return mi.navigable(sys.modules[__name__],m)
def blackbox(m):
    return int(m.get("attributes",{}).get("blackbox","0"),2)!=0
def export_models(types):
    out=[]
    for t in sorted(types):
        a,b,body=GATES[t]
        widths=GENERIC_WIDTHS.get(t,{})
        # Declare each pin separately so the select bus never widens any data pin.
        inputs=", ".join("input wire "+(f"[{widths[k]-1}:0] " if k in widths else "")+k for k in a.split())
        out.append("module "+t+"("+inputs+", output "+("reg " if t.startswith("DCV_DFF") else "wire ")+b+");\n  "+body+"\nendmodule\n")
    return "".join(out)
def gate_ports(t):
    a,b,_=GATES[t]
    return {**dict.fromkeys(a.split(),"input"),**dict.fromkeys(b.split(),"output")}
def dirs(p,c):
    typ=c["type"]
    if typ in p["design"]["modules"]:
        ports=p["design"]["modules"][typ]["ports"]
        return mi.directions(p["design"]["modules"][typ])
    if typ in GATES: return gate_ports(typ)
    return c.get("port_directions",{})

SOURCE_VIEW_LIMIT=2*1024*1024
SOURCE_TOTAL_LIMIT=16*1024*1024
SOURCE_FILES=re.compile(r"design([0-9]+)\.sv:(\d+)\.(\d+)-(\d+)\.(\d+)")
HDL_MASK=re.compile(r'"(?:\\.|[^"\\])*"|//[^\n]*|/\*.*?\*/',re.S)
HDL_BLOCK=re.compile(r'(?<![\w$\\])\b(?:module|macromodule)\s+(?:(?:automatic|static)\s+)?(\\\S+|[A-Za-z_][A-Za-z0-9_$]*)[\s\S]*?(?<![\w$\\])\bendmodule\b')
LIB_GROUP=re.compile(r'"(?:\\.|[^"\\])*"|//[^\n]*|/\*.*?\*/|(?<![\w$])(?P<key>library|cell)\s*\(\s*(?:"(?P<quoted>[^"]+)"|(?P<name>[A-Za-z0-9_$.-]+))\s*\)',re.S)

# Save a version-1 canvas without its source-view records. Limit the result to
# the fields that the project loader and Yosys graph understand. Keep the full
# graph: this is a source-free copy, NOT a design de-identification tool.
import sys, net_markers

def project_download(p,include_source=False):
    if include_source:return p
    def pick(obj,keys):return {key:val for key,val in obj.items() if key in keys}
    def graph_record(obj,keys):
        rec=pick(obj,keys)
        if "attributes" in rec:
            rec["attributes"]={k:v for k,v in rec["attributes"].items()
                               if k not in ("src","cell_src","module_src")}
        return rec
    child_fields={
        "ports":{"direction","bits","offset","upto","signed","attributes"},
        "cells":{"hide_name","type","parameters","attributes","port_directions","connections"},
        "netnames":{"hide_name","bits","offset","upto","signed","attributes"},
        "memories":{"hide_name","width","size","start_offset","attributes"},
    }
    mods={}
    for name,mod in p["design"]["modules"].items():
        out=graph_record(mod,{"attributes","parameter_default_values"})
        for field,keys in child_fields.items():
            if field in mod:
                out[field]={n:graph_record(item,keys) for n,item in mod[field].items()}
        mods[name]=out
    result=pick(p,{"version","top","revision","positions","port_positions","cell_geometry","cell_display_names","cell_symbol_overrides","module_pin_layout",
                       "wire_routes","wire_tracks","wire_junctions","wire_layout","open_wires","symbols","figures","cell_groups","net_markers"})
    result["design"]={"modules":mods}
    if "verdi_connectivity_pilot" in p:
        # Preserve read-only semantics and hierarchical instance paths. The
        # detailed extraction report is supplemental and not part of the graph.
        result["verdi_connectivity_pilot"]=pick(p["verdi_connectivity_pilot"],
            {"read_only_intent","backend","paths","scope_limit","omissions"})
    return result

def source_name(raw,default=""):
    if not isinstance(raw,str):return default
    return raw.replace("\\","/").rsplit("/",1)[-1].strip()[:180] or default

def source_target(p,t):
    m=p["design"]["modules"].get(t)
    if m is not None and (design_module(m) or is_standard_cell(p,m)):return "cell" if blackbox(m) and not mi.missing(m) else "module"
    if m is None and t in GATES:return "generic"
    raise ValueError("Unknown module or declared standard cell")

def validate_source(p,t,obj):
    if source_target(p,t)=="generic":raise ValueError("Built-in generic models are read-only")
    if not isinstance(obj,dict):raise ValueError("Invalid source annotation")
    text=obj.get("text"); origin=obj.get("origin","manual"); line=obj.get("line",1)
    if not isinstance(text,str) or not text.strip() or len(text.encode("utf-8"))>SOURCE_VIEW_LIMIT:raise ValueError("A source view requires nonempty text of at most 2 MiB")
    if origin not in ("rtl","model","manual") or type(line) is not int or not 1<=line<=10000000:
        raise ValueError("Invalid source origin")
    return {"text":text,"file":source_name(obj.get("file")),"origin":origin,"line":line}

def set_source(p,t,obj):
    found=source_target(p,t)
    if found=="generic":raise ValueError("Built-in generic models are read-only")
    views=p.setdefault("source_views",{})
    if obj is None:views.pop(t,None);return
    record=validate_source(p,t,obj)
    total=sum(len(v["text"].encode("utf-8")) for k,v in views.items() if k!=t)
    if total+len(record["text"].encode("utf-8"))>SOURCE_TOTAL_LIMIT:raise ValueError("Project source views exceed 16 MiB")
    views[t]=record

def get_source(p,t):
    kind=source_target(p,t)
    record=({"text":export_models([t]),"file":"","origin":"generic","line":1} if kind=="generic" else p.get("source_views",{}).get(t))
    return {"module":t,"target_kind":kind,"revision":p["revision"],"source":record}

def take_rtl_sources(p,sources,names):
    lines=[s.encode("utf-8").splitlines(keepends=True) for s in sources]
    for t,m in p["design"]["modules"].items():
        if blackbox(m):continue
        info=SOURCE_FILES.fullmatch(m.get("attributes",{}).get("src",""))
        if not info:continue
        i,a,x,b,y=map(int,info.groups())
        if i>=len(lines) or not (1<=a<=b<=len(lines[i]) and x>0 and y>0):continue
        rows=lines[i]
        try:
            parts=rows[a-1:b]
            if a==b:part=parts[0][x-1:y-1]
            else:part=b"".join([parts[0][x-1:],*parts[1:-1],parts[-1][:y-1]])
            text=part.decode("utf-8")
            if re.match(r"\s*(?:module|macromodule)\b",text) and re.search(r"\bendmodule\s*$",text):
                set_source(p,t,{"text":text,"file":source_name(names[i] if i<len(names) else "",f"source{i+1}.sv"),"origin":"rtl","line":a})
        except ValueError:continue

def lib_groups(libs,meta):
    if not isinstance(meta,list):raise ValueError("Invalid Liberty metadata")
    found={}
    for i,text in enumerate(libs):
        matches=[(m["key"],m["quoted"] or m["name"]) for m in LIB_GROUP.finditer(text) if m["key"]]
        group=next((key for tag,key in matches if tag=="library"),f"Liberty {i+1}")
        item=meta[i] if i<len(meta) else {}
        if not isinstance(item,dict):raise ValueError("Invalid Liberty metadata")
        explicit=item.get("group","")
        if not isinstance(explicit,str) or len(explicit)>100:raise ValueError("Liberty group label must be 100 characters or less")
        group=explicit.strip() or group[:100]
        for tag,t in matches:
            if tag!="cell":continue
            if t in found:raise ValueError("Duplicate Liberty cell name: "+t+". Import same-named cells in separate projects.")
            found[t]=group
    return found


def group_label(value,default=""):
    if not isinstance(value,str) or len(value)>100 or re.search(r"[\x00-\x1f]",value):
        raise ValueError("Use a group name of at most 100 visible characters")
    return value.strip() or default

def rename_cell_group(p,old,new):
    groups=p.get("cell_groups",{})
    new=group_label(new)
    if old not in groups.values() or not new:raise ValueError("Select a named group and enter its new name")
    if old!=new and new in groups.values():raise ValueError("A group with the new name already exists")
    p["cell_groups"]={t:(new if g==old else g) for t,g in groups.items()}

def import_model_library(p,files,label=""):
    if not isinstance(files,list) or not 1<=len(files)<=60:raise ValueError("Select 1-60 model files")
    if p.get("verdi_connectivity_pilot"):raise ValueError("Cannot register an editable library in a Verdi connectivity snapshot")
    label=group_label(label,"Verilog models")
    records=diagnostic_files("model","model","sv",[f.get("file") if isinstance(f,dict) else "" for f in files],len(files))
    with tempfile.TemporaryDirectory() as tmp:
        work=Path(tmp); steps=[]
        for i,item in enumerate(files):
            if not isinstance(item,dict) or not isinstance(item.get("text"),str):raise ValueError("Invalid model file")
            text=item["text"]
            temporary=f"model{i}.sv"
            located_guard(text,records,temporary)
            (work/temporary).write_text(text,encoding="utf-8")
            steps.extend(["log DCV:read:"+temporary,"read_verilog -sv -lib -noautowire "+temporary,"log DCV:done"])
        try:yosys("; ".join(steps+["write_json models.json"]),work)
        except ValueError as exc:raise tool_diagnostic(str(exc),records) from None
        definitions=json.loads((work/"models.json").read_text(encoding="utf-8"))["modules"]
    if not definitions:raise ValueError("No Verilog modules found in the selected model files")
    mods=p["design"]["modules"]
    groups=p.setdefault("cell_groups",{})
    def signature(m):
        return {n:(v["direction"],len(v["bits"]),v.get("offset",0),v.get("upto",0)) for n,v in m["ports"].items()}
    for t,m in definitions.items():
        if t in GATES:raise ValueError("Model name is reserved for the built-in library: "+t)
        if not m.get("ports"):continue
        if t in mods:
            if not is_standard_cell(p,mods[t]) or groups.get(t,label)!=label or signature(m)!=signature(mods[t]):
                raise ValueError("Cell name already used with a different group or interface: "+t)
        else:
            m["attributes"]={"blackbox":"1","dcv_standard_cell":"1"}
            m["cells"]={}
            mods[t]=m
        groups[t]=label
    result=bind_model_files(p,files)
    if result["ambiguous"]:raise ValueError("Duplicate model definitions: "+", ".join(result["ambiguous"][:8]))
    if not result["matched"]:raise ValueError("No model with an identifiable module declaration was found")
    return result

def bind_model_files(p,files):
    if not isinstance(files,list) or not 1<=len(files)<=60:raise ValueError("Select 1-60 model files")
    matches={}
    duplicates=set()
    for item in files:
        text=item["text"]
        if not isinstance(text,str):raise ValueError("Invalid Verilog model text")
        masked=HDL_MASK.sub(lambda m:re.sub(r"[^\r\n]"," ",m.group()),text)
        for hit in HDL_BLOCK.finditer(masked):
            t=hit[1].lstrip("\\")
            m=p["design"]["modules"].get(t)
            if not m or not is_standard_cell(p,m):continue
            if t in matches:duplicates.add(t);continue
            matches[t]={"text":text[hit.start():hit.end()],"file":source_name(item.get("file"),"models.v"),
                        "origin":"model","line":text.count("\n",0,hit.start())+1}
    for t,rec in matches.items():
        if t not in duplicates:set_source(p,t,rec)
    return {"matched":sorted(matches.keys()-duplicates),"ambiguous":sorted(duplicates)}

class ImportDiagnostic(ValueError):
    """Track original display names separately from safe temporary paths."""
    def __init__(self,message,details="",locations=None):
        self.details=details or message
        self.locations=locations or []
        super().__init__(message)

def diagnostic_files(kind,stem,suffix,names,count):
    table={}
    for i in range(count):
        raw=names[i] if i<len(names) else ""
        val=raw.replace("\\","/") if isinstance(raw,str) else ""
        if val.startswith("/") or re.match(r"^[a-z]:",val,re.I):val=val.rsplit("/",1)[-1]
        val=re.sub(r"[\x00-\x1f\x7f]"," ",val).strip()[:512]
        title={"hdl":"RTL","lib":"Liberty","model":"单元模型"}[kind]
        table[f"{stem}{i}.{suffix}"]={"kind":kind,"index":i,"file":val or f"{title} 第 {i+1} 项"}
    labels=[x["file"] for x in table.values()]
    for x in table.values():
        if labels.count(x["file"])>1:x["file"]+=f"（第 {x['index']+1} 项）"
    return table

def tool_diagnostic(raw,table):
    pattern=re.compile(r"(?<![\w.])(?:\.[/\\])?("+ "|".join(map(re.escape,table))+r")(?![\w.])(?::(\d+)(?:[.:](\d+))?)?",re.I)
    def loc(m):
        return {**table[m[1].lower()],"line":int(m[2]) if m[2] else None,"column":int(m[3]) if m[3] else None}
    def replace(m):
        return table[m[1].lower()]["file"]+(f":{m[2]}" if m[2] else "")+(f":{m[3]}" if m[3] else "")
    lines=[v.strip() for v in raw.splitlines() if v.strip()]
    errors=[v for v in lines if re.search(r"\b(error|fatal)\b",v,re.I)]
    primary=next((v for v in errors if pattern.search(v)),next(iter(errors or lines),"导入失败"))
    where=[loc(m) for m in pattern.finditer(primary)]
    headline=pattern.sub(replace,primary)
    if not where:
        # Some reader versions omit the filename on an error (notably Liberty).
        # An unmatched, whole-line marker means this specific read never finished.
        stages=[v for v in lines if v=="DCV:done" or v.startswith("DCV:read:") and v[9:] in table]
        if stages and stages[-1]!="DCV:done":
            rec=table[stages[-1][9:]]
            row=re.search(r"\bline\s+(\d+)",primary,re.I)
            where=[{**rec,"line":int(row[1]) if row else None,"column":None}]
            headline=rec["file"]+(f":{row[1]}" if row else "")+": "+headline
    return ImportDiagnostic(headline,pattern.sub(replace,raw),where)

def located_guard(src,table,key):
    masked=HDL_MASK.sub(lambda m:re.sub(r"[^\r\n]"," ",m.group()),src)
    hit=re.search(r"\x60\s*include\b|\$(?:readmem[bh]|fopen)\s*\(",masked)
    if hit:
        line=src.count("\n",0,hit.start())+1
        col=hit.start()-src.rfind("\n",0,hit.start())
        loc={**table[key],"line":line,"column":col}
        raise ImportDiagnostic(f"{loc['file']}:{line}:{col}: 请使用自包含源码；不支持 include/readmem/fopen。",locations=[loc])

def import_hdl(sources,libs=None,top="",source_names=None,lib_info=None,existing_interfaces=None,compile_log=None):
    if libs is None:libs=[]
    if not isinstance(sources,list) or not sources: raise ValueError("Select at least one Verilog file")
    if not isinstance(libs,list) or len(sources)+len(libs)>60: raise ValueError("At most 60 selected files")
    if top: name(top)
    source_names=[] if source_names is None else source_names
    if not isinstance(source_names,list):raise ValueError("Invalid source names")
    meta=[] if lib_info is None else lib_info
    groups=lib_groups(libs,meta)
    files={**diagnostic_files("hdl","design","sv",source_names,len(sources)),
           **diagnostic_files("lib","lib","lib",[m.get("file","") if isinstance(m,dict) else "" for m in meta],len(libs))}
    with tempfile.TemporaryDirectory() as d:
        d=Path(d); steps=[]
        if existing_interfaces:
            (d/"existing.json").write_text(json.dumps({"modules":existing_interfaces}),encoding="utf-8")
            steps.append("read_json existing.json")
        for i,lib in enumerate(libs):
            (d/f"lib{i}.lib").write_text(lib,encoding="utf-8")
            steps.extend([f"log DCV:read:lib{i}.lib",f"read_liberty -lib lib{i}.lib","log DCV:done"])
        for i,src in enumerate(sources):
            # Files are explicitly selected. No host include lookup via HTTP imports.
            located_guard(src,files,f"design{i}.sv")
            (d/f"design{i}.sv").write_text(src,encoding="utf-8")
            steps.extend([f"log DCV:read:design{i}.sv",f"read_verilog -sv -noautowire design{i}.sv","log DCV:done"])
        steps.extend(["hierarchy "+("-top "+top if top else "-auto-top"),"proc","write_json graph.json"])
        try:log=yosys("; ".join(steps),d)
        except ValueError as exc:raise tool_diagnostic(str(exc),files) from None
        if compile_log is not None:compile_log.extend(log.splitlines())
        result=json.loads((d/"graph.json").read_text(encoding="utf-8"))
    p=import_json(result,top)
    take_rtl_sources(p,sources,source_names)
    p["cell_groups"]={t:g for t,g in groups.items() if t in result["modules"] and is_standard_cell(p,result["modules"][t])}
    return p
def place_imported_children(p):
    """Seed only new raw imports, never restored projects or stored user geometry.
    A bounded, dependency-free first layout makes leaf schemas legible without
    spawning a Graphviz subprocess for every child. A user can still run auto().
    """
    from collections import defaultdict
    budget=2000
    for n,m in p["design"]["modules"].items():
        cs=m.get("cells",{})
        if n==p["top"] or blackbox(m) or n in p["positions"] or not 1<len(cs)<=min(200,budget):continue
        bits=sum(len(v) for c in cs.values() for v in c["connections"].values())+sum(len(v["bits"]) for v in m["ports"].values())
        if bits>24000:continue
        budget-=len(cs)
        # Multiple drivers / constants / module ports do not establish a
        # single cell predecessor. Ignore them in placement, never in the graph.
        driver={}
        for k,c in cs.items():
            dm=dirs(p,c)
            for pin,bs in c["connections"].items():
                if dm.get(pin)=="output":
                    for b in bs:
                        if type(b) is int:driver[b]=k if driver.get(b,k)==k else None
        deps={k:set() for k in cs}
        for k,c in cs.items():
            dm=dirs(p,c)
            for pin,bs in c["connections"].items():
                if dm.get(pin)=="input":
                    deps[k].update(driver[b] for b in bs if type(b) is int and driver.get(b) not in (None,k))
        # Collapse cycles rather than assigning random per-stage ranks to feedback paths.
        index={};low={};stack=[];active=set();groups=[]
        def component(k):
            index[k]=low[k]=len(index);stack.append(k);active.add(k)
            for j in sorted(deps[k]):
                if j not in index:component(j);low[k]=min(low[k],low[j])
                elif j in active:low[k]=min(low[k],index[j])
            if low[k]==index[k]:
                group=[]
                while True:
                    j=stack.pop();active.remove(j);group.append(j)
                    if j==k:break
                groups.append(sorted(group))
        for k in sorted(cs):
            if k not in index:component(k)
        which={k:i for i,group in enumerate(groups) for k in group};levels={};by_column=defaultdict(list)
        for i,group in enumerate(groups):
            ds={which[j] for k in group for j in deps[k] if which[j]!=i}
            levels[i]=1+max((levels[j] for j in ds),default=-1)
            by_column[levels[i]].extend(group)
        # Median predecessor center is a stable local ordering, not synthesis or rewiring.
        pos={};heights={k:layout_cell_size(p,n,k,c)[1] for k,c in cs.items()}
        for col,keys in sorted(by_column.items()):
            def preferred(k):
                ys=sorted(pos[j][1]+heights[j]/2 for j in deps[k] if j in pos)
                return ys[len(ys)//2] if ys else 0
            y=55
            for k in sorted(keys,key=lambda k:(preferred(k),k)):
                pos[k]=[245+col*272,y]
                y+=heights[k]+64
        p["positions"][n]=pos



def import_json(result,top="",place=True,hydrate_missing=True):
    if not isinstance(result,dict) or not isinstance(result.get("modules"),dict): raise ValueError("Not a Yosys write_json result")
    mods={n:m for n,m in result["modules"].items() if not blackbox(m)}
    if not mods: raise ValueError("No design module found")
    top=top or next((n for n,m in mods.items() if int(m.get("attributes",{}).get("top","0"),2)),next(iter(mods)))
    if top not in mods: raise ValueError("Top module not available: "+top)
    if hydrate_missing:mi.hydrate(sys.modules[__name__],result["modules"])
    p={"version":1,"top":top,"design":result,"positions":{},"revision":0}
    if place and len(mods[top]["cells"])<=600:auto(p,top)
    if place:place_imported_children(p)
    return p
def module(p,n):
    m=p["design"]["modules"].get(n)
    if m is None or not design_module(m): raise ValueError("Unknown design module: "+str(n))
    return m
def create_export(p):
    if p.get("verdi_connectivity_pilot"):raise ValueError("A Verdi RTL snapshot is for browsing and is not a Verilog round trip")
    if mi.missing(p["design"]["modules"][p["top"]]):raise ValueError("缺少顶层 RTL 定义")
    d=copy.deepcopy(p["design"]); mods=d["modules"]
    types={c["type"] for m in mods.values() for c in m["cells"].values()}
    builtin=(types & GATES.keys())-mods.keys()
    missing_types={n for n,m in mods.items() if mi.missing(m)}
    unresolved=sorted((types - mods.keys() - builtin - {x for x in types if x.startswith("$")}) | (types & missing_types))
    for n in missing_types:mods.pop(n)
    with tempfile.TemporaryDirectory() as temp:
        dest=Path(temp)
        (dest/"graph.json").write_text(json.dumps(d),encoding="utf-8")
        yosys("read_json graph.json; write_verilog -noattr -norename output.v",dest)
        s=(dest/"output.v").read_text(encoding="utf-8")
    from rtl_bus_format import format_generated_verilog
    warning="// WARNING: Missing RTL definitions: "+", ".join(unresolved)+"\n" if unresolved else ""
    return {"verilog":warning+format_generated_verilog(s)+"\n"+export_models(builtin),"unresolved":unresolved,"external_cells":sorted(t for t in types if t in mods and blackbox(mods[t]))}
def index_bits(m):
    return max([1]+[b for n in m["netnames"].values() for b in n["bits"] if type(b) is int]+
               [b for c in m["cells"].values() for v in c["connections"].values() for b in v if type(b) is int])+1
def expression(m,text):
    text=text.strip()
    if text=="": return []
    if text.startswith("{") and text.endswith("}"):
        return [b for k in reversed(text[1:-1].split(",")) for b in expression(m,k)]
    if text in m["netnames"]: return m["netnames"][text]["bits"][:]
    if text in m["ports"]: return m["ports"][text]["bits"][:]
    match=re.fullmatch(r"([1-9]\d{0,3})'[bB]([01xXzZ_]+)",text)
    if match:
        data=match[2].lower().replace("_","")
        if len(data)!=int(match[1]): raise ValueError("Sized literal must match digit count")
        return list(reversed(data))
    hit=BIT.fullmatch(text)
    if hit:
        n=m["netnames"].get(hit[1]) or m["ports"].get(hit[1])
        if n:
            a=int(hit[2]); b=int(hit[3] or hit[2]); bits=n["bits"]; off=n.get("offset",0)
            if not all(off<=x<off+len(bits) for x in (a,b)): raise ValueError("Bit selection outside range")
            if a!=b and (a>b)==bool(n.get("upto",0)): raise ValueError("Part-select direction differs from declaration")
            return [bits[(len(bits)-1-(i-off)) if n.get("upto") else (i-off)] for i in range(b,a+(1 if a>=b else -1),1 if a>=b else -1)]
    raise ValueError("Unknown net or unsupported expression: "+text)
def width(p,m,c,k):
    t=c["type"]
    if t in p["design"]["modules"]:
        if mi.missing(p["design"]["modules"][t]) and c["connections"].get(k):return len(c["connections"][k])
        return len(p["design"]["modules"][t]["ports"].get(k,{}).get("bits",[])) or None
    if t in GATES:return GENERIC_WIDTHS.get(t,{}).get(k,1)
    return len(c["connections"].get(k,[])) or None
def port_range(record, allow_default=True):
    """Declaration endpoints for display; never alter the storage/bit order."""
    if not record:return None
    size=len(record.get("bits",[]))
    if not size:return None
    if "offset" not in record and not record.get("upto"):
        if size==1 or not allow_default:return None
        # Yosys omits both attributes for a conventional [N:0] port.
    lo=record.get("offset",0)
    if type(lo) is not int:return None
    hi=lo+size-1
    return [lo,hi] if record.get("upto") else [hi,lo]

def port_xy(xy):
    if not isinstance(xy,list) or len(xy)!=2 or not all(type(v) in (float,int) and -100000<v<1000000 for v in xy):
        raise ValueError("Invalid port coordinates")
    return xy

def visual_number(value, minimum=-99999, maximum=999999):
    if type(value) not in (int,float) or not minimum<=value<=maximum:
        raise ValueError("画布数值超出范围")
    return value

def visual_xy(value):
    if not isinstance(value,list) or len(value)!=2:raise ValueError("画布坐标无效")
    return [visual_number(v) for v in value]

def route_key(edge):
    if not isinstance(edge,list) or len(edge)!=2 or any(not isinstance(end,(list,tuple)) or len(end)!=3 or
            end[0] not in ("p","c","k") or any(not isinstance(v,str) or len(v)>512 for v in end) for end in edge):
        raise ValueError("连线端点无效")
    return json.dumps(edge, ensure_ascii=False, separators=(",",":"))

def route_taps(value,limit):
    # Indices of previously established branch departures, never connections.
    if not isinstance(value,list) or len(value)>limit or any(type(i) is not int or not 0<=i<limit for i in value):
        raise ValueError("分支标记位置无效")
    return list(dict.fromkeys(value))

def route_bend(value):
    # Keep legacy [x, y] geometry readable; new routes preserve their orthogonal tracks.
    if isinstance(value,list):
        return visual_xy(value)
    if not isinstance(value,dict) or value.get("first") not in ("h","v"):
        raise ValueError("走线方向无效")
    tracks=value.get("tracks")
    if not isinstance(tracks,list) or not 1<=len(tracks)<=256:
        raise ValueError("走线中间段数量无效")
    result=dict(first=value["first"],tracks=[visual_number(n) for n in tracks])
    if value.get("free") is True:
        result.update(free=True,taps=route_taps(value.get("taps",[]),len(tracks)+5))
    return result

def junction_marker_map(p,m):
    markers=p.get("net_markers",{})
    if not markers:return {}
    mod=next((n for n in markers if p["design"]["modules"].get(n) is m),None)
    return markers.get(mod,{})

def junction_edges(p,m):
    edges=links(p,m)[0]
    if p.get("net_markers"):
        mod=next((n for n,v in p["design"]["modules"].items() if v is m),None)
        if mod in p["net_markers"]:
            _,edges,_=net_markers.render(sys.modules[__name__],p,m,mod,edges,[None]*len(edges),"")
    return {route_key([a,b]):(a,b,w) for a,b,w in edges}

def junction_value(valid,m,key,value,markers=None):
    if not isinstance(value,dict):raise ValueError("分支接点无效")
    trunk=route_key(value.get("trunk"))
    row=valid.get(key);other=valid.get(trunk)
    if key==trunk or not row or not other or row[0]!=other[0] or row[2]!=other[2]:
        raise ValueError("请选择同一驱动的另一条同网导线")
    def bits(ep):
        t,n,k=ep
        if t=="p":
            # The renderer exposes TAGs as synthetic ports. Compare their resolved
            # ordered conductor bits, never the label or canvas position.
            marker=(markers or {}).get(n) if n==k else None
            if marker is not None:
                return net_markers.bits(m,marker) if marker["kind"]=="tag" else []
            return m["ports"].get(n,{}).get("bits",[])
        if t=="c":return m["cells"][n]["connections"][k]
        return []
    a,b,c=map(bits,(row[0],row[1],other[1]))
    if a!=b or a!=c or len(a)!=row[2] or any(type(x) is not int for x in a):
        raise ValueError("只支持位序一致的完整信号，不合并位选、拼接或不同驱动")
    return {"trunk":json.loads(trunk),"anchor":visual_xy(value.get("anchor"))}

def junction_no_cycle(routes,key,value):
    seen={key}; target=route_key(value["trunk"])
    while target in routes:
        if target in seen:raise ValueError("分支接点不能形成环")
        seen.add(target);target=route_key(routes[target]["trunk"])
    if target in seen:raise ValueError("分支接点不能形成环")

def checked_wire_layout(p,m,entries):
    """Display-only automatic paths. Never infer connectivity from coordinates."""
    if not isinstance(entries,dict) or len(entries)>16384:
        raise ValueError("自动走线缓存格式或数量无效")
    valid=junction_edges(p,m)
    result={}; parents={}; markers=junction_marker_map(p,m)
    for key,rec in entries.items():
        if key not in valid or not isinstance(rec,dict):
            raise ValueError("缓存走线的端点不存在")
        if "stubs" in rec:
            ends=rec["stubs"]
            if not isinstance(ends,list) or len(ends)!=4:raise ValueError("受阻线端点无效")
            result[key]={"stubs":[visual_xy(q) for q in ends]}
            continue
        raw=rec.get("path")
        if not isinstance(raw,list) or not 2<=len(raw)<=256:
            raise ValueError("缓存路径长度无效")
        pts=[visual_xy(q) for q in raw]
        if any(a[0]!=b[0] and a[1]!=b[1] for a,b in zip(pts,pts[1:])):
            raise ValueError("缓存路径必须正交")
        result[key]={"path":pts}
        if "taps" in rec:result[key]["taps"]=route_taps(rec["taps"],len(pts))
        if "trunk" in rec:
            parent=junction_value(valid,m,key,{"trunk":rec["trunk"],"anchor":pts[0]},markers)
            parents[key]=parent
            result[key]["trunk"]=parent["trunk"]
        if rec.get("relaxed") is True:result[key]["relaxed"]=True
    for key,parent in parents.items():junction_no_cycle(parents,key,parent)
    return result

def annotation(value):
    if not isinstance(value,dict): raise ValueError("注释无效")
    kind=value.get("kind")
    if kind not in ("line","rect","ellipse","text"):raise ValueError("未知的图形类型")
    x,y=visual_xy([value.get("x"),value.get("y")])
    w=visual_number(value.get("width"),-10000 if kind=="line" else 8,10000)
    h=visual_number(value.get("height"),-10000 if kind=="line" else 8,10000)
    stroke=visual_number(value.get("stroke",2),.5,12)
    style=value.get("style","solid")
    if style not in ("solid","dash","dot"):raise ValueError("线型无效")
    text=value.get("text","")
    if not isinstance(text,str) or len(text)>1000:raise ValueError("文本最多 1000 字符")
    result=dict(kind=kind,x=x,y=y,width=w,height=h,stroke=stroke,style=style,text=text)
    if kind=="text":
        if "fontSize" in value:result["fontSize"]=visual_number(value["fontSize"],6,144)
        if "showFrame" in value:
            if type(value["showFrame"]) is not bool:raise ValueError("无效的文本边框选项")
            result["showFrame"]=value["showFrame"]
    if kind=="text" and "rotation" in value:
        r=value["rotation"]
        if type(r) is not int or r not in (0,90,180,270):raise ValueError("无效的文本角度")
        if r:result["rotation"]=r
    if "color" in value:
        color=value["color"]
        if not isinstance(color,str) or not re.fullmatch(r"#[0-9a-fA-F]{6}",color):raise ValueError("无效的标注颜色")
        result["color"]=color
    return result

def set_open_wire(p,mod,o):
    """Display-only unfinished geometry. No access to the design/netlist."""
    sid=name(o["id"])
    if len(sid)>80:raise ValueError("悬空线 ID 太长")
    stubs=p.setdefault("open_wires",{}).setdefault(mod,{})
    value=o.get("value")
    if value is None:
        stubs.pop(sid,None);return
    if not isinstance(value,dict) or len(stubs)>=2048 and sid not in stubs:raise ValueError("悬空线数量或格式无效")
    end=value.get("endpoint")
    if isinstance(end,list) and len(end)==2:route_key(end)
    else:route_key([end,end])
    path=value.get("path")
    if not isinstance(path,list) or not 2<=len(path)<=256:raise ValueError("悬空线需要 2–256 个点")
    pts=[visual_xy(q) for q in path]
    if any(a[0]!=b[0] and a[1]!=b[1] for a,b in zip(pts,pts[1:])):raise ValueError("悬空线须正交")
    stubs[sid]={"endpoint":end,"path":pts}

def visual_op(p,mod,m,o):
    k=o["op"]
    if k=="resize_cell":
        if o["cell"] not in m["cells"]:raise ValueError("实例不存在")
        w=visual_number(o["width"],48,3000);h=visual_number(o["height"],35,3000)
        lock=o.get("locked",False)
        if type(lock) is not bool:raise ValueError("比例锁定值无效")
        bucket=p.setdefault("cell_geometry",{}).setdefault(mod,{})
        turn=o.get("rotation",bucket.get(o["cell"],{}).get("rotation",0))
        if type(turn) is not int or turn not in (0,90,180,270):raise ValueError("旋转角度必须为 90 度的整数倍")
        bucket[o["cell"]]=dict(width=w,height=h,locked=lock,**({"rotation":turn} if turn else {}))
    elif k=="route_wire":
        key=route_key(o.get("edge"))
        old=p.setdefault("wire_routes",{}).setdefault(mod,{})
        tracks=p.setdefault("wire_tracks",{}).setdefault(mod,{})
        joins=p.get("wire_junctions",{}).get(mod,{})
        drops=o.get("junction_drops",[])
        if not isinstance(drops,list) or len(drops)>4096 or any(not isinstance(child,str) for child in drops):
            raise ValueError("Invalid visual junction releases")
        for child in drops:
            if child in joins and route_key(joins[child]["trunk"])!=key:
                raise ValueError("Visual junction is not attached to this trunk")
            joins.pop(child,None)
        if o.get("junction") is not None:
            join=junction_value(junction_edges(p,m),m,key,o["junction"],p.get("net_markers",{}).get(mod))
            junction_no_cycle(joins,key,join)
            if len(joins)>=4096 and key not in joins:raise ValueError("分支接点最多 4096 条")
            p.setdefault("wire_junctions",{}).setdefault(mod,{})[key]=join
            old.pop(key,None);tracks.pop(key,None);return
        if o.get("bend") is None:old.pop(key,None);tracks.pop(key,None);joins.pop(key,None);return
        if key not in junction_edges(p,m):raise ValueError("连线已不存在")
        if len(old.keys()|tracks.keys())>=4096 and key not in old and key not in tracks:
            raise ValueError("手动走线最多 4096 条")
        path=route_bend(o["bend"])
        target,other=(old,tracks) if isinstance(path,list) else (tracks,old)
        moves=o.get("junction_moves",{})
        if not isinstance(moves,dict) or len(moves)>4096:
            raise ValueError("Invalid visual junction moves")
        if moves:
            valid=junction_edges(p,m)
            markers=p.get("net_markers",{}).get(mod)
            for child,anchor in moves.items():
                if child not in joins or route_key(joins[child]["trunk"])!=key:
                    raise ValueError("Visual junction is not attached to this trunk")
                updated=junction_value(valid,m,child,{"trunk":o["edge"],"anchor":anchor},markers)
                junction_no_cycle(joins,child,updated)
                joins[child]=updated
        target[key]=path;other.pop(key,None);joins.pop(key,None)
    elif k=="annotation":
        n=name(o["id"])
        if len(n)>80:raise ValueError("图形 ID 太长")
        figures=p.setdefault("figures",{}).setdefault(mod,{})
        if o.get("value") is None:figures.pop(n,None);return
        if len(figures)>=512 and n not in figures:raise ValueError("每个模块最多 512 个图形")
        figures[n]=annotation(o["value"])

def load_visuals(p,raw):
    import cell_replacement
    mi.load(sys.modules[__name__],p,raw)
    cell_replacement.load_overrides(sys.modules[__name__],p,raw)
    net_markers.load(sys.modules[__name__],p,raw)
    aliases=raw.get("cell_display_names",{})
    if not isinstance(aliases,dict):raise ValueError("Invalid cell display names")
    for mod,entries in aliases.items():
        m=module(p,mod)
        if not isinstance(entries,dict) or len(entries)>len(m["cells"]):raise ValueError("Invalid cell display names")
        for cell,value in entries.items():set_cell_display_name(p,m,mod,cell,value)
    for field in ("cell_geometry","wire_routes","wire_tracks","wire_junctions","figures","wire_layout","open_wires"):
        data=raw.get(field,{})
        if not isinstance(data,dict):raise ValueError("画布数据无效")
        for mn,entries in data.items():
            m=module(p,mn)
            if not isinstance(entries,dict):raise ValueError("模块画布数据无效")
            if field=="open_wires":
                for sid,value in entries.items():set_open_wire(p,mn,{"id":sid,"value":value})
            elif field=="wire_layout":
                p.setdefault(field,{})[mn]=checked_wire_layout(p,m,entries)
            elif field=="wire_junctions":
                if len(entries)>4096:raise ValueError("分支接点最多 4096 条")
                valid=junction_edges(p,m) if entries else {}
                markers=p.get("net_markers",{}).get(mn)
                joins={key:junction_value(valid,m,key,value,markers) for key,value in entries.items()}
                for key,value in joins.items():junction_no_cycle(joins,key,value)
                if joins:p.setdefault(field,{})[mn]=joins
            elif field in ("wire_routes","wire_tracks"):
                if len(entries)>4096:raise ValueError("手动走线最多 4096 条")
                valid=set(junction_edges(p,m)) if entries else set()
                for key,bend in entries.items():
                    if key not in valid:raise ValueError("已保存连线端点不存在")
                    path=route_bend(bend)
                    if isinstance(path,list)!=(field=="wire_routes"):raise ValueError("走线存储格式无效")
                    prior=p.get("wire_routes",{}).get(mn,{})
                    if field=="wire_tracks" and len(prior.keys()|entries.keys())>4096:
                        raise ValueError("手动走线最多 4096 条")
                    p.setdefault(field,{}).setdefault(mn,{})[key]=path
            else:
                for n,value in entries.items():
                    if not isinstance(value,dict):raise ValueError("画布对象无效")
                    op=({**value,"op":"resize_cell","cell":n} if field=="cell_geometry" else
                        {"op":"annotation","id":n,"value":value})
                    visual_op(p,mn,m,op)

def remove_port(p,mod,m,port):
    if port not in m["ports"]:
        raise ValueError("端口不存在")
    instances=[(parent,ins,c) for parent,data in p["design"]["modules"].items()
               for ins,c in data.get("cells",{}).items() if c["type"]==mod]
    for parent,ins,c in instances:
        if c.get("connections",{}).get(port):
            raise ValueError(f"上层实例 {parent}.{ins}.{port} 仍有连线，请先断开。")
    for _,_,c in instances:
        c.get("connections",{}).pop(port,None)
        c.get("port_directions",{}).pop(port,None)
    v=m["ports"].pop(port)
    p.get("port_positions",{}).get(mod,{}).pop(port,None)
    p.get("module_pin_layout",{}).get(mod,{}).pop(port,None)
    # Removing an interface pin should not delete the wires still inside this module.
    bits={b for b in v["bits"] if type(b) is int}
    used=any(bits.intersection(net) for c in m["cells"].values() for net in c["connections"].values())
    alias=m["netnames"].get(port)
    tagged=any(r["kind"]=="tag" and r["label"]==port for r in p.get("net_markers",{}).get(mod,{}).values())
    if not used and not tagged and alias and alias["bits"]==v["bits"]:
        m["netnames"].pop(port,None)

def clip_cells(p,mod,names):
    """Bounded same-module clipboard; no external signal or route is copied."""
    if p.get("verdi_connectivity_pilot"):raise ValueError("快照不能复制实例")
    m=module(p,mod)
    if not isinstance(names,list) or not 1<=len(names)<=200 or len(set(names))!=len(names):raise ValueError("请选择 1–200 个实例")
    return [(n,copy.deepcopy(m["cells"][n]),copy.deepcopy(p.get("cell_geometry",{}).get(mod,{}).get(n))) for n in names]

def paste_cells(p,mod,clip,targets):
    if p.get("verdi_connectivity_pilot"):raise ValueError("快照不能粘贴实例")
    m=module(p,mod)
    if not isinstance(targets,list) or len(targets)!=len(clip):raise ValueError("粘贴目标不完整")
    # A copied fragment owns new bits, never bits from its original instance.
    # Shared inputs remain shared within the fragment only. A solitary external
    # bit is disconnected; partly connected vectors retain bit ordering.
    from collections import Counter
    uses=Counter(b for _,c,_ in clip for bits in c["connections"].values() for b in set(bits) if type(b) is int)
    nextbit=max(index_bits(m),1+max((b for v in m["ports"].values() for b in v["bits"] if type(b) is int),default=1)); mapped={}
    for b in sorted(uses):
        mapped[b]=nextbit;nextbit+=1
    wires={}
    for (_,original,geom),dest in zip(clip,targets):
        n=name(dest["name"]);xy=[visual_number(dest[a]) for a in ("x","y")]
        if n in m["cells"]:raise ValueError("粘贴目标实例名已存在")
        c=copy.deepcopy(original)
        for pin,bits in c["connections"].items():
            if all(type(b) is int and uses[b]<2 for b in bits):c["connections"][pin]=[]
            else:
                v=[mapped[b] if type(b) is int else b for b in bits]
                c["connections"][pin]=v
                if v and all(type(b) is int for b in v) and tuple(v) not in wires:
                    prefix=n[:140]+"_"+re.sub(r"[^a-zA-Z0-9_$]","_",pin)[:50]+"_net"
                    alias=prefix;suffix=1
                    while alias in m["netnames"] or alias in m["ports"] or alias in m["cells"]:
                        suffix+=1;alias=f"{prefix}{suffix}"
                    m["netnames"][alias]={"bits":v[:],"hide_name":0,"attributes":{}}
                    wires[tuple(v)]=alias
        c["hide_name"]=0
        m["cells"][n]=c
        p["positions"].setdefault(mod,{})[n]=xy
        if geom:p.setdefault("cell_geometry",{}).setdefault(mod,{})[n]=copy.deepcopy(geom)
    p.get("wire_layout",{}).pop(mod,None)
    return p

# Definitions own their drawings. Instance/pin/port/NET names and the captured
# source text are not module identifiers and must never be search/replaced.
_MODULE_TABLES = ("positions","port_positions","cell_geometry","cell_display_names","cell_symbol_overrides","module_pin_layout","wire_routes","wire_tracks",
                  "wire_junctions","wire_layout","open_wires","net_markers","figures",
                  "symbols","source_views","cell_groups")
_HDL_RESERVED = frozenset("""
accept_on alias always always_comb always_ff always_latch and assert assign assume automatic before begin
bind bins binsof bit break buf bufif0 bufif1 byte case casex casez cell chandle checker class clocking
cmos config const constraint context continue cover covergroup coverpoint cross deassign default
defparam design disable dist do edge else end endcase endchecker endclass endclocking endconfig
endfunction endgenerate endgroup endinterface endmodule endpackage endprimitive endprogram endproperty
endsequence endspecify endtable endtask enum event eventually expect export extends extern final
first_match for force foreach forever fork forkjoin function generate genvar global highz0 highz1 if
iff ifnone ignore_bins illegal_bins implements implies import incdir include initial inout input inside
instance int integer interconnect interface intersect join join_any join_none large let liblist library
local localparam logic longint macromodule matches medium modport module nand negedge nettype new
nexttime nmos nor noshowcancelled not notif0 notif1 null or output package packed parameter pmos posedge
primitive priority program property protected pull0 pull1 pulldown pullup pulsestyle_ondetect
pulsestyle_onevent pure rand randc randcase randsequence rcmos real realtime ref reg reject_on release
repeat restrict return rnmos rpmos rtran rtranif0 rtranif1 s_always s_eventually s_nexttime s_until
s_until_with scalared sequence shortint shortreal showcancelled signed small soft solve specify
specparam static string strong strong0 strong1 struct super supply0 supply1 sync_accept_on sync_reject_on
table tagged task this throughout time timeprecision timeunit tran tranif0 tranif1 tri tri0 tri1 triand
trior trireg type typedef union unique unique0 unsigned until until_with untyped use uwire var vectored
virtual void wait wait_order wand weak weak0 weak1 while wildcard wire with within wor xnor xor
""".split())

def rename_definition(p,old,new):
    if p.get("verdi_connectivity_pilot"):raise ValueError("Verdi 快照不支持重命名模块定义")
    module(p,old)  # excludes black-box/library cells
    if old==new:return p
    mods=p["design"]["modules"]
    if (not isinstance(new,str) or len(new)>100 or not NAME.fullmatch(new) or
        new in _HDL_RESERVED or new in {"__proto__","prototype","constructor"}):
        raise ValueError("请输入有效的 Verilog 模块名，长度不超过 100，且不是保留字")
    if new in mods or new in GATES or any(c["type"]==new for m in mods.values() for c in m["cells"].values()):
        raise ValueError("名称已被模块、单元或外部实例类型占用")
    p["design"]["modules"]={new if n==old else n:m for n,m in mods.items()}
    if p["top"]==old:p["top"]=new
    for m in mods.values():
        for c in m["cells"].values():
            if c["type"]==old:c["type"]=new
    for key in _MODULE_TABLES:
        bucket=p.get(key,{})
        if old in bucket:bucket[new]=bucket.pop(old)
    return p

def set_cell_display_name(p,m,mod,cell,value):
    if cell not in m["cells"] or not isinstance(value,str) or len(value)>200 or any(ord(c)<32 or ord(c)==127 for c in value):
        raise ValueError("Invalid cell display name")
    bucket=p.setdefault("cell_display_names",{}).setdefault(mod,{})
    if value.strip():bucket[cell]=value.strip()
    else:bucket.pop(cell,None)

def apply(p,mod,ops):
    if not isinstance(ops,list) or not 1<=len(ops)<=250: raise ValueError("Supply 1–250 operations")
    if all(o.get("op")=="promote_pin" for o in ops) and module(p,mod).get("attributes",{}).get("digital_canvas_wrapper")=="1":
        ops=[dict(op="wrapper_promote",items=[dict(kind="pin",cell=o["cell"],pin=o["pin"],name=o.get("name")) for o in ops])]
    if any(o.get("op") in ("wrapper_create","wrapper_promote") for o in ops):
        if len(ops)!=1 or p.get("verdi_connectivity_pilot"):
            raise ValueError("Wrapper 操作须在可编辑工程中作为单独事务提交")
        o=ops[0]
        m=module(p,mod)
        if mi.missing(m): raise ValueError("不能编辑未解析的模块")
        if o["op"]=="wrapper_create":
            import wrapper_create
            return wrapper_create.perform(sys.modules[__name__],p,o)
    if any(o.get("op") in ("set_top","delete_module") for o in ops):
        if len(ops)!=1 or p.get("verdi_connectivity_pilot"):
            raise ValueError("层级管理需要单独提交到可编辑工程")
        o=ops[0];target=o.get("target");m=module(p,target)
        modules=p["design"]["modules"]
        if o["op"]=="set_top":
            if mi.missing(m):raise ValueError("缺少 RTL 的占位模块不能设为顶层")
            if target==p["top"]:return p
            for n,d in modules.items():
                d.setdefault("attributes",{}).pop("top",None)
                if n==target:d["attributes"]["top"]="1"
            p["top"]=target
        else:
            if target==p["top"]:raise ValueError("不能删除当前顶层，请先设置其他模块为顶层")
            references=[n+"."+inst for n,d in modules.items() for inst,c in d.get("cells",{}).items() if c["type"]==target]
            if references:raise ValueError("模块仍被 "+str(len(references))+" 个实例引用，请先删除或替换实例："+", ".join(references[:5]))
            modules.pop(target)
            for key in _MODULE_TABLES:p.get(key,{}).pop(target,None)
        return p
    if any(o.get("op")=="edit_module_interface" for o in ops):
        if len(ops)!=1:raise ValueError("请单独提交模块引脚编辑")
        return mi.edit(sys.modules[__name__],p,ops[0])
    if any(o.get("op")=="replace_generic_cell" for o in ops):
        if len(ops)!=1:raise ValueError("Replace one cell per transaction")
        import cell_replacement
        return cell_replacement.replace(sys.modules[__name__],p,mod,ops[0])
    if any(o.get("op")=="rename_port" for o in ops):
        if len(ops)!=1:raise ValueError("请单独提交重命名端口操作")
        if p.get("verdi_connectivity_pilot"):raise ValueError("只读快照不能重命名端口")
        import manager_rename_port
        return manager_rename_port.rename(sys.modules[__name__],p,mod,ops[0]["port"],ops[0]["name"])
    if any(o.get("op")=="rename_module" for o in ops):
        if len(ops)!=1:raise ValueError("请单独提交重命名模块操作")
        return rename_definition(p,mod,ops[0].get("name"))
    if any(o.get("op")=="manager_connect" for o in ops):
        if len(ops)!=1:raise ValueError("Connect one pair per transaction")
        import manager_wiring
        pair=ops[0]
        ops=manager_wiring.plan(sys.modules[__name__],p,mod,pair["source"],pair["target"])
    matcher=any(o.get("op")=="manager_match" for o in ops)
    if matcher:
        if p.get("verdi_connectivity_pilot") or not all(o.get("op")=="manager_match" for o in ops):
            raise ValueError("同名自动连接只接受单一可编辑模块的一批匹配项")
        import manager_workbench
        manager_workbench.match(p,mod,ops)
    m=module(p,mod); pos=p["positions"].setdefault(mod,{})
    if mi.missing(m) and any(o["op"] not in ("move_port","annotation","source_view","fill_shell") for o in ops):
        raise ValueError("此子模块尚未导入 RTL；请编辑模块接口或导入实际定义。")
    # The multi-port dialog alternates port and move_port. Consecutive new
    # conductors can continue the allocator cursor; other operations may change
    # the high-water mark. Never keep it outside this apply() transaction.
    next_new_bit=None
    for o in ops:
        k=o["op"]
        if k not in ("port","net","move_port"):next_new_bit=None
        if p.get("verdi_connectivity_pilot") and k not in ("move","move_port","layout","symbol","source_view","resize_cell","route_wire","annotation"):
            raise ValueError("Verdi RTL snapshot is read-only; positions and symbols can be changed")
        if k=="manager_match":
            continue  # The entire preview selection was validated above.
        elif k=="wrapper_promote":
            import wrapper_ports
            wrapper_ports.promote(p,mod,o["items"])
        elif k=="manager_set_net":
            import manager_workbench
            manager_workbench.set_net(p,mod,o)
        elif k in ("create_shell","fill_shell"):
            import shell_ops; shell_ops.perform(sys.modules[__name__],p,mod,o)
        elif k=="add_bus_hub":
            net_markers.prune(sys.modules[__name__],p,m,mod)
            import bus_hub
            bus_hub.add(sys.modules[__name__],p,m,mod,o)
        elif k=="module":
            n=name(o["name"])
            if n in p["design"]["modules"] or n in GATES: raise ValueError("Module already exists")
            p["design"]["modules"][n]=pad()
        elif k in ("add_net_marker","bind_net_marker","orient_net_tag","bind_net_tag_wire"):
            net_markers.operation(sys.modules[__name__],p,m,mod,o)
        elif k in ("port","net"):
            if any("wire_bits" in tag for tag in p.get("net_markers",{}).get(mod,{}).values()):
                net_markers.prune(sys.modules[__name__],p,m,mod)
            n=name(o["name"]); w=o.get("width",1)
            if type(w) is not int or not 1<=w<=4096: raise ValueError("Width must be 1–4096")
            if n in m["netnames"] or n in m["ports"]: raise ValueError("Net or port already exists")
            shape={}
            declared=o.get("range")
            if declared is not None:
                if k!="port" or not isinstance(declared,str):raise ValueError("Only ports support a declaration range")
                match=re.fullmatch(r"\[\s*(-?\d{1,10})\s*:\s*(-?\d{1,10})\s*\]",declared)
                if not match:raise ValueError("Invalid port declaration range")
                a,b=map(int,match.groups())
                if not all(-(2**31)<=x<2**31 for x in (a,b)) or abs(a-b)+1!=w:raise ValueError("Port range and width mismatch")
                shape={"offset":min(a,b),"upto":int(a<b)}
            i=index_bits(m) if next_new_bit is None else next_new_bit
            next_new_bit=i+w
            v=list(range(i,next_new_bit));m["netnames"][n]={"bits":v,"hide_name":0,"attributes":{},**shape}
            if k=="port":
                direction=o.get("direction")
                if direction not in ("input","output","inout"): raise ValueError("Invalid port direction")
                m["ports"][n]={"bits":v,"direction":direction,**shape}
        elif k=="promote_pin":
            import manager_promote
            if m.get("attributes",{}).get("digital_canvas_wrapper")=="1":
                raise ValueError("Wrapper 引出请单独提交")
            manager_promote.promote(sys.modules[__name__],p,mod,o["cell"],o["pin"],o.get("name"))
        elif k=="standard_cell":
            add_standard_cell(p,o["name"],o.get("ports"))
        elif k=="remove_standard_cell":
            remove_standard_cell(p,o["type"])
        elif k=="open_wire":
            set_open_wire(p,mod,o)
        elif k in ("resize_cell","route_wire","annotation"):
            visual_op(p,mod,m,o)
        elif k=="set_cell_display_name":
            set_cell_display_name(p,m,mod,o["cell"],o["value"])
        elif k=="rename_cell":
            old=o["cell"]; new=name(o["name"])
            if old not in m["cells"]:raise ValueError("实例不存在")
            if old==new:continue
            if new in _HDL_RESERVED or new in {"__proto__","prototype","constructor"} or any(new in m.get(k,{}) for k in ("ports","netnames","memories")):
                raise ValueError("Invalid Verilog instance name or identifier already in use")
            if new in m["cells"]:raise ValueError("实例名已存在")
            m["cells"]={new if label==old else label: c for label,c in m["cells"].items()}
            for mr in p.get("net_markers",{}).get(mod,{}).values():
                for ep in mr["ends"]:
                    if ep[0]=="c" and ep[1]==old:ep[1]=new
            for positions in (pos,p.get("cell_geometry",{}).get(mod,{}),p.get("cell_display_names",{}).get(mod,{}),p.get("cell_symbol_overrides",{}).get(mod,{})):
                if old in positions:positions[new]=positions.pop(old)
            for field in ("wire_routes","wire_tracks"):
                routes=p.get(field,{}).get(mod,{})
                for key in list(routes):
                    endpoints=json.loads(key)
                    for end in endpoints:
                        if end[0]=="c" and end[1]==old:end[1]=new
                    newkey=route_key(endpoints)
                    if key!=newkey:routes[newkey]=routes.pop(key)
            joins=p.get("wire_junctions",{}).get(mod,{})
            if joins:
                def rename_edge(edge):
                    return [[kind,new if kind=="c" and label==old else label,pin] for kind,label,pin in edge]
                p["wire_junctions"][mod]={route_key(rename_edge(json.loads(key))):
                    {**join,"trunk":rename_edge(join["trunk"])} for key,join in joins.items()}
        elif k=="cell":
            n=name(o["name"]); t=o["type"]
            if n in m["cells"]: raise ValueError("Cell already exists")
            if t not in GATES and t not in p["design"]["modules"]: raise ValueError("Unknown cell type")
            # A module must not instantiate itself (directly or transitively).
            pending=[t]; seen=set()
            while pending:
                q=pending.pop()
                if q==mod: raise ValueError("Recursive module instantiation")
                if q in seen: continue
                seen.add(q);pending.extend(c["type"] for c in p["design"]["modules"].get(q,{}).get("cells",{}).values())
            c={"type":t,"hide_name":0,"parameters":{},"attributes":{},"connections":{}}
            c["port_directions"]=dirs(p,c); m["cells"][n]=c
            if "center" in o:
                cx,cy=visual_xy(o["center"])
                w,h=layout_cell_size(p,mod,n,c)
                pos[n]=[max(-99999,cx-w/2),max(-99999,cy-h/2)]
            else:
                pos[n]=[float(o.get("x",260)),float(o.get("y",70+32*len(m["cells"])))]
        elif k=="move":
            if o["cell"] not in m["cells"]: raise ValueError("Cell missing")
            xy=[float(o["x"]),float(o["y"])]
            if not all(-100000 < x < 1000000 for x in xy): raise ValueError("Coordinate outside canvas")
            pos[o["cell"]]=xy
        elif k=="remove_port":
            marks=p.get("net_markers",{}).get(mod,{})
            if o["port"] in marks:del marks[o["port"]]
            else:remove_port(p,mod,m,o["port"])
        elif k=="move_port":
            port=o["port"]
            if port in p.get("net_markers",{}).get(mod,{}):
                p["net_markers"][mod][port]["xy"]=visual_xy([o["x"],o["y"]]);continue
            if port not in m["ports"]: raise ValueError("Port missing")
            xy=port_xy([o["x"],o["y"]])
            p.setdefault("port_positions",{}).setdefault(mod,{})[port]=xy
        elif k=="connect_slice":
            import bus_slice_wire
            bus_slice_wire.connect_slice(sys.modules[__name__],p,mod,o)
        elif k=="connect":
            c=m["cells"][o["cell"]]; pin=o["pin"]; d=dirs(p,c)
            if pin not in d and pin not in c["connections"]: raise ValueError("Unknown pin")
            b=expression(m,o["net"]); w=width(p,m,c,pin)
            if b and w and len(b)!=w: raise ValueError(f"Width mismatch: {len(b)} vs {w}")
            if d.get(pin)=="output" and any(type(x) is not int for x in b): raise ValueError("Cannot drive a constant")
            if o.get("undriven") is True and d.get(pin)=="output" and b:
                wanted=set(b)
                busy=any(wanted.intersection(port["bits"]) for port in m["ports"].values()
                         if port["direction"] in ("input","inout"))
                if not busy:
                    for other in m["cells"].values():
                        other_dirs=dirs(p,other)
                        if any(other_dirs.get(k)=="output" and (other is not c or k!=pin)
                               and wanted.intersection(bits) for k,bits in other["connections"].items()):
                            busy=True
                            break
                if busy:raise ValueError("目标网络已有驱动端；没有接入第二个输出。")
            if b: c["connections"][pin]=b
            else: c["connections"].pop(pin,None)
        elif k=="disconnect_wire":disconnect_wire(p,m,o["edge"])
        elif k=="replace_wire_source":replace_wire_source(p,m,o["edge"],o["source"])
        elif k=="replace_wire_load":replace_wire_load(p,m,o["edge"],o["load"])
        elif k=="remove_cell":
            del m["cells"][o["cell"]]; pos.pop(o["cell"],None)
            p.get("cell_geometry",{}).get(mod,{}).pop(o["cell"],None)
            p.get("cell_display_names",{}).get(mod,{}).pop(o["cell"],None)
            p.get("cell_symbol_overrides",{}).get(mod,{}).pop(o["cell"],None)
        elif k=="rename_cell_group":rename_cell_group(p,o["old"],o["new"])
        elif k=="source_view":set_source(p,o.get("target",mod),o.get("value"))
        elif k=="symbol":bind_symbol(p,o["type"],o.get("value"))
        elif k=="layout":
            reset=o.get("reset_routes",False)
            if type(reset) is not bool:raise ValueError("无效的自动走线选项")
            if reset:
                for field in ("wire_routes","wire_tracks","wire_junctions"):
                    p.get(field,{}).pop(mod,None)
            auto(p,mod,o.get("engine","auto"))
        else: raise ValueError("Unknown operation: "+str(k))
    net_markers.prune(sys.modules[__name__],p,m,mod)
    stubs=p.get("open_wires",{}).get(mod,{})
    for o in ops:
        if o["op"] not in ("remove_port","remove_cell","rename_cell"):continue
        kind="p" if o["op"]=="remove_port" else "c"
        label=o.get("port") if kind=="p" else o.get("cell")
        for sid,stub in list(stubs.items()):
            ep=stub["endpoint"]; ends=ep if isinstance(ep[0],list) else [ep]
            for terminal in ends:
                if terminal[:2]!=[kind,label]:continue
                if o["op"]=="rename_cell":terminal[1]=o["name"]
                else:stubs.pop(sid,None)
    routes=[p.get(field,{}).get(mod,{}) for field in ("wire_routes","wire_tracks")]
    if any(routes) and any(o["op"] in ("wrapper_promote","manager_set_net","manager_match","bind_net_marker","connect","disconnect_wire","replace_wire_source","replace_wire_load","remove_cell","remove_port") for o in ops):
        valid=set(junction_edges(p,m))
        for bucket in routes:
            for key in bucket.keys()-valid:del bucket[key]
    joins=p.get("wire_junctions",{}).get(mod,{})
    if joins and any(o["op"] in ("wrapper_promote","manager_set_net","manager_match","bind_net_marker","connect","disconnect_wire","replace_wire_source","replace_wire_load","remove_cell","remove_port") for o in ops):
        valid_junctions=junction_edges(p,m)
        markers=p.get("net_markers",{}).get(mod)
        for key in list(joins):
            try:junction_value(valid_junctions,m,key,joins[key],markers)
            except ValueError:del joins[key]
    # Preserve the supplied layout for a single route edit, or for a new
    # connection and its explicitly placed branch in one undo unit.
    last=ops[-1]
    plot=last["op"] in ("route_wire","replace_wire_source","replace_wire_load") and "wire_layout" in last
    if plot and all(o["op"] in ("open_wire","bind_net_marker","net","connect","replace_wire_source") for o in ops[:-1]):
        p.setdefault("wire_layout",{})[mod]=checked_wire_layout(p,m,last["wire_layout"])
    elif any(o["op"]=="symbol" for o in ops):
        p.pop("wire_layout",None)
    elif all(o["op"] in ("wrapper_promote","manager_match","manager_set_net","promote_pin","add_bus_hub") for o in ops):
        # Existing display geometry and unaffected user-drawn branches do not need rerouting.
        layouts=p.get("wire_layout",{}).get(mod,{})
        if layouts:
            valid=junction_edges(p,m)
            for key,row in list(layouts.items()):
                if key not in valid or ("trunk" in row and route_key(row["trunk"]) not in valid):
                    del layouts[key]
    elif any(o["op"] not in ("open_wire","annotation","source_view") for o in ops):
        p.get("wire_layout",{}).pop(mod,None)
    return p

def replace_wire_load(p,m,edge,replacement):
    """Move only the active complete branch to one free compatible input."""
    route_key(edge);route_key([edge[0],replacement])
    driver,old=map(tuple,edge);new=tuple(replacement)
    if old==new:return
    if old[0]!="c" or new[0]!="c":raise ValueError("终点只可移到未占用的实例输入")
    hits=[(a,w) for a,b,w in links(p,m)[0] if b==old]
    if len(hits)!=1 or hits[0][0]!=driver:raise ValueError("旧连接不是完整的单驱动连线")
    if driver[0]=="c":
        c=m["cells"][driver[1]]
        source=c["connections"].get(driver[2],[]) if dirs(p,c).get(driver[2])=="output" else []
    elif driver[0]=="p" and driver[1]==driver[2] and m["ports"][driver[1]]["direction"]=="input":
        source=m["ports"][driver[1]]["bits"]
    else:source=[]
    w=hits[0][1];a=m["cells"][old[1]];b=m["cells"][new[1]];bits=a["connections"].get(old[2],[])
    if (not source or bits!=source or len(bits)!=w or len(set(bits))!=w or any(type(x) is not int for x in bits)
        or dirs(p,a).get(old[2])!="input" or dirs(p,b).get(new[2])!="input"
        or width(p,m,a,old[2])!=w or width(p,m,b,new[2])!=w or b["connections"].get(new[2])):
        raise ValueError("需位序一致的完整旧连接，以及同位宽且未连线的新输入")
    a["connections"].pop(old[2]);b["connections"][new[2]]=bits.copy()


def replace_wire_source(p,m,edge,replacement):
    """Change one complete load, never repoint the net or other loads."""
    route_key(edge)
    source,dest=map(tuple,edge)
    route_key([replacement,edge[1]])
    new=tuple(replacement)
    if dest[0]!="c":raise ValueError("只能更换实例输入引脚的完整连接；输出端口请在检查器中编辑")
    if source==new:return
    hits=[(driver,w) for driver,load,w in links(p,m)[0] if load==dest]
    if len(hits)!=1 or hits[0][0]!=source:
        raise ValueError("旧连接不存在，或该输入含多驱动、拼接或位选。未修改任何连接。")
    w=hits[0][1]
    cell=m["cells"].get(dest[1],{})
    old=cell.get("connections",{}).get(dest[2],[])
    if dirs(p,cell).get(dest[2])!="input" or len(old)!=w or width(p,m,cell,dest[2])!=w:
        raise ValueError("需选择单驱动、完整连接的实例输入引脚")
    def driver(ep):
        kind,n,k=ep
        if kind=="p" and k==n:
            port=m["ports"].get(n,{})
            if port.get("direction")=="input":return port["bits"],len(port["bits"]),None
        if kind=="c" and n in m["cells"]:
            c=m["cells"][n]
            if dirs(p,c).get(k)=="output":return c["connections"].get(k,[]),width(p,m,c,k),c
        raise ValueError("新旧起点必须是模块输入端口或实例输出引脚")
    prior,pw,_=driver(source)
    if old!=prior or pw!=w or len(set(old))!=w or any(type(x) is not int for x in old):
        raise ValueError("旧连接不是位序一致的完整信号；请在检查器中编辑")
    bits,nw,out=driver(new)
    if nw!=w or (bits and (len(bits)!=w or len(set(bits))!=w or any(type(x) is not int for x in bits))):
        raise ValueError("新起点必须提供位宽相同、无常量的完整信号")
    if bits:
        wanted=set(bits)
        for n,port in m["ports"].items():
            if ("p",n,n)!=new and port["direction"] in ("input","inout") and wanted.intersection(port["bits"]):
                raise ValueError("新网络存在其他驱动或双向端口，未修改连接")
        for n,c in m["cells"].items():
            ds=dirs(p,c)
            for k,vec in c["connections"].items():
                if ("c",n,k)!=new and ds.get(k)!="input" and wanted.intersection(vec):
                    raise ValueError("新网络存在其他驱动或方向不明的引脚，未修改连接")
    else:
        if out is None:raise ValueError("新起点没有可连接的网络")
        start=index_bits(m);bits=list(range(start,start+w))
        n=len(m["netnames"])+1
        while "net_"+str(n) in m["netnames"] or "net_"+str(n) in m["ports"]:n+=1
        m["netnames"]["net_"+str(n)]={"bits":bits.copy(),"hide_name":0,"attributes":{}}
        out["connections"][new[2]]=bits.copy()
    cell["connections"][dest[2]]=bits.copy()


def disconnect_wire(p,m,edge):
    # An SVG segment is not a net driver; disconnect the selected endpoint only.
    if not isinstance(edge,list) or len(edge)!=2 or any(
        not isinstance(end,list) or len(end)!=3 or any(not isinstance(x,str) for x in end) for end in edge
    ):raise ValueError("无效的连线")
    source,dest=map(tuple,edge)
    incoming=[(a,w) for a,b,w in links(p,m)[0] if b==dest]
    hits=[w for a,w in incoming if a==source]
    if not hits:raise ValueError("这条连接已不存在，请刷新画布")
    if len(incoming)!=1:raise ValueError("此引脚的连接由多段位选或多个驱动组成，请在检查器中明确修改")
    overlap=hits[0]
    kind,label,pin=dest
    if kind=="c":
        cell=m["cells"][label]
        bits=cell["connections"].get(pin,[])
        if dirs(p,cell).get(pin)!="input" or len(bits)!=overlap:
            raise ValueError("只能直接删除完整的输入引脚连线；位选或双向引脚请在检查器中编辑")
        cell["connections"].pop(pin)
        return
    if kind=="p" and source[0]=="c":
        port=m["ports"][label];driver=m["cells"][source[1]]
        bits=driver["connections"].get(source[2],[])
        if port["direction"]!="output" or dirs(p,driver).get(source[2])!="output" or len(bits)!=overlap or bits!=port["bits"]:
            raise ValueError("输出端口与源引脚不是完整的一条连接，请在检查器中修改")
        wanted=set(bits)
        for n,other in m["ports"].items():
            if n!=label and wanted.intersection(other["bits"]):
                raise ValueError("该输出网络还有其他端口，未断开驱动")
        for n,other in m["cells"].items():
            for k,vec in other["connections"].items():
                if (n,k)!=(source[1],source[2]) and wanted.intersection(vec):
                    raise ValueError("该输出网络还有其他引脚，未断开驱动")
        driver["connections"].pop(source[2])
        return
    raise ValueError("该连线不是独立的可编辑引脚连接；未修改网络")

def links(p,m,show_unknown=False):
    # Bit identity defines connectivity, including part-selects and aliases.
    src={}; dst={}; unknown={}
    def add(table,bs,ep):
        for b in set(bs): table.setdefault(b,[]).append(ep)
    for n,v in m["ports"].items():
        d=v["direction"]; ep=("p",n,n)
        if d in ("input","inout"):add(src,v["bits"],ep)
        if d=="output":add(dst,v["bits"],ep)
    for n,c in m["cells"].items():
        dm=dirs(p,c)
        for k,v in c["connections"].items():
            d=dm.get(k); ep=("c",n,k)
            table=src if d=="output" else dst if d in ("input","inout") else unknown
            add(table,v,ep)
    pairs={}
    for b,targets in dst.items():
        candidates=src.get(b,[])
        if isinstance(b,str):candidates=[("k",b,b)]
        for s in candidates:
            for t in targets:
                if s!=t: pairs[(s,t)]=pairs.get((s,t),0)+1
    if show_unknown:
        # Visual-only edges for unresolved direction, based exclusively on
        # shared conductor bits. They do not enter driver/load checks.
        for bit,ends in unknown.items():
            candidates=src.get(bit,[])
            if isinstance(bit,str):candidates=[("k",bit,bit)]
            if candidates:
                for s in candidates:
                    for z in ends:
                        if s!=z:pairs[(s,z)]=pairs.get((s,z),0)+1
            else:
                root=ends[0]
                for z in [*ends[1:],*dst.get(bit,[])]:
                    if root!=z:pairs[(root,z)]=pairs.get((root,z),0)+1
    return [(s,t,w) for (s,t),w in pairs.items()],unknown
# Display metadata only: raw bits, net names, parameters and Verilog stay untouched.
_RTL_COMPARE = {t: "CMP_"+t[1:].upper() for t in
                ("$eq", "$ne", "$eqx", "$nex", "$lt", "$le", "$gt", "$ge")}
_RTL_SCALAR_GATES = {"$and":"AND", "$or":"OR", "$xor":"XOR", "$xnor":"XNOR", "$not":"NOT",
                     "$logic_and":"AND", "$logic_or":"OR", "$logic_not":"NOT"}

def rtl_symbol(p, cell, direction=None):
    typ=cell["type"]
    # Only an internal live scope can supply this display metadata.
    npi=p.get("_live_view_symbols",{}).get(typ)
    if isinstance(npi,dict) and npi.get("native") is True:
        return {**npi,"inputs":npi["inputs"]}
    if not typ.startswith("$") or typ in p["design"]["modules"] or typ in p.get("symbols",{}):
        return None
    direction=dirs(p,cell) if direction is None else direction
    bits=cell["connections"]
    ps=cell.get("parameters",{})
    def param(k):
        value=ps.get(k)
        return int(value,2) if isinstance(value,str) and re.fullmatch(r"[01]+",value) else value if type(value) is int and value>=0 else None
    def signature(ins, out):
        return set(bits)==set((*ins,out)) and direction.get(out)=="output" and all(direction.get(k)=="input" for k in ins)
    def shape(kind, ins, **extra):
        return dict(kind=kind,inputs=ins,**extra)
    def w(pin):
        return len(bits.get(pin,[]))
    if typ=="$mux" and signature(["A","B","S"],"Y") and w("S")==1 and w("A")==w("B")==w("Y")>0:
        return shape("MUX",["A","B","S"])
    if typ in _RTL_COMPARE and signature(["A","B"],"Y") and w("Y")==1 and w("A")>0 and w("B")>0:
        return shape(_RTL_COMPARE[typ],["A","B"],signed=param("A_SIGNED")==param("B_SIGNED")==1)
    if typ in _RTL_SCALAR_GATES:
        inputs=["A"] if typ in ("$not","$logic_not") else ["A","B"]
        if signature(inputs,"Y") and all(w(k)==1 for k in [*inputs,"Y"]):
            return shape(_RTL_SCALAR_GATES[typ],inputs)
    clock=param("CLK_POLARITY"); width=w("Q")
    if clock not in (0,1) or not width or w("D")!=width or w("CLK")!=1:return None
    base=["D","CLK"]
    if typ=="$dff" and signature(base,"Q"):
        return shape("DFF" if clock else "DFFN",base)
    if clock!=1:return None
    if typ=="$dffe" and signature(base+["EN"],"Q") and param("EN_POLARITY")==1 and w("EN")==1:
        return shape("DFFE",base+["EN"])
    if typ in ("$adff","$sdff"):
        rst="ARST" if typ=="$adff" else "SRST"
        if not signature(base+[rst],"Q") or w(rst)!=1:return None
        val=ps.get(rst+"_VALUE")
        if isinstance(val,str):
            if len(val)!=width or not re.fullmatch(r"[01]+",val):return None
            zeros=all(ch=="0" for ch in val); ones=all(ch=="1" for ch in val)
        else:
            zeros=type(val) is int and val==0; ones=type(val) is int and val>=0 and val.bit_length()==width and val.bit_count()==width
        pol=param(rst+"_POLARITY")
        if typ=="$adff" and pol==0 and zeros:return shape("DFFR",base+[rst],pin_roles={rst:"RST_N"})
        if typ=="$adff" and pol==1 and zeros:return shape("DFFRH",base+[rst],pin_roles={rst:"RST"})
        if typ=="$adff" and pol==0 and ones:return shape("DFFSET",base+[rst],pin_roles={rst:"SET_N"})
        if typ=="$sdff" and pol==0 and zeros:return shape("DFFSYNC",base+[rst],pin_roles={rst:"RST_N"})
    # Do not equate $dffsr, $adffe, $sdffce, mixed reset values, etc. with stock variants.
    return None

def layout_symbol(p,cell,scope=None,instance=None):
    override=p.get("cell_symbol_overrides",{}).get(scope,{}).get(instance)
    if override:
        shape=override["shape"]
        return shape,shape["kind"],{"kind":shape["kind"],"inputs":[k for k in override["pins"] if dirs(p,cell).get(k)=="input"],
                                    "pin_roles":override["roles"]}
    typ=cell["type"]
    symbol=p.get("symbols",{}).get(typ,{})
    inferred=rtl_symbol(p,cell)
    return symbol, symbol.get("kind") or (typ[4:] if typ in GATES else (inferred or {}).get("kind","")), inferred


def layout_cell_size(p,n,label,cell):
    shape=p.get("cell_geometry",{}).get(n,{}).get(label)
    if shape:return (shape["height"],shape["width"]) if shape.get("rotation",0)%180 else (shape["width"],shape["height"])
    if p["design"]["modules"].get(cell["type"],{}).get("attributes",{}).get("dcv_bus_hub")=="1":
        import bus_hub
        return bus_hub.compact_size(sum(v=="input" for v in dirs(p,cell).values()))
    _,kind,_=layout_symbol(p,cell,n,label)
    if kind.startswith("CMP_"):return 136,88
    if kind.startswith("DFF"):
        return 112,164 if kind in ("DFFRS","DFFSCAN") else 136 if kind=="DFFR" else 144
    directions=dirs(p,cell)
    pins=list(dict.fromkeys([*directions,*cell["connections"]]))
    outputs=sum(directions.get(k)=="output" for k in pins)
    return 170,max(70,48+20*max(outputs,len(pins)-outputs))

def layout_pin_y(p,cell,pin,height,scope=None,instance=None):
    """Mirror the symbol renderer's normalized pin row, then scale to actual height."""
    symbol,kind,inferred=layout_symbol(p,cell,scope,instance)
    anchor=p.get("module_pin_layout",{}).get(cell["type"],{}).get(pin)
    if anchor:return 0 if anchor["side"]=="top" else height if anchor["side"]=="bottom" else height*anchor["offset"]/100
    direction=dirs(p,cell)
    override=p.get("cell_symbol_overrides",{}).get(scope,{}).get(instance)
    pins=list(dict.fromkeys([*(override["pins"] if override else []),*direction,*cell["connections"]]))
    left=[k for k in pins if direction.get(k)!="output"]
    right=[k for k in pins if direction.get(k)=="output"]
    if inferred:
        order={k:i for i,k in enumerate(inferred.get("inputs",[]))}
        left.sort(key=lambda k:order.get(k,len(order)))
    if kind=="MUX" and set(left)<=set("A B S".split()):
        left.sort(key="A B S".split().index)
    if kind.startswith("DFF") and not inferred:
        def role(k):
            key=k.upper()
            if key in {"D","DATA"}:return 0
            if key in {"CK","CLK","CLOCK","CP"}:return 1
            if key in {"RSTN","RST_N","RESETN","RESET_N","RN"}:return 2
            return 3
        left.sort(key=role)
    side=pin in right
    if p["design"]["modules"].get(cell["type"],{}).get("attributes",{}).get("dcv_bus_hub")=="1":
        import bus_hub
        left.sort(key=lambda k:int(k[1:]) if re.fullmatch(r"I[0-9]+",k) else 999)
        if pin in left or side:
            return bus_hub.compact_pin_y(len(left),0 if side else left.index(pin),side)*height/bus_hub.compact_size(len(left))[1]
    group=right if side else left
    if pin not in group:return height/2
    idx=group.index(pin)
    nominal=max(70,48+20*max(len(left),len(right)))
    if kind=="custom":
        anchor=symbol.get("anchors",{}).get(pin,100*(idx+1)/(len(group)+1))
        if symbol.get("placement")=="exact":
            if isinstance(anchor,dict):
                return 0 if anchor["side"]=="top" else height if anchor["side"]=="bottom" else height*anchor["offset"]/100
            return height*anchor/100
        return (38+anchor*(nominal-49)/100)*height/nominal
    expanded=bool(re.fullmatch(r"MUX(4|8|16)|(AND|NAND|OR|NOR|XOR|XNOR)[34]",kind))
    mid=47+10*(len(left)-1) if expanded else 47+(10 if kind and not kind.startswith("DFF") and len(left)>1 else 0)
    return (mid if (kind and side) else 47+20*idx)*height/nominal

def separated_rows(wanted,step=26):
    # Pool adjacent violating rows; this minimizes movement while leaving space.
    blocks=[]
    for i,y in enumerate(wanted):
        blocks.append([y-i*step,1])
        while len(blocks)>1 and blocks[-2][0]/blocks[-2][1]>blocks[-1][0]/blocks[-1][1]:
            current=blocks.pop()
            blocks[-1][0]+=current[0];blocks[-1][1]+=current[1]
    levels=[max(34,total/count) for total,count in blocks for _ in range(count)]
    return [round(y+i*step,6) for i,y in enumerate(levels)]

def align_forward_pins(p,n,m,pairs,coords,sizes,*,indexed=False):
    # A layout engine knows bounding boxes, not the physical pin rows of resized symbols.
    # Refine only short, unblocked forward edges. Keep explicit route tracks untouched.
    routes={**p.get("wire_routes",{}).get(n,{}),**p.get("wire_tracks",{}).get(n,{})}
    pins={}
    def pin(end):
        _,k,name=end
        if (k,name) not in pins:
            c=m["cells"][k];sym,_,_=layout_symbol(p,c,n,k)
            side="right" if dirs(p,c).get(name)=="output" else "left"
            if sym.get("placement")=="exact" and isinstance(sym.get("anchors",{}).get(name),dict):
                side=sym["anchors"][name]["side"]
            pins[k,name]=(side,layout_pin_y(p,c,name,sizes[k][1],n,k))
        return pins[k,name]
    incoming={}
    for a,b,_ in pairs:
        if a[0]!=b[0] or a[0]!="c" or a[1]==b[1] or route_key([a,b]) in routes:continue
        ca,cb=a[1],b[1]
        if coords[ca][0]+sizes[ca][0]+22>coords[cb][0]:continue
        sa,oa=pin(a);sb,ob=pin(b)
        if (sa,sb)==("right","left"):
            incoming.setdefault(cb,[]).append((ca,oa,ob))
    if indexed and incoming:
        from fast_layer_layout import BoxRows
        rows = BoxRows(coords,sizes)
    else:
        rows = None
    for k in sorted(incoming,key=lambda name:(coords[name][0],name)):
        x,y=coords[k];w,h=sizes[k]
        votes={}
        for src,off,own in incoming[k]:
            line=round(coords[src][1]+off,6);top=line-own
            if top<16 or abs(top-y)>48:continue
            # Obstacles at either end or in the horizontal span should retain the
            # ordinary Graphviz placement and the obstacle-avoiding orthogonal route.
            left=coords[src][0]+sizes[src][0]
            if any(left<xx+sizes[j][0]+8 and x>xx-8 and yy-8<line<yy+sizes[j][1]+8
                   for j,(xx,yy) in (rows.hits(line,line) if rows else coords.items()) if j not in (src,k)):continue
            key=round(top,6)
            if key in votes:votes[key][0]+=1
            else:votes[key]=[1,top]
        for _,top in sorted(votes.values(),key=lambda v:(-v[0],abs(v[1]-y),v[1])):
            if any(x<xx+sizes[j][0]+12 and x+w+12>xx and top<yy+sizes[j][1]+12 and top+h+12>yy
                   for j,(xx,yy) in (rows.hits(top,top+h) if rows else coords.items()) if j!=k):continue
            coords[k][1]=top
            if rows: rows.update(k,top)
            break

def auto(p,n,backend="auto"):
    if backend not in ("auto","graphviz","fast"):
        raise ValueError("未知布局引擎")
    dot=os.environ.get("DIGITAL_CANVAS_DOT","dot")
    if backend=="auto": backend="graphviz" if shutil.which(dot) else "fast"
    m=module(p,n)
    if len(m["cells"])>600: raise ValueError("Automatic layout is limited to 600 cells per module; use hierarchy or a cone")
    # Dot orders the connected network; real painted widths/heights determine clearance.
    sizes={k:layout_cell_size(p,n,k,c) for k,c in m["cells"].items()}
    pairs,_=links(p,m,show_unknown=True)
    connected={end[1] for a,b,_ in pairs for end in (a,b) if end[0]=="c"}
    keys=sorted(connected);coords={}
    topology={(a[1],b[1]) for a,b,_ in pairs if a[0]==b[0]=="c" and a[1]!=b[1]}
    if keys and backend=="fast":
        from fast_layer_layout import layer_boxes
        coords=layer_boxes(keys,sizes,topology)
    elif keys:
        lut={k:i for i,k in enumerate(keys)}
        unit=75
        graph=['digraph G { graph [rankdir=LR,ranksep=1.12,nodesep=0.78,pack=false];']
        for k,i in lut.items():
            w,h=sizes[k]
            graph.append(f'n{i} [shape=box,width={w/unit:.8f},height={h/unit:.8f},fixedsize=true,label=""];')
        graph.extend(f"n{lut[a]} -> n{lut[b]};" for a,b in sorted(topology))
        graph.append("}")
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/"layout.dot";path.write_text("\n".join(graph),encoding="utf-8")
            output=run([dot,"-Tplain",str(path)],d,30)
        height=float(output.splitlines()[0].split()[3])
        for row in output.splitlines():
            v=row.split()
            if v[0]=="node":
                k=keys[int(v[1][1:])]
                x,y=map(float,v[2:4]);w,h=sizes[k]
                coords[k]=[230+round(unit*x-w/2),60+round(unit*(height-y)-h/2)]

    align_forward_pins(p,n,m,pairs,coords,sizes,indexed=backend=="fast")
    # Park components with no drawable edge away from the flow rather than overlapping a live column.
    body_right=max((x+sizes[k][0] for k,(x,y) in coords.items()),default=230)
    body_bottom=max((y+sizes[k][1] for k,(x,y) in coords.items()),default=0)
    shelf_right=230+max(720,min(1440,body_right-230))
    x=230;y=body_bottom+98 if coords else 60;row_height=0
    for k in sorted(sizes.keys()-connected):
        w,h=sizes[k]
        if x!=230 and x+w>shelf_right:
            x=230;y+=row_height+58;row_height=0
        coords[k]=[x,y];x+=w+82;row_height=max(row_height,h)
    if any(x+sizes[k][0]>=999800 or y+sizes[k][1]>=999800 for k,(x,y) in coords.items()):
        raise ValueError("自动布局超出画布范围，请缩小实例或拆分层级")
    p["positions"][n]=coords

    # Align the two banks against the connected pin rows, not cell centers.
    neighbors={}
    for a,b,_ in pairs:
        for port,other in ((a,b),(b,a)):
            if port[0]=="p" and other[0]=="c" and other[1] in coords:
                c=other[1];x,y=coords[c]
                py=y+layout_pin_y(p,m["cells"][c],other[2],sizes[c][1],n,c)
                neighbors.setdefault(port[1],[]).append((py,x))
    right=max(395,round(body_right+76))
    centered={}
    for output in (False,True):
        names=[k for k,v in m["ports"].items() if (v["direction"]=="output")==output]
        def preferred(k):
            points=neighbors.get(k)
            if not points:return None
            # Favor the nearest (leftmost input target / rightmost output driver)
            # tier. All branches retain their true connected pin positions.
            xx=(max if output else min)(x for _,x in points)
            nearby=[y for y,x in points if abs(x-xx)<40]
            return sum(nearby)/len(nearby),xx
        if output:
            drawn=sorted((k for k in names if k in neighbors),key=lambda k:(preferred(k)[0],k))
        else:
            # Keep one stage's inputs together; downstream bypasses can leave via a lower lane.
            drawn=sorted((k for k in names if k in neighbors),key=lambda k:(round(preferred(k)[1]/64),preferred(k)[0],k))
        desired=[preferred(k)[0] for k in drawn]
        # Uniform compact terminal symbols fit ordinary 20-unit pin spacing.
        # Keep exact pin rows within each tier, and put bypasses BELOW intervening
        # boxes, instead of shifting near-tier rows to make space for a bypass.
        targets=[]
        for k,y in zip(drawn,desired):
            _,cx=preferred(k)
            blocker_bottom=max((yy+h for c,(xx,yy) in coords.items()
                for w,h in (sizes[c],)
                if (cx+60<xx if output else xx+45<cx)
                and yy-10<=y<=yy+h+10),default=None)
            if blocker_bottom is None:
                targets.append((k,y,False))
            else:
                targets.append((k,max(y,blocker_bottom+20),True))
        ordered=sorted((x for x in targets if not x[2]),key=lambda x:(x[1],x[0]))
        aligned=separated_rows([y for _,y,_ in ordered],step=18)
        rows_by_name={k:y for (k,_,_),y in zip(ordered,aligned)}
        shelf_y=max(aligned,default=16)+18
        for k,y,_ in sorted((x for x in targets if x[2]),key=lambda x:(x[1],x[0])):
            shelf_y=max(shelf_y,round(y,6))
            rows_by_name[k]=shelf_y;shelf_y+=18
        rows=[rows_by_name[k] for k in drawn]
        last=max(rows,default=34)
        for k,y in zip(drawn,rows):centered[k]=[right if output else 119,y]
        for k in names:
            if k not in neighbors:
                last+=28;centered[k]=[right if output else 119,last]
    if centered:p.setdefault("port_positions",{})[n]=centered

def wire_signal_metadata(m,edges,label):
    """Describe only the conductors present on an edge, not its endpoint names."""
    port_bits={("p",n,n):v["bits"] for n,v in m["ports"].items()}
    pin_bits={("c",n,k):bs for n,c in m["cells"].items() for k,bs in c["connections"].items()}
    vectors={**port_bits,**pin_bits}
    members={k:set(v) for k,v in vectors.items()}
    ids={}
    port_aliases={}
    def key(seq):
        # Edge connectivity already treats repeated and reordered bits as sets.
        return tuple(sorted(seq))
    for (_,name,_),bits in port_bits.items():
        if bits and all(type(b) is int for b in bits):
            port_aliases.setdefault(key(set(bits)),[]).append(name)
    out=[]
    for a,b,w in edges:
        at_ports=[end[1] for end in (a,b) if end[0]=="p"]
        if a[0]=="k":
            out.append({"id":None,"name":"1'b"+a[1],"ports":at_ports,"constant":True})
            continue
        if a not in members or b not in members:
            out.append({"id":None,"name":"","ports":at_ports})
            continue
        shared=members[a]&members[b]
        if not shared or len(shared)!=w or any(type(bit) is not int for bit in shared):
            out.append({"id":None,"name":"","ports":at_ports})
            continue
        ordered=tuple(dict.fromkeys(bit for bit in vectors[a] if bit in shared))
        identity=key(shared)
        if identity not in ids:ids[identity]=".".join(map(str,identity))
        aliases=port_aliases.get(identity,[])
        # Keep the drawn port name for aliases; otherwise prefer a real named signal/bit select.
        shown=next((endpoint for endpoint in at_ports if endpoint in aliases),None) or label(ordered)
        meta={"id":ids[identity],"name":shown,"ports":list(dict.fromkeys([*at_ports,*aliases])),
                    "whole":vectors[a]==vectors[b] and len(vectors[a])==w}
        # The hub's selectable labels must describe the actual ordered source
        # conductors. Keep the identity compact for ordinary consecutive buses.
        rec=m["netnames"].get(shown) or m["ports"].get(shown)
        if rec and tuple(rec["bits"])==ordered:
            meta.update(hub_label=shown,hub_range=port_range(rec) or [w-1,0])
        if ordered!=identity:meta["hub_order"]=".".join(map(str,ordered))
        out.append(meta)
    return out

EDITOR_INLINE_LIMIT=600
EDITOR_FULL_LIMIT=1500

class EditorScopeLimit(ValueError):
    def __init__(self,total,full):
        self.total=total
        self.limit=EDITOR_FULL_LIMIT if full else EDITOR_INLINE_LIMIT
        self.can_expand=not full and total<=EDITOR_FULL_LIMIT
        super().__init__(f"本层有 {total:,} 个单元，超过整图上限 {self.limit:,}。"
                         "可输入本层的网络名或实例名，再点「打开邻域」。")

def view(p,n,focus="",*,full=False):
    m=module(p,n);pos=p["positions"].get(n,{})
    direct_types={c["type"] for c in m["cells"].values()}
    total=len(m["cells"]);cut=0
    if focus:
        # Module-local neighborhood, not timing propagation or a multi-hop CDC analysis.
        cell=m["cells"].get(focus)
        if cell:
            wanted={b for v in cell["connections"].values() for b in v if type(b) is int}
        else:
            wanted={b for b in expression(m,focus) if type(b) is int}
        neighbors=[(k,c) for k,c in m["cells"].items() if k==focus or any(b in wanted for v in c["connections"].values() for b in v)]
        neighbors.sort(key=lambda pair:pair[0]!=focus)
        cut=max(0,len(neighbors)-100)
        subset=dict(neighbors[:100])
        keep=wanted|{b for c in subset.values() for v in c["connections"].values() for b in v if type(b) is int}
        m={**m,"cells":subset,"ports":{k:v for k,v in m["ports"].items() if any(b in keep for b in v["bits"])},
                "netnames":{k:v for k,v in m["netnames"].items() if any(b in keep for b in v["bits"])}}
        # Use compact local positions unless this cone already has stored layout.
        if total>EDITOR_INLINE_LIMIT:pos={}
    elif total>(EDITOR_FULL_LIMIT if full else EDITOR_INLINE_LIMIT):raise EditorScopeLimit(total,full)
    netmap={}
    for k,v in m["netnames"].items():
        if not v.get("hide_name"):netmap.setdefault(tuple(v["bits"]),k)
    for k,v in m["ports"].items():netmap[tuple(v["bits"])]=k
    bitnames={}
    for n2,v in (*m["netnames"].items(),*m["ports"].items()):
        if v.get("hide_name"):continue
        bs=v["bits"]; off=v.get("offset",0)
        for i,b in enumerate(bs):
            bitnames.setdefault(b,n2 if len(bs)==1 else f"{n2}[{off+(len(bs)-1-i if v.get('upto') else i)}]")
    def label(bs):
        if not bs:return ""
        if tuple(bs) in netmap:return netmap[tuple(bs)]
        if all(type(b) is str for b in bs):return f"{len(bs)}'b"+''.join(reversed(bs))
        t=[bitnames.get(b,f"#{b}") if type(b) is int else "1'b"+b for b in reversed(bs)]
        return t[0] if len(t)==1 else "{"+",".join(t)+"}"
    cells=[]; unknown=[];missing_defs=set()
    symbols=p.get("symbols",{})
    design_modules=p["design"]["modules"]
    # A native snapshot converter records validated left/right for every port;
    # a legacy width-only pilot must not be presumed to use [N:0].
    pilot=p.get("verdi_connectivity_pilot")
    range_defaults=not pilot or bool(pilot.get("read_only_intent") and pilot.get("backend") and pilot.get("paths"))
    def pinrange(c,k):
        t=c["type"]
        if t in design_modules:
            if mi.missing(design_modules[t]):return None
            return port_range(design_modules[t]["ports"].get(k),range_defaults)
        w=GENERIC_WIDTHS.get(t,{}).get(k,1)
        return [w-1,0] if w>1 else None
    for index,(k,c) in enumerate(m["cells"].items()):
        d=dirs(p,c)
        if mi.missing(design_modules.get(c["type"])):missing_defs.add(c["type"])
        if "unknown" in d.values() or not d and (c["type"] not in p["design"]["modules"] or c["connections"]):unknown.append(k+" : "+c["type"])
        override=p.get("cell_symbol_overrides",{}).get(n,{}).get(k)
        names=list(dict.fromkeys([*(override["pins"] if override else []),*d,*c["connections"]]))
        visual,_,inferred=layout_symbol(p,c,n,k)
        cells.append(dict(name=k,display_alias=p.get("cell_display_names",{}).get(n,{}).get(k,""),type=c["type"],xy=pos.get(k,[230+(index%4)*215,50+(index//4)*160]),
            bus_hub=design_modules.get(c["type"],{}).get("attributes",{}).get("dcv_bus_hub")=="1",
            symbol=visual or None,rtl_symbol=inferred,geometry=p.get("cell_geometry",{}).get(n,{}).get(k),
            child=c["type"] in p["design"]["modules"] and design_module(p["design"]["modules"][c["type"]]),
            missing_definition=mi.missing(design_modules.get(c["type"])),pin_layout=p.get("module_pin_layout",{}).get(c["type"],{}),
            pins=[dict(name=k2,direction=d.get(k2,"unknown"),net=label(c["connections"].get(k2,[])),width=width(p,m,c,k2),range=pinrange(c,k2),bits=c["connections"].get(k2,[])) for k2 in names]))
    edges,_=links(p,m,show_unknown=True)
    wire_signals=wire_signal_metadata(m,edges,label)
    markers,edges,wire_signals=net_markers.render(sys.modules[__name__],p,m,n,edges,wire_signals,focus)
    # A sidebar row may represent an alias, a concatenation, a constant, or
    # an undrawn net. Publish only exact conductor sets seen on drawn edges.
    known_ids={sig["id"] for sig in wire_signals if sig["id"]}
    def sidebar_signal(bits):
        if not bits or any(type(b) is not int for b in bits) or len(set(bits))!=len(bits):
            return None
        sig=".".join(map(str,sorted(bits)))
        return sig if sig in known_ids else None
    # Compute pin direction overrides once for this (possibly focused) view.
    # Request-local; no stale direction maps after interface edits or undo.
    scope_port_dirs=mi.directions(m) if m["ports"] else {}
    return dict(module=n,missing_definition=mi.missing(m),top=p["top"],revision=p["revision"],cells=cells,edges=edges,wire_signals=wire_signals,unknown=unknown,missing_definitions=sorted(missing_defs),focus=focus,total_cells=total,omitted_neighbors=cut,
      ports=[dict(name=k,direction=scope_port_dirs[k],width=len(v["bits"]),signal_id=sidebar_signal(v["bits"]),range=None if mi.missing(m) else port_range(v,range_defaults),xy=p.get("port_positions",{}).get(n,{}).get(k)) for k,v in m["ports"].items()]+markers,
      nets=[dict(name=k,width=len(v["bits"]),range=port_range(v,range_defaults),signal_id=sidebar_signal(v["bits"])) for k,v in m["netnames"].items() if not v.get("hide_name")],
      modules=[k for k,v in p["design"]["modules"].items() if design_module(v)],
      types=sorted(set(GATES)|set(p["design"]["modules"])),
      submodule_types=sorted(k for k,m2 in p["design"]["modules"].items() if design_module(m2)),
      child_module_types=sorted(t for t in direct_types if t!=n and t in p["design"]["modules"] and design_module(p["design"]["modules"][t])),
      cell_groups={t:g for t,g in p.get("cell_groups",{}).items() if t in p["design"]["modules"]},
      generic_cell_types=sorted(t for t in GATES if t not in p["design"]["modules"]),
      standard_cell_types=sorted(k for k,m2 in p["design"]["modules"].items() if is_standard_cell(p,m2)),
      standard_cell_origins={k:("自建" if m2["attributes"].get("dcv_standard_cell") else "库单元")
          for k,m2 in p["design"]["modules"].items() if is_standard_cell(p,m2)},
      symbol_types={k:[{"name":n,"direction":v["direction"]} for n,v in m2["ports"].items()] for k,m2 in p["design"]["modules"].items() if is_standard_cell(p,m2) and m2["ports"]},
      open_wires=p.get("open_wires",{}).get(n,{}),
      wire_layout=p.get("wire_layout",{}).get(n,{}),
      wire_routes=p.get("wire_routes",{}).get(n,{}),wire_tracks=p.get("wire_tracks",{}).get(n,{}),figures=p.get("figures",{}).get(n,{}),wire_junctions=p.get("wire_junctions",{}).get(n,{}),
      symbols=symbols,verdi_snapshot=bool(p.get("verdi_connectivity_pilot")),
      snapshot_omissions=(p.get("verdi_connectivity_pilot") or {}).get("omissions",0))

def trace(p,n,net,limit=24):
    if not isinstance(net,str) or len(net)>300 or type(limit) is not int or not 1<=limit<=100:
        raise ValueError("Specify a net and limit of 1–100")
    m=module(p,n)
    if not net:raise ValueError("Specify a net")
    wanted={b for b in expression(m,net) if type(b) is int}
    hits={"drivers":[],"loads":[],"boundaries":[],"unknown":[]}
    vm=p.get("verdi_connectivity_pilot") or {}
    base=next((k for k,v in vm.get("paths",{}).items() if v==n),n)
    def mark(group,path,dir,bits):
        overlap=len(wanted & set(bits))
        if overlap:hits[group].append(dict(pin=path,direction=dir,bits=overlap))
    for k,q in m["ports"].items():
        mark("boundaries",base+"."+k,q["direction"],q["bits"])
    for k,c in m["cells"].items():
        dm=dirs(p,c)
        for pin,bits in c["connections"].items():
            d=dm.get(pin,"unknown")
            group={"output":"drivers","input":"loads","inout":"boundaries"}.get(d,"unknown")
            mark(group,base+"."+k+"."+pin,d,bits)
    return {"module":n,"scope":base,"net":net,"revision":p["revision"],
            "source":vm.get("backend","canvas"),"snapshot_omissions":vm.get("omissions",0),
            "truncated":{k:max(0,len(v)-limit) for k,v in hits.items()},
            **{k:sorted(v,key=lambda x:x["pin"])[:limit] for k,v in hits.items()}}

SYMBOL_PRESETS={
    "AND":(2,1),"OR":(2,1),"XOR":(2,1),"NAND":(2,1),"NOR":(2,1),"XNOR":(2,1),"NOT":(1,1),"BUF":(1,1),"MUX":(3,1),"DFF":(2,1)
}
def bind_symbol(p,cell_type,value):
    mod=p["design"]["modules"].get(cell_type)
    if not mod or not is_standard_cell(p,mod) or not mod["ports"]:
        raise ValueError("Symbols can be bound to declared black-box/Liberty cell types with known pins")
    lib=p.setdefault("symbols",{})
    if value is None:lib.pop(cell_type,None);return
    if len(lib)>=512 and cell_type not in lib:raise ValueError("Symbol library limit: 512")
    if not isinstance(value,dict):raise ValueError("Invalid symbol")
    kind=value.get("kind")
    pins=mod["ports"]
    if len(pins)>48:raise ValueError("Custom symbol limit: 48 pins per cell")
    if kind in SYMBOL_PRESETS:
        actual=tuple(sum(v["direction"]==d for v in pins.values()) for d in ("input","output"))
        if actual!=SYMBOL_PRESETS[kind] or sum(actual)!=len(pins) or any(len(v["bits"])!=1 for v in pins.values()):
            raise ValueError("Built-in symbol pin count or width does not match; use a custom shape")
        lib[cell_type]={"kind":kind}
        return
    if kind!="custom":raise ValueError("Unknown symbol type")
    paths=value.get("paths",[]); anchors=value.get("anchors",{})
    def percent(x):return type(x) in (int,float) and 0<=x<=100
    if not isinstance(paths,list) or not 1<=len(paths)<=48 or any(
        not isinstance(path,list) or not 2<=len(path)<=48 or any(
            not isinstance(point,list) or len(point)!=2 or not all(percent(v) for v in point) for point in path) for path in paths):
        raise ValueError("Draw 1–48 strokes, with 2–48 points each at coordinates 0–100")
    placement=value.get("placement","legacy")
    if placement not in ("legacy","exact") or not isinstance(anchors,dict) or not anchors.keys()<=pins.keys():
        raise ValueError("引脚位置需要对应到真实引脚")
    resolved=[]
    groups={side:[n for n in pins if (pins[n]["direction"]=="output")== (side=="right")]
            for side in ("left","right")}
    for side,items in groups.items():
        for i,n in enumerate(items):
            a=anchors.get(n,100*(i+1)/(len(items)+1))
            if type(a) in (int,float):
                if not percent(a):raise ValueError("引脚坐标须在 0–100")
                resolved.append((side,round(a,6)))
            elif (placement=="exact" and isinstance(a,dict) and a.get("side") in ("left","right","top","bottom")
                  and all(percent(a.get(k)) for k in ("offset","x","y"))):
                resolved.append((a["side"],round(a["offset"],6)))
            else:raise ValueError("引脚坐标须在 0–100")
    if placement=="exact" and len(set(resolved))!=len(resolved):
        raise ValueError("同一边上的引脚不能占用同一个位置")
    components=value.get("components",[])
    if not isinstance(components,list) or len(components)>len(paths):
        raise ValueError("无效的符号组件分组")
    seen=set()
    for ids in components:
        if (not isinstance(ids,list) or not ids or
            any(type(i) is not int or not 0<=i<len(paths) or i in seen for i in ids) or len(set(ids))!=len(ids)):
            raise ValueError("轮廓只能属于一个组件")
        seen.update(ids)
    lib[cell_type]={"kind":"custom","paths":copy.deepcopy(paths),"anchors":copy.deepcopy(anchors)}
    if placement=="exact":lib[cell_type]["placement"]=placement
    if components:lib[cell_type]["components"]=copy.deepcopy(components)

def is_standard_cell(p,m):
    # The Verdi viewer's black-box placeholders can be RTL operators or depth cutoffs.
    return blackbox(m) and not mi.missing(m) and (not p.get("verdi_connectivity_pilot")
                           or bool(m.get("attributes",{}).get("dcv_standard_cell")))

def add_standard_cell(p,cell_name,ports):
    keywords={"module","endmodule","input","output","inout","wire","reg","logic","assign","always",
              "and","or","xor","xnor","nand","nor","not","buf","generate","endgenerate",
              "begin","end","parameter","localparam","interface","endinterface","cell","library","config","endconfig"}
    def ident(text):
        key=name(text)
        if len(key)>100 or key in keywords or key.startswith("DCV_"):
            raise ValueError("Use a non-reserved Verilog name up to 100 characters")
        return key
    cname=ident(cell_name)
    if cname in p["design"]["modules"] or cname in GATES:raise ValueError("该名称已被模块或标准单元使用")
    if not isinstance(ports,list) or not 1<=len(ports)<=48:raise ValueError("请定义 1–48 个引脚")
    m=pad(); m["attributes"]={"blackbox":"1","dcv_standard_cell":"1"}
    next_bit=2
    for pin in ports:
        if not isinstance(pin,dict):raise ValueError("Invalid pin")
        k=ident(pin.get("name"))
        if k in m["ports"]:raise ValueError("引脚名称重复："+k)
        w=pin.get("width",1); d=pin.get("direction")
        if type(w) is not int or not 1<=w<=4096 or d not in ("input","output","inout"):
            raise ValueError("引脚方向或位宽无效："+k)
        bs=list(range(next_bit,next_bit+w));next_bit+=w
        m["ports"][k]={"direction":d,"bits":bs}
        m["netnames"][k]={"hide_name":0,"bits":bs,"attributes":{}}
    p["design"]["modules"][cname]=m

def remove_standard_cell(p,t):
    mods=p["design"]["modules"];m=mods.get(t)
    if t in GATES or not m or not blackbox(m) or not m.get("attributes",{}).get("dcv_standard_cell"):
        raise ValueError("只能删除自建标准单元")
    for mn,mod in mods.items():
        for label,c in mod.get("cells",{}).items():
            if c["type"]==t:raise ValueError(f"仍有实例引用：{mn}.{label}，请先删除实例")
    del mods[t]
    for field in ("symbols","source_views","cell_groups"):
        p.get(field,{}).pop(t,None)

def detached_definitions(p):
    """Definitions not reachable from the current instance top, not deleted."""
    mods=p["design"]["modules"];pending=[p["top"]];seen=set()
    while pending:
        n=pending.pop()
        if n in seen or n not in mods:continue
        seen.add(n)
        pending.extend(c["type"] for c in mods[n].get("cells",{}).values()
                       if c["type"] in mods and design_module(mods[c["type"]]))
    return sorted(k for k,v in mods.items() if k not in seen and design_module(v))

def hierarchy(p,path,offset=0):
    if not isinstance(path,list) or len(path)>32 or type(offset) is not int or not 0<=offset<=10_000_000:
        raise ValueError("层级路径最多 32 层，分页偏移必须为非负整数")
    modules=p["design"]["modules"]
    def is_child(t):return t in modules and design_module(modules[t])
    node=p["top"]; ancestors={node}
    for key in path:
        if not isinstance(key,str) or len(key)>1024:raise ValueError("无效实例名")
        cell=module(p,node)["cells"].get(key)
        if not cell or not is_child(cell["type"]):raise ValueError("找不到这个子模块实例")
        node=cell["type"]
        if node in ancestors:raise ValueError("无法展开递归例化")
        ancestors.add(node)
    entries=sorted((name,cell["type"]) for name,cell in module(p,node)["cells"].items() if is_child(cell["type"]))
    end=offset+100
    availability={}
    def has_children(t):
        if t not in availability:
            availability[t]=any(is_child(c["type"]) for c in modules[t]["cells"].values())
        return availability[t]
    children=[]
    for label,typ in entries[offset:end]:
        recursive=typ in ancestors
        children.append({"name":label,"module":typ,"expandable":not recursive and len(path)<31 and has_children(typ),
                         "recursive":recursive,"missing_definition":mi.missing(modules[typ])})
    return {"top":p["top"],"module":node,"path":path,"revision":p["revision"],"children":children,
            "total":len(entries),"next_offset":end if end<len(entries) else None}
