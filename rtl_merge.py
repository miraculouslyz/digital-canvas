"""Add RTL to a Canvas project without replacing drawn definitions or their metadata."""
import copy


def signature(m):
    return {n:(v["direction"],len(v["bits"]),v.get("offset",0),bool(v.get("upto",0)),
               bool(v.get("signed",0))) for n,v in m["ports"].items()}


def interface(m):
    # Black-box interface only; never recompile existing drawn logic or inject
    # its source. Use fresh unique bits even when the real ports are aliases.
    stub={"attributes":{"blackbox":"1"},"ports":{},"cells":{},"netnames":{}}
    bit=2
    for name,v in m["ports"].items():
        port={k:copy.deepcopy(v[k]) for k in ("direction","offset","upto","signed") if k in v}
        port["bits"]=list(range(bit,bit+len(v["bits"])))
        bit+=len(v["bits"])
        stub["ports"][name]=port
        stub["netnames"][name]={"hide_name":0,"attributes":{},**{k:copy.deepcopy(x) for k,x in port.items() if k!="direction"}}
    return stub


def empty_definition(e,p,n):
    m=p["design"]["modules"][n]
    if e.blackbox(m) or m.get("cells") or m.get("memories") or m.get("parameter_default_values"):
        return False
    attrs=m.get("attributes",{})
    if any(k not in ("top","dcv_editable_shell") for k in attrs):
        return False
    if any(p.get(k,{}).get(n) for k in e._MODULE_TABLES):
        return False
    if not m["ports"] and not m["netnames"]:
        return True
    # Only an explicitly created, electrically empty shell can receive RTL.
    if attrs.get("dcv_editable_shell")!="1" or set(m["netnames"])!=set(m["ports"]):
        return False
    bits=[b for v in m["ports"].values() for b in v["bits"]]
    return (all(m["netnames"][k]["bits"]==v["bits"] for k,v in m["ports"].items())
            and all(type(b) is int for b in bits) and len(bits)==len(set(bits)))


def incoming(e,p,sources,libs=None,top="",source_names=None,lib_info=None,root_policy="auto",frontend="classic"):
    if root_policy not in ("auto","keep","promote"):
        raise ValueError("无效的 RTL 导入层级策略")
    previous_top=p["top"]
    if p.get("verdi_connectivity_pilot"):
        raise ValueError("只读 Verdi 工程不能合并 RTL，请新建可编辑工程。")
    mods=p["design"]["modules"]
    stubs={n:interface(m) for n,m in mods.items() if not e.mi.missing(m)}
    log=[]
    if frontend == "slang" and not (len(mods)==1 and previous_top=="top" and not mods["top"]["ports"] and empty_definition(e,p,"top")):
        raise ValueError("Slang 实验读取仅限空白工程或明确替换；请新建工程页签，原工程不会被清空。")
    import sv_reader_beta
    imported=sv_reader_beta.select(e,frontend,sources,libs,top,source_names,lib_info,existing_interfaces=stubs,compile_log=log)
    new=imported["design"]["modules"]
    root=imported["top"]
    reused=[]; added=[]; filled=[]
    for n,m in new.items():
        if n in e.GATES:
            raise ValueError("导入定义占用内置单元名称："+n)
        # A parameterized elaboration of an existing module is not the drawn
        # original. Refuse rather than substitute a width-altered variant.
        if n.startswith("$paramod"):
            origin=m.get("attributes",{}).get("hdlname","").split(" ")[0].lstrip("\\")
            if origin in mods or any(("\\"+x+"\\") in n or n.endswith("\\"+x) for x in mods):
                raise ValueError("已有模块的参数化变体不能自动合并："+n)
        if n not in mods:
            added.append(n);continue
        old=mods[n]
        if e.mi.missing(old) and not e.blackbox(m):
            # Yosys stores an unresolved positional instance as $1, $2 ...
            # Resolve against the real declaration order only once supplied.
            import re,manager_rename_port
            actual=list(m["ports"])
            for pin in list(old["ports"]):
                match=re.fullmatch(r"\$(\d+)",pin)
                if match:
                    idx=int(match[1])-1
                    if idx<0 or idx>=len(actual):
                        raise ValueError("位置端口超出真实 RTL 声明："+n+"."+pin)
                    dest=actual[idx]
                    if dest!=pin:manager_rename_port.rename(e,p,n,pin,dest)
            for pin,v in old["ports"].items():
                if pin not in m["ports"]:
                    raise ValueError("原占位引脚 "+pin+" 未在实际 RTL 定义中找到："+n)
                if pin not in e.mi.unknown_pins(old) and v["direction"]!=m["ports"][pin]["direction"]:
                    raise ValueError("原占位引脚方向与实际 RTL 不一致："+n+"."+pin)
            filled.append(n);continue
        if e.mi.missing(old) and e.mi.missing(m):
            # A second parent may reuse the same unresolved interface; do
            # not discard previously confirmed directions or positions.
            if not set(m["ports"])<=set(old["ports"]):
                raise ValueError("缺失模块 "+n+" 具有新的引脚；请先导入其真实 RTL 定义。")
            reused.append(n);continue
        if not e.blackbox(m) and empty_definition(e,p,n):
            if old["ports"] and signature(old)!=signature(m):
                raise ValueError("空壳接口不匹配，未修改工程："+n)
            # Previously placed instances of a zero-port shell cannot be
            # retroactively assigned unknown connections.
            if not old["ports"] and signature(m) and any(c["type"]==n for d in mods.values() for c in d["cells"].values()):
                raise ValueError("已有空壳实例，请先建立一致的端口："+n)
            filled.append(n);continue
        if n==root:
            raise ValueError("顶层 "+n+" 已有电路，合并不会覆盖；请使用新名称或空壳。")
        if signature(old)!=signature(m):
            raise ValueError("已存在模块的端口名称、方向、位宽或位序不匹配："+n+"；未修改工程。")
        if e.blackbox(old) and not e.blackbox(m):
            raise ValueError("已有标准单元/黑盒与 RTL 模块重名："+n)
        reused.append(n)

    # Ignore compiled duplicate definitions, including the supplied source
    # views, and validate every connection to a reused or newly resolved type.
    # Check before touching the working project.
    future={**mods,**{n:new[n] for n in added+filled}}
    # Yosys normally pads/truncates mismatched instance ports during
    # hierarchy elaboration. Surface such a mismatch for reused drawn
    # definitions instead of quietly accepting a changed interface.
    resized={line.split("Resizing cell port ",1)[1].split(" from ",1)[0]
             for line in log if "Resizing cell port " in line and " from " in line}
    for n in added+filled:
        for inst,c in new[n]["cells"].items():
            if c["type"] in reused:
                for pin in c["connections"]:
                    if f"{n}.{inst}.{pin}" in resized:
                        raise ValueError(f"{n}.{inst}.{pin}：位宽与已有模块 {c['type']} 不符，未修改工程。")
    for n,m in future.items():
        if n not in added+filled and not any(c["type"] in added+filled for c in m["cells"].values()):
            continue
        for inst,c in m["cells"].items():
            typ=c["type"]
            if typ not in future:continue  # legacy unknown externals retained
            ports=future[typ]["ports"]
            if typ in reused and c.get("parameters"):
                raise ValueError(f"{n}.{inst}：不能对已绘制模块 {typ} 覆盖参数")
            for pin,bits in c["connections"].items():
                if pin not in ports or (bits and not e.mi.missing(future[typ]) and len(bits)!=len(ports[pin]["bits"])):
                    raise ValueError(f"{n}.{inst}.{pin}：与模块 {typ} 的端口不匹配")
                direction=c.get("port_directions",{}).get(pin)
                if direction and direction!="unknown" and not e.mi.missing(future[typ]) and direction!=ports[pin]["direction"]:
                    raise ValueError(f"{n}.{inst}.{pin}：端口方向冲突")
    done=set();active=set()
    def visit(n):
        if n in active:raise ValueError("导入会形成循环模块层级："+n)
        if n in done:return
        active.add(n)
        for c in future[n]["cells"].values():
            t=c["type"]
            if t in future and not e.blackbox(future[t]):visit(t)
        active.remove(n);done.add(n)
    for n in added+filled:visit(n)

    # A brand-new initial placeholder is not a real definition. Remove it only
    # if it is truly empty, not referenced, and wasn't supplied by the import.
    drop=(p["top"]=="top" and len(mods)==1 and empty_definition(e,p,"top")
          and "top" not in added+filled and root!="top" and root_policy!="keep"
          and not any(c["type"]=="top" for m in future.values() for c in m["cells"].values()))
    if drop:
        mods.pop("top")
        reused=[n for n in reused if n!="top"]
        for k in e._MODULE_TABLES:p.get(k,{}).pop("top",None)
    resolved=[n for n in filled if e.mi.missing(mods[n])]
    for n in added+filled:
        mods[n]=new[n]
        for k in e._MODULE_TABLES:
            if n in imported.get(k,{}):
                if k=="source_views":e.set_source(p,n,imported[k][n])
                else:p.setdefault(k,{})[n]=imported[k][n]
    for n in resolved:
        for parent,data in mods.items():
            for cell in data["cells"].values():
                if cell["type"]==n:
                    cell["port_directions"]=e.mi.directions(mods[n])
                    e.mi.clean_geometry(e,p,parent)
    # The compiled RTL root is not necessarily the project's top. A module
    # imported into a blank definition may be unrelated to the former top;
    # re-rooting in that case hides the user's entire existing hierarchy.
    imported_top=root
    def reaches(start,target):
        pending=[start];seen=set()
        while pending:
            n=pending.pop()
            if n==target:return True
            if n in seen or n not in mods:continue
            seen.add(n)
            pending.extend(c["type"] for c in mods[n].get("cells",{}).values()
                           if c["type"] in mods and not e.blackbox(mods[c["type"]]))
        return False
    if drop or root_policy=="promote":
        root=imported_top
    elif root_policy=="keep":
        root=previous_top
    elif imported_top!=previous_top and reaches(imported_top,previous_top):
        root=imported_top  # new upper-level wrapper of the previous design
    else:
        root=previous_top  # independent submodule or fill of an existing child
    for n in added+filled:
        mods[n].setdefault("attributes",{}).pop("top",None)
    if root!=previous_top or root in added+filled:
        for n,m in mods.items():
            m.setdefault("attributes",{}).pop("top",None)
            if n==root:m["attributes"]["top"]="1"
    p["top"]=root
    return p,{"added_modules":sorted(added+filled),"reused_modules":sorted(reused),
              "filled_modules":sorted(filled),"imported_top":imported_top,
              "previous_top":previous_top,"top_changed":root!=previous_top}
