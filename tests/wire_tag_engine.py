"""Bind only to an existing exact-vector wire; unnamed aliases share existing bits."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e

p=e.blank()
m=p["design"]["modules"]["top"]
for n,t,dir in [("src","DCV_BUF","output"),("sink","DCV_BUF","input")]:
    pin="Y" if n=="src" else "A"
    m["cells"][n]=dict(type=t,parameters={},port_directions={pin:dir},connections={pin:[20]})
edge=[["c","src","Y"],["c","sink","A"]]
op=dict(op="add_net_marker",kind="tag",edge=edge,xy=[10,20])
e.apply(p,"top",[op])
assert m["netnames"]["tag_net_1"]["bits"]==[20]
assert p["net_markers"]["top"]["@marker_1"]["label"]=="tag_net_1"
e.apply(p,"top",[op])
assert p["net_markers"]["top"]["@marker_2"]["label"]=="tag_net_1"
for wrong in [[edge[1],edge[0]],[edge[0],["c","sink","Y"]]]:
    try:e.apply(p,"top",[{**op,"edge":wrong}])
    except ValueError:pass
    else:raise AssertionError("accepted a nonexistent wire")
assert len(p["net_markers"]["top"])==2
print("PASS exact edge, synthetic alias reuses original bits and nonexistent edges rejected")
