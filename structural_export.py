"""Technology-independent structural export. Read only the live electrical graph."""
import copy
import json
import re
import tempfile
from collections import Counter
from pathlib import Path
import engine as e
from rtl_bus_format import format_generated_verilog

LIB = Path(__file__).parent / "third_party" / "yosys" / "simcells.v"
BLOCK = re.compile(r'^module\s+(\\\S+|[\w$]+)\s*\([\s\S]*?^endmodule\b', re.M)
GATE_NAMES = {"AND":"AND2","OR":"OR2","NAND":"NAND2","NOR":"NOR2",
              "XOR":"XOR2","XNOR":"XNOR2","MUX":"MUX2"}

def blocks(text):
    return {m[1].lstrip("\\"):m[0]+"\n" for m in BLOCK.finditer(text)}

def generic_stub(t):
    obj=e.pad();obj["attributes"]={"blackbox":"1"}
    pos=2
    for pin,dr in e.gate_ports(t).items():
        n=e.GENERIC_WIDTHS.get(t,{}).get(pin,1)
        v=list(range(pos,pos+n));pos+=n
        obj["ports"][pin]={"direction":dr,"bits":v}
        obj["netnames"][pin]={"hide_name":0,"bits":v,"attributes":{}}
    return obj

def retain_export_names(mapped):
    """Keep public names/aliases and their exact ranges; drop optimizer-only aliases.
    The serializer allocates wires for remaining unnamed connectivity.
    """
    for module in mapped["modules"].values():
        ports=module.get("ports",{})
        nets=module.get("netnames",{})
        module["netnames"]={n:r for n,r in nets.items()
                            if n in ports or not r.get("hide_name",0)}
    return mapped

def tag(text):
    return re.sub(r"[^A-Za-z0-9]+","_",text).strip("_").lower() or "cell"

def name_generated_connectivity(mapped):
    retain_export_names(mapped)
    for module in mapped["modules"].values():
        nets=module["netnames"]
        ports=module.get("ports",{})
        cells=module.get("cells",{})
        taken=set(nets)|set(ports)|set(cells)
        def reserve(base):
            n=base;k=2
            while n in taken:n=f"{base}_{k}";k+=1
            taken.add(n)
            return n
        new={};drivers={};bits=set()
        for i,(raw,cell) in enumerate(sorted(cells.items()),1):
            typ=cell["type"]
            t=typ[4:] if typ.startswith("DCG_") else typ
            inst=reserve(f"u_{tag(t)}_{i:03d}") if cell.get("hide_name") or raw.startswith("$") else raw
            if inst!=raw:cell["hide_name"]=0
            new[inst]=cell
            dp=cell.get("port_directions",{})
            if typ in mapped["modules"]:
                dp={k:r["direction"] for k,r in mapped["modules"][typ].get("ports",{}).items()}
            for pin,conn in cell.get("connections",{}).items():
                for ix,bit in enumerate(conn):
                    if type(bit) is not int:continue
                    bits.add(bit)
                    if dp.get(pin) in ("output","inout"):
                        drivers.setdefault(bit,[]).append((inst,pin,ix,len(conn),dp[pin]))
        public={bit for v in (*nets.values(),*ports.values()) for bit in v["bits"]}
        for i,bit in enumerate(sorted(bits-public),1):
            driving=drivers.get(bit,[])
            if len(driving)==1 and driving[0][-1]=="output":
                instance,pin,ix,width,_=driving[0]
                base=f"n_{tag(instance.removeprefix('u_'))}_{tag(pin)}"
                if width!=1:base+=f"_{ix}"
            else:base=f"n_internal_{i:03d}"
            wire=reserve(base)
            nets[wire]={"hide_name":0,"bits":[bit],"attributes":{}}
        module["cells"]=new
    return mapped

def create(p, parts=None, root=None):
    if parts is not None and (not parts or set(parts)-{"top","children","models"} or len(parts)!=len(set(parts))):
        raise ValueError("选择有效且不重复的网表部分。")
    require_models = parts is None or "models" in parts
    opaque=set()
    if p.get("verdi_connectivity_pilot"):
        raise ValueError("Verdi 快照不是可导出的可编辑网表")
    top=p["top"] if root is None else root;mods=p["design"]["modules"]
    if top not in mods or e.blackbox(mods[top]):raise ValueError("无可导出的顶层")
    # Traverse only instantiated modules; unrelated library content must not leak.
    seen={}; visiting=set();built=set();relevant={}
    def walk(n):
        if n in visiting:raise ValueError("层级存在递归："+n)
        if n in seen:return
        if e.mi.missing(mods[n]):
            if require_models:raise ValueError("缺少子模块 RTL 定义："+n+"；不能生成完整门级网表。")
            opaque.add(n);return
        seen[n]=True; visiting.add(n);m=relevant[n]=copy.deepcopy(mods[n])
        if not e.blackbox(m):
            for c in m.get("cells",{}).values():
                t=c["type"]
                if t in mods:walk(t)
                elif t in e.GATES:
                    built.add(t);relevant[t]=generic_stub(t)
                elif not t.startswith("$"):
                    if require_models:raise ValueError("网表缺少单元定义："+t)
                    opaque.add(t)
        visiting.remove(n)
    walk(top)
    ignored_init=set()
    def strip_init(modules):
        for mn,m in modules.items():
            for nn,net in m.get("netnames",{}).items():
                attrs=net.get("attributes",{})
                if "init" in attrs:
                    value=attrs.pop("init")
                    if set(str(value).lower())-{"x","z"}:ignored_init.add((mn,nn))
            for cn,c in list(m.get("cells",{}).items()):
                if c["type"] in ("$meminit","$meminit_v2"):
                    ignored_init.add((mn,cn))
                    del m["cells"][cn] # Static memory initialization metadata, not a live port.
    strip_init(relevant) # Do not let opt infer a constant from a power-up value.
    catalog=LIB.read_text(encoding="utf-8")
    primitives=blocks(catalog)
    license_header=catalog[:catalog.index(" *  ---")]+" */\n"
    library_models={}; renamed={}; instance_count=Counter()
    with tempfile.TemporaryDirectory() as temp:
        d=Path(temp)
        (d/"graph.json").write_text(json.dumps({"modules":relevant}),encoding="utf-8")
        # No flatten, abc, dfflibmap, or technology files. Yosys bit-blasts RTL
        # operators and maps memories to flip-flops/muxes on the project copy.
        e.yosys("read_json graph.json; memory; opt; techmap; opt; simplemap; opt_clean; write_json mapped.json",d)
        g=json.loads((d/"mapped.json").read_text(encoding="utf-8"))
        mm=g["modules"]
        occupied=set(mods)|set(e.GATES)
        design_types=set()
        for m in mm.values():
            for c in m.get("cells",{}).values():
                t=c["type"]
                if t in mm:
                    if e.blackbox(mm[t]):
                        design_types.add(t);instance_count[t]+=1
                    continue
                if t in opaque:continue
                if t not in primitives:raise ValueError("无法生成该单元的完整通用模型："+t)
                if t not in renamed:
                    bare=t[2:-1];base="DCG_"+GATE_NAMES.get(bare,bare)
                    name=base;i=2
                    while name in occupied:name=f"{base}_{i}";i+=1
                    occupied.add(name);renamed[t]=name
                    orig=primitives[t]
                    library_models[name]=orig.replace("\\"+t+" ",name+" ",1)
                c["type"]=renamed[t];instance_count[c["type"]]+=1
        for t in sorted(design_types) if require_models else ():
            if t in built:library_models[t]=e.export_models([t]);continue
            rec=p.get("source_views",{}).get(t,{})
            model=rec.get("text","")
            if rec.get("origin")!="model" or not model.strip():
                raise ValueError("单元 "+t+" 缺少已绑定的 Verilog 仿真模型；请先导入对应的 .v，或选择原 Verilog 导出。")
            # Only independently usable attached leaf models, no host includes.
            masked=e.HDL_MASK.sub(" ",model)
            if "`" in masked or re.search(r"\$(?:readmem[bh]|fopen)\b",masked):
                raise ValueError("单元 "+t+" 的模型依赖外部指令或文件，不能打包为独立网表。")
            library_models[t]=model.rstrip()+"\n"
        strip_init(mm)
        (d/"struct.json").write_text(json.dumps(name_generated_connectivity(g)),encoding="utf-8")
        e.yosys("read_json struct.json; write_verilog -noattr -noexpr design.v",d)
        design=blocks(format_generated_verilog((d/"design.v").read_text(encoding="utf-8")))
        if top not in design:raise ValueError("未找到顶层输出，已取消导出")
        order=[n for n in seen if n in design and not e.blackbox(mm[n])]
        # No guessed modules, missing definitions, or hidden Yosys/PDK runtime.
        header="// Digital Canvas: hierarchical GENERIC gate-level netlist. NOT mapped to a process library.\n"
        if ignored_init:header="// WARNING: Power-up initial values omitted; no reset or tie was inserted.\n"+header
        header+="// Elaborated parameter values; functional simulation only, no SDF or timing arcs.\n"
        if opaque:header+="// WARNING: Missing definitions: "+", ".join(sorted(opaque))+"\n"
        children="\n".join(design[n] for n in order if n!=top)
        models="// ---- Leaf functional simulation models (used types only) ----\n"
        if renamed:models+="// Generic cell models adapted from Yosys simcells.v.\n"+license_header
        models+="\n".join(library_models[n] for n in sorted(library_models))
        out=header+"// Design modules: top first. Continuous assignments below can represent aliases/constants.\n\n"+"\n".join(design[n] for n in order)+"\n"+models
        if parts is not None and not require_models:
            # Syntax re-read without checking external definitions. Do not guess interfaces.
            (d/"partial.v").write_text(header+design[top]+children,encoding="utf-8")
            e.yosys("read_verilog -sv -noautowire partial.v",d)
            deps=sorted(set(order[1:]) | set(instance_count) | opaque)
            return selected_parts(parts, top, header, design[top], children, models, deps, ignored_init)
        (d/"netlist.v").write_text(out,encoding="utf-8")
        # Reparse the standalone file to ensure all leaf definitions resolve.
        # Use auto-top, never interpolate project-controlled text into a script.
        e.yosys("read_verilog -sv -noautowire netlist.v; hierarchy -check -auto-top; proc; write_json checked.json",d)
        checked=json.loads((d/"checked.json").read_text(encoding="utf-8"))["modules"]
        if top not in checked:raise ValueError("无法复读原顶层，已取消导出。")
        for mt in design_types:
            if mt not in checked or e.blackbox(checked[mt]):
                raise ValueError("单元 "+mt+" 不是可独立解析的功能模型。")
            def signature(m):
                return {k:(v["direction"],len(v["bits"]),v.get("offset",0),v.get("upto",0)) for k,v in m["ports"].items()}
            if signature(mm[mt])!=signature(checked[mt]):
                raise ValueError("单元 "+mt+" 的仿真模型与画布接口不一致。")
    if parts is not None:
        deps=sorted(set(order[1:])|set(library_models))
        return selected_parts(parts,top,header,design[top],children,models,deps,ignored_init)
    return {"verilog":out,"unresolved":[],"external_cells":[],"mode":"generic_gate",
            "design_modules":order,"models":sorted(library_models),"instances_by_type":dict(instance_count),
            "ignored_init_count":len(ignored_init)}

def selected_parts(parts,top,header,topbody,children,models,deps,ignored,rtl=False):
    import base64, io, zipfile
    safe=re.sub(r"[^A-Za-z0-9_]+","_",top).strip("_") or "design"
    bodies={"top":topbody,"children":children or "// No child modules.\n","models":models}
    extension=".rtl.v" if rtl else ".gates.v"
    names={"top":safe+".top"+extension,"children":safe+".children"+extension,"models":safe+".cell-models.v"}
    note="// 分件导出；仿真时请一并编译所需模块和单元模型。\n"
    files={names[k]:header+note+bodies[k] for k in ("top","children","models") if k in parts}
    result={"ignored_init_count":len(ignored),"dependencies":deps,"files":list(files)}
    if len(files)==1:
        result["filename"],result["verilog"]=next(iter(files.items()))
    else:
        out=io.BytesIO()
        with zipfile.ZipFile(out,"w",zipfile.ZIP_DEFLATED) as zip:
            for n,v in files.items():zip.writestr(n,v)
            zip.writestr("dependencies.txt","Compile the top, children and cell models required by your design.\nReferenced module/cell types:\n"+"\n".join(deps)+"\n")
        result.update(filename=safe+(".rtl.zip" if rtl else ".netlist.zip"),zip_b64=base64.b64encode(out.getvalue()).decode("ascii"))
    return result

def create_rtl_parts(p, parts, root=None):
    if not parts or set(parts)-{"top","children","models"} or len(parts)!=len(set(parts)):
        raise ValueError("选择有效且不重复的 Verilog 部分。")
    if p.get("verdi_connectivity_pilot"):raise ValueError("Verdi 快照不能导出 Verilog")
    root=p["top"] if root is None else root
    src=p["design"]["modules"]
    if root not in src or e.blackbox(src[root]):raise ValueError("无可导出的顶层")
    mods={}; design_order=[]; leaves={}; unresolved=set()
    def walk(n):
        if n in mods:return
        if n not in src:
            if n in e.GATES:leaves[n]=e.export_models([n]);return
            if not n.startswith("$"):unresolved.add(n)
            return
        if e.mi.missing(src[n]):unresolved.add(n);return
        m=mods[n]=src[n]
        if e.blackbox(m):
            rec=p.get("source_views",{}).get(n,{})
            model=rec.get("text","")
            if rec.get("origin")!="model" or not model.strip():
                unresolved.add(n);return
            leaves[n]=model.rstrip()+"\n"
            return
        design_order.append(n)
        for c in m.get("cells",{}).values():walk(c["type"])
    walk(root)
    with tempfile.TemporaryDirectory() as tmp:
        d=Path(tmp)
        (d/"graph.json").write_text(json.dumps({"modules":mods}),encoding="utf-8")
        e.yosys("read_json graph.json; write_verilog -noattr -norename design.v",d)
        design=blocks(format_generated_verilog((d/"design.v").read_text(encoding="utf-8")))
        if not set(design_order)<=set(design):raise ValueError("无法完整读取当前范围的 Verilog 定义")
        children="\n".join(design[n] for n in design_order[1:])
        models=""
        if "models" in parts:
            if unresolved:raise ValueError("缺少已绑定的仿真模型："+", ".join(sorted(unresolved))+"；可取消选择单元模型后导出设计。")
            for n,model in leaves.items():
                masked=e.HDL_MASK.sub(" ",model)
                if chr(96) in masked or re.search(r"\$(?:readmem[bh]|fopen)\b",masked):
                    raise ValueError("单元 "+n+" 的模型依赖外部指令或文件，不能独立打包。")
            models="\n".join(leaves[n] for n in sorted(leaves))
            (d/"verify.v").write_text(design[root]+children+models,encoding="utf-8")
            e.yosys("read_verilog -sv -noautowire verify.v; hierarchy -check -auto-top",d)
        header="// Digital Canvas: Verilog from the current project connectivity (not gate mapping).\n"
        if unresolved:header+="// WARNING: Missing definitions/models: "+", ".join(sorted(unresolved))+"\n"
        deps=sorted(set(design_order[1:]) | set(leaves) | unresolved)
        return selected_parts(parts,root,header,design[root],children,models or "// No cell models.\n",deps,(),rtl=True)
