"""Validated Canvas project loading shared by open and module import."""
import engine as e

def load(raw, top=""):
    if raw.get("version")==1 and "design" in raw:
        q=e.import_json(raw["design"],raw["top"],False,hydrate_missing=not bool(raw.get("verdi_connectivity_pilot")))
        pos=raw.get("positions",{})
        if not isinstance(pos,dict):raise ValueError("Invalid positions")
        for mn,cells in pos.items():
            if mn not in q["design"]["modules"] or not isinstance(cells,dict):raise ValueError("Invalid module position")
            for nn,xy in cells.items():
                if nn not in q["design"]["modules"][mn]["cells"] or not isinstance(xy,list) or len(xy)!=2 or not all(type(a) in (int,float) and -100000<a<1000000 for a in xy):raise ValueError("Invalid cell position")
        q["positions"]=pos
        port_pos=raw.get("port_positions",{})
        if not isinstance(port_pos,dict):raise ValueError("Invalid port positions")
        for mn,ports in port_pos.items():
            if mn not in q["design"]["modules"] or not isinstance(ports,dict):raise ValueError("Invalid module port positions")
            for nn,xy in ports.items():
                if nn not in q["design"]["modules"][mn]["ports"]:raise ValueError("Unknown port position")
                e.port_xy(xy)
        if port_pos:q["port_positions"]=port_pos
        e.load_visuals(q,raw)
        if not isinstance(raw.get("symbols",{}),dict) or len(raw.get("symbols",{}))>512:raise ValueError("Invalid symbol library")
        for cell_type,symbol in raw.get("symbols",{}).items():
            e.bind_symbol(q,cell_type,symbol)
        if isinstance(raw.get("verdi_connectivity_pilot"),dict):
            q["verdi_connectivity_pilot"]=raw["verdi_connectivity_pilot"]
        annotations=raw.get("source_views",{})
        groups=raw.get("cell_groups",{})
        if not isinstance(annotations,dict) or not isinstance(groups,dict):raise ValueError("Invalid project view metadata")
        for t,record in annotations.items():e.set_source(q,t,record)
        for t,group in groups.items():
            m=q["design"]["modules"].get(t)
            if not m or not e.is_standard_cell(q,m) or not isinstance(group,str) or len(group)>100:raise ValueError("Invalid Liberty group")
            q.setdefault("cell_groups",{})[t]=group
    else:q=e.import_json(raw,top)
    return q
