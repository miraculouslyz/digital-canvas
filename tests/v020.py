"""Real WSL-produced Verdi fixture and HTTP/MCP release checks."""
import asyncio, json, os, socket, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from mcp import ClientSession,StdioServerParameters
from mcp.client.stdio import stdio_client
ROOT=Path(__file__).resolve().parents[1]
FIX=ROOT/"tests/fixtures/example-verdi.npi.tsv"
sys.path.insert(0,str(ROOT))
import engine as e
import verdi_bridge as vb

def expect_error(fn,msg):
    try:fn()
    except ValueError as ex:assert msg in str(ex),str(ex)
    else:raise AssertionError("expected "+msg)

async def mcp_test(url,port,dbdir=None):
    def post(route,b):
        q=Request(url+"/api/"+route,json.dumps(b).encode(),{"Content-Type":"application/json"},method="POST")
        with urlopen(q,timeout=100) as r:return json.load(r)
    async with stdio_client(StdioServerParameters(command=sys.executable,args=[str(ROOT/"mcp_server.py")],env={**os.environ,"DIGITAL_CANVAS_PORT":str(port)})) as (reader,writer):
        async with ClientSession(reader,writer) as s:
            await s.initialize()
            async def call(tool,args):
                r=await s.call_tool(tool,args)
                assert not r.is_error,r
                return r.structured_content or json.loads(r.content[0].text)
            meta=await call("digital_canvas_modules",{})
            if dbdir:
                await call("digital_canvas_import_verdi_kdb",{"dbdir":dbdir,"root":"example_top","net":"example_top.sample_link","revision":meta["revision"]})
            else:
                assert post("verdi-snapshot",{"snapshot":FIX.read_text(),"revision":meta["revision"]})["top"]=="example_top"
            meta=await call("digital_canvas_modules",{})
            assert meta["top"]=="example_top" and "example_source" in meta["modules"]
            v=await call("digital_canvas_trace_net",{"net":"sample_link","limit":6})
            assert v["source"]=="verdi-npi" and v["snapshot_omissions"]==1
            assert [x["pin"] for x in v["drivers"]]==["example_top.u_source.link_o"]
            assert [x["pin"] for x in v["loads"]]==["example_top.u_sink.link_i"]
            assert v["boundaries"][0]["pin"]=="example_top.sample_link"
            report=await call("digital_canvas_verdi_report",{})
            assert report["omissions"][0]["raw_net"].endswith(".a[0]")
            bad=await s.call_tool("digital_canvas_edit",{"module":"example_top","revision":meta["revision"],"operations":[{"op":"net","name":"forbidden"}]})
            assert bad.is_error,"Snapshot allowed netlist editing"
            bad=await s.call_tool("digital_canvas_trace_net",{"net":"invalid"})
            assert bad.is_error
            stale=await s.call_tool("digital_canvas_import_verdi_kdb",{"dbdir":"none.daidir","root":"example_top","net":"example_top.sample_link","revision":meta["revision"]-1})
            assert stale.is_error and "已更新" in stale.content[0].text

def unit():
    src=vb.from_snapshot(FIX.read_text())
    assert e.trace(src,"example_top","sample_link")["snapshot_omissions"]==1
    expect_error(lambda:vb.from_snapshot(FIX.read_text().split("\nZ")[0]),"Incomplete")
    expect_error(lambda:e.create_export(src),"not a Verilog round trip")
    p=e.blank()
    p["design"]["modules"]["LIB_AND"]={**e.pad(),"attributes":{"blackbox":"1"},"ports":{"a":{"direction":"input","bits":[1]},"b":{"direction":"input","bits":[2]},"z":{"direction":"output","bits":[3]}}}
    e.apply(p,"top",[{"op":"cell","name":"u0","type":"LIB_AND"},{"op":"net","name":"sig"}])
    e.apply(p,"top",[{"op":"connect","cell":"u0","pin":"a","net":"sig"}])
    old=json.dumps(p["design"],sort_keys=True)
    e.bind_symbol(p,"LIB_AND",{"kind":"AND"})
    assert e.view(p,"top")["cells"][0]["symbol"]["kind"]=="AND"
    expect_error(lambda:e.bind_symbol(p,"LIB_AND",{"kind":"NOT"}),"pin count")
    expect_error(lambda:e.bind_symbol(p,"LIB_AND",{"kind":"custom","paths":[[[0,0],[100,100]]],"anchors":{"bogus":0}}),"real pins")
    expect_error(lambda:e.bind_symbol(p,"LIB_AND",{"kind":"custom","paths":[[[0,0],["<script>",100]]]}),"strokes")
    e.bind_symbol(p,"LIB_AND",{"kind":"custom","paths":[[[0,0],[100,100]]],"anchors":{"a":15,"b":60,"z":50}})
    assert json.dumps(p["design"],sort_keys=True)==old
    assert e.view(p,"top")["cells"][0]["symbol"]["anchors"]["z"]==50
    oldenv=os.environ.copy()
    try:
        with tempfile.TemporaryDirectory() as d:
            os.environ.update(DIGITAL_CANVAS_KDB_ROOT=d,VERDI_HOME="/tmp")
            expect_error(lambda:vb.import_kdb("../a.daidir","example_top","example_top.sample_link"),"relative")
            expect_error(lambda:vb.import_kdb("a.daidir","example_top","wrong.sample_link"),"local")
            if sys.platform.startswith("linux"):
                with tempfile.TemporaryDirectory() as outside:
                    Path(outside,"simv.kdb").touch()
                    Path(d,"escape.daidir").symlink_to(outside,target_is_directory=True)
                    expect_error(lambda:vb.import_kdb("escape.daidir","example_top","example_top.sample_link"),"under the configured root")
    finally:
        os.environ.clear();os.environ.update(oldenv)

if __name__=="__main__":
    unit()
    with tempfile.TemporaryDirectory() as t:
        with socket.socket() as sk:sk.bind(("127.0.0.1",0));port=sk.getsockname()[1]
        url=f"http://127.0.0.1:{port}"
        p=subprocess.Popen([sys.executable,str(ROOT/"server.py"),"--port",str(port),"--project",t+"/test.json"])
        try:
            for _ in range(80):
                try:urlopen(url+"/api/meta",timeout=1).read();break
                except OSError:time.sleep(.1)
            asyncio.run(mcp_test(url,port,os.environ.get("DIGITAL_CANVAS_TEST_DBDIR")))
        finally:p.terminate();p.wait(timeout=10)
    print("PASS: KDB import, real boundary trace, fail-closed omissions, isolated paths and symbols")
