"""Import a saved drawn module via actual browser dialog and preserve both projects."""
import copy,json
from route_drag_browser import engine as e,run,expect
from canvas_module_merge import incoming

def fixture():
    p=e.blank()
    e.apply(p,"top",[
        dict(op="port",name="a",direction="input"),
        dict(op="cell",name="existing",type="DCV_NOT",center=[300,150]),
        dict(op="connect",cell="existing",pin="A",net="a"),
        dict(op="annotation",id="region",value=dict(kind="rect",x=10,y=30,width=450,height=280,stroke=1,style="dash"))])
    return p

def source():
    p=e.blank()
    e.apply(p,"top",[dict(op="module",name="leaf"),dict(op="module",name="unrelated")])
    e.apply(p,"leaf",[
        dict(op="port",name="a",direction="input"),
        dict(op="port",name="y",direction="output"),
        dict(op="cell",name="buf",type="DCV_BUF",center=[240,200]),
        dict(op="connect",cell="buf",pin="A",net="a"),
        dict(op="connect",cell="buf",pin="Y",net="y"),
        dict(op="move_port",port="a",x=40,y=170),
        dict(op="annotation",id="region",value=dict(kind="rect",x=100,y=80,width=280,height=220,style="dash")),
        dict(op="add_net_marker",kind="tag",label="a",width=1,xy=[80,60]),
        dict(op="bind_net_marker",marker="@marker_1",endpoint=["c","buf","A"])])
    edge=next([a,b] for a,b,w in e.view(p,"leaf")["edges"] if a[1]=="@marker_1")
    e.apply(p,"leaf",[dict(op="route_wire",edge=edge,bend=[180,90])])
    e.set_source(p,"leaf",dict(text="module leaf(input a,output y); assign y=a; endmodule",file="leaf.v",origin="manual"))
    e.apply(p,"top",[
        dict(op="port",name="i",direction="input"),dict(op="port",name="o",direction="output"),
        dict(op="cell",name="u_leaf",type="leaf",center=[500,300]),
        dict(op="connect",cell="u_leaf",pin="a",net="i"),dict(op="connect",cell="u_leaf",pin="y",net="o")])
    return p

def check(page,mode,project):
    if mode!="rtl":return
    q=page.locator
    expect(q('[data-cell="existing"]')).to_be_attached()
    initial=project();raw=source();base=page.url.rstrip("/")
    def meta():return page.request.get(base+"/api/meta").json()
    ident=meta()["project_id"]
    q("#import").click();q("#canvasModuleFile").set_input_files(dict(name="module.canvas.json",mimeType="application/json",buffer=json.dumps(raw).encode()))
    expect(q("#canvasModuleName")).to_have_value("top")
    q("#submitImport").click()
    expect(q("#importError")).to_contain_text("已有不同")
    assert project()==initial
    q("#canvasModuleAlias").fill("Reusable")
    q("#submitImport").click()
    expect(q("#status")).to_contain_text("已导入 Reusable")
    expect(q("#title")).to_have_text("Reusable")
    after=project()
    assert meta()["project_id"]==ident and after["top"]=="top"
    mods=after["design"]["modules"];assert set(mods)=={"top","Reusable","leaf"}
    assert mods["top"]==initial["design"]["modules"]["top"]
    assert mods["Reusable"]["cells"]["u_leaf"]["type"]=="leaf"
    assert mods["leaf"]==raw["design"]["modules"]["leaf"]
    for key in e._MODULE_TABLES:
        assert after.get(key,{}).get("top")==initial.get(key,{}).get("top"),key
        if key!="source_views":assert (after.get(key,{}).get("leaf") or {})==(raw.get(key,{}).get("leaf") or {}),key
    assert after["source_views"]["leaf"]["text"]==raw["source_views"]["leaf"]["text"]
    assert "Reusable" in meta()["detached_modules"]
    q("#undoCanvas").evaluate("e=>e.click()")
    expect(q("#status")).to_contain_text("已撤销")
    prev=project();prev["revision"]=initial["revision"];assert prev==initial
    q("#redoCanvas").evaluate("e=>e.click()");expect(q("#status")).to_contain_text("已重做")
    assert meta()["project_id"]==ident and "Reusable" in meta()["detached_modules"]
    # Place imported module as ordinary instance through same versioned editor ops.
    result=page.request.post(base+"/api/ops",data=dict(revision=meta()["revision"],module="top",ops=[dict(op="cell",name="u_reused",type="Reusable",center=[650,250])]))
    assert result.ok,result.text()
    page.reload();expect(q('[data-cell="u_reused"]')).to_be_attached()
    assert page.request.get(base+"/api/hierarchy?instance=u_reused&instance=u_leaf").json()["module"]=="leaf"
    print("PASS browser Canvas file import, conflict, renamed root, preserved manual geometry and source, undo/redo, placed and drilled nested instance",flush=True)

if __name__=="__main__":run(fixture,check)
