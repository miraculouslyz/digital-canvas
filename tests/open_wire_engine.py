"""Open routes serialize without touching any HDL or physical connectivity."""
import json, unittest
from copy import deepcopy
from wire_endpoint_engine import e,project,u3

class OpenWire(unittest.TestCase):
    def test_display_only_roundtrip(self):
        p=project()
        row=dict(op="open_wire",id="stub_1",value=dict(endpoint=u3.copy(),path=[[10,10],[70,10],[70,80]]))
        before=deepcopy(p["design"])
        e.apply(p,"top",[row])
        self.assertEqual(p["design"],before)
        loaded=project()
        e.load_visuals(loaded,json.loads(json.dumps(e.project_download(p))))
        self.assertEqual(e.view(loaded,"top")["open_wires"],{"stub_1":row["value"]})
        self.assertEqual(loaded["design"],before)
        e.apply(loaded,"top",[dict(op="rename_cell",cell=u3[1],name="resized")])
        self.assertEqual(loaded["open_wires"]["top"]["stub_1"]["endpoint"][1],"resized")
        e.apply(loaded,"top",[dict(op="remove_cell",cell="resized")])
        self.assertFalse(loaded["open_wires"]["top"])
    def test_malformed_geometry(self):
        for value in [{"endpoint":u3,"path":[[4,4],[5,5]]},{"endpoint":["x","wire","ghost"],"path":[[1,0],[1,1]]}]:
            with self.assertRaises(ValueError):e.apply(project(),"top",[dict(op="open_wire",id="bad",value=value)])
if __name__=="__main__":unittest.main()
