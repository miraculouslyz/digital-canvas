"""Synthetic wrapper promotion fixtures; no personal RTL."""
import copy, unittest, sys, json, tempfile, threading
from urllib import request, error
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e
import wrapper_ports as wp
import server, canvas_project

def cell(typ, con):
    return dict(type=typ,connections=con,port_directions={},parameters={},attributes={},hide_name=0)

def fixture():
    p=e.blank();mods=p["design"]["modules"]
    m=mods["top"];mods["leaf"]=e.pad()
    ports={"D":dict(direction="input",bits=[2,3,4,5],offset=4,upto=1),
           "Y":dict(direction="output",bits=[6,7,8,9],offset=4,upto=1),
           "IO":dict(direction="inout",bits=[10])}
    mods["leaf"]["ports"]=ports
    mods["leaf"]["netnames"]={k:{**a,"hide_name":0} for k,a in ports.items()}
    m["cells"]={"source":cell("leaf",{"D":[],"Y":[10,11,12,13],"IO":[]}),
                "sink":cell("leaf",{"D":[10,11,12,13],"Y":[]}),
                "receiver":cell("leaf",{"D":[20,21,22,23],"Y":[]}),
                "receiver2":cell("leaf",{"D":[20,21,22,23],"Y":[]})}
    m["netnames"]={"data":dict(bits=[10,11,12,13],offset=4,upto=1,hide_name=0),
                   "config":dict(bits=[20,21,22,23],offset=4,upto=1,hide_name=0)}
    return p,m

def pin(c,k,**extra):return dict(kind="pin",cell=c,pin=k,**extra)

class WrapperPorts(unittest.TestCase):
    def setUp(self):self.p,self.m=fixture()
    def do(self,*items):return wp.promote(self.p,"top",list(items))
    def test_driven_sink_duplicate_and_unchanged(self):
        before=copy.deepcopy(self.p)
        items=[pin("sink","D"),pin("source","Y"),dict(kind="net",net="data")]
        r=wp.preview(self.p,"top",items)
        self.assertEqual(self.p,before)
        self.assertEqual((r["created"],r["deduplicated"]),(1,2))
        self.assertEqual(r["ports"][0]["direction"],"output")
        self.assertEqual(self.do(*items),r)
        self.assertEqual(self.m["cells"],before["design"]["modules"]["top"]["cells"])
        self.assertEqual(self.m["ports"]["data"],dict(bits=[10,11,12,13],direction="output",offset=4,upto=1))
        self.assertEqual(self.do(pin("sink","D"))["ports"][0]["action"],"existing")
    def test_legacy_manager_promote_in_wrapper_uses_net_direction(self):
        import manager_promote
        self.m["attributes"]["digital_canvas_wrapper"]="1"
        pre=manager_promote.preview(e,self.p,"top","sink","D")
        self.assertEqual(pre["direction"],"output")
        e.apply(self.p,"top",[dict(op="promote_pin",cell="sink",pin="D")])
        self.assertEqual(self.m["ports"][pre["name"]]["direction"],"output")
    def test_explicit_net_name_after_unnamed_pin(self):
        r=self.do(pin("sink","D"),dict(kind="net",net="data",name="tap"))
        self.assertEqual([x["name"] for x in r["ports"]],["tap"])
        self.assertEqual(r["deduplicated"],1)
    def test_undriven_network_input(self):
        r=self.do(pin("receiver","D",name="CFG"),pin("receiver2","D"))
        self.assertEqual(r["created"],1)
        self.assertEqual(self.m["ports"]["CFG"]["direction"],"input")
        self.assertEqual(self.m["ports"]["CFG"]["bits"],[20,21,22,23])
        self.assertEqual(self.m["netnames"]["CFG"]["bits"],self.m["netnames"]["config"]["bits"])
    def test_slice_preserve_ascending_indices(self):
        r=self.do(pin("sink","D",selection=[5,6],name="MID"))
        self.assertEqual(r["ports"][0]["range"],[5,6])
        self.assertEqual(self.m["ports"]["MID"]["bits"],[11,12])
        self.assertEqual(self.m["cells"]["sink"]["connections"]["D"],[10,11,12,13])
        r=self.do(pin("source","Y",selection=[6,6]))
        self.assertEqual(r["ports"][0]["action"],"existing")
    def test_disconnected_partial(self):
        r=self.do(pin("source","D",selection=[4,4],name="MSB"))
        self.assertEqual(r["ports"][0]["direction"],"input")
        full=self.m["cells"]["source"]["connections"]["D"]
        self.assertEqual(len(full),4)
        self.assertEqual(len(set(full)),4)
        candidate=next(x for x in wp.preview(self.p,"top")["pins"] if x["cell"]=="source" and x["pin"]=="D")
        self.assertEqual((candidate["partial"],candidate["open_count"]),(True,3))
        self.assertEqual(self.m["ports"]["MSB"]["bits"],[full[-1]])
        self.assertEqual(self.do(pin("source","D",selection=[5,7],name="LOW"))["ports"][0]["direction"],"input")
        self.assertEqual(self.m["ports"]["LOW"]["bits"],full[:3])
    def test_rollback_conflicting_name_and_range(self):
        before=copy.deepcopy(self.p)
        for last in (pin("source","Y",name="A"),pin("sink","D",selection=[6,5]),pin("sink","D",name="__proto__"),pin("source","IO")):
            with self.assertRaises(ValueError):self.do(pin("sink","D",name="OK"),last)
            self.assertEqual(self.p,before)
    def test_mixed_and_multiple_drivers(self):
        self.m["cells"]["sink"]["connections"]["Y"]=[10,31,32,33]
        before=copy.deepcopy(self.p)
        with self.assertRaisesRegex(ValueError,"多个驱动"):self.do(pin("sink","D"))
        self.assertEqual(self.p,before)
        self.m["cells"]["sink"]["connections"]["Y"]=[20,31,32,33]
        with self.assertRaisesRegex(ValueError,"混合"):self.do(pin("receiver","D"))
        self.assertEqual(self.do(pin("receiver","D",selection=[7,7]))["ports"][0]["direction"],"output")
    def test_unknown_constants_and_readonly(self):
        with self.assertRaises(ValueError):self.do(pin("source","IO"))
        self.m["cells"]["receiver"]["connections"]["D"]=["0",21,22,23]
        with self.assertRaises(ValueError):self.do(pin("receiver","D"))
        self.p["verdi_connectivity_pilot"]=True
        with self.assertRaises(ValueError):wp.preview(self.p,"top")
    def test_preview_catalog(self):
        q=wp.preview(self.p,"top")
        self.assertEqual(q["module"],"top")
        s=next(x for x in q["pins"] if x["cell"]=="sink" and x["pin"]=="D")
        self.assertEqual((s["direction"],s["width"],s["range"],s["connected"]),("output",4,[4,7],True))
        i=next(x for x in q["nets"] if x["net"]=="config")
        self.assertEqual(i["direction"],"input")
    def test_input_overlap_reject(self):
        self.do(pin("receiver","D",selection=[4,5],name="H"))
        prev=copy.deepcopy(self.p)
        with self.assertRaises(ValueError):self.do(pin("receiver","D"))
        self.assertEqual(self.p,prev)
        r=self.do(pin("receiver","D",selection=[5,5]))
        self.assertEqual(r["ports"][0]["action"],"existing")

    def test_parent_scope_no_port_rebinding(self):
        p,m=fixture();mods=p["design"]["modules"]
        mods["wrap"]=mods.pop("top")
        mods["top"]=e.pad()
        mods["top"]["cells"]["u"]=cell("wrap",{})
        original=copy.deepcopy(mods["top"])
        wp.promote(p,"wrap",[pin("source","D",name="BOUND")])
        self.assertEqual(mods["top"],original)
        self.assertEqual(e.dirs(p,mods["top"]["cells"]["u"])["BOUND"],"input")
        self.assertEqual(e.width(p,mods["top"],mods["top"]["cells"]["u"],"BOUND"),4)
        self.assertEqual(p["top"],"top")
    def test_preserve_geometry_and_reopen(self):
        p,m=fixture()
        # Only real edges with matching full vectors.
        edge=[["c","source","Y"],["c","sink","D"]]
        route=e.route_key(edge)
        p["wire_routes"]={"top":{route:[180,80]}}
        p["net_markers"]={"top":{"@marker_1":{"kind":"tag","label":"","width":0,"ends":[],"xy":[20,20]}}}
        # Synthetic TAG id must not masquerade as new physical port.
        with self.assertRaises(ValueError): wp.promote(p,"top",[pin("source","D",name="@marker_1")])
        before=copy.deepcopy(p)
        wp.promote(p,"top",[pin("sink","D",name="OBSERVE"),pin("receiver","D",name="CTRL")])
        self.assertEqual(p["wire_routes"],before["wire_routes"])
        self.assertEqual(p["net_markers"],before["net_markers"])
        self.assertIn(route,e.junction_edges(p,m))
        reopen=canvas_project.load(p)
        self.assertEqual(reopen["wire_routes"],before["wire_routes"])
        self.assertEqual(reopen["design"]["modules"]["top"]["ports"]["OBSERVE"]["direction"],"output")
    def test_http_transactions(self):
        p,m=fixture()
        with tempfile.TemporaryDirectory() as tmp:
            f=Path(tmp)/"project.json";f.write_text(json.dumps(p));http=server.app(f,0)
            t=threading.Thread(target=http.serve_forever,daemon=True);t.start()
            try:
                def api(path,obj=None):
                    req=request.Request(f"http://127.0.0.1:{http.server_port}"+path,
                       data=None if obj is None else json.dumps(obj).encode(),
                       headers={"Content-Type":"application/json"})
                    with request.urlopen(req,timeout=10) as res:return json.load(res)
                initial=api("/api/project");meta=api("/api/meta")
                rows=api("/api/wrapper/ports?module=top")
                self.assertEqual(rows["revision"],meta["revision"])
                items=[pin("sink","D",name="PORT_OUT"),pin("receiver","D",name="PORT_IN")]
                body={"module":"top","revision":meta["revision"],"items":items}
                preview=api("/api/wrapper/preview",body)
                self.assertEqual(preview["created"],2)
                self.assertEqual(api("/api/project"),initial)
                op={"module":"top","revision":meta["revision"],"ops":[{"op":"wrapper_promote","items":items}]}
                result=api("/api/ops",op)
                after=api("/api/project")
                self.assertEqual(after["design"]["modules"]["top"]["ports"]["PORT_OUT"]["direction"],"output")
                self.assertEqual(after["design"]["modules"]["top"]["ports"]["PORT_IN"]["direction"],"input")
                for stale in ("/api/ops","/api/wrapper/preview"):
                    with self.assertRaises(error.HTTPError) as err:api(stale,op if stale.endswith("ops") else body)
                    self.assertEqual(err.exception.code,409)
                bad={"module":"top","revision":result["revision"],"ops":[{"op":"wrapper_promote","items":[pin("source","D",name="FREE"),pin("source","IO")]}]}
                with self.assertRaises(error.HTTPError) as err:api("/api/ops",bad)
                self.assertEqual(err.exception.code,400)
                self.assertEqual(api("/api/project"),after)
                undo=api("/api/undo",{"revision":result["revision"]})
                self.assertEqual(api("/api/project")["design"],initial["design"])
                api("/api/redo",{"revision":undo["revision"]})
                self.assertEqual(api("/api/project")["design"],after["design"])
                self.assertEqual(api("/api/meta")["project_id"],meta["project_id"])
            finally:http.shutdown();http.server_close();t.join()
if __name__=="__main__":unittest.main()
