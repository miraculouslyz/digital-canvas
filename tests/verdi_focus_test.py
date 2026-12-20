"""Synthetic NPI worker + actual localhost request path. No vendor installation."""
from hashlib import sha256
from pathlib import Path
import json
import os
import socket
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request,urlopen

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine
import server
from verdi.focus import FocusError,local_path,verify_result

FAKE = r'''
import sys
from types import SimpleNamespace

class Node:
    def __init__(self,path,shape=(8,7,0),direction=None,net=None,kind="npiNlDeclNet"):
        self.path,self.bounds,self.dr,self.net,self.kind=path,shape,direction,net,kind
        if direction is not None and kind=="npiNlDeclNet":
            self.kind="npiNlPort" if path.count(".")==1 else "npiNlInstPort"
    def full_name(self):return self.path
    def name(self):return self.path.rsplit(".",1)[-1]
    def size(self):return self.bounds[0]
    def left(self):return self.bounds[1]
    def right(self):return self.bounds[2]
    def type(self):return self.kind
    def direction(self):return self.dr
    def connected_net(self):return self.net
    def driver_list(self):return self.drivers
    def load_list(self):return self.loads

class Inst(Node):
    def __init__(self,path,ik="npiNlHierInst"):
        super().__init__(path,kind="npiNlInst")
        self.ik=ik
    def inst_type(self):return self.ik
    def def_name(self):return self.name()
    def cell_type(self):return "npiNlAdderCell" if self.ik=="npiNlRTLInst" else ""
    def instport_list(self):return []
    def port_list(self):return []
    def inst_list(self):
        if "--net" in sys.argv:raise AssertionError("focus is not allowed to scan the scope")
        return ([insts["top.u"],*[Inst(f"top.r{i}","npiNlRTLInst") for i in range(650)]]
                if self.path=="top" else [])

insts={s:Inst(s) for s in ("top","top.u","top.u.grandchild")}
bus=Node("top.bus")
other=Node("top.other")
local=Node("top.u.local")
part=Node("top.part",kind="npiNlBitNet")
busy=Node("top.busy")
bus.drivers=[Node("top.bus",direction="npiNlInput",net=bus),
             Node("top.u.y",direction="npiNlOutput",net=bus)]
leg=Node("top.u.d",direction="npiNlInput",net=bus)
bus.loads=[leg,leg,Node("top.u.rev",shape=(8,0,7),direction="npiNlInput",net=bus),
           Node("top.u.grandchild.x",direction="npiNlInput",net=bus),
           Node("top.u.alias",direction="npiNlInput",net=other),
           Node("top.u.bad_dir",direction="npiNlOutput",net=bus),
           Node("top.u.guess_only",direction="npiNlInput",net=None),
           Node("top.u.opaque",direction="npiNlInput",net=bus,kind="npiNlNet")]
for q in (other,local,part,busy):q.drivers=[];q.loads=[]
busy.loads=[Node("top.u.d",direction="npiNlInput",net=busy)]*225
nets={n.full_name():n for n in (bus,other,part,local,busy)}
npisys=SimpleNamespace(init=lambda argv:True,load_design=lambda argv:True,end=lambda:None)
netlist=SimpleNamespace(get_inst=insts.get,get_net=nets.get)
'''


class FocusUnit(unittest.TestCase):
    def test_declared_local_input_and_slices(self):
        self.assertTrue(local_path("top.gen[0].u","top.gen[0].u.sig"))
        self.assertFalse(local_path("top.u","top.u.sig[2]"))
        self.assertFalse(local_path("top.u","top.else.sig"))
        self.assertFalse(local_path("top.u","top.u.other.sig"))
        self.assertFalse(local_path("top.u","top.u.whatever;assign"))
        self.assertFalse(local_path("top.u","top.u.\\escaped.name"))
    def test_untrusted_report_with_implicit_discard_is_rejected(self):
        bad={"scope":"top","net":{"path":"top.bus","range":[0,0],"width":1},"read_only":True,
             "drivers":[],"loads":[],"observed":{"driver":1,"load":0},"omissions":[]}
        with self.assertRaises(FocusError):verify_result(bad,"top","top.bus")
        bad["drivers"]=[{"path":"top.u.x","owner":"top.u","pin":"x","range":[0,0],"width":1,
                         "direction":"input"}]
        with self.assertRaises(FocusError):verify_result(bad,"top","top.bus")


@unittest.skipUnless(sys.platform.startswith("linux"),"Linux target worker")
class FocusHTTP(unittest.TestCase):
    def test_echo_scope_conservative_rows_and_no_canvas_or_kdb_write(self):
        with tempfile.TemporaryDirectory(prefix="dc-focus-mock-") as d:
            root=Path(d)
            home=root/"vendor"
            npi=home/"share"/"NPI"/"python"/"pynpi"
            npi.mkdir(parents=True)
            (npi/"__init__.py").write_text(FAKE)
            allowed=root/"allowed"; db=allowed/"simv.daidir"; db.mkdir(parents=True)
            kdb=db/"simv.kdb";kdb.write_bytes(b"synthetic KDB sentinel")
            project=root/"current.canvas.json"
            project.write_text(json.dumps(engine.blank()))
            signature=lambda f:(sha256(f.read_bytes()).hexdigest(),f.stat().st_mtime_ns)
            before=[signature(f) for f in (kdb,project)]
            with socket.socket() as s:
                s.bind(("127.0.0.1",0));port=s.getsockname()[1]
            app=server.app(project,port)
            t=threading.Thread(target=app.serve_forever,daemon=True)
            t.start()

            def call(op,args,origin=None):
                headers={"Content-Type":"application/json"}
                if origin:headers["Origin"]=origin
                req=Request(f"http://127.0.0.1:{port}/api/verdi-live/"+op,json.dumps(args).encode(),headers)
                try:
                    with urlopen(req,timeout=12) as res:return res.status,json.load(res)
                except HTTPError as err:return err.code,json.load(err)
            try:
                with patch.dict(os.environ,{"VERDI_HOME":str(home),"DIGITAL_CANVAS_KDB_ROOT":str(allowed),
                                           "NPI_PYTHON":sys.executable,"PYTHONDONTWRITEBYTECODE":"1"}):
                    st,opened=call("open",{"dbdir":"simv.daidir","root":"top"})
                    self.assertEqual(st,200,opened)
                    self.assertTrue(opened["report"]["hierarchy_only"])
                    args={k:opened[k] for k in ("session","revision","scope")}
                    self.assertEqual(call("focus",{**args,"net":"top.bus[0]"})[0],400)
                    self.assertEqual(call("focus",{**args,"net":"top.u.local"})[0],400)
                    self.assertEqual(call("focus",{**args,"net":"top.bus"},origin="https://invalid.example")[0],403)
                    self.assertEqual(call("focus",{**args,"revision":"bad","net":"top.bus"})[0],409)
                    self.assertEqual(call("focus",{**args,"scope":"top.u","net":"top.u.local"})[0],404)
                    self.assertEqual(call("focus",{**args,"net":"top.part"})[0],404)
                    st,r=call("focus",{**args,"net":"top.bus"})
                    self.assertEqual(st,200,r)
                    self.assertTrue(r["read_only"])
                    self.assertEqual(r["scope"],"top")
                    self.assertEqual(r["net"],{"path":"top.bus","range":[7,0],"width":8})
                    self.assertEqual([e["path"] for e in r["drivers"]],["top.bus","top.u.y"])
                    self.assertEqual([e["path"] for e in r["loads"]],["top.u.d"])
                    self.assertEqual(r["observed"],{"driver":2,"load":8})
                    self.assertEqual({o["reason"]:o["count"] for o in r["omissions"]},
                                     {"outside_scope":1,"wrong_direction":1,"range_mismatch":1,"duplicate":1,"unverified_net":2,"unsupported_endpoint":1})
                    st,over=call("focus",{**args,"net":"top.busy"})
                    self.assertEqual(st,200,over)
                    self.assertEqual(over["observed"]["load"],225)
                    self.assertEqual(over["omissions"],[{"reason":"duplicate","count":191},{"reason":"endpoint_limit","count":33}])
                    child={**args,"scope":"top.u"}
                    self.assertEqual(call("scope",child)[0],200)
                    st,empty=call("focus",{**child,"net":"top.u.local"})
                    self.assertEqual(st,200,empty)
                    self.assertEqual((empty["drivers"],empty["loads"],empty["observed"]),
                                     ([],[],{"driver":0,"load":0}))
                    self.assertEqual(call("focus/write",args)[0],405)
                    self.assertEqual(before,[signature(f) for f in (kdb,project)])
                    kdb.write_bytes(b"another synthetic revision")
                    self.assertEqual(call("focus",{**args,"net":"top.bus"})[0],409)
                    self.assertEqual(before[1],signature(project))
            finally:
                app.shutdown();app.server_close();t.join(2)


if __name__=="__main__":
    unittest.main(verbosity=2)
