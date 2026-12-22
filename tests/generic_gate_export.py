"""Check hierarchical generic export with an edited graph and isolated leaf models."""
from pathlib import Path
import copy,json,re,sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine,structural_export as gates
def main():
    net={"hide_name":0,"bits":[3,2],"offset":4,"upto":1}
    pins={"u":{"connections":{"A":[9,3],"Y":[2]}}}
    module={"ports":{"P":{}}, "netnames":{"P":{"hide_name":1},"data":net,"alias":{"hide_name":0,"bits":[2]},"$auto":{"hide_name":1,"bits":[9]}}, "cells":pins}
    gates.retain_export_names({"modules":{"scope":module}})
    assert set(module["netnames"])=={"P","data","alias"}
    assert module["netnames"]["data"]==net and module["cells"]==pins
    src="""module leaf(input a,b,output y); assign y=a&b; endmodule
module top(input a,b,output y,z); leaf u0(a,b,y); leaf u1(a,b,z); endmodule"""
    p=engine.import_hdl([src],top="top")
    engine.apply(p,"top",[{"op":"connect","cell":"u1","pin":"b","net":"1'b0"}])
    before=copy.deepcopy(p);x=gates.create(p);v=x["verilog"]
    assert before==p and x["design_modules"]==["top","leaf"] and x["models"]==["DCG_AND2"]
    assert re.search(r"leaf u1\s*\([^;]+\.b\(1'h0\)",v,re.S),v
    assert len(re.findall(r"^module DCG_AND2 ",v,re.M))==1
    assert "always" not in v.partition("// ---- Leaf")[0]
    manual=json.loads((Path(__file__).resolve().parents[1]/"examples/counter3/counter3-gates.canvas.json").read_text())
    hand=gates.create(manual);assert "DCV_DFFR" in hand["models"]
    param=engine.import_hdl(["module leaf #(parameter W=1)(input [W-1:0] a,output [W-1:0] y);assign y=~a;endmodule module chip(input [2:0] a,output [2:0] y);leaf #(.W(3)) u(.a(a),.y(y));endmodule"],top="chip")
    z=gates.create(param);assert len(z["design_modules"])==2,z
    bad=copy.deepcopy(p);bad["design"]["modules"]["top"]["cells"]["u1"]["type"]="MissingType"
    try:gates.create(bad);raise AssertionError("unknown cell accepted")
    except ValueError as e:assert "MissingType" in str(e)
    std=engine.import_hdl(['(* blackbox *) module EX(input A, output Y);endmodule module top(input a,output y);EX u(.A(a),.Y(y));endmodule'],top="top")
    try:gates.create(std);raise AssertionError("missing black-box model accepted")
    except ValueError as e:assert "EX" in str(e)
    std["source_views"]={"EX":{"origin":"model","text":"module EX(input A, output Y); assign Y=~A; endmodule"}}
    out=gates.create(std);assert out["models"]==["EX"] and out["verilog"].count("module EX(")==1
    print("PASS hierarchy/shared definition, canvas edit, source graph unchanged, parameter specialization, built-in simulation models, linked/missing external model")
if __name__=="__main__":main()
