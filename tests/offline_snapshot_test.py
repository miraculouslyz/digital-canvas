"""Offline snapshot and HTTP provider regressions without third-party tooling."""
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZIP_DEFLATED, ZipFile

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from offline_kdb import FORMAT, OfflineKdb, OfflineUploads, export_snapshot
from verdi_live import LiveError


def fixture(scope, children=()):
    return {"scope":scope,"definition":scope.rsplit(".",1)[-1],
            "entries":[dict(scope=x,name=x.rsplit(".",1)[-1],definition=x.rsplit(".",1)[-1]) for x in children],
            "view":dict(module=scope,cells=[],ports=[],edges=[]),
            "report":dict(read_only=True)}


class FakeLive:
    def __init__(self,deadline):
        self.deadline = deadline
    def open(self,query):
        return {"session":"test","revision":"test",**fixture("top",["top.a","top.b"])}
    def scope(self,query):
        scope=query["scope"]
        return fixture(scope,["top.a.c"] if scope=="top.a" else [])
    def discard(self,token):
        assert token=="test"


class Tests(unittest.TestCase):
    def check_archive(self,path):
        p=OfflineKdb(path)
        self.addCleanup(p.z.close)
        return p
    def test_hierarchy_and_explicit_limit(self):
        with tempfile.TemporaryDirectory() as temp,patch("offline_kdb.LiveService",FakeLive):
            path=Path(temp)/"snapshot.zip"
            report=export_snapshot("run/simv.daidir","top",path,max_scopes=2)
            self.assertEqual(report["scopes"],2)
            self.assertEqual(report["omitted"],2)
            p=OfflineKdb(path)
            try:
                payload=p.open({})
                headers={"session":payload["session"],"revision":payload["revision"]}
                self.assertEqual(p.scope(dict(headers,scope="top.a"))["scope"],"top.a")
                with self.assertRaisesRegex(LiveError,"未包含"):
                    p.scope(dict(headers,scope="top.a.c"))
                with self.assertRaisesRegex(LiveError,"会话"):
                    p.scope(dict(headers,scope="top.a",session="other"))
                with self.assertRaisesRegex(LiveError,"没有动态"):
                    p.focus(headers)
                with self.assertRaises(FileExistsError):
                    export_snapshot("run/simv.daidir","top",path)
            finally:p.z.close()
    def test_uploaded_zip_handle_is_closed(self):
        with tempfile.TemporaryDirectory() as tmp,patch("offline_kdb.LiveService",FakeLive):
            path=Path(tmp)/"snapshot.zip"
            export_snapshot("run/simv.daidir","top",path)
            z=path.read_bytes()
            uploads=OfflineUploads()
            try:
                opened=uploads.upload(io.BytesIO(z),len(z))
                provider,handle,_=uploads.sessions[opened["session"]]
                self.assertFalse(handle.closed)
                scope=uploads.open_scope(dict(session=opened["session"],revision=opened["revision"],scope="top.a.c"))
                self.assertEqual(scope["scope"],"top.a.c")
            finally:
                uploads.close()
            self.assertTrue(handle.closed)
            self.assertFalse(uploads.sessions)

    def test_reject_zip_path_and_missing_member(self):
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"snapshot.zip"
            with ZipFile(path,"w",ZIP_DEFLATED) as z:
                z.writestr("manifest.json",json.dumps({"format":FORMAT,"root":"top","scopes":{"top":"scopes/0000.json"},
                                                      "omitted":{},"summaries":{}}))
                z.writestr("../outside.json","{}")
            with self.assertRaisesRegex(ValueError,"Unsafe"):
                self.check_archive(path)
    def test_reject_inconsistent_parent(self):
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"snapshot.zip"
            with ZipFile(path,"w") as z:
                z.writestr("manifest.json",json.dumps({"format":FORMAT,"root":"top","scopes":{"top":"scopes/0000.json"},
                                                      "omitted":{},"summaries":{}}))
                z.writestr("scopes/0000.json",json.dumps(fixture("top",["elsewhere.a"])))
            with self.assertRaises(LiveError):
                self.check_archive(path)


if __name__ == "__main__":
    unittest.main()
