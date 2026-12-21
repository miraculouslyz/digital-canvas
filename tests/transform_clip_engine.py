"""No tools needed: verify electrical isolation of pasted vector fragments and presentation-only rotation."""
from pathlib import Path
import sys,copy
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e
p=e.blank();m=e.module(p,"top")
def add(n,typ,pins,ds):
    m["cells"][n]={"type":typ,"connections":pins,"port_directions":ds,"parameters":{"W":"0010"},"attributes":{},"hide_name":0}
add("a","$not",{"A":[2,3],"Y":[4,5]}, {"A":"input","Y":"output"})
add("b","$and",{"A":[4,5],"B":["0","1"],"Y":[9,10]}, {"A":"input","B":"input","Y":"output"})
p["positions"]["top"]={"a":[10,20],"b":[300,20]};pristine=copy.deepcopy(m)
for angle in (90,180,270,0):
    e.apply(p,"top",[{"op":"resize_cell","cell":"a","width":110,"height":60,"rotation":angle}]);assert e.module(p,"top")==pristine
    assert e.layout_cell_size(p,"top","a",m["cells"]["a"])==((60,110) if angle%180 else (110,60))
clip=e.clip_cells(p,"top",["a","b"]);m['cells']['a']['parameters']={}
e.paste_cells(p,"top",clip,[dict(name="c",x=10,y=200),dict(name="d",x=300,y=200)])
c,d=[m['cells'][s] for s in ["c","d"]]
assert c["parameters"]=={"W":"0010"} and c["connections"]["A"]==[] and d["connections"]["Y"]==[]
assert c["connections"]["Y"]==d["connections"]["A"] and min(c["connections"]["Y"])>10 and d["connections"]["B"]==["0","1"]
assert e.view(p,"top")["cells"][-1]["pins"][0]["net"].endswith("_net")
assert e.project_download(p,False)["cell_geometry"]["top"]["a"]==p["cell_geometry"]["top"]["a"]
print("PASS: rotation leaves logical netlist unchanged; vector copies own fresh named nets, preserve params and constants, isolate external pins")
