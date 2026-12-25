"""Synthetic merge cases: dependencies, conflict, placeholder, independent module selection."""
import copy,json,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e
from canvas_module_merge import incoming
from canvas_project import load
from canvas_module_merge_browser import fixture,source

def fail(p,raw,root="",name=""):
    before=copy.deepcopy(p)
    try: incoming(p,raw,root,name)
    except ValueError: pass
    else: raise AssertionError("expected conflict")
    assert p==before

raw=source()
p=fixture()
fail(p,raw)
q,info=incoming(p,raw,"leaf")
assert info["added_modules"]==["leaf"] and "unrelated" not in q["design"]["modules"]
assert q["top"]=="top"
before=copy.deepcopy(q)
q,r=incoming(q,raw,"leaf")
assert r["reused_modules"]==["leaf"] and q==before
changed=copy.deepcopy(raw)
changed["design"]["modules"]["leaf"]["cells"]["buf"]["type"]="DCV_NOT"
fail(q,changed,"leaf")
# Existing unresolved named instance must become the true child without changing its wires.
parent=e.blank()
e.apply(parent,"top",[dict(op="port",name="i",direction="input"),dict(op="port",name="o",direction="output")])
m=parent["design"]["modules"]["top"]
m["cells"]["u_leaf"]={"type":"leaf","connections":{"a":m["ports"]["i"]["bits"],"y":m["ports"]["o"]["bits"]},"parameters":{},"attributes":{},"port_directions":{},"hide_name":0}
e.mi.hydrate(e,parent["design"]["modules"])
original=copy.deepcopy(m["cells"]["u_leaf"]["connections"])
p2,r=incoming(parent,raw,"leaf")
assert r["filled_modules"]==["leaf"]
assert not e.mi.missing(p2["design"]["modules"]["leaf"])
assert p2["design"]["modules"]["top"]["cells"]["u_leaf"]["connections"]==original
assert p2["design"]["modules"]["top"]["cells"]["u_leaf"]["port_directions"]=={"a":"input","y":"output"}
assert load(json.loads(json.dumps(p2)))["design"]==p2["design"]
# Bad source type, read-only and invalid alias must reject.
fail(fixture(),{"modules":{}})
pilot=copy.deepcopy(raw);pilot["verdi_connectivity_pilot"]={"read_only_intent":True}
fail(fixture(),pilot)
fail(fixture(),raw,"top","module")
print("PASS selected subtree, repeated identical import, exact conflict rejection, named missing-definition resolution, reload and invalid-input handling")

from project_save_original_http import Original
import unittest

class SaveOriginal(Original):
    def test_canvas_merge_keeps_original_binding(self):
        opened=self.open()
        old_file=self.file.read_bytes()
        raw=source()
        code,r=self.req("canvas-module-merge",{"revision":1,"project":raw,"module":"leaf"})
        self.assertEqual(code,200,r)
        self.assertEqual(r["project_id"],opened["project_id"])
        self.assertEqual(self.file.read_bytes(),old_file)
        self.assertEqual(self.save(opened,2)[0],200)
        written=json.loads(self.file.read_text())
        self.assertEqual(written["top"],"A")
        self.assertIn("leaf",written["design"]["modules"])
        self.assertEqual(written["source_views"]["leaf"],raw["source_views"]["leaf"])
        self.assertEqual(written["positions"]["A"],self.initial["positions"]["A"])
        self.assertEqual(self.req("undo",{"revision":2})[0],200)
        self.assertEqual(self.save(opened,3)[0],200)
        self.assertNotIn("leaf",json.loads(self.file.read_text())["design"]["modules"])

suite=unittest.TestSuite([SaveOriginal("test_canvas_merge_keeps_original_binding"), Original("test_open_edit_save_preserves_source"), Original("test_replace_and_undo_disassociate"), Original("test_external_edit_refuses")])
if not unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful():raise SystemExit(1)
