"""Regression for bounded, explicit large editor scope requests."""
import json
import sys
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import engine

class ScopeCapTest(unittest.TestCase):
    def test_explicit_large_scope_and_hard_ceiling(self):
        p=json.loads((ROOT/"examples/counter3/counter3-gates.canvas.json").read_text(encoding="utf-8"))
        m=p["top"]
        cells=p["design"]["modules"][m]["cells"]
        item=next(iter(cells.values()))
        cells.clear()
        cells.update({f"fixture_{i}":{**item,"connections":{}} for i in range(600)})
        self.assertEqual(len(engine.view(p,m)["cells"]),600)
        cells["fixture_600"]={**item,"connections":{}}
        with self.assertRaises(engine.EditorScopeLimit) as blocked:
            engine.view(p,m)
        self.assertEqual((blocked.exception.total,blocked.exception.limit,blocked.exception.can_expand),(601,600,True))
        self.assertEqual(len(engine.view(p,m,full=True)["cells"]),601)
        self.assertEqual(len(engine.view(p,m,"fixture_600")["cells"]),1)
        cells.update({f"fixture_{i}":{**item,"connections":{}} for i in range(601,1501)})
        with self.assertRaises(engine.EditorScopeLimit) as hard:
            engine.view(p,m,full=True)
        self.assertEqual((hard.exception.total,hard.exception.limit,hard.exception.can_expand),(1501,1500,False))

if __name__=="__main__":unittest.main()
