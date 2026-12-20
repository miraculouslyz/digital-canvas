"""v0.3.0 regression using only small, synthetic local designs."""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import engine as e

def main():
    p = e.import_hdl([(ROOT / "examples/demo.v").read_text()],
                     [(ROOT / "examples/demo.lib").read_text()],
                     "logic_select_demo", ["demo.v"])
    assert len(p["source_views"]) == 4
    for t in ("logic_select_demo", "select_pair", "state_sample", "mux_gate"):
        assert e.get_source(p, t)["source"]["text"].startswith("module " + t + "(")
    assert e.view(p, p["top"])["child_module_types"] == ["select_pair", "state_sample"]
    assert e.view(p, "select_pair")["child_module_types"] == ["mux_gate"]
    assert not e.view(p, "mux_gate")["child_module_types"]
    current = e.blank()
    e.import_model_library(current,
        [{"file":"sample.v", "text":"module example_buffer(input [3:0] A,output [3:0] Y); assign Y=A; endmodule"}],
        "Example process")
    e.rename_cell_group(current, "Example process", "Sample library")
    assert current["cell_groups"]["example_buffer"] == "Sample library"
    assert len(current["design"]["modules"]["example_buffer"]["ports"]["A"]["bits"]) == 4
    assert e.get_source(current, "example_buffer")["source"]["origin"] == "model"
    for n in (4, 8, 16):
        gate = "DCV_MUX" + str(n)
        assert e.width(current, {}, {"type":gate,"connections":{}}, "S") == n.bit_length()-1
        assert "assign Y = data[S]" in e.get_source(current, gate)["source"]["text"]
    assert len(e.GATES) >= 26
    print("PASS: three-level source views, independent model library and groups, MUX interfaces")

if __name__ == "__main__":
    main()
