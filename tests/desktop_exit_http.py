"""Desktop session loopback integration and preservation of the default MCP mode."""
import json
import sys
import tempfile
import threading
import time
import unittest
import zipfile
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server
import engine

ONE="1"*32
TWO="2"*32
DRAWING={"format":"digital-canvas.offline-drawing","version":1,"fingerprint":"a"*64,
         "scopes":{},"bookmarks":[]}


class DesktopExit(unittest.TestCase):
    def start(self, desktop=True):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)/"my-project.canvas.json"
        self.path.write_text(json.dumps(engine.blank()),encoding="utf-8")
        self.app=server.app(self.path,0,desktop_session=desktop,close_grace=.4)
        self.url=f"http://127.0.0.1:{self.app.server_port}"
        self.t=threading.Thread(target=self.app.serve_forever,kwargs={"poll_interval":.05})
        self.t.start()
        self.addCleanup(self.stop)

    def stop(self):
        if self.t.is_alive():
            self.app.shutdown()
            self.t.join(3)
        self.app.server_close()

    def req(self, endpoint, data=None, origin=True):
        headers={}
        if data is not None:
            headers["Content-Type"]="application/json"
            if origin:headers["Origin"]=self.url if origin is True else origin
        try:
            with urlopen(Request(self.url+"/api/"+endpoint,
                          json.dumps(data).encode() if data is not None else None,
                          headers),timeout=3) as r:return r.status,json.load(r)
        except HTTPError as r:return r.code,json.load(r)

    def test_default_never_owns_server_lifetime(self):
        self.start(False)
        self.assertEqual(self.req("desktop-session"),(200,{"enabled":False}))
        self.assertEqual(self.req("desktop-arrive",{"client":ONE})[0],404)
        self.assertEqual(self.req("desktop-quit",{"client":ONE})[0],404)
        self.assertTrue(self.t.is_alive())

    def test_resume_grace_multiple_tabs_and_auto_quit(self):
        self.start()
        self.assertEqual(self.req("desktop-session"),(200,{"enabled":True}))
        for c in (ONE,TWO):
            self.assertEqual(self.req("desktop-arrive",{"client":c})[0],200)
        self.assertEqual(self.req("desktop-quit",{"client":ONE})[0],409)
        self.req("desktop-leave",{"client":ONE})
        time.sleep(.55)
        self.assertTrue(self.t.is_alive())
        self.req("desktop-leave",{"client":TWO})
        self.req("desktop-arrive",{"client":ONE})
        time.sleep(.55)
        self.assertTrue(self.t.is_alive())
        result=self.req("ops",{"revision":0,"module":"top","ops":[
            {"op":"port","name":"keep","direction":"input","width":1}]})
        self.assertEqual(result[0],200)
        self.req("desktop-leave",{"client":ONE})
        self.t.join(2)
        self.assertFalse(self.t.is_alive())
        self.assertIn("keep",json.loads(self.path.read_text())["design"]["modules"]["top"]["ports"])

    def test_save_then_quit_and_invalid_requests(self):
        self.start()
        baseline=self.path.read_bytes()
        for origin in (False,"https://example.invalid"):
            self.assertEqual(self.req("desktop-arrive",{"client":ONE},origin)[0],403)
        self.assertEqual(self.req("desktop-quit",{"client":ONE})[0],409)
        self.req("desktop-arrive",{"client":ONE})
        self.assertEqual(self.req("desktop-quit",{"client":ONE,"drawings":[{"bad":1}]})[0],400)
        self.assertTrue(self.t.is_alive())
        self.assertFalse(list(self.path.parent.glob("*.zip")))
        code,result=self.req("desktop-quit",{"client":ONE,"drawings":[DRAWING]})
        self.assertEqual(code,200)
        self.t.join(2)
        self.assertFalse(self.t.is_alive())
        self.assertEqual(self.path.read_bytes(),baseline)
        with zipfile.ZipFile(result["saved"][0]) as f:
            self.assertEqual(f.namelist(),["drawing-01.canvas-drawing.json"])
            self.assertEqual(json.loads(f.read(f.namelist()[0])),DRAWING)


if __name__=="__main__":unittest.main()
