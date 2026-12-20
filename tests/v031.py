"""Synthetic v0.3.1 regression; run with Python 3.11+ (no EDA tools required)."""
import copy
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import engine as e


class VisualEditing(unittest.TestCase):
    def setUp(self):
        self.p = e.blank()
        self.ops(
            {"op": "port", "name": "a", "direction": "input"},
            {"op": "port", "name": "y", "direction": "output"},
            {"op": "cell", "name": "u0", "type": "DCV_BUF", "x": 140, "y": 90},
            {"op": "connect", "cell": "u0", "pin": "A", "net": "a"},
            {"op": "connect", "cell": "u0", "pin": "Y", "net": "y"},
        )

    def ops(self, *ops, mod="top"):
        e.apply(self.p, mod, list(ops))

    def test_visual_state_never_writes_hdl_and_roundtrips(self):
        original = copy.deepcopy(self.p["design"])
        a, b, _ = e.view(self.p, "top")["edges"][0]
        self.ops({"op": "resize_cell", "cell": "u0", "width": 250, "height": 85, "locked": True},
                 {"op": "route_wire", "edge": [a, b], "bend": [155, 63]},
                 {"op": "annotation", "id": "comment", "value":
                  {"kind": "text", "x": 60, "y": 130, "width": 120, "height": 36,
                   "stroke": 3, "style": "dash", "text": "not a Verilog statement <&>"}})
        self.assertEqual(original, self.p["design"])
        raw = json.loads(json.dumps(self.p))
        restored = e.import_json(raw["design"], raw["top"], False)
        e.load_visuals(restored, raw)
        for field in ("wire_routes", "cell_geometry", "figures"):
            self.assertEqual(self.p[field], restored[field])
        self.ops({"op": "route_wire", "edge": [a, b], "bend": None})
        self.assertFalse(self.p["wire_routes"]["top"])

    def test_rename_preserves_metadata_and_connections(self):
        old = copy.deepcopy(self.p["design"]["modules"]["top"]["cells"]["u0"])
        a, b, _ = e.view(self.p, "top")["edges"][0]
        self.ops({"op": "resize_cell", "cell": "u0", "width": 90, "height": 110},
                 {"op": "route_wire", "edge": [a, b], "bend": [-20, 63]},
                 {"op": "rename_cell", "cell": "u0", "name": "uRenamed"})
        self.assertEqual(self.p["positions"]["top"]["uRenamed"], [140, 90])
        self.assertEqual(self.p["cell_geometry"]["top"]["uRenamed"]["width"], 90)
        self.assertEqual(self.p["design"]["modules"]["top"]["cells"], {"uRenamed": old})
        self.assertIn("uRenamed", next(iter(self.p["wire_routes"]["top"])))
        self.ops({"op": "remove_cell", "cell": "uRenamed"})
        self.assertFalse(self.p["wire_routes"]["top"])
        self.assertFalse(self.p["cell_geometry"]["top"])

    def test_custom_symbol_and_delete_guard(self):
        self.ops({"op": "standard_cell", "name": "MY_MUX", "ports":
                  [{"name": n, "direction": d} for n,d in
                    (("D0","input"),("D1","input"),("SEL","input"),("Q","output"))]},
                 {"op": "module", "name": "helper"})
        val={"kind":"custom","placement":"exact","paths":[[[25,20],[75,35],[75,65],[25,80],[25,20]]],
             "anchors":{"SEL":{"side":"bottom","offset":50,"x":50,"y":72.5}}}
        self.ops({"op":"symbol","type":"MY_MUX","value":val})
        self.assertEqual(self.p["symbols"]["MY_MUX"]["anchors"]["SEL"],val["anchors"]["SEL"])
        invalid=copy.deepcopy(val);invalid["anchors"]["SEL"]["y"]=102
        with self.assertRaises(ValueError):
            self.ops({"op":"symbol","type":"MY_MUX","value":invalid})
        self.ops({"op":"cell","name":"u_hidden","type":"MY_MUX"},mod="helper")
        with self.assertRaisesRegex(ValueError,"helper.u_hidden"):
            self.ops({"op":"remove_standard_cell","type":"MY_MUX"})
        with self.assertRaises(ValueError):
            self.ops({"op":"remove_standard_cell","type":"DCV_MUX"})
        self.ops({"op":"remove_cell","cell":"u_hidden"},mod="helper")
        self.ops({"op":"remove_standard_cell","type":"MY_MUX"})
        self.assertNotIn("MY_MUX",e.view(self.p,"top")["standard_cell_types"])
        self.assertNotIn("MY_MUX",self.p["symbols"])

    def test_invalid_visual_metadata_is_rejected(self):
        with self.assertRaises(ValueError):
            self.ops({"op":"resize_cell","cell":"u0","width":0,"height":150})
        with self.assertRaises(ValueError):
            self.ops({"op":"route_wire","edge":[["p","not_here","not_here"],["c","u0","A"]],"bend":[0,1]})
        with self.assertRaises(ValueError):
            self.ops({"op":"annotation","id":"bad","value":{"kind":"rect","x":0,"y":1,"width":50,"height":70,"stroke":100}})


if __name__ == "__main__":
    unittest.main()
