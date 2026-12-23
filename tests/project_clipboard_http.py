"""The primary, project-window (iframe), and standalone-window APIs share one safe clipboard."""
import copy
import json
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e
import server


def fixture():
    p=e.blank()
    mods=p["design"]["modules"];m=mods["top"]
    m["ports"]["IN"]={"direction":"input","bits":[2,3]}
    sh=e.pad()
    sh["ports"]={"A":{"direction":"input","bits":[2,3]},
                 "Y":{"direction":"output","bits":[4,5]}}
    sh["attributes"]={"top":"1","src":"fixture.sv:1.1-8.1"}
    sh["cells"]={"nested":{"type":"leaf","connections":{"A":[2,3],"Y":[4,5]},
                           "parameters":{},"port_directions":{"A":"input","Y":"output"}}}
    mods["child"]=sh
    leaf=e.pad()
    leaf["ports"]=copy.deepcopy(sh["ports"])
    leaf["cells"]={"inverter":{"type":"$not","connections":{"A":[2,3],"Y":[4,5]},
                               "parameters":{"A_WIDTH":"10","Y_WIDTH":"10","A_SIGNED":"0"},
                               "port_directions":{"A":"input","Y":"output"}}}
    mods["leaf"]=leaf
    e.set_source(p,"leaf",dict(text="module leaf(input wire [1:0] A,output wire [1:0] Y); assign Y=~A; endmodule",
                               file="leaf.v",origin="rtl"))
    m["cells"]["left"]={"type":"child","connections":{"A":[2,3],"Y":[4,5]},
                        "parameters":{},"port_directions":{"A":"input","Y":"output"}}
    m["cells"]["right"]={"type":"$and","connections":{"A":[4,5],"B":["0","1"],"Y":[6,7]},
                         "parameters":{"A_WIDTH":"10","B_WIDTH":"10","Y_WIDTH":"10"},
                         "port_directions":{"A":"input","B":"input","Y":"output"}}
    p["positions"]={"top":{"left":[40,120],"right":[280,120]},"child":{"nested":[60,90]}}
    p["figures"]={"top":{"box":{"kind":"text","x":10,"y":20,"width":120,"height":20,
                               "stroke":2,"style":"solid","text":"example note","fontSize":15}}}
    return p


class TransferTest(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)/"source.canvas.json"
        self.p=fixture()
        self.path.write_text(json.dumps(self.p),encoding="utf-8")
        self.server=server.app(self.path,0)
        self.url=f"http://127.0.0.1:{self.server.server_port}"
        t=threading.Thread(target=self.server.serve_forever,kwargs={"poll_interval":.05})
        t.start()
        self.addCleanup(t.join,2)
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        _,slot=self.req("/project-windows/new",form=True)
        self.dst="/w/"+slot["project_window"]

    def req(self,path,data=None,*,form=False):
        h={"Origin":self.url,"Accept":"application/json"}
        if data is not None:h["Content-Type"]="application/json"
        try:
            with urlopen(Request(self.url+path,(b"" if form else json.dumps(data).encode()) if (form or data is not None) else None,
                                 headers=h),timeout=4) as r:return r.status,json.load(r)
        except HTTPError as r:return r.code,json.load(r)

    def capture(self):
        status,m=self.req("/api/copy-cells",{"module":"top","revision":0,"cells":["left","right"]})
        self.assertEqual(status,200,m)
        return m

    def paste(self,m,rev=0,module="top",prefix=None):
        return self.req((prefix if prefix is not None else self.dst)+"/api/ops",dict(module=module,revision=rev,ops=[
            dict(op="paste_cells",token=m["token"],targets=[dict(name="left_copy",x=300,y=200),
                                                             dict(name="right_copy",x=540,y=200)])]))

    def test_roundtrip_dependencies_wiring_and_undo(self):
        before=self.path.read_bytes()
        clip=self.capture()
        self.assertEqual(self.req(self.dst+"/api/clipboard"),(200,clip))
        self.assertEqual(self.paste(clip,rev=40)[0],409)
        code,res=self.paste(clip); self.assertEqual(code,200,res)
        _,out=self.req(self.dst+"/api/project")
        top=out["design"]["modules"]["top"]["cells"]
        self.assertEqual(top["left_copy"]["connections"]["A"],[])
        self.assertEqual(top["left_copy"]["connections"]["Y"],top["right_copy"]["connections"]["A"])
        self.assertEqual(top["right_copy"]["connections"]["Y"],[])
        self.assertEqual(top["right_copy"]["connections"]["B"],["0","1"])
        self.assertIn("leaf",out["design"]["modules"])
        self.assertIn("nested",out["design"]["modules"]["child"]["cells"])
        self.assertEqual(out["positions"]["child"]["nested"],[60,90])
        self.assertEqual(out["source_views"]["leaf"],self.p["source_views"]["leaf"])
        self.assertEqual(self.path.read_bytes(),before)
        self.assertEqual(self.req(self.dst+"/api/undo",{"revision":1})[0],200)
        self.assertEqual(list(self.req(self.dst+"/api/project")[1]["design"]["modules"]),["top"])
        self.assertEqual(self.req(self.dst+"/api/redo",{"revision":2})[0],200)
        self.assertIn("left_copy",self.req(self.dst+"/api/project")[1]["design"]["modules"]["top"]["cells"])

    def test_conflict_and_cycle_leave_project_intact(self):
        clip=self.capture()
        conflict=e.blank()
        conflict["design"]["modules"]["child"]=e.pad()
        self.assertEqual(self.req(self.dst+"/api/project",{"revision":0,"project":conflict})[0],200)
        before=self.req(self.dst+"/api/project")[1]
        code,res=self.paste(clip,rev=1)
        self.assertEqual(code,400,res);self.assertIn("不同",res["error"])
        self.assertEqual(self.req(self.dst+"/api/project")[1],before)
        code,res=self.paste(clip,module="child",prefix="")
        self.assertEqual(code,400,res);self.assertIn("循环",res["error"])

    def test_annotation_clip_and_replacement(self):
        old=self.capture()
        code,clip=self.req("/api/copy-cells",{"module":"top","revision":0,"figure":"box"})
        self.assertEqual(code,200,clip)
        self.assertEqual(self.paste(old)[0],400)
        self.assertEqual(self.req(self.dst+"/api/clipboard"),(200,clip))
        code,res=self.req(self.dst+"/api/ops",dict(module="top",revision=0,ops=[
            dict(op="paste_figure",token=clip["token"],id="pasted",x=42,y=83)]))
        self.assertEqual(code,200,res)
        fig=self.req(self.dst+"/api/project")[1]["figures"]["top"]["pasted"]
        self.assertEqual((fig["text"],fig["fontSize"],fig["x"],fig["y"]),("example note",15,42,83))


if __name__=="__main__":unittest.main()
