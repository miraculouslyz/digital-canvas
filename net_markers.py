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
    name=r["label"]; selection=r.get("selection")
    if not selection:return name
    items=selection.split(",")
    if len(items)==1:return f"{name}[{items[0]}]"
    return "{"+",".join(f"{name}[{part}]" for part in items)+"}"

def bits(m,r):
    if r["kind"]=="tag":
        net=m["netnames"].get(r["label"])
        return selected_bits(net,r.get("selection"))[0] if r["width"] and net else []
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

def record(e,m,kind,label,w,xy,selection=None):
    if kind=="tag" and type(w)==int and w==0 and label=="" and selection is None:
        return {"kind":"tag","label":"","width":0,"xy":e.visual_xy(xy),"ends":[]}
    if type(w)!=int or not 1<=w<=4096 or kind not in ("tag","const0","const1"):raise ValueError("标记类型或位宽错误")
    if kind=="tag":
        label=e.name(label)
        if label not in m["netnames"]:raise ValueError("TAG 对应网络不存在")
        if len(selected_bits(m["netnames"][label],selection)[0])!=w:
            raise ValueError("TAG 位宽不符")
    elif selection is not None:raise ValueError("仅 TAG 支持网络位选")
    else:label="1'b"+kind[-1] if w==1 else ("%d × %s"%(w,kind[-1]))
    r={"kind":kind,"label":label,"width":w,"xy":e.visual_xy(xy),"ends":[]}
    if selection is not None:r["selection"]=selected_bits(m["netnames"][label],selection)[1]
    return r

def wire_label(e,p,m,mod,edge,preferred,selection=None):
    """Bind a TAG to the exact ordered bits of a rendered complete wire."""
    e.route_key(edge)
    pair=tuple(tuple(ep) for ep in edge)
    markers=p.get("net_markers",{}).get(mod,{})
    edges,_=e.links(p,m)
    _,drawn,_=render(e,p,m,mod,edges,[None]*len(edges),"")
    width=next((w for a,b,w in drawn if (tuple(a),tuple(b))==pair),0)
    def vector(ep):
        k,n,pin=ep
        if k=="p" and n==pin:
            if n in markers:return bits(m,markers[n])
            return m["ports"].get(n,{}).get("bits",[])
        if k=="c":
            return m["cells"].get(n,{}).get("connections",{}).get(pin,[])
        return []
    a,b=(vector(ep) for ep in pair)
    if not 1<=width<=4096 or len(a)!=width or a!=b or not all(type(v) is int for v in a) or len(set(a))!=width:
        raise ValueError("只能绑定到本层完整、位序一致的普通线网")
    nets=m["netnames"]
    def compatible(n):
        return isinstance(n,str) and len(n)<=200 and e.NAME.fullmatch(n) and n not in e._HDL_RESERVED and nets[n]["bits"]==a
    if isinstance(preferred,str) and preferred in nets and compatible(preferred):
        return preferred,width
    if isinstance(preferred,str) and len(preferred)<=200 and e.NAME.fullmatch(preferred) and preferred not in e._HDL_RESERVED and preferred not in nets and m["ports"].get(preferred,{}).get("bits")==a:
        nets[preferred]={"bits":list(a),"attributes":{},"hide_name":0,**{k:m["ports"][preferred][k] for k in ("offset","upto") if k in m["ports"][preferred]}}
        return preferred,width
    existing=next((n for n in nets if compatible(n) and (selection is None or (nets[n].get("offset",0)==0 and not nets[n].get("upto")))),None)
    if existing is not None:return existing,width
    # Unnamed/escaped HDL signals can still be tagged; alias the same bits, never allocate new bits.
    i=1
    while (label:="tag_net_"+str(i)) in nets or label in m["ports"]:i+=1
    nets[label]={"bits":list(a),"attributes":{},"hide_name":0}
    return label,width

def operation(e,p,m,mod,o):
    rs=p.setdefault("net_markers",{}).setdefault(mod,{})
    if o["op"]=="add_net_marker":
        if len(rs)>=2048:raise ValueError("本层最多 2048 个网络标记")
        kind=o["kind"];xy=e.visual_xy(o["xy"]);selection=o.get("selection")
        pending=o.get("unbound") is True
        if pending:
            if kind!="tag" or "edge" in o or "label" in o or "width" in o or selection is not None:
                raise ValueError("未绑定 TAG 不接收线网、名称或位宽")
            label,w="",0
        elif "edge" in o:
            if kind!="tag":raise ValueError("只能为导线添加 TAG")
            label,w=wire_label(e,p,m,mod,o["edge"],o.get("label"),selection)
        else:
            w=o.get("width");label=o.get("label","")
        if selection is not None:
            if kind!="tag":raise ValueError("仅 TAG 支持网络位选")
            net=m["netnames"].get(label) or m["ports"].get(label)
            if not net:raise ValueError("请选择已存在的网络再做位选")
            if label not in m["netnames"]:
                m["netnames"][label]={**{key:net[key] for key in ("offset","upto") if key in net},"bits":list(net["bits"]),"attributes":{},"hide_name":0}
            w=len(selected_bits(net,selection)[0])
        if not pending and (type(w)!=int or not 1<=w<=4096):raise ValueError("位宽应为 1–4096")
        if kind=="tag" and not pending:
            label=e.name(label)
            if label not in m["netnames"] and label in m["ports"]:
                v=m["ports"][label]
                m["netnames"][label]={**{key:v[key] for key in ("offset","upto") if key in v},"bits":list(v["bits"]),"attributes":{},"hide_name":0}
            if label not in m["netnames"]:
                start=e.index_bits(m);m["netnames"][label]={"bits":list(range(start,start+w)),"attributes":{},"hide_name":0}
        k=1
        while "@marker_"+str(k) in rs or "@marker_"+str(k) in m["ports"]:k+=1
        rs["@marker_"+str(k)]=record(e,m,kind,label,w,xy,selection);return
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
        selection=o.get("selection")
        label,w=wire_label(e,p,m,mod,o["edge"],o.get("label"),selection)
        if selection is not None:
            bs,selection=selected_bits(m["netnames"][label],selection)
            w=len(bs)
        mark.update(label=label,width=w)
        if selection is not None:mark["selection"]=selection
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
        for k,v in rs.items():
            if not ID.fullmatch(k) or k in m["ports"] or not isinstance(v,dict):raise ValueError("无效标记名称")
            r=record(e,m,v["kind"],v["label"],v["width"],v["xy"],v.get("selection"))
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
    for r in p.get("net_markers",{}).get(mod,{}).values():
        clean=[]
        for ep in r["ends"]:
            try:cb,_,_=epinfo(e,p,m,ep)
            except ValueError:continue
            if cb==bits(m,r):clean.append(ep)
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
            ms[-1]["tag_orientation"]=r.get("orientation","right")
            if r["width"]==0:
                ms[-1].update(tag_unbound=True,marker_label="TAG · 未绑定")
        me=("p",k,k)
        for ep,drv in valid:
            a,b=(ep,me) if drv else (me,ep)
            extras.append((a,b,len(bs)));metadata.append(dict(id=sig,name=marker_label(r),ports=[ep[1]] if ep[0]=="p" else [],constant=not sig,whole=True))
            if not drv:masksink.add(ep)

    kept=[(ed,si) for ed,si in zip(edges,sigs) if ed[1] not in masksink]
    return ms,[ed for ed,_ in kept]+extras,[si for _,si in kept]+metadata
