"""Electrical semantics, display decomposition, save/load, guards and actual RTL export."""
import sys,copy,os
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e
p=e.blank()
def do(op,mod="top",**kw):e.apply(p,mod,[dict(op=op,**kw)])
def add(k,n="",w=1,mod="top"):do("add_net_marker",mod,kind=k,label=n,width=w,xy=[120,86])
def bind(i,k,n,pin=None):do("bind_net_marker",marker="@marker_"+str(i),endpoint=[k,n,pin or n])
def rejects(f):
    try:f()
    except ValueError:return
    raise AssertionError("expected rejection")
for n in ("driver","sink","other"):do("cell",type="DCV_BUF",name=n)
do("net",name="enable");add("tag","enable");add("tag","enable");add("const0");add("const1")
bind(2,"c","sink","A");assert len(e.view(p,"top")["edges"])==1
bind(1,"c","driver","Y");bind(3,"c","driver","A");bind(4,"c","other","A")
m=e.module(p,"top");v=e.view(p,"top");bs=m["netnames"]["enable"]["bits"];C=m["cells"]
assert m["ports"]=={} and C["driver"]["connections"]=={"A":["0"],"Y":bs} and C["sink"]["connections"]["A"]==bs
assert C["other"]["connections"]["A"]==["1"] and len(v["edges"])==4
assert not any(a[1]=="driver" and b[1]=="sink" for a,b,_ in v["edges"])
rejects(lambda:bind(1,"c","other","Y"));rejects(lambda:bind(4,"c","driver","Y"));rejects(lambda:add("tag","enable",2))
do("module",name="child");do("net",mod="child",name="enable",width=2);add("tag","enable",2,mod="child");assert len(e.module(p,"child")["netnames"]["enable"]["bits"])==2
do("port",name="out_bus",width=4,direction="output");add("const1",w=4);bind(5,"p","out_bus")
assert m["ports"]["out_bus"]["bits"]==["1"]*4
rejects(lambda:bind(5,"c","sink","A"))
do("port",name="i_clk",width=1,direction="input");do("net",name="clk_alias");add("tag","clk_alias");bind(6,"p","i_clk")
assert m["ports"]["i_clk"]["bits"]==m["netnames"]["clk_alias"]["bits"]
do("rename_cell",cell="sink",name="load"); assert p["net_markers"]["top"]["@marker_2"]["ends"]==[["c","load","A"]]
ed=next([list(a),list(b)] for a,b,w in e.view(p,"top")["edges"] if a[1]=="@marker_2")
do("route_wire",edge=ed,bend=[120,55])
for source in [False,True]:
    raw=e.project_download(p,source);q=e.import_json(copy.deepcopy(raw["design"]),raw["top"],place=False);e.load_visuals(q,raw)
    assert q["net_markers"]==p["net_markers"] and q["wire_routes"]==p["wire_routes"]
bad=copy.deepcopy(raw);bad["net_markers"]["top"]["@marker_2"]["ends"]=[["c","other","A"]];rejects(lambda:e.load_visuals(q,bad))
if os.environ.get("DIGITAL_CANVAS_YOSYS"):
    verilog=e.create_export(p)["verilog"];assert "@marker" not in verilog and "wire enable;" in verilog and all(("assign out_bus[%d] = 1'h1;"%i) in verilog for i in range(4)) and ".A(1'h0)" in verilog and ".A(1'h1)" in verilog,verilog
    print("PASS actual Yosys Verilog export")
print("PASS scoped tag labels, pre-driver load, output binds, 0/1 constants and buses, driver short/width rejection, exported JSON and geometry reload")
