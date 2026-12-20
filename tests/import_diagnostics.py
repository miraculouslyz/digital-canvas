"""Real Yosys when installed, plus parser format/metadata regression tests."""
import pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
import engine as e

class Diagnostics(unittest.TestCase):
    def test_exact_format_and_duplicates(self):
        files=e.diagnostic_files("hdl","design","sv",["same name.sv","same name.sv"],2)
        out=e.tool_diagnostic("design1.sv:7.2-7.9: ERROR: invalid token\nread_verilog design0.sv",files)
        self.assertEqual(out.locations,[{"kind":"hdl","index":1,"file":"same name.sv（第 2 项）","line":7,"column":2}])
        self.assertNotIn("design0.sv",out.details)
        self.assertNotIn("design1.sv",str(out))
    def test_no_false_attribution(self):
        files=e.diagnostic_files("hdl","design","sv",["example.sv"],1)
        out=e.tool_diagnostic("ERROR: Top not found\nDCV:read:design0.sv\nDCV:done",files)
        self.assertEqual(out.locations,[])
    def test_self_contained_source(self):
        with self.assertRaises(e.ImportDiagnostic) as cm:
            e.import_hdl(["// comment\n  `include \"missing.svh\""],source_names=["nested design.sv"])
        self.assertEqual(cm.exception.locations[0]["column"],3)
        self.assertEqual(cm.exception.locations[0]["line"],2)
    def test_actual_parse_and_model(self):
        bad="module bad(input a);\nassign = a;\nendmodule"
        with self.assertRaises(e.ImportDiagnostic) as cm:
            e.import_hdl(["module good();endmodule",bad],source_names=["a/named file.sv","b/named file.sv"])
        self.assertIn("b/named file.sv:2",str(cm.exception))
        self.assertEqual(cm.exception.locations[0]["index"],1)
        self.assertNotIn("design1.sv",cm.exception.details)
        with self.assertRaises(e.ImportDiagnostic) as cm:
            e.import_model_library(e.blank(),[{"file":"my models.v","text":"module broken(input a;"}])
        self.assertIn("my models.v",str(cm.exception))
    def test_actual_liberty(self):
        with self.assertRaises(e.ImportDiagnostic) as cm:
            e.import_hdl(["module top;endmodule"], [pathlib.Path(__file__).resolve().parents[1].joinpath("examples/demo.lib").read_text(),"library(test) { %illegal"], lib_info=[{"file":"base.lib"},{"file":"slow corner.lib"}])
        self.assertEqual(cm.exception.locations[0]["file"],"slow corner.lib")
        self.assertNotIn("lib1.lib",cm.exception.details)
    def test_liberty_without_file(self):
        files=e.diagnostic_files("lib","lib","lib",["base.lib","slow corner.lib"],2)
        out=e.tool_diagnostic("ERROR: Syntax error in liberty file on line 8\nDCV:read:lib0.lib\nDCV:done\nDCV:read:lib1.lib",files)
        self.assertEqual(out.locations[0]["index"],1)
        self.assertEqual(out.locations[0]["line"],8)

if __name__=="__main__":unittest.main()
