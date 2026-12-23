"""Both export menu paths use the same safe port/bus formatting."""
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.request import urlopen
import copy, json, re, sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import engine
import server
from rtl_bus_format import format_generated_verilog


def fixture():
    project=engine.blank()
    scope=project["design"]["modules"]["top"]
    rows={
        "phase":("input",list(range(2,10)),0,0),
        "tap":("output",list(range(3,8)),0,0),
        "ascending":("input",list(range(30,38)),2,1),
        "asc_tap":("output",list(range(31,36)),0,1),
        **{f"tap{i}":("output",[i+3],0,0) for i in range(5)},
    }
    for name,(direction,bits,offset,upto) in rows.items():
        rec=dict(bits=bits,offset=offset,upto=upto)
        scope["ports"][name]=dict(direction=direction,**rec)
        scope["netnames"][name]=dict(hide_name=0,attributes={},**rec)
    return project


def main():
    short="""module guard( d, q );
  input [3:0] d;
  wire [3:0] d;
  output [3:0] q;
  wire signed [3:0] q;
  assign q[3] = d[3];
  assign q[1] = d[1];
endmodule
"""
    tested=format_generated_verilog(short)
    assert "input wire [3:0] d;" in tested
    assert "output [3:0] q;\n  wire signed [3:0] q;" in tested
    assert "assign q[3] = d[3];" in tested and "assign q[1] = d[1];" in tested
    project=fixture()
    with TemporaryDirectory() as folder:
        d=Path(folder)
        file=d/"demo.canvas.json"
        file.write_text(json.dumps(project),encoding="utf-8")
        before=file.read_bytes()
        def verify(v):
            assert "input wire [7:0] phase;" in v, v
            assert "assign tap = phase[5:1];" in v, v
            assert not re.search(r"assign tap\[",v),v
            for i in range(5):
                assert f"output wire tap{i};" in v and f"assign tap{i} = phase[{i+1}];" in v,v
            (d/"check.v").write_text(v,encoding="utf-8")
            engine.yosys("read_verilog -sv -noautowire check.v; hierarchy -check -top top; write_json check.json",d)
            ports=json.loads((d/"check.json").read_text())["modules"]["top"]["ports"]
            assert ports["tap"]["bits"]==ports["phase"]["bits"][1:6],ports
            assert ports["asc_tap"]["bits"]==ports["ascending"]["bits"][1:6],ports
            assert ports["ascending"]["upto"]==1 and ports["ascending"]["offset"]==2,ports
            assert set(ports)==set(project["design"]["modules"]["top"]["ports"]),ports
        expected=copy.deepcopy(project["design"])
        with server.app(file,0) as httpd:
            thread=Thread(target=httpd.serve_forever,daemon=True);thread.start()
            try:
                base=f"http://127.0.0.1:{httpd.server_port}"
                for query in ("mode=gates&parts=top","mode=gates","mode=rtl&parts=top","mode=rtl"):
                    with urlopen(base+"/api/verilog?"+query,timeout=25) as response:
                        verify(json.load(response)["verilog"])
                    print("PASS",query)
                with urlopen(base+"/api/project",timeout=5) as response:
                    assert json.load(response)["design"]==expected
            finally:httpd.shutdown();thread.join(5)
        assert file.read_bytes()==before
    print("PASS electrical round trip, ascending and descending ranges, aliases, partial assignments, unchanged original")


if __name__=="__main__":
    main()
