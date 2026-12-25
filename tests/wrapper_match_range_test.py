"""Wrapper strict range matching; legacy Manager remains exact-name/width only."""
import copy
import json
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e
import manager_workbench as wb
import wrapper_create
from canvas_project import load


def endpoint(cell):
    return {"kind":"pin","cell":cell,"pin":"data"}


def make(asc=False, offset=0, wrapper=True):
    p=e.blank()
    mods=p["design"]["modules"]
    for name,direction in [("src","output"),("dst","input")]:
        mods[name]=e.pad()
        record={"direction":direction,"bits":[2,3,4,5]}
        if name=="dst":
            record.update(upto=int(asc),offset=offset)
        mods[name]["ports"]["data"]=record
    if wrapper:
        wrapper_create.perform(e,p,{"name":"Wrap","instances":[{"type":"src","name":"u_src"},{"type":"dst","name":"u_dst"}]})
    else:
        mods["Wrap"]=e.pad()
        e.apply(p,"Wrap",[{"op":"cell","type":"src","name":"u_src"},{"op":"cell","type":"dst","name":"u_dst"}])
    return p


class WrapperRange(unittest.TestCase):
    def test_marker_roundtrip_and_exact(self):
        p=make()
        self.assertEqual(p["design"]["modules"]["Wrap"]["attributes"]["digital_canvas_wrapper"],"1")
        q=load(json.loads(json.dumps(e.project_download(p))))
        matches=wb.view(q,"Wrap")["matches"]
        self.assertEqual(len(matches),1)
        self.assertEqual(matches[0]["source"],endpoint("u_src"))
        self.assertEqual(matches[0]["targets"],[endpoint("u_dst")])
        e.apply(q,"Wrap",[{"op":"manager_match","source":endpoint("u_src"),"target":endpoint("u_dst")}])
        c=q["design"]["modules"]["Wrap"]["cells"]
        self.assertEqual(c["u_src"]["connections"]["data"],c["u_dst"]["connections"]["data"])

    def test_different_order_or_offset_rejected(self):
        for asc,off in [(True,0),(False,4),(True,-2)]:
            p=make(asc,off)
            self.assertEqual(wb.view(p,"Wrap")["matches"],[])
            before=copy.deepcopy(p)
            with self.assertRaises(ValueError):
                e.apply(p,"Wrap",[{"op":"manager_match","source":endpoint("u_src"),"target":endpoint("u_dst")}])
            self.assertEqual(p,before)

    def test_ascending_offset_equal_keeps_declared_range(self):
        p=make(True,5)
        p["design"]["modules"]["src"]["ports"]["data"].update(upto=1,offset=5)
        self.assertEqual(len(wb.view(p,"Wrap")["matches"]),1)
        e.apply(p,"Wrap",[{"op":"manager_match","source":endpoint("u_src"),"target":endpoint("u_dst")}])
        net=p["design"]["modules"]["Wrap"]["netnames"]["data"]
        self.assertEqual(e.port_range(net),[5,8])

    def test_legacy_non_wrapper_retains_matching(self):
        for asc,offset in [(True,0),(False,4),(True,-2)]:
            p=make(asc,offset,False)
            self.assertEqual(len(wb.view(p,"Wrap")["matches"]),1)
            e.apply(p,"Wrap",[{"op":"manager_match","source":endpoint("u_src"),"target":endpoint("u_dst")}])

    def test_port_pin_order(self):
        p=make(True,0)
        wrap=p["design"]["modules"]["Wrap"]
        del wrap["cells"]["u_src"]
        e.apply(p,"Wrap",[{"op":"port","name":"data","width":4,"direction":"input","range":"[0:3]"}])
        self.assertEqual(len(wb.view(p,"Wrap")["matches"]),1)
        wrap["ports"]["data"]["offset"]=4
        self.assertEqual(wb.view(p,"Wrap")["matches"],[])


if __name__=="__main__":unittest.main()
