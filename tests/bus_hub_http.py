"""Real route -> hub -> output stub -> full or sparse TAG, through the versioned HTTP API."""
import copy
import json
from pathlib import Path
import os
import shutil
import sys
import tempfile
import threading
import unittest
from urllib.request import Request,urlopen
from urllib.error import HTTPError
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e
import net_markers as markers
import server
import structural_export

EDGE=lambda name: [["p",name,name],["p","pass_"+name,"pass_"+name]]

class BusHubTest(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)/"main.canvas.json"
        self.initial=e.blank()
        e.apply(self.initial,"top",[
            dict(op="port",name=k,direction=d,width=w)
            for k,d,w in [("flag","input",1),("data","input",3),("last","input",1),("tap","output",2),
                          ("visible_bus","output",5)]
        ])
        m=e.module(self.initial,"top")
        # A real route to a receiver for each source, including a non-zero ascending HDL range.
        m["ports"]["data"].update(offset=2,upto=1)
        m["netnames"]["data"].update(offset=2,upto=1)
        for name in ("flag","data","last"):
            sig=m["ports"][name]
            m["ports"]["pass_"+name]={**sig,"direction":"output"}
            m["netnames"]["pass_"+name]={**m["netnames"][name]}
        e.apply(self.initial,"top",[dict(op="route_wire",edge=EDGE("flag"),bend=[211,83])])
        self.path.write_text(json.dumps(self.initial),encoding="utf8")
        self.server=server.app(self.path,0)
        self.url=f"http://127.0.0.1:{self.server.server_port}"
        t=threading.Thread(target=self.server.serve_forever,kwargs={"poll_interval":.03})
        t.start()
        self.addCleanup(t.join,2)
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
    def req(self,path,payload=None):
        try:
            with urlopen(Request(self.url+"/api/"+path,
                        data=json.dumps(payload).encode() if payload is not None else None,
                        headers={"Content-Type":"application/json","Origin":self.url}),timeout=90) as r:
                return r.status,json.load(r)
        except HTTPError as r:return r.code,json.load(r)
    def ops(self,rev,*operations):
        return self.req("ops",dict(module="top",revision=rev,ops=list(operations)))
    def hub(self,*edges):
        return dict(op="add_bus_hub",sources=[{"edge":edge} for edge in (edges or tuple(map(EDGE,("flag","data","last"))))],
                    center=[420,210])
    def test_hub_and_tag(self):
        status,result=self.ops(0,self.hub())
        self.assertEqual(status,200,result)
        p=self.req("project")[1]
        m=e.module(p,"top")
        self.assertTrue(e.view(p,"top")["cells"][0]["bus_hub"])
        hub=m["cells"]["u_bus_hub_1"]; d=e.module(p,hub["type"])
        self.assertEqual(d["ports"]["Y"]["bits"],[b for i in (3,2,1) for b in d["ports"][f"I{i}"]["bits"]])
        self.assertEqual(hub["connections"]["I2"],m["ports"]["data"]["bits"])
        self.assertTrue(set(hub["connections"]["Y"]).isdisjoint(sum((c for n,c in hub["connections"].items() if n!="Y"),[])))
        self.assertEqual(m["ports"],e.module(self.initial,"top")["ports"])
        self.assertEqual(p["wire_routes"],self.initial["wire_routes"])
        edges=e.view(p,"top")["edges"]
        self.assertIn((("p","flag","flag"),("c","u_bus_hub_1","I1"),1),edges)
        code,_=self.req("undo",{"revision":1}); self.assertEqual(code,200)
        m0=e.module(self.req("project")[1],"top")
        self.assertFalse(m0["cells"])
        self.assertEqual(self.req("redo",{"revision":2})[0],200)
        stub="stub_bus_hub_1"
        status,result=self.ops(3,
            dict(op="add_net_marker",kind="tag",stub=stub,label="bus_hub_1",xy=[695,210]),
            dict(op="add_net_marker",kind="tag",stub=stub,label="bus_hub_1",selection="4,0",xy=[695,265]),
            dict(op="bind_net_marker",marker="@marker_1",endpoint=["p","visible_bus","visible_bus"]),
            dict(op="bind_net_marker",marker="@marker_2",endpoint=["p","tap","tap"]),
            dict(op="add_net_marker",kind="tag",unbound=True,xy=[690,320]),
            dict(op="bind_net_tag_wire",marker="@marker_3",stub=stub,label="bus_hub_1",selection="3:1"))
        self.assertEqual(status,200,result)
        p=self.req("project")[1]
        m=e.module(p,"top")
        y=m["cells"]["u_bus_hub_1"]["connections"]["Y"]
        self.assertEqual(m["ports"]["tap"]["bits"],[y[0],y[4]])
        self.assertEqual(m["ports"]["visible_bus"]["bits"],y)
        marks=p["net_markers"]["top"]
        self.assertEqual(markers.bits(m,marks["@marker_3"]),y[1:4])
        saved=self.req("project-export")[1]
        q=e.import_json(copy.deepcopy(saved["design"]),saved["top"],place=False)
        e.load_visuals(q,saved)
        self.assertEqual(q["net_markers"],p["net_markers"])
        self.assertEqual(q["open_wires"],p["open_wires"])
        disk=json.loads(self.path.read_text(encoding="utf8"))
        self.assertEqual(disk["design"],p["design"])
        if os.environ.get("DIGITAL_CANVAS_YOSYS") or shutil.which("yosys"):
            with tempfile.TemporaryDirectory() as temp:
                for k,hdl in enumerate((e.create_export(p)["verilog"],structural_export.create(p)["verilog"])):
                    f=f"hub{k}.v"
                    Path(temp,f).write_text(hdl,encoding="utf8")
                    self.assertIn("bus_hub_1",hdl)
                    Path(temp,"check.v").write_text("""module proof(input flag,input [2:4] data,input last,output ok);
                      wire [4:0] bus; wire [1:0] tap;
                      top dut(.flag(flag),.data(data),.last(last),.tap(tap),.visible_bus(bus));
                      assign ok=(bus=={flag,data,last}) && (tap=={flag,last});
                    endmodule""")
                    e.yosys(f"read_verilog {f} check.v; hierarchy -check -top proof; flatten; opt; sat -verify -prove ok 1",temp)
    def test_independent_bits_from_same_bus_and_another_net_delete_undo(self):
        # data declaration is [2:4], so bit 2 is its MSB, bit 4 its LSB.
        a={"edge":EDGE("data"),"label":"data","selection":"2"}
        b={"edge":EDGE("data"),"label":"data","selection":"4"}
        status,result=self.ops(0,dict(op="add_bus_hub",sources=[a,{"edge":EDGE("flag")},b],center=[420,210]))
        self.assertEqual(status,200,result)
        p=self.req("project")[1];m=e.module(p,"top");cell=m["cells"]["u_bus_hub_1"]
        bits=m["ports"]["data"]["bits"]
        self.assertEqual(cell["connections"]["I1"],[bits[2]])
        self.assertEqual(cell["connections"]["I3"],[bits[0]])
        self.assertEqual(len(cell["connections"]["Y"]),3)
        self.assertEqual(m["ports"],e.module(self.initial,"top")["ports"])
        status,result=self.ops(1,dict(op="remove_cell",cell="u_bus_hub_1"))
        self.assertEqual(status,200,result)
        q=self.req("project")[1];self.assertNotIn("u_bus_hub_1",e.module(q,"top")["cells"])
        self.assertNotIn("stub_bus_hub_1",q.get("open_wires",{}).get("top",{}))
        self.assertEqual(self.req("undo",{"revision":2})[0],200)
        self.assertEqual(e.module(self.req("project")[1],"top")["cells"]["u_bus_hub_1"],cell)
        self.assertEqual(self.req("redo",{"revision":3})[0],200)
        self.assertNotIn("u_bus_hub_1",e.module(self.req("project")[1],"top")["cells"])
    def test_sparse_select_overlap_rejected(self):
        a={"edge":EDGE("data"),"label":"data","selection":"2,4"}
        b={"edge":EDGE("data"),"label":"data","selection":"3:4"}
        before=self.req("project")[1]
        self.assertEqual(self.ops(0,dict(op="add_bus_hub",sources=[a,b],center=[400,300]))[0],400)
        self.assertEqual(self.req("project")[1],before)
        b["selection"]="3"
        status,r=self.ops(0,dict(op="add_bus_hub",sources=[a,b],center=[400,300]))
        self.assertEqual(status,200,r)
        m=e.module(self.req("project")[1],"top");bits=m["ports"]["data"]["bits"]
        self.assertEqual(m["cells"]["u_bus_hub_1"]["connections"]["I1"],[bits[0],bits[2]])
    def test_tap_part_select_edge(self):
        # A two-bit branch from the three-bit bus; do not invent its absent bit.
        p=self.req("project")[1]
        m=e.module(p,"top");m["ports"]["tap"]["bits"]=m["ports"]["data"]["bits"][:2]
        m["netnames"]["tap"]["bits"]=m["ports"]["tap"]["bits"]
        status,r=self.req("project",dict(revision=0,project=p));self.assertEqual(status,200,r)
        edge=[["p","data","data"],["p","tap","tap"]]
        status,r=self.ops(1,dict(op="add_bus_hub",sources=[{"edge":edge,"selection":"1"},{"edge":EDGE("flag")}],center=[400,300]))
        self.assertEqual(status,200,r)
        m=e.module(self.req("project")[1],"top")
        self.assertEqual(m["cells"]["u_bus_hub_1"]["connections"]["I1"],[m["ports"]["data"]["bits"][1]])
    def test_compact_layout_preserves_graph_and_output_anchor(self):
        status,r=self.ops(0,self.hub());self.assertEqual(status,200,r)
        p=self.req("project")[1];m=e.module(p,"top");c=m["cells"]["u_bus_hub_1"]
        self.assertEqual(e.layout_cell_size(p,"top","u_bus_hub_1",c),(56,52))
        self.assertEqual([e.layout_pin_y(p,c,pin,52,"top","u_bus_hub_1") for pin in ("I1","I2","I3","Y")],[10,26,42,26])
        x,y=p["positions"]["top"]["u_bus_hub_1"]
        self.assertEqual(p["open_wires"]["top"]["stub_bus_hub_1"]["path"],[[x+56,y+26],[x+92,y+26]])
        self.assertEqual(c["connections"]["I2"],m["ports"]["data"]["bits"])
    def test_rejects_wrong_or_overlapping_nets_without_write(self):
        before=self.req("project")[1]
        for op in (self.hub(EDGE("data"),EDGE("data")),
                   self.hub(EDGE("data"),EDGE("absent")),
                   dict(op="add_bus_hub",center=[20,20],sources=[{"stub":"absent"},{"edge":EDGE("data")}])):
            self.assertEqual(self.ops(0,op)[0],400)
            self.assertEqual(self.req("project")[1],before)

if __name__=="__main__":unittest.main()
