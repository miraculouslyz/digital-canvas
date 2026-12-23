"""TAG bit-selects follow Verilog declarations without modifying source fanout."""
from copy import deepcopy
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e
import net_markers as nm

p=e.blank()
top=p["design"]["modules"]["top"]
for name,off,upto,bits in [("data",4,0,[10,11,12,13,14,15,16,17]),("asc",2,1,[20,21,22,23])]:
    decl=dict(bits=bits,offset=off,upto=upto)
    top["ports"][name]=dict(direction="input",**decl)
    top["netnames"][name]=dict(attributes={},hide_name=0,**decl)
e.apply(p,"top",[dict(op="port",direction="output",name="slice_o",width=3),
                 dict(op="port",direction="output",name="bus_o",width=8)])
top["ports"]["bus_o"]["bits"]=top["ports"]["data"]["bits"][:]
original=deepcopy(top["ports"]["data"])
top["netnames"]["local_alias"]=dict(bits=original["bits"][:],offset=0,attributes={},hide_name=0)
e.apply(p,"top",[
    dict(op="add_net_marker",kind="tag",label="data",selection="11:10,4",xy=[12,12]),
    dict(op="add_net_marker",kind="tag",label="asc",selection="2:4",xy=[12,40]),
    dict(op="add_net_marker",kind="tag",edge=[["p","data","data"],["p","bus_o","bus_o"]],label="data",selection="8",xy=[12,65]),
    dict(op="add_net_marker",kind="tag",unbound=True,xy=[12,88]),
    dict(op="bind_net_tag_wire",marker="@marker_4",edge=[["p","data","data"],["p","bus_o","bus_o"]],label="data",selection="7:5"),
    dict(op="bind_net_marker",marker="@marker_1",endpoint=["p","slice_o","slice_o"]),
])
marks=p["net_markers"]["top"]
assert [nm.bits(top,r) for r in marks.values()]==[[10,16,17],[21,22,23],[14],[11,12,13]]
assert top["ports"]["data"]==original and top["ports"]["bus_o"]["bits"]==original["bits"]
assert top["ports"]["slice_o"]["bits"]==[10,16,17]
view=e.view(p,"top")
assert {r["marker_label"] for r in view["ports"] if r.get("marker")}=={"{data[11:10],data[4]}","asc[2:4]","data[8]","data[7:5]"}
fresh=deepcopy(p);fresh.pop("net_markers")
nm.load(e,fresh,p)
assert fresh["net_markers"]==p["net_markers"]
for bad in ["12","11:3","4:7","7:4,5","x","7;0"]:
    test=deepcopy(p)
    try:e.apply(test,"top",[dict(op="add_net_marker",kind="tag",label="data",selection=bad,xy=[12,0])])
    except ValueError:pass
    else:raise AssertionError(bad)
# Removing an otherwise unused interface must not orphan an existing TAG.
e.apply(p,"top",[dict(op="remove_port",port="asc")])
assert "asc" not in top["ports"] and nm.bits(top,marks["@marker_2"])==[21,22,23]
fresh=deepcopy(p);fresh.pop("net_markers");nm.load(e,fresh,p)
print("PASS offset and ascending declarations, sparse bit selection, dock and deferred binding, smaller destination, reload and validation")
