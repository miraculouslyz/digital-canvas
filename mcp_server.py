"""Local stdio MCP bridge to the running Digital Canvas editor."""
import json, os
from urllib.request import Request, build_opener, ProxyHandler
from urllib.error import HTTPError
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError

server=MCPServer("digital-canvas")
port=int(os.environ.get("DIGITAL_CANVAS_PORT","8765"))
OPENER=build_opener(ProxyHandler({}))
def call(route,body=None):
    url=f"http://127.0.0.1:{port}/api/"+route
    obj=None if body is None else json.dumps(body).encode("utf-8")
    req=Request(url,data=obj,headers={"Content-Type":"application/json"} if obj else {})
    try:
        with OPENER.open(req,timeout=110) as r:return json.load(r)
    except HTTPError as e:raise ToolError(json.load(e).get("error","Canvas request failed")) from None
    except OSError as e:raise ToolError("Start the local Digital Canvas server first") from e

@server.tool()
def digital_canvas_modules()->dict:
    """List the active project top, current revision, and editable module names."""
    return call("meta")

@server.tool()
def digital_canvas_inspect(module:str="",focus:str="")->dict:
    """Read one module with cells, pins, wire names, dimensions and positions. Empty module means top."""
    from urllib.parse import urlencode
    return call("view?"+urlencode({k:v for k,v in {"module":module,"focus":focus}.items() if v}))

@server.tool()
def digital_canvas_edit(module:str,revision:int,operations:list[dict])->dict:
    """Apply atomic edits at an expected revision. Operations: module{name}; port{name,direction,width}; net{name,width}; cell{name,type,x,y}; standard_cell{name,ports:[{name,direction,width}]}; move{cell,x,y}; connect{cell,pin,net}; remove_cell{cell}; layout{}. Each entry needs op. An empty net disconnects a pin. Read before editing and re-read on conflict."""
    return call("ops",{"module":module,"revision":revision,"ops":operations})

@server.tool()
def digital_canvas_export_verilog(mode:str="rtl")->dict:
    """Export rtl (legacy) or gates (hierarchical generic structural netlist plus used leaf models)."""
    if mode not in ("rtl","gates"): raise ValueError("mode must be rtl or gates")
    return call("verilog?mode="+mode)

@server.tool()
def digital_canvas_source(module:str)->dict:
    """Read the original RTL, attached simulation model, or generic function for exactly one named module/cell. This is a local saved view, not a re-synthesis."""
    from urllib.parse import urlencode
    return call("source?"+urlencode({"module":module}))

@server.tool()
def digital_canvas_wave_signals(module:str,scope:str,net_names:list[str])->dict:
    """Prepare candidate signal names for a Wave-MCP query. Pass the exact simulator instance scope (e.g. tb.dut), not the module type; confirm these names against the actual waveform. No wave file is opened by this tool."""
    graph=digital_canvas_inspect(module)
    if not scope.strip() or len(net_names)>128:raise ToolError("Provide a scope and at most 128 nets")
    known={row["name"]:row["width"] for row in graph["nets"]}
    if missing:=[n for n in net_names if n not in known]:raise ToolError("Unknown visible nets: "+", ".join(missing))
    return {"module":graph["module"],"revision":graph["revision"],"scope":scope,"candidates":[{"path":scope+"."+n,"width":known[n]} for n in net_names],"verified_in_waveform":False}


@server.tool()
def digital_canvas_import_verdi_kdb(dbdir:str,root:str,net:str,revision:int,depth:int=2)->dict:
    """Import a bounded, already-elaborated VCS KDB in the configured Linux/WSL root; replaces the active project. Use a relative .daidir path and exact hierarchy/net names. Get expected revision first, and confirm with the user before replacing a project. No simulation is run."""
    return call("verdi-kdb",{"dbdir":dbdir,"root":root,"net":net,"depth":depth,"revision":revision})

@server.tool()
def digital_canvas_trace_net(net:str,module:str="",limit:int=24)->dict:
    """Trace direct drivers, loads, and ports of a net by bit identity in the selected module. For Verdi RTL imports, check snapshot omissions; unknown/sliced relations must not be inferred. No waveform or timing analysis."""
    from urllib.parse import urlencode
    return call("trace?"+urlencode({k:v for k,v in {"module":module,"net":net,"limit":limit}.items() if v}))

@server.tool()
def digital_canvas_verdi_report()->dict:
    """Read the active Verdi snapshot's evidence, original instance paths and explicitly omitted connections."""
    return call("verdi-report")

@server.tool()
def digital_canvas_hierarchy(instance_path:list[str]|None=None,offset:int=0)->dict:
    """List one page of browsable instance children from the project root. Pass instance names as a path array, not module names; standard cells are not hierarchy."""
    from urllib.parse import urlencode
    return call("hierarchy?"+urlencode({"instance":instance_path or [],"offset":offset},doseq=True))

if __name__=="__main__":server.run(transport="stdio")
