"""Named signal taps: schematic-only symbols, backed by real module-local Yosys conductors."""
import re


ID=re.compile(r"@marker_[1-9][0-9]{0,8}\Z")

def bits(m,r):
    if r["kind"]=="tag":
        return m["netnames"].get(r["label"],{}).get("bits",[])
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

def record(e,m,kind,label,w,xy):
    if type(w)!=int or not 1<=w<=4096 or kind not in ("tag","const0","const1"):raise ValueError("标记类型或位宽错误")
    if kind=="tag":
        label=e.name(label)
        if label not in m["netnames"] or len(m["netnames"][label]["bits"])!=w:raise ValueError("TAG 对应网络不存在或位宽不符")
    else:label="1'b"+kind[-1] if w==1 else ("%d × %s"%(w,kind[-1]))
    return {"kind":kind,"label":label,"width":w,"xy":e.visual_xy(xy),"ends":[]}

def operation(e,p,m,mod,o):
    rs=p.setdefault("net_markers",{}).setdefault(mod,{})
    if o["op"]=="add_net_marker":
        if len(rs)>=2048:raise ValueError("本层最多 2048 个网络标记")
        kind=o["kind"];w=o["width"];label=o.get("label","");xy=e.visual_xy(o["xy"])
        if type(w)!=int or not 1<=w<=4096:raise ValueError("位宽应为 1–4096")
        if kind=="tag":
            label=e.name(label)
            if label not in m["netnames"]:
                start=e.index_bits(m);m["netnames"][label]={"bits":list(range(start,start+w)),"attributes":{},"hide_name":0}
        k=1
        while "@marker_"+str(k) in rs or "@marker_"+str(k) in m["ports"]:k+=1
        rs["@marker_"+str(k)]=record(e,m,kind,label,w,xy);return
    mark=o["marker"];r=rs[mark];ep=o["endpoint"];old,w,driver=epinfo(e,p,m,ep);bs=bits(m,r)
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
            r=record(e,m,v["kind"],v["label"],v["width"],v["xy"])
            es=v["ends"]
            if not isinstance(es,list) or len(es)>16384:raise ValueError("无效标记端点列表")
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
        ms.append(dict(name=k,marker=True,marker_kind=r["kind"],marker_label=r["label"],direction="input",width=r["width"],signal_id=sig,range=None,xy=r["xy"]))
        me=("p",k,k)
        for ep,drv in valid:
            a,b=(ep,me) if drv else (me,ep)
            extras.append((a,b,len(bs)));metadata.append(dict(id=sig,name=r["label"],ports=[ep[1]] if ep[0]=="p" else [],constant=not sig,whole=True))
            if not drv:masksink.add(ep)

    kept=[(ed,si) for ed,si in zip(edges,sigs) if ed[1] not in masksink]
    return ms,[ed for ed,_ in kept]+extras,[si for _,si in kept]+metadata
