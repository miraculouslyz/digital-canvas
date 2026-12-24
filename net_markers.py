"""Named signal taps: schematic-only symbols, backed by real module-local Yosys conductors."""
import re


ID=re.compile(r"@marker_[1-9][0-9]{0,8}\Z")

def tag_orientation(value):
    if value not in ("right","down","left","up"):
        raise ValueError("TAG 朝向必须为右、下、左或上")
    return value

def selected_bits(net, raw):
    """Resolve HDL indices, textual order MSB to LSB, to Yosys bit order."""
    data=net["bits"]
    if raw is None:return list(data),None
    if not isinstance(raw,str) or len(raw)>33_000:raise ValueError("TAG 位选格式无效")
    raw=re.sub(r"\s+","",raw)
    offset=net.get("offset",0)
    upto=bool(net.get("upto"))
    indices=[];parts=[]
    for field in raw.split(","):
        m=re.fullmatch(r"(-?\d{1,10})(?::(-?\d{1,10}))?",field)
        if not m:raise ValueError("TAG 位选请用单个位、范围或逗号分隔，例如 7、7:4、7,2,0")
        a,b=int(m[1]),int(m[2] or m[1])
        if not all(offset<=i<offset+len(data) for i in (a,b)):
            raise ValueError("TAG 位选超出原网络的声明范围")
        if a!=b and (a>b)==upto:raise ValueError("TAG 范围方向应与原网络的声明方向一致")
        step=1 if a<=b else -1
        indices.extend(range(a,b+step,step))
        parts.append(str(a) if a==b else f"{a}:{b}")
        if len(indices)>4096:raise ValueError("TAG 最多 4096 位")
    if len(set(indices))!=len(indices):raise ValueError("TAG 位选不可重复")
    return [data[len(data)-1-(i-offset) if upto else i-offset] for i in reversed(indices)],",".join(parts)

def marker_label(r):
    name=r["label"] or "未命名线网"; selection=r.get("selection")
    if not selection:return name
    items=selection.split(",")
    if len(items)==1:return f"{name}[{items[0]}]"
    return "{"+",".join(f"{name}[{part}]" for part in items)+"}"

def named_net(m,label):
    if not isinstance(label,str):return None
    return m["netnames"].get(label) or m["ports"].get(label)

def backing_net(m,r):
    if r["label"]:return named_net(m,r["label"])
    return {"bits":r["wire_bits"]} if "wire_bits" in r else None

def live_conductors(m):
    return {v for rec in (*m["ports"].values(),*m["netnames"].values()) for v in rec["bits"] if type(v) is int} | {
        v for c in m["cells"].values() for cb in c["connections"].values() for v in cb if type(v) is int}

def bits(m,r):
    if r["kind"]=="tag":
        net=backing_net(m,r)
        try:return selected_bits(net,r.get("selection"))[0] if r["width"] and net else []
        except ValueError:return []
    return [r["kind"][-1]]*r["width"]

def epinfo(e,p,m,ep):
    if not isinstance(ep,(list,tuple)) or len(ep)!=3 or not all(isinstance(k,str) for k in ep):raise ValueError("端点无效")
    kind,n,k=ep
    if kind=="p" and n==k and n in m["ports"]:
        v=m["ports"][n];return v["bits"],len(v["bits"]),v["direction"] in ("input","inout")
    if kind=="c" and n in m["cells"]:
        c=m["cells"][n];d=e.dirs(p,c).get(k)
        if d in ("input","output"):return c["connections"].get(k,[]),e.width(p,m,c,k),d=="output"
    raise ValueError("请选择本层的明确驱动或接收端口")

def record(e,m,kind,label,w,xy,selection=None,wire=None,*,live=None):
    pending=kind=="tag" and type(w)==int and w==0 and label=="" and selection is None and wire is None
    if pending:return {"kind":"tag","label":"","width":0,"xy":e.visual_xy(xy),"ends":[]}
    if kind not in ("tag","const0","const1"):raise ValueError("标记类型错误")
    if kind=="tag":
        if wire is not None:
            if label!="" or not isinstance(wire,list) or not 1<=len(wire)<=4096 or any(type(v) is not int for v in wire) or len(set(wire))!=len(wire):
                raise ValueError("无效的未命名线网引用")
            if live is not None and not live.issuperset(wire):raise ValueError("TAG 对应的未命名线网已不存在")
            net={"bits":wire}
        else:
            net=named_net(m,label)
            if net is None:raise ValueError("TAG 只能绑定已有线网；请先创建网络，或在画布上点已有连线。")
        vector,selection=selected_bits(net,selection)
        if w is None:w=len(vector)
        if type(w)!=int or w!=len(vector):raise ValueError("TAG 位宽不符")
    elif selection is not None or wire is not None:raise ValueError("仅 TAG 支持网络位选")
    if type(w)!=int or not 1<=w<=4096:raise ValueError("位宽应为 1–4096")
    if kind!="tag":label="1'b"+kind[-1] if w==1 else ("%d × %s"%(w,kind[-1]))
    r={"kind":kind,"label":label,"width":w,"xy":e.visual_xy(xy),"ends":[]}
    if selection is not None:r["selection"]=selection
    if wire is not None:r["wire_bits"]=wire[:]
    return r

def drawn_widths(e,p,m,mod):
    edges,_=e.links(p,m)
    _,drawn,_=render(e,p,m,mod,edges,[None]*len(edges),"")
    return {(tuple(a),tuple(b)):w for a,b,w in drawn}

def wire_bits(e,p,m,mod,edge,drawn=None,*,allow_partial=False):
    """Get the exact ordered conductor vector of a rendered complete wire."""
    e.route_key(edge)
    pair=tuple(tuple(ep) for ep in edge)
    markers=p.get("net_markers",{}).get(mod,{})
    width=(drawn if drawn is not None else drawn_widths(e,p,m,mod)).get(pair,0)
    def vector(ep):
        k,n,pin=ep
        if k=="p" and n==pin:
            if n in markers:return bits(m,markers[n])
            return m["ports"].get(n,{}).get("bits",[])
        if k=="c":
            return m["cells"].get(n,{}).get("connections",{}).get(pin,[])
        return []
    a,b=(vector(ep) for ep in pair)
    if allow_partial:
        # A hub may tap a real bit-selected branch, in source endpoint order.
        # Intersection is validated against the actual drawn electrical edge.
        shared=set(a)&set(b)
        a=list(dict.fromkeys(x for x in a if x in shared))
        b=a
    if not 1<=width<=4096 or len(a)!=width or a!=b or not all(type(v) is int for v in a) or len(set(a))!=width:
        raise ValueError("只能绑定到本层完整、位序一致的普通线网")
    return list(a)

def stub_bits(e,p,m,mod,stub):
    if not isinstance(stub,str):raise ValueError("无效的悬空线")
    row=p.get("open_wires",{}).get(mod,{}).get(stub)
    if not row:raise ValueError("悬空线不存在")
    a,w,driver=epinfo(e,p,m,row["endpoint"])
    if not driver or not 1<=len(a)<=4096 or len(a)!=w or not all(type(v) is int for v in a) or len(set(a))!=w:
        raise ValueError("请选择有驱动且已绑定线网的完整悬空线")
    return list(a)

def from_wire(e,p,m,mod,o,xy):
    if ("stub" in o)==("edge" in o):raise ValueError("请选择一根线绑定 TAG")
    a=stub_bits(e,p,m,mod,o["stub"]) if "stub" in o else wire_bits(e,p,m,mod,o["edge"])
    preferred=o.get("label"); selection=o.get("selection")
    name=preferred if (named_net(m,preferred) or {}).get("bits")==a else None
    if name is None:
        existing=(n for n in dict.fromkeys((*m["netnames"],*m["ports"]))
                  if named_net(m,n)["bits"]==a and not named_net(m,n).get("hide_name"))
        name=next((n for n in existing if selection is None or (named_net(m,n).get("offset",0)==0 and not named_net(m,n).get("upto"))),None)
    # Unnamed wires are referenced by conductor identity in the drawing only.
    # Never create a net or a name in the electrical design to hold a TAG.
    return record(e,m,"tag",name or "",None,xy,selection,None if name else a)

def operation(e,p,m,mod,o):
    rs=p.setdefault("net_markers",{}).setdefault(mod,{})
    if o["op"]=="add_net_marker":
        if len(rs)>=2048:raise ValueError("本层最多 2048 个网络标记")
        kind=o["kind"];xy=e.visual_xy(o["xy"]);selection=o.get("selection")
        pending=o.get("unbound") is True
        if pending:
            if kind!="tag" or "edge" in o or "stub" in o or "label" in o or "width" in o or selection is not None:
                raise ValueError("未绑定 TAG 不接收线网、名称或位宽")
            new=record(e,m,kind,"",0,xy)
        elif "edge" in o or "stub" in o:
            if kind!="tag":raise ValueError("请选择一根线添加 TAG")
            new=from_wire(e,p,m,mod,o,xy)
        else:
            width=o.get("width") if kind!="tag" or selection is None else None
            new=record(e,m,kind,o.get("label",""),width,xy,selection)
        k=1
        while "@marker_"+str(k) in rs or "@marker_"+str(k) in m["ports"]:k+=1
        rs["@marker_"+str(k)]=new;return
    if o["op"]=="orient_net_tag":
        mark=rs.get(o.get("marker"))
        if not mark or mark["kind"]!="tag":raise ValueError("请选择当前层级的 TAG")
        direction=tag_orientation(o["orientation"])
        if direction=="right":mark.pop("orientation",None)
        else:mark["orientation"]=direction
        return
    if o["op"]=="bind_net_tag_wire":
        mark=rs.get(o.get("marker"))
        if not mark or mark["kind"]!="tag" or mark["width"]!=0 or mark["ends"]:
            raise ValueError("请选择当前层未绑定的 TAG")
        mark.update(from_wire(e,p,m,mod,o,mark["xy"]))
        return
    mark=o["marker"];r=rs[mark]
    if r["kind"]=="tag" and r["width"]==0:raise ValueError("请先把 TAG 绑定到完整线网")
    ep=o["endpoint"];old,w,driver=epinfo(e,p,m,ep);bs=bits(m,r)
    if w is None or w!=len(bs):raise ValueError("端点与标记位宽不同")
    if driver and any(type(b)!=int for b in bs):raise ValueError("不能驱动常量")
    def driven(seq,ignore=None):
        v=set(seq)
        if any(type(b)!=int for b in v):return True
        for n,s in m["ports"].items():
            if ("p",n,n)!=ignore and s["direction"] in ("input","inout") and v.intersection(s["bits"]):return True
        for n,c in m["cells"].items():
            direction=e.dirs(p,c)
            for k,cb in c["connections"].items():
                if ("c",n,k)!=ignore and direction.get(k) in ("output","inout") and v.intersection(cb):return True
        return False
    if driver and driven(bs,tuple(ep)):raise ValueError("该网络已有驱动，不能接入第二个输出")
    if ep[0]=="p" and bs!=old:
        # An input may name an undriven tag (loads drawn before the driver).
        # Alias both vectors in bit order; never delete/conflate existing drivers.
        if driver:old,bs=bs,old
        # Connecting a named top-level output must preserve its existing fanout and aliases.
        if driven(old) or len(set(old))!=len(old) or set(bs).intersection(old):raise ValueError("该端口已有驱动或包含重叠位，请先断开")
        mapping=dict(zip(old,bs))
        for bucket in (m["ports"],m["netnames"]):
            for rec in bucket.values():rec["bits"]=[mapping.get(v,v) for v in rec["bits"]]
        for c in m["cells"].values():
            for pin,cb in c["connections"].items():c["connections"][pin]=[mapping.get(v,v) for v in cb]
        for q in rs.values():
            if "wire_bits" in q:q["wire_bits"]=[mapping.get(v,v) for v in q["wire_bits"]]
    elif ep[0]=="c":
        if old and old!=bs:raise ValueError("该引脚已接入其他网络，请先断开")
        m["cells"][ep[1]]["connections"][ep[2]]=list(bs)
    for q in rs.values():q["ends"]=[a for a in q["ends"] if a!=ep]
    r["ends"].append(list(ep))

def load(e,p,raw):
    data=raw.get("net_markers",{})
    if not isinstance(data,dict):raise ValueError("无效标记表")
    for mod,rs in data.items():
        m=e.module(p,mod)
        if not isinstance(rs,dict) or len(rs)>2048:raise ValueError("无效标记数量")
        seen=set();out={}
        live=live_conductors(m) if any(isinstance(v,dict) and "wire_bits" in v for v in rs.values()) else None
        for k,v in rs.items():
            if not ID.fullmatch(k) or k in m["ports"] or not isinstance(v,dict):raise ValueError("无效标记名称")
            if type(v.get("width")) is not int:raise ValueError("标记位宽无效")
            r=record(e,m,v["kind"],v["label"],v["width"],v["xy"],v.get("selection"),v.get("wire_bits"),live=live)
            if "orientation" in v:
                if r["kind"]!="tag":raise ValueError("仅 TAG 支持朝向")
                direction=tag_orientation(v["orientation"])
                if direction!="right":r["orientation"]=direction
            es=v["ends"]
            if not isinstance(es,list) or len(es)>16384 or (r["width"]==0 and es):
                raise ValueError("无效标记端点列表")
            for ep in es:
                cb,_,drv=epinfo(e,p,m,ep)
                if cb!=bits(m,r) or tuple(ep) in seen or (drv and r["kind"]!="tag"):raise ValueError("标记端点与工程网表不符")
                seen.add(tuple(ep));r["ends"].append(ep)
            out[k]=r
        p.setdefault("net_markers",{})[mod]=out

def prune(e,p,m,mod):
    rs=p.get("net_markers",{}).get(mod,{})
    live=live_conductors(m) if any("wire_bits" in r for r in rs.values()) else set()
    for r in rs.values():
        bs=bits(m,r)
        if r["kind"]=="tag" and r["width"] and (len(bs)!=r["width"] or
                ("wire_bits" in r and (len(set(r["wire_bits"]))!=len(r["wire_bits"]) or not live.issuperset(r["wire_bits"])))):
            r.update(label="",width=0,ends=[])
            r.pop("wire_bits",None);r.pop("selection",None)
            continue
        clean=[]
        for ep in r["ends"]:
            try:cb,_,_=epinfo(e,p,m,ep)
            except ValueError:continue
            if cb==bs:clean.append(ep)
        r["ends"]=clean

def render(e,p,m,mod,edges,sigs,focus):
    rs=p.get("net_markers",{}).get(mod,{})
    if not rs:return [],edges,sigs
    ms=[];extras=[];metadata=[];masksink=set()
    for k,r in rs.items():
        bs=bits(m,r);sig=".".join(map(str,sorted(set(bs)))) if bs and all(type(b)==int for b in bs) else None
        valid=[]
        for ep in r["ends"]:
            try:cb,_,drv=epinfo(e,p,m,ep)
            except ValueError:continue
            if cb==bs:valid.append((tuple(ep),drv))
        if focus and not valid:continue
        ms.append(dict(name=k,marker=True,marker_kind=r["kind"],marker_label=marker_label(r),direction="input",width=r["width"],signal_id=sig,range=None,xy=r["xy"]))
        if r["kind"]=="tag":
            net=backing_net(m,r)
            all_bits=net["bits"] if net else []
            ms[-1].update(tag_network=r["label"] or None, tag_selection=r.get("selection"),
                          tag_network_id=".".join(map(str,sorted(set(all_bits)))) if all_bits and all(type(v) is int for v in all_bits) else None)
            ms[-1]["tag_orientation"]=r.get("orientation","right")
            if r["width"]==0:
                ms[-1].update(tag_unbound=True,marker_label="TAG · 未绑定")
        me=("p",k,k)
        for ep,drv in valid:
            a,b=(ep,me) if drv else (me,ep)
            extras.append((a,b,len(bs)));metadata.append(dict(id=sig,name=marker_label(r),ports=[ep[1]] if ep[0]=="p" else [],constant=not sig,whole=True,hub_order=".".join(map(str,bs)) if sig else None))
            if not drv:masksink.add(ep)

    kept=[(ed,si) for ed,si in zip(edges,sigs) if ed[1] not in masksink]
    return ms,[ed for ed,_ in kept]+extras,[si for _,si in kept]+metadata
