"""Rename through hierarchy UI; check project roundtrip and retained source provenance."""
import copy,json,os,re
from pathlib import Path
from route_drag_browser import engine,run,expect

def fixture():
    p=engine.blank()
    engine.apply(p,"top",[{"op":"module","name":"leaf"},{"op":"module","name":"middle"},
                          {"op":"cell","name":"u_left","type":"leaf"},{"op":"cell","name":"u_mid","type":"middle"}])
    engine.apply(p,"middle",[{"op":"cell","name":"u_inner","type":"leaf"}])
    engine.apply(p,"leaf",[{"op":"port","name":"din","width":1,"direction":"input"},
                           {"op":"cell","name":"u_not","type":"DCV_NOT"},{"op":"connect","net":"din","cell":"u_not","pin":"A"},
                           {"op":"annotation","id":"note","value":dict(kind="text",x=53,y=88,width=100,height=30,text="leaf stays")},
                           {"op":"source_view","value":dict(text="module leaf(input din); endmodule",origin="rtl",file="leaf.v",line=1)}])
    return p

def check(page,mode,project):
    L=page.locator
    if mode!="rtl":
        expect(L("#renameModuleDef")).to_be_hidden()
        return
    def change(value):
        L("#renameModuleDef").click()
        L("#modalPromptInput").fill(value)
        L("#modalPromptOk").click()
    expect(L("#scopePath")).to_have_text("top")
    change("middle")
    expect(L("#status")).to_contain_text("占用")
    assert project()["revision"]==0
    change("system_top")
    expect(L("#scopePath")).to_have_text("system_top")
    L('[data-instance-path=\'["u_left"]\'] .hierarchy-label').click()
    expect(L("#scopePath")).to_have_text("system_top.u_left")
    change("filter_stage")
    expect(L("#title")).to_have_text("filter_stage")
    expect(L("#scopePath")).to_have_text("system_top.u_left")
    assert L('[data-instance-path=\'["u_left"]\'] .hierarchy-def').inner_text()=="filter_stage"
    p=project();m=p["design"]["modules"]
    assert set(m)=={"system_top","filter_stage","middle"}
    assert m["system_top"]["cells"]["u_left"]["type"]==m["middle"]["cells"]["u_inner"]["type"]=="filter_stage"
    assert m["filter_stage"]["cells"]["u_not"]["connections"]["A"]==[2]
    assert p["figures"]["filter_stage"]["note"]["text"]=="leaf stays"
    assert p["positions"]["filter_stage"]["u_not"]==fixture()["positions"]["leaf"]["u_not"]
    assert p["source_views"]["filter_stage"]["text"]==fixture()["source_views"]["leaf"]["text"]
    base=page.url.split("/?")[0].rstrip("/")
    assert page.request.get(base+"/api/source?module=filter_stage").json()["source"]["file"]=="leaf.v"
    expect(L("#undoCanvas")).to_be_enabled()
    L("#undoCanvas").evaluate("e=>e.click()")
    expect(L("#status")).to_contain_text("已撤销");assert "leaf" in project()["design"]["modules"]
    expect(L("#scopePath")).to_have_text("system_top.u_left")
    L("#redoCanvas").evaluate("e=>e.click()")
    expect(L("#status")).to_contain_text("已重做");assert "filter_stage" in project()["design"]["modules"]
    page.reload()
    expect(L("#scopePath")).to_have_text("system_top")
    assert project()["source_views"]["filter_stage"]["file"]=="leaf.v"
    # Save a full .canvas.json and load it using the normal import UI.
    L("#save").evaluate("e=>e.click()"); L("#includeProjectSource").check()
    with page.expect_download() as d:L("#downloadProject").click()
    raw=Path(d.value.path()).read_bytes()
    assert d.value.suggested_filename=="system_top.canvas.json"
    L("#import").evaluate("e=>e.click()")
    L("#jsonFile").set_input_files(dict(name=d.value.suggested_filename,mimeType="application/json",buffer=raw))
    L("#submitImport").click()
    expect(L("#importDialog")).not_to_be_visible()
    reread=project()
    assert reread["design"]["modules"]==p["design"]["modules"]
    assert reread["figures"]==p["figures"] and reread["source_views"]==p["source_views"]
    if os.environ.get("DIGITAL_CANVAS_YOSYS"):
        r=page.request.get(base+"/api/verilog").json()
        assert "verilog" in r,r
        assert re.search(r"module\s+system_top\b",r["verilog"]) and re.search(r"module\s+filter_stage\b",r["verilog"]),r
        assert re.search(r"filter_stage\s+u_left\b",r["verilog"]) and re.search(r"filter_stage\s+u_inner\b",r["verilog"]),r
    print("PASS top and shared child renamed; both instance paths/geometry/annotation/source kept; undo, redo, reopen",flush=True)

def models():
    p=fixture()
    original=copy.deepcopy(p)
    for invalid in ("module","always_comb","two words","x"*101,"DCV_AND","middle","__proto__"):
        try:engine.apply(p,"leaf",[{"op":"rename_module","name":invalid}])
        except ValueError:pass
        else:raise AssertionError(invalid)
        assert p==original
    p["verdi_connectivity_pilot"]={"read_only_intent":True}
    try:engine.apply(p,"leaf",[{"op":"rename_module","name":"other"}])
    except ValueError:pass
    else:raise AssertionError("read-only accepted")

if __name__=="__main__":
    models();run(fixture,check)
