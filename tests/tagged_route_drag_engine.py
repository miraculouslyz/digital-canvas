"""A TAG fanout must not prevent a display-only edit on another wire."""
from copy import deepcopy
import json
import unittest

from wire_endpoint_engine import e, project, pb, u0, u1, u2

TAG = ["p", "@marker_1", "@marker_1"]
TRUNK = [TAG, u0]
BRANCH = [TAG, u1]
OTHER = [pb, u2]
TRUNK_KEY = e.route_key(TRUNK)
BRANCH_KEY = e.route_key(BRANCH)
OTHER_KEY = e.route_key(OTHER)
LAYOUT = {
    TRUNK_KEY: {"path": [[10, 50], [300, 50]]},
    BRANCH_KEY: {"trunk": TRUNK, "path": [[120, 50], [120, 160], [300, 160]]},
}


def fixture():
    p = project()
    return e.apply(p, "top", [
        {"op": "add_net_marker", "kind": "tag", "label": "A", "width": 1, "xy": [10, 50]},
        {"op": "bind_net_marker", "marker": TAG[1], "endpoint": u0},
        {"op": "bind_net_marker", "marker": TAG[1], "endpoint": u1},
    ])


class TagGeometry(unittest.TestCase):
    def test_unrelated_drag_carries_cached_tag_tee_without_changing_netlist(self):
        p = fixture()
        design, markers = deepcopy((p["design"], p["net_markers"]))
        e.apply(p, "top", [dict(op="route_wire", edge=OTHER,
                                bend=dict(first="h", tracks=[200]), wire_layout=LAYOUT)])
        self.assertEqual(p["wire_tracks"]["top"][OTHER_KEY]["tracks"], [200])
        self.assertEqual(p["wire_layout"]["top"], LAYOUT)
        self.assertEqual((p["design"], p["net_markers"]), (design, markers))
        restored = fixture()
        e.load_visuals(restored, json.loads(json.dumps(e.project_download(p))))
        self.assertEqual(restored["wire_layout"], p["wire_layout"])
        self.assertEqual(restored["net_markers"], markers)

    def test_explicit_tag_branch_join_and_trunk_move(self):
        p = fixture()
        design, markers = deepcopy((p["design"], p["net_markers"]))
        e.apply(p, "top", [dict(op="route_wire", edge=BRANCH,
                                junction=dict(trunk=TRUNK, anchor=[120, 50]))])
        e.apply(p, "top", [dict(op="route_wire", edge=TRUNK,
                                bend=dict(first="h", tracks=[70]),
                                junction_moves={BRANCH_KEY: [120, 70]})])
        self.assertEqual(p["wire_junctions"]["top"][BRANCH_KEY]["anchor"], [120, 70])
        self.assertEqual((p["design"], p["net_markers"]), (design, markers))

    def test_reject_different_driver_and_mismatched_ordered_bits(self):
        p = fixture()
        m = p["design"]["modules"]["top"]
        with self.assertRaisesRegex(ValueError, "同一驱动"):
            e.apply(p, "top", [dict(op="route_wire", edge=BRANCH,
                                    junction=dict(trunk=OTHER, anchor=[120, 50]))])
        part = e.blank()
        pm = part["design"]["modules"]["top"]
        tag = {"kind": "tag", "label": "A", "width": 2, "xy": [10, 50], "ends": [],
               "selection": "3,1"}
        pm["netnames"]["A"] = {"bits": [11, 12, 13, 14]}
        part["net_markers"] = {"top": {TAG[1]: tag}}
        for name, bits in (("u0", [12, 14]), ("u1", [14, 12])):
            pm["cells"][name] = dict(connections={"A": bits})
        valid = {TRUNK_KEY: (TAG, u0, 2), BRANCH_KEY: (TAG, u1, 2)}
        with self.assertRaisesRegex(ValueError, "位序一致"):
            e.junction_value(valid, pm, BRANCH_KEY, dict(trunk=TRUNK, anchor=[120, 50]),
                             part["net_markers"]["top"])


if __name__ == "__main__":
    unittest.main()
