"""Missing RTL interfaces and reversible module symbol pin edits."""
import json

def missing(m):
    return bool(m and m.get("attributes",{}).get("dcv_missing_definition")=="1")

def navigable(e,m):
    return not e.blackbox(m) or missing(m)

def unknown_pins(m):
    return set(json.loads(m.get("attributes",{}).get("dcv_unknown_pins","[]"))) if missing(m) else set()

def directions(m):
    unknown=unknown_pins(m)
    return {k:"unknown" if k in unknown else v["direction"] for k,v in m["ports"].items()}

def hydrate(e,mods):
    # No guess at direction, declaration range, signedness or behavior.
    # Named/positional connection keys and observed widths are evidence only.
    records={}
    for m in list(mods.values()):
        for c in m.get("cells",{}).values():
            t=c["type"]
            if t in mods or t in e.GATES or t.startswith("$"):continue
            pins=records.setdefault(t,{})
            for key,bits in c.get("connections",{}).items():
                pins.setdefault(key,set()).add(len(bits))
    for t,pins in records.items():
        m=e.pad();m["attributes"]={"blackbox":"1","dcv_missing_definition":"1",
           "dcv_unknown_pins":json.dumps(list(pins),ensure_ascii=False),
           "dcv_observed_widths":json.dumps({k:sorted(v-{0}) for k,v in pins.items()},ensure_ascii=False)}
        pos=2
        for k,widths in pins.items():
            v=list(range(pos,pos+max(widths|{1})));pos+=len(v)
            m["ports"][k]={"direction":"inout","bits":v}
            m["netnames"][k]={"hide_name":0,"attributes":{},"bits":v[:]}
        mods[t]=m

def layout(e,p,n):
    m=e.module(p,n)
    ds=directions(m)
    groups={side:[k for k in ds if (ds[k]=="output")== (side=="right")] for side in ("left","right")}
    height=max(70,48+20*max(map(len,groups.values()),default=0))
    default={k:{"side":side,"offset":round(100*(47+20*i)/height,3)} for side,keys in groups.items() for i,k in enumerate(keys)}
    return {**default,**p.get("module_pin_layout",{}).get(n,{})}

def info(e,p,n):
    m=e.module(p,n); ds=directions(m); anchors=layout(e,p,n)
    widths=json.loads(m.get("attributes",{}).get("dcv_observed_widths","{}")) if missing(m) else {}
    return {"module":n,"missing":missing(m),"revision":p["revision"],"ports":[
        {"name":k,"direction":ds[k],"width":len(v["bits"]),"observed_widths":widths.get(k),
         "anchor":anchors[k]} for k,v in m["ports"].items()]}

def check_layout(ports,anchors):
    if not isinstance(anchors,dict) or set(anchors)-set(ports):raise ValueError("引脚位置必须对应已有端口")
    seen=set(); out={}
    for k,r in anchors.items():
        if not isinstance(r,dict) or r.get("side") not in ("left","right","top","bottom") or type(r.get("offset")) not in (int,float) or not 0<=r["offset"]<=100:
            raise ValueError("引脚边与位置必须有效： "+k)
        pair=(r["side"],round(r["offset"],6))
        if pair in seen:raise ValueError("两个引脚不能放在同一个位置")
        seen.add(pair);out[k]={"side":pair[0],"offset":pair[1]}
    return out

def load(e,p,raw):
    data=raw.get("module_pin_layout",{})
    if not isinstance(data,dict):raise ValueError("无效模块引脚布局")
    for n,anchors in data.items():
        m=e.module(p,n);p.setdefault("module_pin_layout",{})[n]=check_layout(m["ports"],anchors)

def clean_geometry(e,p,scope):
    m=e.module(p,scope)
    valid=e.junction_edges(p,m)
    for field in ("wire_routes","wire_tracks"):
        bucket=p.get(field,{}).get(scope,{})
        for k in list(bucket):
            if k not in valid:del bucket[k]
    joins=p.get("wire_junctions",{}).get(scope,{})
    for k,v in list(joins.items()):
        try:e.junction_value(valid,m,k,v,p.get("net_markers",{}).get(scope))
        except ValueError:del joins[k]
    p.get("wire_layout",{}).pop(scope,None)

def edit(e,p,o):
    if p.get("verdi_connectivity_pilot"):raise ValueError("只读快照不能修改模块接口")
    n=o["target"];m=e.module(p,n)
    rows=o.get("pins")
    if not isinstance(rows,list) or len(rows)!=len(m["ports"]):raise ValueError("必须提供全部已有引脚")
    directions_new={}; anchors={};unknown=unknown_pins(m)
    for r in rows:
        k=r["name"];d=r["direction"]
        if k not in m["ports"] or k in directions_new:raise ValueError("引脚缺失或重复")
        if d not in ("input","output","inout") and not (missing(m) and d=="unknown"):raise ValueError("无效引脚方向")
        directions_new[k]=d;anchors[k]=r["anchor"]
    anchors=check_layout(m["ports"],anchors)
    old=directions(m); changed=old!=directions_new
    if changed:
        for k,d in directions_new.items():m["ports"][k]["direction"]="inout" if d=="unknown" else d
        if missing(m):m["attributes"]["dcv_unknown_pins"]=json.dumps([k for k,d in directions_new.items() if d=="unknown"],ensure_ascii=False)
    p.setdefault("module_pin_layout",{})[n]=anchors
    affected={n}
    for parent,record in p["design"]["modules"].items():
        for c in record["cells"].values():
            if c["type"]==n:
                # Preserve actual connection vectors; serialized direction follows
                # the definition. Unknown is omitted from the cell direction map.
                if changed:c["port_directions"]={k:d for k,d in directions_new.items() if d!="unknown"}
                affected.add(parent)
    for scope in affected:
        if changed:clean_geometry(e,p,scope)
        else:p.get("wire_layout",{}).pop(scope,None)
    return p
