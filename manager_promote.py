"""Explicit, single-scope pin promotion for the Canvas editor."""
import re

def _plan(e,p,mod,cell,pin,name):
    if p.get("verdi_connectivity_pilot"):raise ValueError("只读快照不能提升端口")
    m=e.module(p,mod)
    c=m["cells"].get(cell)
    if c is None:raise ValueError("当前层没有这个实例")
    direction=e.dirs(p,c).get(pin)
    if direction not in ("input","output","inout"):raise ValueError("无法确认引脚方向")
    w=e.width(p,m,c,pin)
    if type(w) is not int or not 1<=w<=4096:raise ValueError("无法确认引脚位宽或位宽超过 4096")
    mods=p["design"]["modules"]
    formal=mods.get(c["type"],{}).get("ports",{}).get(pin,{})
    meta={k:formal[k] for k in ("offset","upto","signed") if k in formal}
    v=c.get("connections",{}).get(pin,[])
    if not isinstance(v,list):raise ValueError("连接数据格式错误")
    if v and (len(v)!=w or any(type(b) is not int or b<0 for b in v) or len(set(v))!=w):
        raise ValueError("不能提升常量、重复位或不完整的总线映射")
    port=m["ports"]; nets=m["netnames"]
    others=[i for module in mods.values() for i in module.get("cells",{}).values() if i["type"]==mod]
    bits=set(v)
    def compatible(a):
        return (a.get("offset",0),bool(a.get("upto")),bool(a.get("signed")))==(meta.get("offset",0),bool(meta.get("upto")),bool(meta.get("signed")))
    def valid(s):return isinstance(s,str) and len(s)<=200 and re.fullmatch(r"[A-Za-z_][A-Za-z0-9_$]*",s) and s not in e._HDL_RESERVED and s not in ("__proto__","prototype","constructor")
    if name is not None and not valid(name):raise ValueError("请输入有效的 Verilog 端口名")
    aliases=sorted(n for n,a in nets.items() if v and a["bits"]==v)
    existing=sorted(n for n,a in port.items() if v and a["bits"]==v and a["direction"]==direction and compatible(a))
    used=set(m["cells"])|set(m.get("memories",{}))
    occupied=lambda n: n in used or n in port or (n in nets and (n not in aliases or not compatible(nets[n]))) or any(n in i.get("connections",{}) for i in others)
    if existing:
        if name is not None and name not in existing:raise ValueError("此引脚已有同方向边界端口："+existing[0])
        n=name or existing[0]; action="existing"
    else:
        if v:
            if not aliases and w>1 and any(bits.intersection(a["bits"]) for a in [*nets.values(),*port.values()]):
                raise ValueError("不能提升总线切片、拼接或重排映射")
            for n,a in port.items():
                if bits.intersection(a["bits"]) and (a["direction"]!="output" or direction!="output"):
                    raise ValueError("存在已连接的边界端口，不能增加驱动或改变其声明："+n)
            for i,inst in m["cells"].items():
                directions=e.dirs(p,inst)
                for k,conn in inst.get("connections",{}).items():
                    if (i,k)!=(cell,pin) and bits.intersection(conn) and directions.get(k)!="input":
                        raise ValueError("网络已有驱动或方向不明："+i+"."+k)
        if name is not None:
            if occupied(name):raise ValueError("端口名称冲突："+name)
            n=name
        else:
            n=next((a for a in aliases if valid(a) and not occupied(a) and not nets[a].get("hide_name")),None)
            if n is None:
                base=re.sub(r"[^A-Za-z0-9_]","_",str(cell)+"_"+str(pin))[:180]
                if not valid(base):base="p_"+base
                n=base; index=1
                while occupied(n):
                    index+=1;n=base+"_"+str(index)
        action="create"
    if not v:
        start=max(e.index_bits(m),1+max((b for a in port.values() for b in a["bits"] if type(b) is int),default=1))
        v=list(range(start,start+w))
    result=dict(module=mod,cell=cell,pin=pin,name=n,direction=direction,width=w,range=e.port_range(dict(bits=v,**meta)),action=action,net=next((a for a in aliases if not nets[a].get("hide_name")),n),parents=len(others))
    return result,v,meta

def preview(e,p,mod,cell,pin,name=None):
    if e.module(p,mod).get("attributes",{}).get("digital_canvas_wrapper")=="1":
        import wrapper_ports
        r=wrapper_ports.preview(p,mod,[dict(kind="pin",cell=cell,pin=pin,name=name)])["ports"][0]
        return dict(module=mod,net=r["name"],**r)
    return _plan(e,p,mod,cell,pin,name)[0]

def promote(e,p,mod,cell,pin,name=None):
    result,v,meta=_plan(e,p,mod,cell,pin,name)
    if result["action"]=="existing":return result
    m=e.module(p,mod);n=result["name"]
    m["ports"][n]=dict(bits=v[:],direction=result["direction"],**meta)
    m["netnames"].setdefault(n,dict(bits=v[:],hide_name=0,attributes={},**meta))
    m["cells"][cell]["connections"][pin]=v[:]
    return result
