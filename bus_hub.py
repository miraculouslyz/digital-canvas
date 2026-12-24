"""A bus hub is a small hierarchical wire-only concatenation, not a net merge."""
import net_markers


# Shared default geometry mirrored in ui/symbols.js; no electrical changes.
def compact_size(count):
    return 56,max(36,20+16*(count-1))

def compact_pin_y(count,index,output=False):
    return compact_size(count)[1]/2 if output else 10+16*index

def definition(e, widths):
    m=e.pad()
    m["attributes"]["dcv_bus_hub"]="1"
    first=2+sum(widths)
    for i,w in enumerate(widths,1):
        first-=w
        m["ports"][f"I{i}"]={"direction":"input","bits":list(range(first,first+w))}
    m["ports"]["Y"]={"direction":"output","bits":list(range(2,2+sum(widths)))}
    for pin,row in m["ports"].items():
        m["netnames"][pin]={"hide_name":0,"attributes":{},"bits":row["bits"][:]}
    return m


def add(e,p,m,mod,o):
    sources=o.get("sources")
    if not isinstance(sources,list) or not 2<=len(sources)<=16:
        raise ValueError("集线器支持 2–16 根独立线网")
    center=e.visual_xy(o.get("center"))
    vectors=[]; used=set(); drawn=None
    for row in sources:
        if not isinstance(row,dict) or ("edge" in row)==("stub" in row) or not set(row)<={"edge","stub","label","selection"}:
            raise ValueError("集线器输入无效")
        if "stub" in row:a=net_markers.stub_bits(e,p,m,mod,row["stub"])
        else:
            if drawn is None:drawn=net_markers.drawn_widths(e,p,m,mod)
            a=net_markers.wire_bits(e,p,m,mod,row["edge"],drawn,allow_partial=True)
        label=row.get("label")
        if label is not None:
            rec=net_markers.named_net(m,label)
            if not rec or rec["bits"]!=a:raise ValueError("集线器源网络位序已变化，请重新选择")
        else:rec={"bits":a}
        a,_=net_markers.selected_bits(rec,row.get("selection"))
        if not a or used.intersection(a):raise ValueError("集线器输入位不可重叠（同一总线的不同位可以分别选择）")
        used.update(a);vectors.append(list(a))
    if len(used)>4096:raise ValueError("集线器输出最多 4096 位")
    widths=list(map(len,vectors))
    base="DCV_BusHub_"+"_".join(map(str,widths));child=base
    model=definition(e,widths)
    mods=p["design"]["modules"]
    suffix=2
    while child in mods and mods[child]!=model:
        child=f"{base}_{suffix}";suffix+=1
    i=1
    existing=set(m["ports"])|set(m["netnames"])|set(m["cells"])|set(m.get("memories",{}))
    stubs=p.get("open_wires",{}).get(mod,{})
    if len(stubs)>=2048:raise ValueError("悬空线数量已达上限")
    while {f"u_bus_hub_{i}",f"bus_hub_{i}",f"stub_bus_hub_{i}"} & (existing|stubs.keys()):i+=1
    inst=f"u_bus_hub_{i}"; net=f"bus_hub_{i}"
    first=max(e.index_bits(m),1+max((b for v in m["ports"].values() for b in v["bits"] if type(b) is int),default=1))
    out=list(range(first,first+len(used)))
    connections={f"I{j}":v for j,v in enumerate(vectors,1)}
    connections["Y"]=out[:]
    cell={"type":child,"parameters":{},"attributes":{},"hide_name":0,
          "port_directions":{pin:r["direction"] for pin,r in model["ports"].items()},
          "connections":connections}
    width,height=compact_size(len(vectors))
    x=max(-99999,min(center[0]-width/2,999800));y=max(-99999,min(center[1]-height/2,999900))
    path=[[x+width,y+height/2],[x+width+36,y+height/2]]
    e.set_open_wire(p,mod,{"id":f"stub_bus_hub_{i}","value":{"endpoint":["c",inst,"Y"],"path":path}})
    mods.setdefault(child,model)
    m["cells"][inst]=cell
    m["netnames"][net]={"bits":out,"hide_name":0,"attributes":{}}
    p["positions"].setdefault(mod,{})[inst]=[x,y]
