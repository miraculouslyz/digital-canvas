"""Import a Canvas module subtree without compiling or replacing the open project."""
import copy

import engine as e
from canvas_project import load
from project_clipboard import electrical_signature, strip_provenance
from rtl_merge import empty_definition, signature


def incoming(p, raw, selected="", name=""):
    if p.get("verdi_connectivity_pilot") or not isinstance(raw,dict) or raw.get("verdi_connectivity_pilot"):
        raise ValueError("只读 Verdi 快照不能合并为可编辑模块。")
    if raw.get("version")!=1 or "design" not in raw:
        raise ValueError("请选择 Digital Canvas 保存的 .canvas.json 工程文件。")
    source=load(copy.deepcopy(raw))
    root=selected or source["top"]
    e.module(source,root)
    if e.mi.missing(source["design"]["modules"][root]):
        raise ValueError("所选模块没有真实定义。")
    if name and name!=root:
        e.rename_definition(source,root,name)
        root=name
    src=source["design"]["modules"]
    dst=p["design"]["modules"]
    defs={};active=set()
    def collect(n):
        if n in active:raise ValueError("导入文件包含循环模块层级："+n)
        if n in defs:return
        if n not in src:
            if n in e.GATES or n.startswith("$"):return
            raise ValueError("缺少模块定义："+n)
        if n in e.GATES:raise ValueError("导入定义覆盖内置单元："+n)
        active.add(n)
        defs[n]=strip_provenance(src[n])
        for c in src[n].get("cells",{}).values():collect(c["type"])
        active.remove(n)
    collect(root)
    added=[];reused=[];filled=[]
    for n,m in defs.items():
        old=dst.get(n)
        if old is None:added.append(n);continue
        if n!=p["top"] and not e.blackbox(m) and (e.mi.missing(old) or empty_definition(e,p,n)):
            if e.mi.missing(old):
                for pin,v in old["ports"].items():
                    actual=m["ports"].get(pin)
                    if actual is None or (pin not in e.mi.unknown_pins(old) and actual["direction"]!=v["direction"]):
                        raise ValueError("占位模块引脚不匹配："+n+"."+pin)
            elif old["ports"] and signature(old)!=signature(m):
                raise ValueError("空壳模块接口不匹配："+n)
            elif not old["ports"] and m["ports"] and any(c["type"]==n for d in dst.values() for c in d["cells"].values()):
                raise ValueError("已有零端口空壳实例："+n+"，请先建立一致端口。")
            filled.append(n);continue
        if electrical_signature(old)!=electrical_signature(m):
            raise ValueError("当前工程已有不同的模块/单元："+n+"。可为导入模块指定新名称；子模块冲突请先在源工程改名。未修改工程。")
        old_src=p.get("source_views",{}).get(n)
        new_src=source.get("source_views",{}).get(n)
        if old_src and new_src and old_src["text"]!=new_src["text"]:
            raise ValueError("同名定义关联了不同源码："+n+"。未修改工程。")
        reused.append(n)
    # Never bind undefined primitives to a target definition of the same type.
    foreign={c["type"] for m in defs.values() for c in m["cells"].values()}-set(defs)
    if foreign & set(dst):raise ValueError("目标定义覆盖源工程的内置类型："+", ".join(sorted(foreign & set(dst))))
    symbols=(set(p.get("symbols",{}))-set(added+filled)) | (set(source.get("symbols",{})) & set(added+filled))
    if len(symbols)>512:raise ValueError("合并后符号库超过 512 个，未修改工程。")
    existing_external={c["type"] for m in dst.values() for c in m["cells"].values()}-set(dst)
    if existing_external & set(added):
        raise ValueError("导入定义会改变目标工程已有外部类型："+", ".join(sorted(existing_external & set(added))))
    future={**dst,**{n:defs[n] for n in added+filled}}
    for parent,m in future.items():
        for inst,c in m["cells"].items():
            typ=c["type"]
            if (parent not in added+filled and typ not in filled+added) or typ not in future or e.mi.missing(future[typ]):continue
            ports=future[typ]["ports"]
            # The existing graph stores exact nets and bit order; reject resizing.
            for pin,bits in c["connections"].items():
                if pin not in ports or (bits and len(bits)!=len(ports[pin]["bits"])):
                    raise ValueError(f"{parent}.{inst}.{pin}：与 {typ} 的端口不匹配")
                direction=c.get("port_directions",{}).get(pin)
                if direction and direction!="unknown" and direction!=ports[pin]["direction"] and not (typ in filled and e.mi.missing(dst[typ]) and pin in e.mi.unknown_pins(dst[typ])):
                    raise ValueError(f"{parent}.{inst}.{pin}：方向冲突")
    done=set();visiting=set()
    def visit(n):
        if n in visiting:raise ValueError("合并会形成循环模块层级："+n)
        if n in done:return
        visiting.add(n)
        for c in future[n]["cells"].values():
            t=c["type"]
            if t in future and not e.blackbox(future[t]):visit(t)
        visiting.remove(n);done.add(n)
    for n in added+filled:visit(n)
    resolved=[n for n in filled if e.mi.missing(dst[n])]
    for n in added+filled:
        dst[n]=defs[n]
        # Replace placeholder drawing metadata, not any parent layout.
        for key in e._MODULE_TABLES:
            if n in source.get(key,{}):
                if key=="source_views":e.set_source(p,n,source[key][n])
                else:p.setdefault(key,{})[n]=copy.deepcopy(source[key][n])
            elif key in p:p[key].pop(n,None)
    for n in resolved:
        for parent,m in dst.items():
            for c in m["cells"].values():
                if c["type"]==n:
                    c["port_directions"]=e.mi.directions(dst[n])
                    e.mi.clean_geometry(e,p,parent)
    # Identical definitions reuse existing geometry and source without overwriting.
    return p,{"imported_top":root,"top_changed":False,"added_modules":sorted(added+filled),
              "filled_modules":sorted(filled),"reused_modules":sorted(reused)}
