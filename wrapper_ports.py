"""Transaction-safe wrapper boundary promotion, based on ordered conductor IDs.

Pin directions are hints only for disconnected pins. A connected sink may
expose a driven internal net as an output; never add a second driver.
"""
import copy
import re
import engine as e
import module_interface as mi
from manager_workbench import Graph, _allocate

MAX_ITEMS = 250

def _scope(p, mod):
    if p.get("verdi_connectivity_pilot"):
        raise ValueError("只读快照不能引出端口")
    m = e.module(p, mod)
    if mi.missing(m):
        raise ValueError("请先补齐当前模块的定义")
    return m

def _valid_name(name):
    return (isinstance(name,str) and len(name)<=200 and e.NAME.fullmatch(name)
            and name not in e._HDL_RESERVED and name not in ("__proto__","constructor","prototype"))

def _pin_meta(p,g,k):
    c=g.m["cells"][k[1]]
    return p["design"]["modules"].get(c["type"],{}).get("ports",{}).get(k[2],{})

def _meta(rec):
    return {k:rec[k] for k in ("offset","upto","signed") if k in rec}

def _descriptor(p,g,item):
    if not isinstance(item,dict):
        raise ValueError("无效的引出项")
    kind=item.get("kind")
    if kind=="pin":
        k=(kind,item.get("cell"),item.get("pin"))
        if k not in g.bits:
            raise ValueError("引脚不存在")
        w=g.width[k]
        role=g.roles[k]
        if not isinstance(w,int) or not 1<=w<=4096:
            raise ValueError("引脚位宽不明或超过 4096")
        if role not in ("drive","load"):
            raise ValueError("双向或方向不明的引脚，请人工处理")
        b=list(g.bits[k])
        if b and len(b)!=w:
            raise ValueError("实际连接宽度与引脚声明不一致")
        rec=_pin_meta(p,g,k)
        meta=_meta(rec) if len(rec.get("bits",[]))==w else {}
        return k,w,b,meta
    if kind=="net":
        n=item.get("net")
        rec=g.names.get(n)
        if not rec or not 1<=len(rec.get("bits",[]))<=4096:
            raise ValueError("网络不存在或位宽不明")
        return (kind,"",n),len(rec["bits"]),list(rec["bits"]),_meta(rec)
    raise ValueError("只支持实例引脚或本层网络")

def _selection(w,meta,selection):
    if selection is None:
        return slice(0,w),meta
    if (not isinstance(selection,list) or len(selection)!=2 or
            any(type(v) is not int for v in selection)):
        raise ValueError("位段必须为 [左边界,右边界]")
    a,b=selection;off=meta.get("offset",0);upto=bool(meta.get("upto"))
    if not off<=a<off+w or not off<=b<off+w:
        raise ValueError("位选超出声明范围")
    if a!=b and (a<b)!=upto:
        raise ValueError("位段方向与声明不一致")
    if abs(a-b)+1==w:
        return slice(0,w),meta
    lo,hi=sorted((a,b))
    start=(off+w-1-hi) if upto else (lo-off)
    end=start+hi-lo+1
    return slice(start,end),dict(offset=lo,upto=int(upto))

def _driver_roles(g,b):
    result=[]
    for bit in b:
        drivers=0
        for ep in g.touch.get(bit,()):
            role=g.roles[ep]
            if role in ("both","unknown"):
                raise ValueError("网络含双向或未知方向端点，请人工处理")
            if role=="drive":
                drivers+=g.bits[ep].count(bit)
        if drivers>1:
            raise ValueError("网络存在多个驱动，禁止引出")
        result.append(drivers)
    return result

def _range(w,meta):
    return e.port_range(dict(bits=[0]*w,**meta))

def _record(item,k,b,meta,name,direction,action,**extra):
    return dict(kind=k[0],**({"cell":k[1],"pin":k[2]} if k[0]=="pin" else {"net":k[2]}),
                name=name,direction=direction,width=len(b),range=e.port_range(dict(bits=b,**meta)),
                selection=item.get("selection"), action=action,**extra)

def _plan_one(p,mod,item,seen):
    g=Graph(p,mod);m=g.m;k,w,b,meta=_descriptor(p,g,item)
    sel,shape=_selection(w,meta,item.get("selection"))
    if not b:
        # A selected slice on an entirely open pin needs a full-width
        # vector; unselected bits remain private, never tied to a constant.
        b=_allocate(m,w)
        m["cells"][k[1]]["connections"][k[2]]=b[:]
        g=Graph(p,mod)
    bits=b[sel]
    if any(type(v) is not int or v<0 for v in bits) or len(set(bits))!=len(bits):
        raise ValueError("不能引出常量、重复位或不明位")
    drivers=_driver_roles(g,bits)
    if len(set(drivers))!=1:
        raise ValueError("所选位段驱动状态混合，请拆分后引出")
    explicit=item.get("name")
    if explicit is not None and not _valid_name(explicit):
        raise ValueError("请输入有效的 Verilog 端口名")
    vector=tuple(bits)
    # A batch containing multiple pins on the same conductor should not
    # manufacture two aliases. Conflicting explicit aliases are errors.
    if vector in seen:
        previous=seen[vector]
        if explicit is not None and explicit!=previous["name"]:
            raise ValueError("同一位段指定了不同端口名")
        return None

    existing=[]
    for n,rec in m["ports"].items():
        old=rec["bits"]
        if old==bits:
            existing.append((n,rec))
        elif len(old)>=len(bits) and set(bits)<=set(old):
            # Already exposed as a contiguous slice of a boundary port.
            # Reusing the existing declaration avoids alias input drivers.
            start=old.index(bits[0])
            if old[start:start+len(bits)]==bits:
                existing.append((n,rec))
            elif rec["direction"]=="input":
                raise ValueError("所选位段已通过边界输入连接，但位序不同")
        elif rec["direction"]=="input" and set(old).intersection(bits):
            raise ValueError("所选位段部分已由边界输入驱动，请拆分后引出")
    if existing:
        n,rec=next(((n,r) for n,r in existing if n==explicit),existing[0])
        if explicit is not None and explicit!=n:
            raise ValueError("此网络位段已引出为端口："+n)
        r=_record(item,k,bits,shape,n,rec["direction"],"existing")
        seen[vector]=r
        return r

    direction="output" if drivers[0] else "input"
    aliases=[n for n,rec in m["netnames"].items() if rec["bits"]==bits]
    def shape_ok(rec):
        return (rec.get("offset",0),bool(rec.get("upto")),bool(rec.get("signed")))==(
            shape.get("offset",0),bool(shape.get("upto")),bool(shape.get("signed")))
    parents=[inst for module in p["design"]["modules"].values()
             for inst in module.get("cells",{}).values() if inst["type"]==mod]
    occupied=lambda n: (n in m["ports"] or n in m["cells"] or n in m.get("memories",{}) or
                        n in p.get("net_markers",{}).get(mod,{}) or
                        n in m["netnames"] and (n not in aliases or not shape_ok(m["netnames"][n])) or
                        any(n in inst.get("connections",{}) for inst in parents))
    if explicit:
        if occupied(explicit):
            raise ValueError("端口名称冲突："+explicit)
        n=explicit
    else:
        n=next((name for name in sorted(aliases)
                if _valid_name(name) and not occupied(name) and not m["netnames"][name].get("hide_name")),None)
        if n is None:
            base=re.sub(r"[^A-Za-z0-9_]","_",(k[1]+"_" if k[0]=="pin" else "")+k[2])[:180]
            if not _valid_name(base):
                base="p_"+base
            n=base;i=1
            while occupied(n):
                i+=1;n=f"{base}_{i}"
    m["ports"][n]=dict(bits=bits[:],direction=direction,**shape)
    m["netnames"].setdefault(n,dict(bits=bits[:],hide_name=0,attributes={},**shape))
    r=_record(item,k,bits,shape,n,direction,"create",parents=len(parents))
    seen[vector]=r
    return r

def _transaction(p,mod,items):
    m=_scope(p,mod)
    if not isinstance(items,list) or not 1<=len(items)<=MAX_ITEMS:
        raise ValueError("请选择 1–250 个端点/网络")
    # Copy-on-write the only mutated module; all other modules are read-only.
    q={**p,"design":{**p["design"],"modules":{**p["design"]["modules"],mod:copy.deepcopy(m)}}}
    # Resolve explicit names by electrical identity before consuming the UI's
    # display order. A named net may follow an unnamed pin on the same wire.
    g=Graph(p,mod)
    chosen={};keys=[]
    for item in items:
        k,w,b,meta=_descriptor(p,g,item)
        sl,_=_selection(w,meta,item.get("selection"))
        key=("bits",tuple(b[sl])) if b else ("open",k,sl.start,sl.stop)
        keys.append(key)
        if item.get("name") is not None:
            n=item["name"]
            if not _valid_name(n):raise ValueError("请输入有效的 Verilog 端口名")
            if key in chosen and chosen[key]!=n:raise ValueError("同一位段指定了不同端口名")
            chosen[key]=n
    rows=[];seen={}
    for key,item in zip(keys,items):
        row=_plan_one(q,mod,{**item,"name":chosen[key]} if key in chosen else item,seen)
        if row is not None:rows.append(row)
    return q["design"]["modules"][mod],dict(module=mod,revision=p["revision"],ports=rows,
                                            created=sum(r["action"]=="create" for r in rows),
                                            deduplicated=len(items)-len(rows))

def _status(g,k,w,b):
    # A pin’s allocated bit vector alone is not evidence of a connection
    # to another endpoint. Keep untouched bits of partially exposed pins
    # identifiable as open, even though the Yosys representation now has
    # a complete vector.
    if not b:
        return dict(connected=False,open_count=w,partial=False)
    count=sum(type(bit) is int and not (g.touch.get(bit,set())-{k}) for bit in b) if k[0]=="pin" else 0
    return dict(connected=count<len(b),open_count=count,partial=0<count<len(b))

def _candidate(p,g,item):
    try:
        k,w,b,meta=_descriptor(p,g,item)
        d=g.roles[k] if k[0]=="pin" else None
        if b:
            if any(type(v) is not int or v<0 for v in b) or len(set(b))!=len(b):
                raise ValueError("含常量、重复位或不明位")
            states=_driver_roles(g,b)
            if len(set(states))!=1:
                raise ValueError("位段驱动状态混合")
            d="drive" if states[0] else "load"
        existing=next((n for n,r in g.m["ports"].items() if tuple(r["bits"])==tuple(b)),None) if b else None
        direction=g.m["ports"][existing]["direction"] if existing else ("output" if d=="drive" else "input")
        return dict(item,width=w,range=_range(w,meta),**_status(g,k,w,b),direction=direction,existing=existing)
    except ValueError as ex:
        # Preserve available width/range so users may still explicitly select
        # a safe slice of a mixed bus; commit always revalidates it.
        try:
            k,w,b,meta=_descriptor(p,g,item)
            return dict(item,width=w,range=_range(w,meta),**_status(g,k,w,b),warning=str(ex))
        except ValueError:
            return dict(item,width=None,range=None,warning=str(ex))

def preview(p,mod,items=None):
    _scope(p,mod)
    if items is not None:return _transaction(p,mod,items)[1]
    g=Graph(p,mod)
    pins=[_candidate(p,g,dict(kind="pin",cell=k[1],pin=k[2])) for k in g.bits if k[0]=="pin"]
    nets=[_candidate(p,g,dict(kind="net",net=n)) for n,r in sorted(g.names.items()) if r.get("bits") and not r.get("hide_name")]
    return dict(module=mod,revision=p["revision"],pins=pins,nets=nets)

def promote(p,mod,items):
    new,report=_transaction(p,mod,items)
    old=e.module(p,mod)
    old.clear();old.update(new)
    return report
