"""Anonymous synthetic wrapper creation invariant tests."""
import copy
import json
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from urllib import request, error

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import engine as e
import wrapper_create as w
import server


def build():
    p = e.blank()
    for typ in ["A", "B"]:
        e.apply(p,"top",[{"op":"module","name":typ}])
        e.apply(p,typ,[{"op":"port","name":"data","width":4,"direction":"output" if typ=="A" else "input"}])
    return p


def op(name="Wrap", instances=None, **kw):
    return {"op":"wrapper_create","name":name,
            "instances":instances if instances is not None else [{"type":"A","name":"u_a"},{"type":"B","name":"u_b"},{"type":"A","name":"u_a2"}],
            **kw}


class WrapperCreate(unittest.TestCase):
    def setUp(self):
        self.p = build()

    def test_instances_unconnected_and_preserve_project(self):
        before = copy.deepcopy(self.p)
        w.perform(e,self.p,op())
        self.assertEqual(self.p["top"],before["top"])
        module = self.p["design"]["modules"]["Wrap"]
        self.assertEqual(set(module["cells"]),{"u_a","u_b","u_a2"})
        self.assertEqual(module["ports"],{})
        self.assertEqual(module["netnames"],{})
        self.assertTrue(all(not c["connections"] for c in module["cells"].values()))
        self.assertEqual(module["cells"]["u_a"]["port_directions"],{"data":"output"})
        self.assertIn("Wrap",e.detached_definitions(self.p))
        self.assertEqual(len({tuple(x) for x in self.p["positions"]["Wrap"].values()}),3)
        self.p["design"]["modules"].pop("Wrap")
        self.p["positions"].pop("Wrap")
        self.assertEqual(before,self.p)

    def test_rejection_atomic(self):
        for bad in [
            op(name="A"),
            op(name="module"),
            op(name="__proto__"),
            op(instances=[{"type":"A","name":"u"},{"type":"B","name":"u"}]),
            op(instances=[{"type":"A","name":"u"},{"type":"missing","name":"x"}]),
            op(instances=[{"type":"A","name":"u"},{"type":"B","name":"always"}]),
            op(instances=[{"type":"DCV_AND","name":"u"}]),
            op(instances=[]),
            op(set_top=True),
            op(center=[float("nan"),0]),
        ]:
            before=copy.deepcopy(self.p)
            with self.assertRaises(ValueError,msg=bad):
                w.perform(e,self.p,bad)
            self.assertEqual(before,self.p)

    def test_recursive_and_unresolved_conflict(self):
        mods=self.p["design"]["modules"]
        mods["A"]["cells"]={"b":{"type":"B"}}
        mods["B"]["cells"]={"a":{"type":"A"}}
        before=copy.deepcopy(self.p)
        with self.assertRaises(ValueError):w.perform(e,self.p,op())
        self.assertEqual(before,self.p)
        mods["B"]["cells"]={"later":{"type":"Wrap"}}
        before=copy.deepcopy(self.p)
        with self.assertRaises(ValueError):w.perform(e,self.p,op())
        self.assertEqual(before,self.p)
        mods["B"]["cells"]={}
        w.perform(e,self.p,op())

    def test_missing_and_readonly(self):
        self.p["design"]["modules"]["A"]["attributes"]["blackbox"]="1"
        before=copy.deepcopy(self.p)
        with self.assertRaises(ValueError):w.perform(e,self.p,op())
        self.assertEqual(before,self.p)
        self.p=build()
        self.p["verdi_connectivity_pilot"]={"kind":"synthetic"}
        before=copy.deepcopy(self.p)
        with self.assertRaises(ValueError):w.perform(e,self.p,op())
        self.assertEqual(before,self.p)

    def test_http_atomic_undo_redo(self):
        # Requires integration of wrapper_create in engine.apply.
        with tempfile.TemporaryDirectory() as tmp:
            f=Path(tmp)/"project.json"
            f.write_text(json.dumps(self.p))
            http=server.app(f,0)
            thread=threading.Thread(target=http.serve_forever,daemon=True)
            thread.start()
            try:
                base=f"http://127.0.0.1:{http.server_port}"
                def api(path,data=None,status=200):
                    req=request.Request(base+path,data=json.dumps(data).encode() if data is not None else None,headers={"Content-Type":"application/json"})
                    try:r=request.urlopen(req,timeout=10)
                    except error.HTTPError as x:r=x
                    with r:
                        self.assertEqual(r.status,status,r.read() if r.status!=status else "")
                        return json.loads(r.read())
                before=api("/api/project")
                revision=before["revision"]
                api("/api/ops",{"revision":revision,"module":"top","ops":[op(instances=[{"type":"A","name":"same"},{"type":"B","name":"same"}])]},400)
                self.assertEqual(before,api("/api/project"))
                result=api("/api/ops",{"revision":revision,"module":"top","ops":[op()]})
                self.assertEqual(result["top"],"top")
                after=api("/api/project")
                self.assertIn("Wrap",after["design"]["modules"])
                api("/api/ops",{"revision":revision,"module":"top","ops":[op("Stale")]},409)
                self.assertEqual(after,api("/api/project"))
                undone=api("/api/undo",{"revision":result["revision"]})
                self.assertEqual(before["design"],api("/api/project")["design"])
                self.assertTrue(undone["can_redo"])
                api("/api/redo",{"revision":undone["revision"]})
                self.assertEqual(after["design"],api("/api/project")["design"])
            finally:
                http.shutdown()
                http.server_close()
                thread.join()


if __name__=="__main__":unittest.main()
