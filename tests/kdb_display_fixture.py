"""Local fixture service for the KDB browser test. No commercial runtime."""
import sys
from pathlib import Path
from unittest.mock import patch
from kdb_display_test import data, convert
import server

class KDB:
    def available(self):return True
    def open(self,q):
        d,x=data()
        x.update(name="demo:Always1#SigOp0:6:8:LogAnd",definition="npiNIL",cell="npiNIL")
        out=convert(d,"root")
        child=out["entries"][0]
        if q.get("dbdir")=="legacy":
            del out["view"]["wire_signals"]
        return dict(session="mock",revision="v1",root="root",**out)
    scope=open
    def focus(self,q):raise AssertionError("unexpected focus")
if __name__=="__main__":
    port=int(sys.argv[1])
    with patch.object(server,"LiveService",KDB), server.app(Path(sys.argv[2]),port) as httpd:
        httpd.serve_forever()
