"""TAG display orientation must roundtrip without touching electrical data or electrical geometry."""
import copy
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e
p=e.blank()
def run(op,**fields):
    e.apply(p,"top",[dict(op=op,**fields)])
run("cell",type="DCV_BUF",name="sink",x=500,y=180)
run("net",name="signal")
run("add_net_marker",kind="tag",label="signal",width=1,xy=[180,220])
run("bind_net_marker",marker="@marker_1",endpoint=["c","sink","A"])
before=copy.deepcopy(p["design"])
v=e.view(p,"top")
original_edges=copy.deepcopy(v["edges"])
sid=v["ports"][0]["signal_id"]
assert v["ports"][0]["tag_orientation"]=="right"
for value in ("up","left","down","right"):
    run("orient_net_tag",marker="@marker_1",orientation=value)
    raw=e.project_download(p,False)
    q=e.import_json(copy.deepcopy(raw["design"]),raw["top"],place=False)
    e.load_visuals(q,raw); new=e.view(q,"top")
    tag=next(x for x in new["ports"] if x["name"]=="@marker_1")
    assert tag["xy"]==[180,220] and tag["tag_orientation"]==value and tag["signal_id"]==sid
    assert q["net_markers"]==p["net_markers"] and new["edges"]==original_edges and before==p["design"]
assert "orientation" not in p["net_markers"]["top"]["@marker_1"]
for bad in ("north",0,None,{},[]):
    try:run("orient_net_tag",marker="@marker_1",orientation=bad)
    except ValueError: pass
    else: raise AssertionError("invalid direction accepted")
print("PASS: 4 TAG directions, fixed anchor, edges, net IDs, exact design, JSON roundtrip, invalid metadata")

initial_design=copy.deepcopy(p["design"])
run("add_net_marker",kind="tag",xy=[310,315],unbound=True)
run("orient_net_tag",marker="@marker_2",orientation="down")
download=e.project_download(p,False)
reopened=e.import_json(copy.deepcopy(download["design"]),download["top"],place=False)
e.load_visuals(reopened,download)
pending=next(x for x in e.view(reopened,"top")["ports"] if x["name"]=="@marker_2")
assert pending["tag_unbound"] and pending["width"]==0 and pending["signal_id"] is None
assert pending["tag_orientation"]=="down" and pending["xy"]==[310,315]
assert e.view(reopened,"top")["edges"]==original_edges and reopened["design"]==initial_design
bad=copy.deepcopy(download)
bad["net_markers"]["top"]["@marker_2"]["ends"]=[["c","sink","A"]]
try:e.load_visuals(reopened,bad)
except ValueError:pass
else:raise AssertionError("accepted electrical endpoints on pending TAG")
print("PASS unbound TAG roundtrip, metadata validation, no wires/signal/driver allocation")
