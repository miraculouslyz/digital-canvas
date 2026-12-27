"""A real browser checks all-or-none multi-row mixed-port creation and one-step undo."""
from route_drag_browser import circuit, expect, run


def check(page, mode, project):
    if mode != "rtl":
        return
    L = page.locator
    dlg = L("#createPortDialog")
    submit = L("#createPortForm button[type=submit]")
    rows = L("#createPortRows fieldset")
    raw = lambda: project()["design"]["modules"]["top"]
    initial = raw()
    requests = []
    page.on("request", lambda r: requests.append(r.post_data_json) if r.url.endswith("/api/ops") and r.method == "POST" else None)
    L("#addPortToolbar").click()
    expect(rows).to_have_count(1)
    expect(L("#createPortName")).to_be_focused()
    expect(rows.first.locator("button")).to_be_disabled()
    def item(i, key):
        return rows.nth(i).locator(f'[data-port-field="{key}"]')
    def fillrow(i,kind,name,width):
        item(i,"kind").select_option(kind)
        if name: item(i,"name").fill(name)
        if kind=="tag": expect(item(i,"width")).to_be_disabled()
        else: item(i,"width").fill(str(width))
    def add():
        L("#addPortRow").click()
    add()
    rows.first.locator("button").click()   # can remove even the original row
    expect(rows).to_have_count(1);expect(L("#createPortName")).to_be_focused()
    fillrow(0,"tag","shared_bus",8)        # TAG before corresponding I/O
    add();fillrow(1,"input","shared_bus",8)
    add();fillrow(2,"output","shared_bus",2)  # duplicate real port
    submit.click();expect(dlg).to_be_visible();expect(L("#createPortError")).to_contain_text("第 3 行")
    assert not requests and raw()==initial
    item(2,"name").fill("out_bus")
    add();fillrow(3,"inout","test_io",3)
    add();fillrow(4,"const0",None,2);expect(item(4,"name")).to_be_disabled()
    add();fillrow(5,"const1",None,1)
    add();fillrow(6,"tag","missing_network",4) # bound TAG must resolve an existing or batch-defined network
    submit.click();expect(L("#createPortError")).to_contain_text("第 7 行")
    assert raw()==initial and not requests
    expect(item(0,"name")).to_have_value("shared_bus")
    item(6,"name").fill("shared_bus");item(6,"name").press("Enter")
    expect(dlg).not_to_be_visible()
    assert len(requests)==1 and len(requests[0]["ops"])==10,requests
    state=project()
    m=raw()
    for n,k,w in [("shared_bus","input",8),("out_bus","output",2),("test_io","inout",3)]:
        assert m["ports"][n]["direction"]==k and len(m["ports"][n]["bits"])==w
    marks=state["net_markers"]["top"];pts=state["port_positions"]["top"]
    assert [(r["kind"],r["width"]) for r in marks.values()]==[("tag",8),("const0",2),("const1",1),("tag",8)]
    assert [r["label"] for r in marks.values() if r["kind"]=="tag"]==["shared_bus"]*2
    xy=[marks["@marker_1"]["xy"],pts["shared_bus"],pts["out_bus"],pts["test_io"],marks["@marker_2"]["xy"],marks["@marker_3"]["xy"],marks["@marker_4"]["xy"]]
    assert len(set(x for x,y in xy))==1 and all(b[1]-a[1]>=48 for a,b in zip(xy,xy[1:])),xy
    page.keyboard.press("Control+z")
    expect(L('[data-module-port="shared_bus"]')).to_have_count(0)
    assert raw()==initial and not project().get("net_markers",{}).get("top")
    L("#redoCanvas").click()
    expect(L('[data-module-port="shared_bus"]')).to_be_attached()
    assert raw()==m and project()["net_markers"]["top"]==marks
    L("#addPortToolbar").click();expect(rows).to_have_count(1);expect(L("#createPortName")).to_have_value("")
    L("#createPortName").fill("unused_after_cancel");page.keyboard.press("Escape")
    expect(dlg).not_to_be_visible();assert "unused_after_cancel" not in raw()["ports"] and len(requests)==1
    print("PASS bulk ports: all six kinds; duplicate/unknown network rejection without changes; same-net TAGs; coherent geometry; one API commit, undo and redo; reset/cancel/keyboard.")

if __name__=="__main__": run(circuit,check)
