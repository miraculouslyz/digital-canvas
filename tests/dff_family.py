"""Check the generic teaching DFF pin metadata and Icarus functional models."""
from pathlib import Path
import os
import subprocess
import sys
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import engine as e

TYPES={
    "DCV_DFF":"D CLK",
    "DCV_DFFR":"D CLK RST_N",
    "DCV_DFFN":"D CLK",
    "DCV_DFFE":"D CLK EN",
    "DCV_DFFSYNC":"D CLK RST_N",
    "DCV_DFFSET":"D CLK SET_N",
    "DCV_DFFRH":"D CLK RST",
    "DCV_DFFRS":"D CLK RST_N SET_N",
    "DCV_DFFSCAN":"D CLK SI SE",
}

class DFFFamily(unittest.TestCase):
    def test_catalog_and_source(self):
        p=e.blank()
        view=e.view(p,"top")
        self.assertTrue(TYPES.keys()<=set(view["generic_cell_types"]))
        for i,(name,inputs) in enumerate(TYPES.items()):
            e.apply(p,"top",[{"op":"cell","type":name,"name":f"u{i}"}])
            pins=e.view(p,"top")["cells"][-1]["pins"]
            self.assertEqual([(v["name"],v["direction"],v["width"]) for v in pins],
                             [(pin,"input",1) for pin in inputs.split()]+[("Q","output",1)])
            self.assertEqual(e.get_source(p,name)["source"]["text"],e.export_models({name}))

    def test_simulation(self):
        with tempfile.TemporaryDirectory() as d:
            dst=Path(d)
            (dst/"cells.v").write_text(e.export_models(TYPES),encoding="ascii")
            subprocess.run([os.environ.get("IVERILOG","iverilog"),"-g2012","-s","tb","-o","sim.vvp",
                            "cells.v",str(ROOT/"tests/dff_family_tb.v")],cwd=dst,check=True)
            result=subprocess.run([os.environ.get("VVP","vvp"),"sim.vvp"],cwd=dst,text=True,capture_output=True)
            self.assertEqual(result.returncode,0,result.stdout+result.stderr)
            self.assertIn("DFF family PASS",result.stdout)

if __name__=="__main__":
    unittest.main()
