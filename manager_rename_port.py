"""Rename a Canvas module interface without changing connectivity."""
import json

def rename(e,p,mod,old,new):
    m=e.module(p,mod)
    if old not in m["ports"]:raise ValueError("端口不存在")
    if not isinstance(new,str) or len(new)>100 or not e.NAME.fullmatch(new) or new in e._HDL_RESERVED or new in {"__proto__","prototype","constructor"}:
        raise ValueError("请输入有效的 Verilog 端口名")
    if old==new:return p
    if any(new in d for d in (m["ports"],m["netnames"],m["cells"],m.get("memories",{}),p.get("net_markers",{}).get(mod,{}))):
        raise ValueError("名称已被端口、网络、实例或标记占用")
    v=m["ports"][old]
    alias=m["netnames"].get(old)
    if alias is not None and alias["bits"]!=v["bits"]:raise ValueError("旧端口与同名网络映射有冲突")
    parents={}
    for parent,scope in p["design"]["modules"].items():
        insts={n:c for n,c in scope.get("cells",{}).items() if c["type"]==mod}
        if insts:
            for n,c in insts.items():
                if new in c.get("connections",{}) or new in c.get("port_directions",{}):
                    raise ValueError(f"上层实例 {parent}.{n} 存在同名引脚")
            parents[parent]=insts

    def swap(d):
        if old in d:return {new if k==old else k:v for k,v in d.items()}
        return d

    # Prepare affected visual maps before making any changes.
    updates=[]
    for scope in set(parents)|{mod}:
        def ep(end):
            t,n,k=end
            if scope==mod and t=="p" and n==old:return [t,new,new]
            if t=="c" and n in parents.get(scope,{}) and k==old:return [t,n,new]
            return end
        def edge(ends):return [ep(x) for x in ends]
        for field in ("wire_routes","wire_tracks","wire_junctions","wire_layout"):
            table=p.get(field,{})
            if scope not in table:continue
            mapped={}
            for key,row in table[scope].items():
                newkey=e.route_key(edge(json.loads(key)))
                if newkey in mapped:raise ValueError("走线键冲突，未修改端口")
                mapped[newkey]={**row,"trunk":edge(row["trunk"])} if isinstance(row,dict) and "trunk" in row else row
            updates.append((table,scope,mapped))
        table=p.get("open_wires",{})
        if scope in table:
            updates.append((table,scope,{k:{**r,"endpoint":edge(r["endpoint"]) if len(r["endpoint"])==2 else ep(r["endpoint"])} for k,r in table[scope].items()}))
        table=p.get("net_markers",{})
        if scope in table:
            updates.append((table,scope,{k:{**r,"ends":[ep(x) for x in r["ends"]],"label":new if scope==mod and r["kind"]=="tag" and r["label"]==old else r["label"]} for k,r in table[scope].items()}))
    m["ports"]=swap(m["ports"])
    m["netnames"]=swap(m["netnames"])
    if alias is None:m["netnames"][new]={**{k:x for k,x in v.items() if k!="direction"},"attributes":{},"hide_name":0}
    for insts in parents.values():
        for c in insts.values():
            for key in ("connections","port_directions"):
                if key in c:c[key]=swap(c[key])
    for table,k,value in updates:table[k]=value
    if mod in p.get("port_positions",{}):p["port_positions"][mod]=swap(p["port_positions"][mod])
    if mod in p.get("module_pin_layout",{}):p["module_pin_layout"][mod]=swap(p["module_pin_layout"][mod])
    if e.mi.missing(m):
        unknown=e.mi.unknown_pins(m)
        m["attributes"]["dcv_unknown_pins"]=json.dumps([new if k==old else k for k in unknown],ensure_ascii=False)
        observed=json.loads(m["attributes"].get("dcv_observed_widths","{}"))
        m["attributes"]["dcv_observed_widths"]=json.dumps(swap(observed),ensure_ascii=False)
    return p
