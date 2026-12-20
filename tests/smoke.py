"""Run with Yosys, Graphviz and Icarus Verilog on PATH."""
import os, pathlib, sys, tempfile, subprocess, unittest, copy
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
import engine as e

def check_tb(text,tb,models="",marker="PASS"):
    with tempfile.TemporaryDirectory() as d:
        d=pathlib.Path(d)
        for p,s in [("d.v",text),("t.v",tb),("m.v",models)]:(d/p).write_text(s)
        subprocess.run(["iverilog","-g2012","-s","tb","-o","sim","d.v","t.v","m.v"],cwd=d,check=True)
        out=subprocess.check_output(["vvp","sim"],cwd=d,text=True)
        assert marker in out,out
        return out
class Smoke(unittest.TestCase):
    def test_liberty_hierarchy_roundtrip(self):
        base=e.import_hdl([(ROOT/"examples/demo.v").read_text()],[(ROOT/"examples/demo.lib").read_text()])
        top=e.view(base,base["top"]); self.assertEqual(top["module"],"logic_select_demo")
        self.assertEqual(len(top["edges"]),6); self.assertFalse(top["unknown"])
        branch=e.view(base,"select_pair")
        self.assertEqual([(c["name"],c["type"]) for c in branch["cells"]],[("u_mux_gate","mux_gate")])
        self.assertEqual(top["child_module_types"],["select_pair","state_sample"])
        ch=e.view(base,"mux_gate")
        self.assertEqual(ch["cells"][0]["type"],"MUX2_X1")
        self.assertEqual({x["name"]:x["direction"] for x in ch["cells"][0]["pins"]}["Y"],"output")
        self.assertLess(base["positions"][base["top"]]["u_source"][0],base["positions"][base["top"]]["u_sample"][0])
        out=e.create_export(base);self.assertEqual(out["external_cells"],["DFF_X1","MUX2_X1"]); self.assertFalse(out["unresolved"])
        check_tb(out["verilog"],(ROOT/"examples/demo_tb.v").read_text(),(ROOT/"examples/demo_cells.v").read_text(),"DEMO_TB PASS")
    def test_draw_export_and_simulate_and(self):
        p=e.blank();ops=[{"op":"port","name":n,"direction":d} for n,d in [("a","input"),("b","input"),("y","output")]]
        ops+=[{"op":"cell","name":"u1","type":"DCV_AND","x":200,"y":70}]
        ops+=[{"op":"connect","cell":"u1","pin":k,"net":n} for k,n in [("A","a"),("B","b"),("Y","y")]]
        e.apply(p,"top",ops)
        self.assertEqual(len(e.view(p,"top")["edges"]),3)
        out=e.create_export(p);self.assertFalse(out["unresolved"])
        check_tb(out["verilog"],'''module tb; reg a,b; wire y; top dut(a,b,y); integer i;
        initial begin for(i=0;i<4;i=i+1) begin {a,b}=i[1:0]; #1;
        if(y!==(a&b)) $fatal(1,"truth table"); end $display("DRAW PASS"); $finish; end endmodule''')
    def test_bus_order_and_width_guard(self):
        p=e.import_hdl(["module q(input [0:3] a, output [7:4] y); assign y={a[0:1],a[2:3]}; endmodule"])
        m=e.module(p,"q")
        self.assertEqual(e.expression(m,"a[0:1]"),m["ports"]["a"]["bits"][2:4])
        self.assertEqual(e.expression(m,"y[5]"),m["ports"]["y"]["bits"][1:2])
        with self.assertRaises(ValueError):e.expression(m,"a[4]")
        e.apply(p,"q",[{"op":"cell","type":"DCV_BUF","name":"u"}])
        with self.assertRaisesRegex(ValueError,"Width mismatch"):e.apply(p,"q",[{"op":"connect","cell":"u","pin":"A","net":"a"}])
        check_tb(e.create_export(p)["verilog"],'''module tb; reg [0:3] a=4'b1011; wire [7:4] y; q dut(a,y); initial begin #1; if(y!==4'b1011) $fatal(1,"bus"); $display("BUS PASS"); end endmodule''')
    def test_rtl_proc_export(self):
        p=e.import_hdl(["module ff(input clk,d,output reg q); always @(posedge clk) q<=d; endmodule"])
        self.assertTrue(e.view(p,"ff")["cells"])
        check_tb(e.create_export(p)["verilog"],'''module tb; reg clk=0,d=1; wire q; ff dut(clk,d,q); initial begin #2 clk=1; #1 if(q!==1) $fatal(1,"ff"); $display("FF PASS"); end endmodule''')
    def test_large_neighborhood(self):
        p=e.blank(); m=e.module(p,"top")
        m["netnames"]["sync"]={"bits":[2],"hide_name":0,"attributes":{}}
        for i in range(620):
            m["cells"][f"u{i}"]={"type":"DCV_BUF","connections":{"A":[2]}}
        with self.assertRaisesRegex(ValueError,"600"):e.view(p,"top")
        focus=e.view(p,"top","u619")
        self.assertEqual((len(focus["cells"]),focus["total_cells"],focus["omitted_neighbors"]),(100,620,520))
        self.assertEqual(focus["cells"][0]["name"],"u619")
    def test_include_refused(self):
        with self.assertRaisesRegex(ValueError,"self-contained"):e.import_hdl([chr(96)+'include "missing.v"'])
    def test_unknown_pins_and_wires(self):
        p=e.import_hdl(["module top(input a, output y); mystery u(.A(a), .Y(y)); endmodule"])
        self.assertTrue(e.view(p,p["top"])["unknown"])
        self.assertEqual(e.create_export(p)["unresolved"],["mystery"])
if __name__=="__main__":unittest.main(verbosity=2)
