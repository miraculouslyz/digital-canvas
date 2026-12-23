"""Atomic same-type cell replacement with instance-local display symbols."""
import copy
import json


def source(e, p, scope, instance):
    if p.get("verdi_connectivity_pilot"):
        raise ValueError("Cell replacement is only available in the editable project")
    m = e.module(p, scope)
    c = m["cells"].get(instance)
    if c is None:
        raise ValueError("Instance not found")
    if c.get("parameters"):
        raise ValueError("Parameterized instances are not supported by single-cell replacement")
    sig, _ = destination(e, p, c["type"])
    if any(n not in sig or (bits and len(bits) != sig[n][1]) for n, bits in c["connections"].items()):
        raise ValueError("Source has unknown or partial-width pin connections")
    return m, c, sig


def destination(e, p, typ):
    mod = p["design"]["modules"].get(typ)
    if mod is None and typ in e.GATES:
        return {n: (d, e.GENERIC_WIDTHS.get(typ, {}).get(n, 1))
                for n, d in e.gate_ports(typ).items()}, "内置通用库"
    group = p.get("cell_groups", {}).get(typ)
    custom = mod and mod.get("attributes", {}).get("dcv_standard_cell")
    if not mod or not (group or custom) or not e.is_standard_cell(p, mod):
        raise ValueError("Choose a built-in, custom or imported library cell")
    if mod.get("parameter_default_values"):
        raise ValueError("Parameterized standard cells are not supported")
    sig = {}
    for pin, v in mod["ports"].items():
        if v["direction"] not in ("input", "output") or v.get("offset") or v.get("upto") or not v["bits"]:
            raise ValueError("Only input/output pins with canonical [N:0] bit ordering are supported")
        sig[pin] = (v["direction"], len(v["bits"]))
    if not sig:
        raise ValueError("Target cell has no declared pins")
    return sig, group or "自建标准单元"


def compatible(before, after):
    from collections import Counter
    missing, extra = Counter(before.values()), Counter(after.values())
    return not (missing - extra) and all(direction == "output" for direction, _ in extra - missing)


def options(e, p, scope, instance):
    _, c, before = source(e, p, scope, instance)
    def rows(sig):
        return [{"name": pin, "direction": d, "width": w} for pin, (d, w) in sig.items()]
    cells = []
    for t in set(e.GATES) | set(p["design"]["modules"]):
        if t == c["type"]:
            continue
        try:
            sig, grp = destination(e, p, t)
        except ValueError:
            continue
        if compatible(before, sig):
            cells.append({"type": t, "group": grp, "pins": rows(sig), "pin_count": len(sig)})
    cells.sort(key=lambda c: (c["pin_count"], c["type"].casefold(), c["type"]))
    matches=matching(e,p,scope,c["type"],"project")
    return {"instance": instance, "type": c["type"], "pins": rows(before),
            "scope_count":len(matches.get(scope,[])), "project_count":sum(map(len,matches.values())),
            "project_modules":len(matches),
            "targets": cells, "revision": p["revision"]}


def matching(e,p,scope,typ,mode):
    if mode not in ("single","module","project"):raise ValueError("无效替换范围")
    modules=p["design"]["modules"]
    selected=[scope] if mode!="project" else [k for k,m in modules.items() if not e.blackbox(m)]
    return {k:names for k in selected if (names:=[n for n,c in modules[k]["cells"].items() if c["type"]==typ])}


def visual_override(e,p,scope,instance,c,before,after,mapping):
    # Extra output pins need the destination symbol or a box, never a stock
    # glyph that lies about its pin count. Electrical replacement remains valid.
    if len(before)!=len(after):return None
    old=p.get("cell_symbol_overrides",{}).get(scope,{}).get(instance)
    if old:
        shape=copy.deepcopy(old["shape"])
        order=old["pins"]
        roles=old["roles"]
    else:
        sym,kind,inferred=e.layout_symbol(p,c)
        if not kind:return None
        shape=copy.deepcopy(sym or {"kind":kind})
        order=list(before)
        if kind.startswith("DFF"):
            def rank(k):
                if k.upper() in ("D","DATA"):return 0
                if k.upper() in ("CK","CLK","CLOCK","CP"):return 1
                if k.upper() in ("RSTN","RST_N","RESETN","RESET_N","RN"):return 2
                return 3
            order.sort(key=lambda k:(before[k][0]=="output",rank(k)))
        elif kind=="MUX" and {"A","B","S"}<=set(order):
            order.sort(key=lambda k:("A","B","S").index(k) if k in ("A","B","S") else 3)
        roles=(inferred or {}).get("pin_roles",{})
    if shape["kind"]=="custom":
        # Resolve implicit anchors in the original pin order before renaming.
        anchors={}
        for direction in ("input","output"):
            pins=[k for k in order if before[k][0]==direction]
            for i,k in enumerate(pins):
                anchors[mapping[k]]=copy.deepcopy(shape.get("anchors",{}).get(k,100*(i+1)/(len(pins)+1)))
        shape["anchors"]=anchors
    return {"shape":shape,"pins":[mapping[k] for k in order],
            "roles":{mapping[k]:roles.get(k,k) for k in before}}


def validate_override(e,p,scope,instance,row):
    m=e.module(p,scope)
    c=m["cells"].get(instance)
    if not c or not isinstance(row,dict) or set(row)!={"shape","pins","roles"}:raise ValueError("无效实例符号")
    # Library grouping is restored after visual metadata during project import.
    sig={k:(d,e.width(p,m,c,k)) for k,d in e.dirs(p,c).items()}
    if not sig or any(d not in ("input","output") or type(w) is not int or w<1 for d,w in sig.values()):raise ValueError("无效实例符号引脚")
    pins=row["pins"];roles=row["roles"];shape=row["shape"]
    if (not isinstance(pins,list) or not all(isinstance(k,str) for k in pins) or len(pins)!=len(sig) or set(pins)!=set(sig)
        or not isinstance(roles,dict) or set(roles)!=set(sig) or any(not isinstance(v,str) or len(v)>200 for v in roles.values())
        or not isinstance(shape,dict)):raise ValueError("实例符号引脚不匹配")
    kind=shape.get("kind")
    if kind=="custom":
        stub=e.pad();stub["attributes"]["blackbox"]="1"
        stub["ports"]={k:{"direction":sig[k][0],"bits":list(range(2,2+sig[k][1]))} for k in pins}
        temp={"design":{"modules":{"visual":stub}}}
        e.bind_symbol(temp,"visual",shape)
        shape=temp["symbols"]["visual"]
    else:
        if not isinstance(kind,str):raise ValueError("无效实例符号类型")
        expected=({"CMP_EQX":"DCV_CMP_EQ","CMP_NEX":"DCV_CMP_NE"}.get(kind,"DCV_"+kind))
        if expected not in e.GATES or set(shape)!={"kind"}:raise ValueError("无效实例符号类型")
        from collections import Counter
        counts=Counter(sig.values())
        if counts!=Counter((d,e.GENERIC_WIDTHS.get(expected,{}).get(k,1)) for k,d in e.gate_ports(expected).items()):
            raise ValueError("实例符号引脚数量或位宽不匹配")
    return {"shape":copy.deepcopy(shape),"pins":pins[:],"roles":roles.copy()}


def load_overrides(e,p,raw):
    data=raw.get("cell_symbol_overrides",{})
    if not isinstance(data,dict):raise ValueError("无效实例符号表")
    for scope,rows in data.items():
        if not isinstance(rows,dict):raise ValueError("无效实例符号表")
        for instance,row in rows.items():
            p.setdefault("cell_symbol_overrides",{}).setdefault(scope,{})[instance]=validate_override(e,p,scope,instance,row)


def replace(e, p, scope, op):
    instance,target,mapping=op["cell"],op["target"],op["mapping"]
    if not isinstance(instance,str) or not isinstance(target,str) or not isinstance(mapping,dict):
        raise ValueError("Invalid cell replacement")
    if op.get("confirmed") is not True:raise ValueError("Confirm the pin mapping and functional equivalence first")
    _,c,before=source(e,p,scope,instance)
    after,_=destination(e,p,target)
    if target==c["type"]:raise ValueError("Choose a different cell type")
    if not compatible(before,after):raise ValueError("Target does not have compatible input and output pins")
    if (set(mapping)!=set(before) or any(not isinstance(v,str) for v in mapping.values()) or
        len(set(mapping.values()))!=len(before) or not set(mapping.values())<=set(after)):
        raise ValueError("Each source pin needs a distinct target pin")
    if any(d!="output" for n,(d,_) in after.items() if n not in mapping.values()):
        raise ValueError("A target input cannot be left unconnected by the mapping")
    if any(before[old]!=after[new] for old,new in mapping.items()):raise ValueError("Mapped pins must have the same direction and width")
    mode=op.get("scope","single")
    matches=matching(e,p,scope,c["type"],mode)
    if mode=="single":matches={scope:[instance]}
    count=sum(map(len,matches.values()))
    if "expected_count" in op and (type(op["expected_count"]) is not int or op["expected_count"]!=count):
        raise ValueError("待替换数量已变化，请重新打开窗口")
    if count>100000:raise ValueError("一次最多替换 100000 个实例")
    keep=op.get("preserve_symbol",True)
    if type(keep) is not bool:raise ValueError("无效符号保留设置")
    staged={}
    # Validate and construct *all* changes before touching the graph. Each module
    # route map is visited once, even when a net connects two replaced instances.
    for mod,names in matches.items():
        wanted=set(names);newcells={};geoms={};overrides={}
        for n in names:
            try:m,old,sig=source(e,p,mod,n)
            except ValueError as ex:raise ValueError(f"{mod}.{n}: {ex}") from ex
            if sig!=before:raise ValueError(f"{mod}.{n}: 引脚定义不一致")
            newcells[n]={**old,"type":target,"connections":{mapping[k]:bits for k,bits in old["connections"].items()},
                         "port_directions":{k:d for k,(d,_) in after.items()}}
            w,h=e.layout_cell_size(p,mod,n,old)
            geoms[n]={"width":w,"height":h,"locked":False}
            overrides[n]=visual_override(e,p,mod,n,old,before,after,mapping) if keep else None
        def endpoint(row):
            if row[0]!="c" or row[1] not in wanted:return row
            if row[2] not in mapping:raise ValueError(f"{mod}.{row[1]}: 图形引用了未知引脚")
            return ["c",row[1],mapping[row[2]]]
        def edge(row):return [endpoint(ep) for ep in row]
        updates={}
        for field in ("wire_routes","wire_tracks","wire_junctions","wire_layout"):
            old=p.get(field,{}).get(mod)
            if old is None:continue
            new={}
            for k,row in old.items():
                key=e.route_key(edge(json.loads(k)))
                if key in new:raise ValueError("Replacement would create duplicate drawing routes")
                new[key]={**row,"trunk":edge(row["trunk"])} if isinstance(row,dict) and "trunk" in row else row
            updates[field]=new
        for field in ("open_wires","net_markers"):
            old=p.get(field,{}).get(mod)
            if old is None:continue
            if field=="open_wires":
                updates[field]={k:{**r,"endpoint":edge(r["endpoint"]) if len(r["endpoint"])==2 else endpoint(r["endpoint"])} for k,r in old.items()}
            else:updates[field]={k:{**r,"ends":edge(r["ends"])} for k,r in old.items()}
        staged[mod]=(newcells,geoms,overrides,updates)
    for mod,(newcells,geoms,overrides,updates) in staged.items():
        m=e.module(p,mod)
        m["cells"].update(newcells)
        gb=p.setdefault("cell_geometry",{}).setdefault(mod,{})
        ob=p.setdefault("cell_symbol_overrides",{}).setdefault(mod,{})
        for n,g in geoms.items():gb.setdefault(n,g)
        for n,row in overrides.items():
            if row is None:ob.pop(n,None)
            else:ob[n]=row
        if not ob:p["cell_symbol_overrides"].pop(mod,None)
        for field,value in updates.items():p[field][mod]=value
    return p
