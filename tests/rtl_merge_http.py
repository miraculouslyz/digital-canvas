"""Regression for adding an RTL parent over an already drawn child."""
import json,sys,copy,threading,tempfile,unittest
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e
import server

B="module B(input a, input b, output y); A u_A(.a(a),.b(b),.y(y)); endmodule"
A_DIFF="module A(input a, input b, output y); assign y=a|b; endmodule"

class Merge(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)/"project.canvas.json"
        p=e.blank();e.rename_definition(p,"top","A")
        e.apply(p,"A",[
            *[dict(op="port",name=n,direction=d) for n,d in (("a","input"),("b","input"),("y","output"))],
            dict(op="cell", name="gate_manual",type="DCV_AND",center=[410,175]),
            *[dict(op="connect",cell="gate_manual",pin=pin,net=net) for pin,net in (("A","a"),("B","b"),("Y","y"))],
            dict(op="move_port",port="a",x=-120,y=100),
            dict(op="annotation",id="text1",value={"kind":"text","x":10,"y":20,"text":"keep me","width":120,"height":40}),
        ])
        e.apply(p,"A",[
            dict(op="add_net_marker",kind="tag",label="a",width=1,xy=[30,45]),
            dict(op="bind_net_marker",marker="@marker_1",endpoint=["c","gate_manual","A"]),
        ])
        edge=next([a,b] for a,b,w in e.view(p,"A")["edges"] if a[1]=="@marker_1")
        e.apply(p,"A",[dict(op="route_wire",edge=edge,bend=[180,90])])
        # Representative saved layout of A. The merger must not rebuild it.
        e.set_source(p,"A",{"text":"module A(input a,b,output y); assign y=a&b; endmodule","origin":"manual","file":"drawn.v"})
        self.initial=copy.deepcopy(p);self.path.write_text(json.dumps(p))
        self.srv=server.app(self.path,0);self.url=f"http://127.0.0.1:{self.srv.server_port}"
        t=threading.Thread(target=self.srv.serve_forever,kwargs={"poll_interval":.03});t.start()
        self.addCleanup(t.join,2);self.addCleanup(self.srv.server_close);self.addCleanup(self.srv.shutdown)
    def req(self,path,body=None):
        try:
            with urlopen(Request(self.url+"/api/"+path,None if body is None else json.dumps(body).encode(),
                                 headers={"Origin":self.url,"Content-Type":"application/json"}),timeout=90) as r:return r.status,json.load(r)
        except HTTPError as r:return r.code,json.load(r)
    def imp(self,src,rev=0,top="B",route="import-merge"):
        return self.req(route,dict(revision=rev,sources=src,source_names=["parent.v"]*len(src),top=top))
    def check_preserved(self,p):
        for k in e._MODULE_TABLES:
            self.assertEqual(p.get(k,{}).get("A"),self.initial.get(k,{}).get("A"),k)
        self.assertEqual(p["design"]["modules"]["A"],self.initial["design"]["modules"]["A"])
        self.assertEqual(p["top"],"B")
        self.assertEqual(p["design"]["modules"]["B"]["cells"]["u_A"]["type"],"A")
        status,h=self.req("hierarchy?instance=u_A")
        self.assertEqual((status,h["module"]),(200,"A"))
        self.assertEqual(self.req("view?module=A")[1]["cells"][0]["name"],"gate_manual")
    def test_real_parent_no_child_source_and_undo(self):
        status,r=self.imp([B]); self.assertEqual(status,200,r)
        self.assertIn("A",r["reused_modules"]);self.assertTrue(r["can_undo"])
        p=self.req("project")[1];self.check_preserved(p)
        # Exported design uses manually drawn AND, not a stub.
        status,out=self.req("verilog")
        self.assertEqual(status,200,out);self.assertFalse(out["unresolved"])
        self.assertIn("DCV_AND",out["verilog"])
        self.assertEqual(self.req("undo",{"revision":1})[0],200)
        prev=self.req("project")[1];prev["revision"]=0
        self.assertEqual(prev,self.initial)
        self.assertEqual(self.req("redo",{"revision":2})[0],200)
        self.check_preserved(self.req("project")[1])
    def test_parent_and_duplicate_child_prefers_existing(self):
        status,r=self.imp([B,A_DIFF]);self.assertEqual(status,200,r)
        self.check_preserved(self.req("project")[1])
    def test_empty_B_placeholder_filled(self):
        status,r=self.req("ops",dict(revision=0,module="A",ops=[dict(op="module",name="B")]))
        self.assertEqual(status,200,r)
        status,r=self.imp([B],rev=1);self.assertEqual(status,200,r)
        self.assertIn("B",r["filled_modules"]);self.check_preserved(self.req("project")[1])
    def test_same_name_existing_top_refused_without_change(self):
        status,r=self.imp([A_DIFF],top="A")
        self.assertEqual(status,400,r)
        self.assertEqual(self.req("project")[1],self.initial)
    def test_incompatible_child_refused_without_change(self):
        status,r=self.imp([B,"module A(input [3:0] a,input b,output y);assign y=a[0]|b;endmodule"])
        self.assertEqual(status,400,r)
        self.assertEqual(self.req("project")[1],self.initial)
    def test_wrong_width_connection_rejected(self):
        status,r=self.imp(["module B(input [1:0] a,input b,output y); A u_A(.a(a),.b(b),.y(y)); endmodule"])
        self.assertEqual(status,400,r)
        self.assertEqual(self.req("project")[1],self.initial)
    def test_default_top_autodetect(self):
        status,r=self.imp([B],top="")
        self.assertEqual(status,200,r);self.check_preserved(self.req("project")[1])
    def test_saved_copy_roundtrip_and_more_levels(self):
        status,r=self.imp([B]);self.assertEqual(status,200,r)
        status,r=self.imp(["module C(input a,b,output y); B u_B(a,b,y);endmodule"],rev=1,top="C")
        self.assertEqual(status,200,r)
        p=self.req("project")[1]
        for k in e._MODULE_TABLES:self.assertEqual(p.get(k,{}).get("A"),self.initial.get(k,{}).get("A"))
        self.assertEqual(self.req("hierarchy?instance=u_B&instance=u_A")[1]["module"],"A")
        data=self.req("project-export?include_source=1")[1]
        status,r=self.req("project",dict(revision=2,project=data));self.assertEqual(status,200,r)
        self.assertEqual(self.req("hierarchy?instance=u_B&instance=u_A")[1]["module"],"A")
        for k in e._MODULE_TABLES:self.assertEqual(self.req("project")[1].get(k,{}).get("A") or {},self.initial.get(k,{}).get("A") or {})
    def test_user_new_definition_then_import_keeps_existing_hierarchy(self):
        # Reproduce: an existing top has a hand-drawn child. Create independent
        # B via 元件 → 子模块定义 → 新建, then use the ordinary RTL importer.
        status,r=self.imp(["module C(input a,b,output y); A u_A(a,b,y);endmodule"],top="C")
        self.assertEqual(status,200,r)
        before=self.req("project")[1]
        status,r=self.req("ops",dict(revision=1,module="C",ops=[dict(op="module",name="B")]))
        self.assertEqual(status,200,r)
        status,r=self.imp(["module B(input i,output o);assign o=~i;endmodule"],rev=2,top="")
        self.assertEqual(status,200,r)
        self.assertEqual((r["top"],r["imported_top"],r["top_changed"]),("C","B",False))
        after=self.req("project")[1]
        for n in ("A","C"):
            self.assertEqual(after["design"]["modules"][n],before["design"]["modules"][n])
            for k in e._MODULE_TABLES:
                self.assertEqual(after.get(k,{}).get(n),before.get(k,{}).get(n),k)
        self.assertEqual(self.req("hierarchy?instance=u_A")[1]["module"],"A")
        self.assertIn("B",self.req("meta")[1]["detached_modules"])
        self.assertTrue(self.req("view?module=B")[1]["cells"])
        self.assertEqual(self.req("undo",{"revision":3})[0],200)
        self.assertEqual(self.req("meta")[1]["top"],"C")
        self.assertEqual(self.req("redo",{"revision":4})[0],200)
        self.assertEqual(self.req("meta")[1]["top"],"C")
        # Explicitly instantiating B should then remove it from detached definitions.
        status,r=self.req("ops",dict(revision=5,module="C",ops=[dict(op="cell",name="u_B",type="B",center=[100,100])]))
        self.assertEqual(status,200,r)
        self.assertNotIn("B",self.req("meta")[1]["detached_modules"])
        self.assertEqual(self.req("hierarchy?instance=u_B")[1]["module"],"B")
    def test_explicit_keep_and_promote(self):
        status,r=self.req("import-merge",dict(revision=0,sources=[B],top="B",root_policy="keep"))
        self.assertEqual(status,200,r);self.assertEqual(r["top"],"A")
        self.assertEqual(self.req("meta")[1]["detached_modules"],["B"])
        status,r=self.req("import-merge",dict(revision=1,sources=["module C(input i,output o);assign o=~i;endmodule"],top="C",root_policy="promote"))
        self.assertEqual(status,200,r);self.assertEqual(r["top"],"C")
        self.assertIn("A",self.req("meta")[1]["detached_modules"])
    def test_existing_instantiated_shell_is_filled_without_re_rooting(self):
        status,r=self.req("ops",dict(revision=0,module="A",ops=[dict(op="create_shell",name="B",instance="u_B",center=[200,200],ports=[dict(name="i",direction="input"),dict(name="o",direction="output")])]))
        self.assertEqual(status,200,r)
        status,r=self.imp(["module B(input i,output o);assign o=~i;endmodule"],rev=1,top="B")
        self.assertEqual(status,200,r);self.assertEqual(r["top"],"A")
        self.assertEqual(self.req("hierarchy?instance=u_B")[1]["module"],"B")
    def test_hierarchy_manager_set_top_delete_refresh_undo(self):
        status,r=self.imp([B]);self.assertEqual(status,200,r)
        # Cannot delete referenced definitions or the top, and failed actions
        # leave revision, graph and all metadata untouched.
        before=self.req("project")[1]
        for target in ("A","B"):
            status,r=self.req("ops",dict(revision=1,module="B",ops=[dict(op="delete_module",target=target)]))
            self.assertEqual(status,400,r)
            self.assertEqual(self.req("project")[1],before)
        status,r=self.req("ops",dict(revision=1,module="B",ops=[dict(op="module",name="Unused")]))
        self.assertEqual(status,200,r);self.assertIn("Unused",self.req("meta")[1]["detached_modules"])
        status,r=self.req("ops",dict(revision=2,module="B",ops=[dict(op="set_top",target="A")]))
        self.assertEqual(status,200,r)
        self.assertEqual(self.req("hierarchy")[1]["module"],"A")
        self.assertEqual(self.req("meta")[1]["detached_modules"],["B","Unused"])
        status,r=self.req("ops",dict(revision=3,module="A",ops=[dict(op="delete_module",target="Unused")]))
        self.assertEqual(status,200,r);self.assertNotIn("Unused",self.req("meta")[1]["modules"])
        self.assertEqual(self.req("undo",{"revision":4})[0],200)
        self.assertIn("Unused",self.req("meta")[1]["modules"])
        self.assertEqual(self.req("undo",{"revision":5})[0],200)
        self.assertEqual(self.req("hierarchy?instance=u_A")[1]["module"],"A")
        self.assertEqual(self.req("meta")[1]["top"],"B")
    def test_explicit_replace_undo(self):
        status,r=self.imp(["module B(input a,output y);assign y=~a;endmodule"],route="import")
        self.assertEqual(status,200,r);self.assertTrue(r["can_undo"])
        self.assertNotIn("A",self.req("project")[1]["design"]["modules"])
        self.assertEqual(json.loads(self.path.with_name(self.path.stem+".before-import.canvas.json").read_text()),self.initial)
        self.assertEqual(self.req("undo",{"revision":1})[0],200)
        p=self.req("project")[1];p["revision"]=0
        self.assertEqual(p,self.initial)
if __name__=="__main__":unittest.main()
