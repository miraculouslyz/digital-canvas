"""Synthetic generic buffer/DFF library replacement and drawing-reference checks."""
import copy, json
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import engine as e
import cell_replacement as replace

def std(p, typ, pins, group="Synthetic corner"):
    e.apply(p, p["top"], [{"op":"standard_cell","name":typ,"ports":[{"name":n,"width":w,"direction":d} for n,d,w in pins]}])
    p.setdefault("cell_groups",{})[typ]=group

def fixture():
    p=json.loads((Path(__file__).resolve().parents[1]/"examples/manager_demo.canvas.json").read_text(encoding="utf-8"))
    name=p["top"]
    e.apply(p,name,[{"op":"cell","name":"u_buf1","type":"DCV_BUF","center":[480,220]},
                    {"op":"cell","name":"u_reg1","type":"DCV_DFF","center":[690,240]}])
    d=p["design"]["modules"][name]["cells"]
    d["u_buf1"]["connections"]={"A":[6],"Y":[99]}
    d["u_reg1"]["connections"]={"D":[99],"CLK":[6],"Q":[100]}
    std(p,"TECH_BUF_X1",[("I","input",1),("Z","output",1)])
    std(p,"TECH_DFF_X1",[("DI","input",1),("CP","input",1),("QO","output",1)])
    std(p,"TECH_BUF_WIDE",[("I","input",2),("Z","output",2)])
    return p,name

class Replacement(unittest.TestCase):
    def run_op(self,p,mod,cell,target,mapping,confirmed=True):
        return e.apply(p,mod,[{"op":"replace_generic_cell","cell":cell,"target":target,"mapping":mapping,"confirmed":confirmed}])

    def test_buffer_and_dff_preserve_visual_refs(self):
        p,m=fixture()
        a=[["c","u_buf1","Y"],["c","u_reg1","D"]]
        k=e.route_key(a);stub=["c","u_buf1","A"]
        p["wire_tracks"]={m:{k:{"first":"h","tracks":[500]}}}
        p["wire_routes"]={m:{k:[503,216]}}
        p["wire_layout"]={m:{k:{"path":[[503,216],[603,216]]}}}
        p["open_wires"]={m:{"stub1":{"endpoint":stub,"path":[[1,2],[1,4]]}}}
        p["net_markers"]={m:{"tag1":{"ends":[stub,a[0]],"label":"wire"}}}
        before=copy.deepcopy(p["positions"][m])
        self.run_op(p,m,"u_buf1","TECH_BUF_X1",{"A":"I","Y":"Z"})
        self.run_op(p,m,"u_reg1","TECH_DFF_X1",{"D":"DI","CLK":"CP","Q":"QO"})
        cells=e.module(p,m)["cells"]
        self.assertEqual(cells["u_buf1"]["connections"],{"I":[6],"Z":[99]})
        self.assertEqual(cells["u_reg1"]["connections"],{"DI":[99],"CP":[6],"QO":[100]})
        self.assertEqual(p["positions"][m],before)
        na=[["c","u_buf1","Z"],["c","u_reg1","DI"]]
        for field in ("wire_routes","wire_tracks","wire_layout"):
            self.assertEqual(list(p[field][m]),[e.route_key(na)])
        self.assertEqual(p["open_wires"][m]["stub1"]["endpoint"],["c","u_buf1","I"])
        self.assertEqual(p["net_markers"][m]["tag1"]["ends"],[["c","u_buf1","I"],na[0]])
        self.assertEqual(p["cell_geometry"][m]["u_buf1"]["width"],170)

    def test_invalid_mappings_are_noops(self):
        p,m=fixture(); original=copy.deepcopy(p)
        self.assertEqual([r["type"] for r in replace.options(e,p,m,"u_buf1")["targets"]],["DCV_NOT","TECH_BUF_X1"])
        for typ,mapping,confirmed in [
              ("TECH_BUF_X1",{"A":"Z","Y":"I"},True),("TECH_BUF_WIDE",{"A":"I","Y":"Z"},True),
              ("TECH_BUF_X1",{"A":"I","Y":"I"},True),("TECH_BUF_X1",{"A":"I"},True),
              ("TECH_BUF_X1",{"A":"I","Y":"Z"},False),("DCV_BUF",{"A":"A","Y":"Y"},True)]:
            with self.assertRaises(ValueError):
                self.run_op(p,m,"u_buf1",typ,mapping,confirmed)
            self.assertEqual(p,original)

    def test_groups_and_optional_outputs(self):
        p,m=fixture()
        std(p,"LOCAL_TWIN_BUF",[("I","input",1),("Z","output",1),("ZN","output",1)])
        p["cell_groups"].pop("LOCAL_TWIN_BUF")
        std(p,"LOCAL_ENABLED_BUF",[("I","input",1),("EN","input",1),("Z","output",1)])
        targets=replace.options(e,p,m,"u_buf1")["targets"]
        self.assertEqual([(r["type"],r["pin_count"]) for r in targets],
                         [("DCV_NOT",2),("TECH_BUF_X1",2),("LOCAL_TWIN_BUF",3)])
        self.assertEqual(targets[-1]["group"],"自建标准单元")
        with self.assertRaises(ValueError):
            self.run_op(p,m,"u_buf1","LOCAL_ENABLED_BUF",{"A":"I","Y":"Z"})
        self.run_op(p,m,"u_buf1","LOCAL_TWIN_BUF",{"A":"I","Y":"Z"})
        self.assertEqual(e.module(p,m)["cells"]["u_buf1"]["connections"],{"I":[6],"Z":[99]})

if __name__=="__main__":
    unittest.main()
