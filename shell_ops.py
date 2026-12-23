"""Atomic editor operations; parent connections use pin names, not definition-local bits."""
import copy
import re

def perform(e,p,parent,o):
    mods=p["design"]["modules"]
    if o["op"]=="create_shell":
        child=e.name(o["name"]); inst=e.name(o["instance"])
        if child in mods or child in e.GATES or inst in mods[parent]["cells"]: raise ValueError("模块名或实例名已存在")
        pins=o["ports"]
        if not isinstance(pins,list) or not 1<=len(pins)<=128:raise ValueError("请定义 1–128 个端口")
        m=e.pad(); bit=2; declared_regs=[]
        for r in pins:
            pin=e.name(r["name"]); d=r["direction"]; rng=r.get("range","").strip()
            if pin in m["ports"] or d not in ("input","output","inout"): raise ValueError("重复端口或方向不正确: "+pin)
            kind=r.get("kind","wire")
            if kind!="wire" and not (kind=="reg" and d=="output"):raise ValueError("只有 output 可以选择 reg")
            f=re.fullmatch(r"\[\s*(-?\d+)\s*:\s*(-?\d+)\s*\]",rng) if rng else None
            if rng and not f:raise ValueError("范围示例：[7:0]")
            a,b=map(int,f.groups()) if f else (0,0)
            w=abs(a-b)+1
            if w>4096:raise ValueError("端口位宽超过 4096")
            shape={"bits":list(range(bit,bit+w))};bit+=w
            if f:shape.update(offset=min(a,b),upto=int(a<b))
            if kind=="reg":declared_regs.append(pin)
            m["ports"][pin]={"direction":d,**shape};m["netnames"][pin]={"hide_name":0,"attributes":{},**copy.deepcopy(shape)}
        m["attributes"]["dcv_editable_shell"]="1"
        if declared_regs:m["attributes"]["dcv_output_reg_intent"]=" ".join(declared_regs)
        mods[child]=m
        e.apply(p,parent,[{"op":"cell","type":child,"name":inst,"center":o["center"]}])

    else:
        child=parent; base=mods[child]
        if e.mi.missing(base):
            import rtl_merge
            q,_=rtl_merge.incoming(e,p,o["sources"],top=child,source_names=o["files"])
            return q
        ports=base["ports"]; nets=base["netnames"]; bits=[b for v in ports.values() for b in v["bits"]]
        empty=base.get("attributes",{}).get("dcv_editable_shell")=="1" and not base["cells"] and not base.get("memories") and set(nets)==set(ports) and all(nets[k]["bits"]==v["bits"] for k,v in ports.items()) and all(type(b) is int for b in bits) and len(bits)==len(set(bits))
        if not empty:raise ValueError("只允许填充新建且内部仍为空的子模块；不会覆盖已有电路")
        if any(child in p.get(k,{}) and p[k][child] for k in ("annotations","source_views","positions","routes","open_wires","net_markers","port_positions","figures")):raise ValueError("此子模块已有绘图或源码，拒绝覆盖")
        q=e.import_hdl(o["sources"],top=child,source_names=o["files"]); new=q["design"]["modules"]
        sig=lambda m:{n:(r["direction"],len(r["bits"]),r.get("offset",0),bool(r.get("upto",0)),bool(r.get("signed",0))) for n,r in m["ports"].items()}
        if sig(new[child])!=sig(base):raise ValueError("接口不匹配：请检查端口名称、方向、范围及 signed 属性。父层未修改")
        if any(n in mods or n in e.GATES for n in new if n!=child):raise ValueError("RTL 子定义与工程重名，拒绝覆盖")
        for imported_mod in new.values():
            for cell in imported_mod.get("cells",{}).values():
                t=cell["type"]
                if not t.startswith("$") and t not in new and t not in e.GATES:raise ValueError("RTL 含未提供定义的子模块："+t)
        for n,m in new.items():
            m.get("attributes",{}).pop("top",None)
            mods[n]=m
            for key in ("positions","source_views"):
                if n in q.get(key,{}):p.setdefault(key,{})[n]=q[key][n]



