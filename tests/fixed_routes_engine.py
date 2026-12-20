"""Round-trip the display layout without inferring any electrical connections."""
from copy import deepcopy
import json
import unittest

from wire_endpoint_engine import e, project, pa, pb, u0, u1, u2, u3


class FixedRoutes(unittest.TestCase):
    def setUp(self):
        self.p = project()
        self.mod = self.p["design"]["modules"]["top"]
        self.a = e.route_key([pa, u0])
        self.b = e.route_key([pa, u1])
        self.layout = {self.a: {"path": [[10, 50], [300, 50]]},
                       self.b: {"trunk": [pa, u0], "path": [[120.25, 50], [120.25, 160], [300, 160]]}}

    def save(self):
        e.apply(self.p, "top", [dict(op="route_wire", edge=[pb, u2],
                                     bend=dict(first="h", tracks=[180]), wire_layout=self.layout)])

    def test_download_and_reload(self):
        design = deepcopy(self.p["design"])
        self.save()
        restored = project()
        e.load_visuals(restored, json.loads(json.dumps(e.project_download(self.p))))
        self.assertEqual(e.view(restored, "top")["wire_layout"], self.layout)
        self.assertEqual(restored["wire_tracks"], self.p["wire_tracks"])
        self.assertEqual(restored["design"], design)
        self.assertEqual(self.p["design"], design)

    def test_invalidate_when_moving_cell(self):
        self.save()
        e.apply(self.p,"top",[dict(op="move",cell="u0",x=11,y=17)])
        self.assertEqual(e.view(self.p,"top")["wire_layout"], {})
        self.assertEqual(list(self.p["wire_tracks"]["top"]),[e.route_key([pb,u2])])

    def test_reject_bad_layout(self):
        for record in [
            {self.a: {**self.layout[self.a], "taps": [2]}},
            {self.a: {"path": [[0,1],[4,5]]}},
            {self.a: {"path": [[0,1],[float("inf"),1]]}},
            {self.a: {"path": [[0,1]]*257}},
            {e.route_key([pa,u3]): self.layout[self.a]},
            {self.a: {**self.layout[self.a], "trunk": [pb,u2]}},
            {**self.layout, self.a: {**self.layout[self.a], "trunk": [pa,u1]}},
        ]:
            with self.subTest(record=record), self.assertRaises(ValueError):
                e.checked_wire_layout(self.p,self.mod,record)

    def test_free_track_roundtrip_and_bounds(self):
        for n in (1,7,9,32,256):
            tracks=([-99999,999999]+list(range(n)))[:n]
            spec=dict(first="h",tracks=tracks,free=True,taps=[])
            e.apply(self.p,"top",[dict(op="route_wire",edge=[pa,u0],bend=spec)])
            dst=project()
            e.load_visuals(dst,json.loads(json.dumps(e.project_download(self.p))))
            self.assertEqual(dst["wire_tracks"]["top"][self.a],spec)
            self.assertEqual(dst["design"],self.p["design"])
        for bad in [[],[-100000],[1000000],[float("nan")],[1]*257]:
            with self.assertRaises(ValueError):
                e.route_bend(dict(first="v",tracks=bad,free=True))
        self.assertEqual(e.route_bend(dict(first="v",tracks=[20])),dict(first="v",tracks=[20]))
        with self.assertRaises(ValueError):
            e.route_bend(dict(first="v",tracks=[5],taps=[-1],free=True))


if __name__ == "__main__":
    unittest.main()
