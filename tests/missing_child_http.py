"""Real Yosys + HTTP regression: preserve unresolved hierarchy and confirmed pins."""
import copy,json,sys,tempfile,threading,unittest
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server, engine as e, structural_export
TOP="module top(input [3:0] a,output [3:0] y,z); child u0(.D(a),.Q(y)); child u1(.D(a),.Q(z)); endmodule"
CHILD="module child(input [3:0] D,output [3:0] Q); assign Q=~D; endmodule"
class Missing(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)/"p.canvas.json"
        self.srv=server.app(self.path,0);self.url=f"http://127.0.0.1:{self.srv.server_port}"
        t=threading.Thread(target=self.srv.serve_forever,kwargs={"poll_interval":.03});t.start()
        self.addCleanup(t.join,2);self.addCleanup(self.srv.server_close);self.addCleanup(self.srv.shutdown)
        status,r=self.req("import-merge",dict(revision=0,sources=[TOP],top="top"));self.assertEqual(status,200,r)
    def req(self,path,body=None):
        try:
            with urlopen(Request(self.url+"/api/"+path,None if body is None else json.dumps(body).encode(),
                                 headers={"Origin":self.url,"Content-Type":"application/json"}),timeout=60) as r:return r.status,json.load(r)
        except HTTPError as r:return r.code,json.load(r)
    def edit(self,rev=1,wrong=False):
        return self.req("ops",{"revision":rev,"module":"top","ops":[{"op":"edit_module_interface","target":"child","pins":[
            {"name":"D","direction":"input","anchor":{"side":"top","offset":25}},
            {"name":"Q","direction":"output","anchor":{"side":"top" if wrong else "right","offset":25}}
        ]}]})
    def test_unknown_tree_and_wires(self):
        meta=self.req("meta")[1];self.assertIn("child",meta["modules"])
        tree=self.req("hierarchy")[1];self.assertEqual(len(tree["children"]),2)
        self.assertTrue(all(r["missing_definition"] for r in tree["children"]))
        self.assertEqual(self.req("hierarchy?instance=u1")[1]["module"],"child")
        v=self.req("view?module=top")[1]
        self.assertEqual(len(v["edges"]),4)
        self.assertTrue(all(c["child"] and c["missing_definition"] for c in v["cells"]))
        self.assertTrue(all(p["direction"]=="unknown" and p["width"]==4 and p["range"] is None for c in v["cells"] for p in c["pins"]))
        self.assertNotIn("child",v["standard_cell_types"])
        self.assertEqual(self.req("module-interface?module=child")[1]["ports"][0]["observed_widths"],[4])
        self.assertTrue(self.req("view?module=child")[1]["missing_definition"])
    def test_edit_save_undo_fill(self):
        original=self.req("project")[1]
        status,r=self.edit(wrong=True);self.assertEqual(status,400,r)
        self.assertEqual(self.req("project")[1],original)
        status,r=self.edit();self.assertEqual(status,200,r)
        p=self.req("project")[1]
        for n,c in p["design"]["modules"]["top"]["cells"].items():
            self.assertEqual(c["connections"],original["design"]["modules"]["top"]["cells"][n]["connections"])
        v=self.req("view?module=top")[1];self.assertEqual(len(v["edges"]),4)
        self.assertTrue(all(c["pin_layout"]["D"]=={"side":"top","offset":25} for c in v["cells"]))
        self.assertEqual(self.req("undo",{"revision":2})[0],200)
        self.assertEqual(self.req("module-interface?module=child")[1]["ports"][0]["direction"],"unknown")
        self.assertEqual(self.req("redo",{"revision":3})[0],200)
        saved=self.req("project-export")[1]
        self.assertEqual(self.req("project",{"revision":4,"project":saved})[0],200)
        self.assertEqual(self.req("view?module=top")[1]["cells"][0]["pin_layout"]["D"]["side"],"top")
        status,r=self.req("import-merge",dict(revision=5,sources=[CHILD],top="child"));self.assertEqual(status,200,r)
        self.assertEqual(r["top"],"top")
        self.assertFalse(self.req("hierarchy")[1]["children"][0]["missing_definition"])
        self.assertEqual(self.req("view?module=top")[1]["cells"][0]["pin_layout"]["D"]["side"],"top")
        self.assertTrue(self.req("view?module=child")[1]["cells"])
        self.assertEqual(self.req("verilog")[1]["unresolved"],[])
    def test_exports_never_fake_implementation(self):
        p=self.req("project")[1]
        out=e.create_export(p)
        self.assertEqual(out["unresolved"],["child"]);self.assertNotIn("module child",out["verilog"])
        with self.assertRaisesRegex(ValueError,"child"):structural_export.create(p)
        with self.assertRaisesRegex(ValueError,"child"):structural_export.create_rtl_parts(p,["models"])
        out=structural_export.create_rtl_parts(p,["top"])
        self.assertIn("child",out["dependencies"]);self.assertIn("WARNING",out["verilog"])
        self.assertNotIn("module child",out["verilog"])
    def test_filled_definition_position_only_keeps_design(self):
        self.assertEqual(self.req("import-merge",dict(revision=1,sources=[CHILD],top="child"))[0],200)
        before=self.req("project")[1]
        self.assertEqual(self.edit(rev=2)[0],200)
        after=self.req("project")[1]
        self.assertEqual(before["design"],after["design"])
        self.assertEqual(e.view(after,"top")["cells"][0]["pin_layout"]["D"]["side"],"top")
    def test_positional_resolution(self):
        import rtl_merge
        p=e.import_hdl(["module top(input a,output y); child u(a,y);endmodule"])
        old=copy.deepcopy(p["design"]["modules"]["top"]["cells"]["u"]["connections"])
        q,_=rtl_merge.incoming(e,p,["module child(input D,output Q);assign Q=~D;endmodule"],top="child")
        self.assertEqual(q["top"],"top")
        self.assertEqual(q["design"]["modules"]["top"]["cells"]["u"]["connections"],{"D":old["$1"],"Q":old["$2"]})
    def test_positional_and_inconsistent_width_observation(self):
        p=e.import_hdl(["module Z(input a,input [1:0] b,output y,z); missing u(a,y);missing v(b,z);endmodule"])
        m=e.mi.info(e,p,"missing")
        self.assertEqual(m["ports"][0]["name"],"$1")
        self.assertEqual(m["ports"][0]["observed_widths"],[1,2])
        self.assertEqual({c["pins"][0]["width"] for c in e.view(p,"Z")["cells"]},{1,2})
if __name__=="__main__":unittest.main()
