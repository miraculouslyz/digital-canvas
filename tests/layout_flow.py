"""Regression for readable I/O placement and optional manual-route reset."""
import json
import sys
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import engine as e


class LayoutFlow(unittest.TestCase):
    def test_teaching_demo_uses_actual_pin_rows_and_compact_output(self):
        sources=[(ROOT/"examples/demo.v").read_text(encoding="utf-8")]
        libs=[(ROOT/"examples/demo.lib").read_text(encoding="utf-8")]
        p=e.import_hdl(sources,libs,"logic_select_demo")
        top=p["top"]
        m=e.module(p,top)
        # A loose wide idle block must not force the output bank further away.
        e.apply(p,top,[{"op":"cell","type":"DCV_DFFRH","name":"u_unused"},
                       {"op":"resize_cell","cell":"u_unused","width":600,"height":146,"locked":False}])
        e.auto(p,top)
        pos=p["port_positions"][top]
        inputs=[pos[x] for x in ("data_a","data_b","select_i","sample_clk")]
        assert len({x for x,y in inputs})==1
        assert [y for x,y in inputs]==sorted({y for x,y in inputs})
        assert all(v[1]-u[1]>=18 for u,v in zip(inputs,inputs[1:]))
        right=p["positions"][top]["u_sample"][0]+e.layout_cell_size(p,top,"u_sample",m["cells"]["u_sample"])[0]
        self.assertEqual(pos["result"][0],round(right+76))
        src=m["cells"]["u_sample"]
        self.assertAlmostEqual(pos["result"][1],p["positions"][top]["u_sample"][1]+e.layout_pin_y(p,src,"q",e.layout_cell_size(p,top,"u_sample",src)[1]),delta=1)

    def test_layout_preserves_manual_routes_unless_explicitly_reset(self):
        p=e.blank()
        ops=[{"op":"port","name":"a","direction":"input"},
             {"op":"port","name":"y","direction":"output"},
             {"op":"cell","name":"u_buffer","type":"DCV_BUF"},
             {"op":"connect","cell":"u_buffer","pin":"A","net":"a"},
             {"op":"connect","cell":"u_buffer","pin":"Y","net":"y"}]
        e.apply(p,"top",ops)
        endpoints=[[list(a),list(b)] for a,b,_ in e.view(p,"top")["edges"]]
        e.apply(p,"top",[{"op":"route_wire","edge":endpoints[0],"bend":[220,120]},
                         {"op":"route_wire","edge":endpoints[1],"bend":{"first":"h","tracks":[300]}}])
        model=json.dumps(p["design"])
        e.apply(p,"top",[{"op":"layout","reset_routes":False}])
        assert p["wire_routes"]["top"] and p["wire_tracks"]["top"]
        e.apply(p,"top",[{"op":"layout","reset_routes":True}])
        assert "top" not in p["wire_routes"] and "top" not in p["wire_tracks"]
        self.assertEqual(json.dumps(p["design"]),model)


if __name__=="__main__":
    unittest.main()
