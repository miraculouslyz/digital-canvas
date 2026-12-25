"""Synthetic, no customer RTL. Run with official yowasp-yosys available."""
import json, os, re, sys, tempfile, threading, unittest
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request,urlopen
from urllib.error import HTTPError
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e, server

PKG="""package types_p;
  typedef logic [3:0] nibble;
endpackage
"""
CHILD="""module leaf #(parameter type T = logic[3:0]) (input T a, input T b, output T y);
  assign y = a ^ b;
endmodule
"""
TOP="""module board(input [7:0] word, output [3:0] q);
  import types_p::*;
  leaf #(.T(nibble)) u_leaf (.a(word[7:4]), .b(word[3:0]), .y(q));
endmodule
"""
NAMES=["coalescer_types.sv","lane.sv","board.sv"]

class Cases(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.s=server.app(Path(self.tmp.name)/"synthetic.canvas.json",0)
        self.url=f"http://127.0.0.1:{self.s.server_port}"
        self.t=threading.Thread(target=self.s.serve_forever,kwargs={"poll_interval":0.02})
        self.t.start()
        self.addCleanup(self.t.join,2);self.addCleanup(self.s.server_close);self.addCleanup(self.s.shutdown)
    def req(self,route,obj=None):
        u=self.url+"/api/"+route
        try:
            with urlopen(Request(u,None if obj is None else json.dumps(obj).encode(),
                                    headers={"Origin":self.url,"Content-Type":"application/json"}),timeout=95) as r:
                return r.status,json.load(r)
        except HTTPError as e:
            return e.code,json.load(e)
    def body(self,**kw):
        return dict({"revision":0,"sources":[PKG,CHILD,TOP],"source_names":NAMES,"top":"board","frontend":"slang"},**kw)
    def test_advanced_semantics_hierarchy_source_roundtrip(self):
        # Same project, same API and toolchain; only change the reader.
        status, classic=self.req("import-merge", self.body(frontend="classic"))
        self.assertEqual(status,400,classic)
        status, result=self.req("import-merge",self.body()); self.assertEqual(status,200,result)
        self.assertEqual(result["top"],"board")
        _,p=self.req("project"); m=p["design"]["modules"]; self.assertIn("u_leaf",m["board"]["cells"])
        typ=m["board"]["cells"]["u_leaf"]["type"]
        self.assertIn(typ,m); self.assertEqual(len(m[typ]["ports"]["a"]["bits"]),4)
        self.assertIn("$xor",[v["type"] for v in m[typ]["cells"].values()])
        st,down=self.req("hierarchy?instance=u_leaf")
        self.assertEqual((st,down["module"]),(200,typ))
        st,sv=self.req("source?module="+quote(typ,safe=""));self.assertEqual(st,200);self.assertEqual(sv["source"]["file"],"lane.sv");self.assertTrue(sv["source"]["text"].startswith("module leaf"))
        st,saved=self.req("project-export?include_source=1");self.assertEqual(st,200)
        st,restored=self.req("project",dict(revision=1,project=saved));self.assertEqual(st,200,restored)
        self.assertEqual(self.req("project")[1]["design"],p["design"])
        st,vout=self.req("verilog?mode=gates")
        self.assertEqual(st,200,vout)
        # All 256 combinations of 2 four-bit operands, using the Yosys elaborated
        # graph directly; also check the separately exported gate netlist below.
        root=Path(self.tmp.name);root.joinpath("graph.json").write_text(json.dumps(p["design"]))
        ev='; '.join(f'eval -set word {i} -show q' for i in range(256))
        log=e.yosys('read_json graph.json; hierarchy -top board; flatten; opt; '+ev,root)
        q=[int(x,2) for x in re.findall(r"Eval result: \\q = 4'([01]{4})",log)]
        self.assertEqual(q,[(i>>4)^(i&15) for i in range(256)])
        gates=vout["verilog"];self.assertIn("board",gates)
        root.joinpath("gates.v").write_text(gates)
        gate_log=e.yosys("read_verilog -sv gates.v; hierarchy -top board; proc; flatten; opt; "+ev,root)
        gate_q=[int(x,2) for x in re.findall(r"Eval result: \\q = 4'([01]{4})",gate_log)]
        self.assertEqual(gate_q,q)
    def test_original_location_unknown_child(self):
        bad="module bad(input a,output b);\n missing_component u(.a(a),.b(b));\nendmodule"
        st,r=self.req("import",self.body(sources=[bad],source_names=["missing-case.sv"],top="bad"))
        self.assertEqual(st,400,r);self.assertIn("missing-case.sv",str(r["locations"]));self.assertEqual(r["locations"][0]["line"],2)
        self.assertEqual(self.req("meta")[1]["revision"],0)
    def test_validator_rejections_and_default(self):
        for extra in ({"libs":["library(dummy){}"]},{"frontend":"unknown"},
                    {"sources":['`include "not_selected.vh"\nmodule board();endmodule']},
                    {"sources":['module board(); initial $readmemh("data", mem); endmodule']}):
            st,r=self.req("import-merge",self.body(**extra));self.assertEqual(st,400,r)
            self.assertEqual(self.req("meta")[1]["revision"],0)
        st,r=self.req("import-merge",{"revision":0,"sources":["module ordinary(input a,output b);assign b=~a; endmodule"],"top":"ordinary"})
        self.assertEqual(st,200,r); before=self.req("project")[1]
        st,r=self.req("import-merge",self.body(revision=1));self.assertEqual(st,400,r); self.assertIn("空白",r["error"])
        self.assertEqual(self.req("project")[1],before)
        self.assertEqual(self.req("undo",{"revision":1})[0],200)
    def test_auto_unique_and_candidates(self):
        st,r=self.req("import-merge",self.body(top=""))
        self.assertEqual(st,200,r);self.assertEqual(r["top"],"board")
        self.assertEqual(self.req("undo",{"revision":1})[0],200)
        before=self.req("project")[1]
        many=self.body(top="",revision=2,sources=[PKG,CHILD,TOP,"module spare(input x,output y);assign y=x;endmodule"])
        st,r=self.req("import-merge",many)
        self.assertEqual(st,422,r);self.assertEqual(r["candidates"],["board","spare"])
        self.assertEqual(self.req("project")[1],before)
        st,r=self.req("import-merge",{**many,"top":"spare"})
        self.assertEqual(st,200,r);self.assertEqual(r["top"],"spare")
        self.assertEqual(set(self.req("project")[1]["design"]["modules"]),{"spare"})

    def test_ui_and_missing_runtime(self):
        with urlopen(self.url) as f:html=f.read().decode()
        self.assertIn('id="rtlFrontend"',html);self.assertIn('value="classic" selected',html)
        from unittest.mock import patch
        with patch.dict(os.environ,{"DIGITAL_CANVAS_SLANG_YOWASP":"__intentionally_missing__"}):
            st,r=self.req("import",self.body());self.assertEqual(st,400,r);self.assertIn("yowasp",r["error"])
        self.assertEqual(self.req("project")[1]["revision"],0)
if __name__=="__main__":unittest.main()
