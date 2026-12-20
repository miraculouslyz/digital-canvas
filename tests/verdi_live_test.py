"""Portable synthetic regression for the isolated 0.3.5-A scope service.
Windows runs topology tests; the Linux no-follow service is tested on Linux.
"""
from pathlib import Path
import os
import runpy
import sys
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from verdi.live_model import convert
from verdi_live import LiveError, LiveService


def pin(name,side,net=None,width=1,kind="",state="",net_kind="npiNlDeclNet",local=True):
    shape=[width,width-1,0]
    attach=None if net is None else {"name":"root."+net,"shape":shape,
                                    "type":net_kind,"local":local}
    return {"name":name,"direction":"npiNl"+side.title(),"shape":shape,"kind":kind,
            "state":state,"net":attach}


def fixture():
    hi="npiNlHierInst"
    rtl="npiNlRTLInst"
    return {"format":1,"root":{"scope":"root","name":"root","definition":"root","instance_kind":hi,
         "pins":[pin("clk","input","clk"),pin("rstn","input","rstn"),pin("input_bus","input","input_bus",8),
                 pin("result","output","result",8)]},
    "children":[
         {"scope":"root.u_branch","name":"u_branch","definition":"leaf","instance_kind":hi,"cell":"",
          "pins":[pin("data","input","input_bus",8),pin("tap","input","input_bus",4,
                   net_kind="npiNlBitSelectNet"),pin("bad","input","unknown",local=False)]},
         {"scope":"root.__ff","name":"__ff","definition":"","instance_kind":rtl,"cell":"npiNlFlipFlopCell",
          "pins":[pin("clock","input","clk",kind="npiNlClockPort",state="npiNlRisingActive"),
                  pin("async","input","rstn",kind="npiNlAsyncResetPort",state="npiNlLowActive"),
                  pin("d","input","input_bus",8,kind="npiNlDataPort"),
                  pin("q","output","result",8,kind="npiNlRegisteredPort")]},
    ]}


class Topology(unittest.TestCase):
    def test_hierarchy_and_only_verified_semantics(self):
        r=convert(fixture(),"root")
        self.assertEqual([x["scope"] for x in r["entries"]],["root.u_branch"])
        v=r["view"]
        ff=next(c for c in v["cells"] if not c["child"])
        self.assertEqual(ff["rtl_symbol"]["kind"],"NPI_FF")
        self.assertTrue(ff["rtl_symbol"]["reset_low"])
        self.assertFalse(ff["rtl_symbol"]["clock_falling"])
        self.assertTrue(v["verdi_snapshot"])
        self.assertEqual(r["report"]["edges"],5)
        self.assertEqual({x["reason"]:x["count"] for x in r["report"]["omissions"]},
                         {"outside_exact_scope":1,"slice_concat_constant_or_other":1})
        tap=next(p for c in v["cells"] if c["child"] for p in c["pins"] if p["name"]=="tap")
        self.assertFalse(tap["bits"])
        self.assertEqual(tap["range"],[3,0])

    def test_unknown_reset_or_nonrtl_no_specific_symbol(self):
        q=fixture()
        q["children"][1]["pins"][1]["state"]="npiNlNoState"
        c=convert(q,"root")["view"]["cells"][1]
        self.assertEqual(c["rtl_symbol"]["kind"],"NPI_OP")
        self.assertNotIn("reset_low",c["rtl_symbol"])
        q["children"][1]["instance_kind"]="npiNlSymbolLibInst"
        self.assertIsNone(convert(q,"root")["view"]["cells"][1]["rtl_symbol"])

    def test_typed_wide_logic_never_masquerades_as_scalar_or_changes_wiring(self):
        q=fixture()
        wide={"scope":"root.__wide","name":"__wide","definition":"opaque",
              "instance_kind":"npiNlRTLInst","cell":"npiNlAndCell",
              "pins":[pin("u", "input", "clk"), pin("v","input","input_bus",8),
                      pin("z","output","mixed_result")]}
        q["children"].append(wide)
        typed=convert(q,"root")
        w=next(c for c in typed["view"]["cells"] if c["display_name"]=="__wide")
        self.assertEqual(w["rtl_symbol"]["kind"],"NPI_OP")
        self.assertEqual(w["rtl_symbol"]["mark"],"AND")
        self.assertEqual({p["name"]:p["width"] for p in w["pins"]},{"u":1,"v":8,"z":1})
        wide["cell"]="unverified_enum"
        unknown=convert(q,"root")
        guessed=next(c for c in unknown["view"]["cells"] if c["display_name"]=="__wide")
        self.assertIsNone(guessed["rtl_symbol"])
        for k in ("edges","wire_signals","nets"):
            self.assertEqual(typed["view"][k],unknown["view"][k],k)
        wide["cell"]="npiNlAndCell"
        wide["pins"][1]=pin("v","input","rstn")
        scalar=convert(q,"root")
        one=next(c for c in scalar["view"]["cells"] if c["display_name"]=="__wide")
        self.assertEqual(one["rtl_symbol"]["kind"],"AND")

    def test_inconsistent_shape_omits_all_members(self):
        q=fixture()
        q["children"][1]["pins"][2]["net"]["shape"]=[8,0,7]
        r=convert(q,"root")
        self.assertEqual({x["reason"]:x["count"] for x in r["report"]["omissions"]}["inconsistent_net_bounds"],3)
        self.assertEqual(r["report"]["edges"],3)

class GuardedFallback(unittest.TestCase):
    def fake_reader(self, *, objects=1, ports=0, width=1):
        class Terminal:
            def __init__(self,i):self.i=i
            def size(self):return width
            def left(self):return width-1
            def right(self):return 0
            def name(self):return f"p{self.i}"
            def full_name(self):return f"root.p{self.i}"
            def direction(self):return "npiNlInput"
            def port_type(self):return "npiNlDataPort"
            def port_state(self):return ""
            def connected_net(self):return None
        class Inst:
            def __init__(self,name,hier):self.n=name;self.hier=hier
            def name(self):return self.n.rsplit(".",1)[-1]
            def def_name(self):return "real" if self.hier else ""
            def full_name(self):return self.n
            def inst_type(self):return "npiNlHierInst" if self.hier else "npiNlRTLInst"
            def cell_type(self):return "npiNlCellModule" if self.hier else "npiNlAndCell"
            def instport_list(self):return []
        class Root(Inst):
            def inst_list(self):
                return [Inst("root.real_child",True),*(Inst(f"root.op{i}",False) for i in range(objects-1))]
            def port_list(self):return [Terminal(i) for i in range(ports)]
        module=SimpleNamespace(
            npisys=SimpleNamespace(init=lambda _:True,load_design=lambda _:True,end=lambda:None),
            netlist=SimpleNamespace(get_inst=lambda _:Root("root",True),get_net=lambda _:None))
        with patch.dict(sys.modules,{"pynpi":module}):
            f=runpy.run_path(str(Path(__file__).resolve().parents[1]/"verdi"/"live_export.py"))
            return f["collect"](SimpleNamespace(dbdir=Path("fake.daidir"),scope="root"))

    @unittest.skipUnless(sys.platform.startswith("linux"),"uses Linux resource worker")
    def test_worker_preserves_verified_hierarchy_for_each_drawing_budget(self):
        for limits,why in (({"objects":701},"child_limit"),({"ports":5001},"pin_limit"),
                           ({"ports":46,"width":4096},"bit_limit")):
            with self.subTest(why=why):
                raw=self.fake_reader(**limits)
                self.assertEqual(raw["hierarchy_only"],why)
                self.assertNotIn("children",raw)
                self.assertEqual(raw["scope_summary"]["shown_hierarchy"],1)
                r=convert(raw,"root")
                self.assertEqual(r["report"]["fallback_reason"],why)
                self.assertEqual([x["scope"] for x in r["entries"]],["root.real_child"])
                self.assertEqual(r["view"]["cells"][0]["live_scope"],"root.real_child")
                self.assertFalse(r["view"]["edges"])
                self.assertFalse(r["view"]["cells"][0]["pins"])
                self.assertTrue(r["view"]["verdi_snapshot"])

    def test_large_leaf_and_tree_entries_beyond_canvas_cards(self):
        root=fixture()["root"]
        q={"format":1,"root":root,"hierarchy_only":"child_limit","hierarchy":[],
           "scope_summary":{"objects":656,"rtl_objects":656,"objects_exact":True,
                            "hierarchical_children":0,"shown_hierarchy":0,"hierarchy_exact":True,
                            "port_count":5,"cell_types":[]}}
        r=convert(q,"root")
        self.assertTrue(r["report"]["hierarchy_only"])
        self.assertEqual(r["report"]["scope_summary"]["port_count"],5)
        self.assertFalse(r["entries"])
        self.assertFalse(r["view"]["cells"])
        q["hierarchy"]=[{"instance_kind":"npiNlHierInst","scope":f"root.leaf{i}",
                         "name":f"leaf{i}","definition":"leaf"} for i in range(95)]
        q["scope_summary"].update(hierarchical_children=95,shown_hierarchy=95)
        r=convert(q,"root")
        self.assertEqual(len(r["entries"]),95)
        self.assertEqual(len(r["view"]["cells"]),80)
        self.assertFalse(r["view"]["edges"])
        q["hierarchy"][0]["instance_kind"]="npiNlRTLInst"
        with self.assertRaises(ValueError):
            convert(q,"root")


@unittest.skipUnless(sys.platform.startswith("linux"),"Linux/WSL no-follow worker")
class GuardRails(unittest.TestCase):
    def test_scope_cache_stale_whitelist_symlink_cap(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d).resolve()
            allow=root/"allowed";allow.mkdir()
            db=allow/"simv.daidir";db.mkdir()
            actual=db/"simv.kdb";actual.write_bytes(b"original")
            (allow/"link.daidir").symlink_to(db)
            service=LiveService()

            worker_reads=[]
            def reader(path,private,scope,revision):
                self.assertNotEqual(path,private)
                temp=private/"simv.kdb"
                self.assertTrue(temp.exists())
                temp.write_bytes(b"vendor changes its own copy")
                worker_reads.append(scope)
                entries=[{"scope":"root.u_branch"}] if scope=="root" else []
                return {"scope":scope,"entries":entries},256
            try:
                with patch.dict(os.environ,{"VERDI_HOME":d,"DIGITAL_CANVAS_KDB_ROOT":str(allow),
                                             "DIGITAL_CANVAS_KDB_CACHE_MIB":"1"}), patch.object(service,"read",side_effect=reader):
                    for path in (str(db),"../simv.daidir","link.daidir"):
                        with self.assertRaises(LiveError):
                            service.open(dict(dbdir=path,root="root"))
                    hidden=db/"invalid-link"
                    hidden.symlink_to(actual)
                    with self.assertRaises(LiveError):
                        service.open(dict(dbdir="simv.daidir",root="root"))
                    hidden.unlink()
                    first=service.open(dict(dbdir="simv.daidir",root="root"))
                    args={k:first[k] for k in ("session","revision","scope")}
                    with self.assertRaises(LiveError) as error:
                        service.scope({**args,"scope":"root.__ff"})
                    self.assertEqual(error.exception.status,404)
                    self.assertTrue(service.scope(args)["cached"])
                    child={**args,"scope":"root.u_branch"}
                    self.assertFalse(service.scope(child)["cached"])
                    self.assertTrue(service.scope(child)["cached"])
                    self.assertEqual(worker_reads,["root","root.u_branch"])
                    self.assertEqual(actual.read_bytes(),b"original")
                    actual.write_bytes(b"new revision")
                    with self.assertRaises(LiveError) as error:
                        service.scope(child)
                    self.assertEqual(error.exception.status,409)
                    actual.write_bytes(b"x"*(1024**2+1))
                    with self.assertRaises(LiveError) as error:
                        service.open(dict(dbdir="simv.daidir",root="root"))
                    self.assertEqual(error.exception.status,413)
            finally:
                for token in list(service.sessions):
                    service.discard(token)


if __name__=="__main__":
    unittest.main(verbosity=2)
