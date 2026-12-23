"""Batch replacement through a real HTTP service; preserve drawings and pin identity."""
import copy,json,sys,tempfile,threading,unittest
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e
import server,cell_replacement as cr
from cell_replacement_test import std

class Batch(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)/"project.canvas.json"
        p=e.blank()
        e.apply(p,"top",[
            dict(op="module",name="child"),dict(op="port",name="a",direction="input",width=1),
            dict(op="cell",name="b1",type="DCV_BUF",center=[300,100]),
            dict(op="cell",name="b2",type="DCV_BUF",center=[550,100]),
            dict(op="cell",name="unchanged",type="DCV_NOT",center=[800,100])])
        e.apply(p,"child",[dict(op="cell",name="b3",type="DCV_BUF",center=[200,200])])
        e.apply(p,"top",[dict(op="cell",name="sub",type="child",center=[250,600])])
        m=e.module(p,"top")
        m["cells"]["b1"]["connections"]={"A":m["ports"]["a"]["bits"],"Y":[30]}
        m["cells"]["b2"]["connections"]={"A":[30],"Y":[40]}
        m["cells"]["unchanged"]["connections"]={"A":[40],"Y":[50]}
        self.edge=[["c","b1","Y"],["c","b2","A"]]
        e.apply(p,"top",[dict(op="route_wire",edge=self.edge,bend=[430,100])])
        std(p,"TECH_BUF",[("I","input",1),("Z","output",1)])
        std(p,"OTHER_BUF",[("I","input",1),("Z","output",1)])
        m["cells"]["preexisting"]={**copy.deepcopy(m["cells"]["b1"]),"type":"TECH_BUF","connections":{"I":[77],"Z":[78]}}
        p["symbols"]={"TECH_BUF":{"kind":"NOT"}}
        self.initial=p
        self.path.write_text(json.dumps(p),encoding="utf8")
        self.srv=server.app(self.path,0);self.url=f"http://127.0.0.1:{self.srv.server_port}"
        t=threading.Thread(target=self.srv.serve_forever,kwargs={"poll_interval":.03});t.start()
        self.addCleanup(t.join,2);self.addCleanup(self.srv.server_close);self.addCleanup(self.srv.shutdown)
    def req(self,path,body=None):
        try:
            with urlopen(Request(self.url+"/api/"+path, None if body is None else json.dumps(body).encode(),
                                 headers={"Origin":self.url,"Content-Type":"application/json"}),timeout=8) as r:return r.status,json.load(r)
        except HTTPError as r:return r.code,json.load(r)
    def op(self,revision,mode,count,keep=True):
        return self.req("ops",dict(module="top",revision=revision,ops=[dict(op="replace_generic_cell",cell="b1",target="TECH_BUF",mapping={"A":"I","Y":"Z"},confirmed=True,scope=mode,expected_count=count,preserve_symbol=keep)]))
    def test_scope_single_batch_undo_and_json(self):
        data=self.req("cell-replacement?module=top&cell=b1")[1]
        self.assertEqual((data["scope_count"],data["project_count"],data["project_modules"]),(2,3,2))
        self.assertEqual(self.op(0,"module",3)[0],400)
        self.assertEqual(self.op(0,"module",2)[0],200)
        p=self.req("project")[1];m=e.module(p,"top")
        self.assertEqual(m["cells"]["b1"]["connections"],{"I":m["ports"]["a"]["bits"],"Z":[30]})
        self.assertEqual(m["cells"]["b2"]["connections"],{"I":[30],"Z":[40]})
        self.assertEqual(e.module(p,"child")["cells"]["b3"]["type"],"DCV_BUF")
        self.assertEqual(m["cells"]["unchanged"]["type"],"DCV_NOT")
        self.assertEqual(p["symbols"],self.initial["symbols"])
        self.assertIn(e.route_key([["c","b1","Z"],["c","b2","I"]]),p["wire_routes"]["top"])
        vs={c["name"]:c for c in e.view(p,"top")["cells"]}
        self.assertEqual(vs["b1"]["symbol"]["kind"],"BUF")
        self.assertEqual(vs["preexisting"]["symbol"]["kind"],"NOT")
        raw=self.req("project-export")[1]
        q=e.import_json(copy.deepcopy(raw["design"]),raw["top"],place=False)
        e.load_visuals(q,raw);self.assertEqual(q["cell_symbol_overrides"],p["cell_symbol_overrides"])
        self.assertEqual(self.req("undo",{"revision":1})[0],200)
        restored=self.req("project")[1]
        self.assertEqual(restored["design"],self.initial["design"])
        self.assertFalse(restored.get("cell_symbol_overrides"))
        self.assertEqual(self.req("redo",{"revision":2})[0],200)
        self.assertEqual(self.req("project")[1]["design"],p["design"])
    def test_entire_project_and_target_symbol(self):
        self.assertEqual(self.op(0,"project",3,False)[0],200)
        p=self.req("project")[1]
        self.assertEqual(e.module(p,"child")["cells"]["b3"]["type"],"TECH_BUF")
        self.assertFalse(any(p.get("cell_symbol_overrides",{}).values()))
    def test_parameterized_source_refuses_all(self):
        p=copy.deepcopy(self.initial)
        e.module(p,"child")["cells"]["b3"]["parameters"]={"P":"1"}
        before=copy.deepcopy(p)
        with self.assertRaisesRegex(ValueError,"child.b3"):
            cr.replace(e,p,"top",dict(cell="b1",target="TECH_BUF",mapping={"A":"I","Y":"Z"},confirmed=True,scope="project"))
        self.assertEqual(p,before)

if __name__=="__main__":unittest.main()
