"""Loopback actual HTTP tests for in-place local project save and identity guards."""
import json,sys,tempfile,threading,unittest,copy
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server,engine as e

class Original(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory();self.addCleanup(t.cleanup);self.root=Path(t.name)
        self.file=self.root/"original.canvas.json"
        p=e.blank();e.rename_definition(p,"top","A")
        e.apply(p,"A",[dict(op="port",name="a",direction="input"),dict(op="cell",type="DCV_BUF",name="u",center=[300,100])])
        e.set_source(p,"A",{"text":"module A(input a); endmodule","origin":"manual"})
        self.initial=p;self.file.write_text(json.dumps(p))
        self.srv=server.app(self.root/"working.canvas.json",0);self.url=f"http://127.0.0.1:{self.srv.server_port}"
        thread=threading.Thread(target=self.srv.serve_forever,kwargs={"poll_interval":.03});thread.start()
        self.addCleanup(thread.join,2);self.addCleanup(self.srv.server_close);self.addCleanup(self.srv.shutdown)
    def req(self,path,body=None,origin=True):
        headers={"Content-Type":"application/json"}
        if origin:headers["Origin"]=self.url
        try:
            with urlopen(Request(self.url+"/api/"+path,None if body is None else json.dumps(body).encode(),headers),timeout=20) as r:return r.status,json.load(r)
        except HTTPError as r:return r.code,json.load(r)
    def open(self,rev=0):
        status,r=self.req("project",{"revision":rev,"local_path":str(self.file)})
        self.assertEqual(status,200,r);self.assertTrue(r["local_file"]["include_source"]);return r
    def move(self,rev):
        return self.req("ops",{"revision":rev,"module":"A","ops":[dict(op="move",cell="u",x=123,y=456)]})
    def save(self,r,rev):
        return self.req("project-save-original",{"revision":rev,"project_id":r["project_id"]})
    def test_open_edit_save_preserves_source(self):
        opened=self.open();self.assertEqual(self.move(1)[0],200)
        self.assertEqual(json.loads(self.file.read_text()),self.initial)
        status,r=self.save(opened,2);self.assertEqual(status,200,r)
        written=json.loads(self.file.read_text())
        self.assertEqual(written["positions"]["A"]["u"],[123,456])
        self.assertEqual(written["source_views"],self.initial["source_views"])
        self.assertEqual(written["revision"],2)
        self.assertEqual(self.req("undo",{"revision":2})[0],200)
        self.assertEqual(self.req("meta")[1]["project_id"],opened["project_id"])
        self.assertEqual(self.save(opened,3)[0],200)
        self.assertEqual(json.loads(self.file.read_text())["positions"],self.initial["positions"])
    def test_source_free_stays_source_free_and_merge_keeps_association(self):
        free=e.project_download(self.initial,False);self.file.write_text(json.dumps(free))
        status,opened=self.req("project",{"revision":0,"local_path":str(self.file)})
        self.assertEqual(status,200,opened);self.assertFalse(opened["local_file"]["include_source"])
        status,r=self.req("import-merge",{"revision":1,"sources":["module B(input a);A u_A(.a(a));endmodule"],"top":"B"})
        self.assertEqual(status,200,r)
        self.assertEqual(r["project_id"],opened["project_id"])
        self.assertEqual(self.save(opened,2)[0],200)
        now=json.loads(self.file.read_text())
        self.assertEqual(now["top"],"B")
        self.assertNotIn("source_views",now)
        self.assertIn("A",now["design"]["modules"])
    def test_external_edit_refuses(self):
        opened=self.open();self.assertEqual(self.move(1)[0],200)
        self.file.write_text('externally changed')
        self.assertEqual(self.save(opened,2)[0],400)
        self.assertEqual(self.file.read_text(),'externally changed')
    def test_replace_and_undo_disassociate(self):
        opened=self.open()
        self.assertEqual(self.req("project",{"revision":1,"project":e.blank()})[0],200)
        self.assertNotEqual(self.req("meta")[1]["project_id"],opened["project_id"])
        self.assertEqual(self.save(opened,2)[0],409)
        self.assertEqual(self.req("undo",{"revision":2})[0],200)
        self.assertEqual(self.req("meta")[1]["project_id"],opened["project_id"])
        self.assertEqual(self.save(opened,3)[0],409)
        self.assertEqual(json.loads(self.file.read_text()),self.initial)
    def test_no_origin_no_local_file_action(self):
        self.assertEqual(self.req("project",{"revision":0,"local_path":str(self.file)},origin=False)[0],403)
        self.assertEqual(self.req("project",{"revision":0,"local_path":str(self.root/"bad.json")})[0],400)
        opened=self.open()
        self.assertEqual(self.req("project-save-original",{"revision":1,"project_id":opened["project_id"]},origin=False)[0],403)
if __name__=="__main__":unittest.main()
