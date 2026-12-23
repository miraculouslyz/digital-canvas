"""Do not allocate a wire name (or bits) just to bind a TAG."""
import copy,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e, net_markers as tags

p=e.blank();m=e.module(p,"top")
def apply(*o):e.apply(p,"top",list(o))
def tag(**kw):return dict(op="add_net_marker",kind="tag",xy=[220,80],**kw)
def port(n,bits,d):
    m["ports"][n]={"direction":d,"bits":bits,"offset":2,"upto":1}
port("a",[4,5,6,7],"input");port("b",[4,5,6,7],"output")
edge=[["p","a","a"],["p","b","b"]]
original=copy.deepcopy(p["design"])
apply(tag(unbound=True))
apply(dict(op="bind_net_tag_wire",marker="@marker_1",edge=edge,label="a",selection="2,5"))
apply(tag(label="a",selection="3:4"),tag(edge=edge,label="a"))
marks=p["net_markers"]["top"]
assert marks["@marker_1"]["label"]=="a" and tags.bits(m,marks["@marker_1"])==[4,7]
assert tags.bits(m,marks["@marker_2"])==[5,6]
view=e.view(p,"top")
a=[x for x in view["ports"] if x.get("marker")]
assert a[0]["tag_network"]=="a" and a[0]["signal_id"]=="4.7" and a[0]["tag_network_id"]=="4.5.6.7"
assert a[1]["tag_network"]=="a" and a[1]["signal_id"]=="5.6"
assert p["design"]==original and not view["nets"]
try:apply(tag(label="typo_net",width=4))
except ValueError as ex: assert "已有线网" in str(ex)
else:raise AssertionError("implicit new network")
assert p["design"]==original
apply(dict(op="net",name="intentional",width=3),tag(label="intentional"))
assert m["netnames"]["intentional"]["bits"]==tags.bits(m,marks["@marker_4"])
apply(dict(op="rename_port",port="a",name="renamed"))
assert p["net_markers"]["top"]["@marker_1"]["label"]=="renamed"

# No matching named record: the tag follows real conductors without adding a net table entry.
apply(dict(op="cell",type="DCV_BUF",name="src"),dict(op="cell",type="DCV_BUF",name="dst"))
m["cells"]["src"]["connections"]["Y"]=[50]
m["cells"]["dst"]["connections"]["A"]=[50]
anon=[["c","src","Y"],["c","dst","A"]]
orig=copy.deepcopy(p["design"])
apply(tag(edge=anon, label="cannot_create_this"),tag(unbound=True))
apply(dict(op="bind_net_tag_wire",marker="@marker_6",edge=anon))
assert p["design"]==orig and p["net_markers"]["top"]["@marker_6"]["wire_bits"]==[50]
raw=e.project_download(p,False)
q=e.import_json(copy.deepcopy(raw["design"]),raw["top"],place=False)
e.load_visuals(q,raw);assert q["net_markers"]==p["net_markers"]
raw["net_markers"]["top"]["@marker_6"]["wire_bits"]=[123456]
try:e.load_visuals(q,raw)
except ValueError:pass
else:raise AssertionError("invented conductor in TAG")
apply(dict(op="remove_cell",cell="src"),dict(op="remove_cell",cell="dst"),dict(op="net",name="new_net",width=1))
assert p["net_markers"]["top"]["@marker_5"]["width"]==0 and p["net_markers"]["top"]["@marker_6"]["width"]==0
print("PASS named/sliced/port-only/unnamed TAG references, explicit creation, typo rejection, rename, reload, stale reference removal")
