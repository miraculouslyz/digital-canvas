"""Dock placement follows the real pointer and binds without altering connectivity."""
from route_drag_browser import circuit, expect, routes, run, screen

def fixture():
    p=circuit()
    m=p["design"]["modules"]["top"]
    m["netnames"]["rst"]={"bits":[2],"attributes":{},"hide_name":0}
    return p

def check(page,mode,project):
    if mode!="rtl": return
    q=page.locator
    original=project()
    old_routes=routes(page)
    expect(q("[data-route]")).to_have_count(15)
    old_routes=routes(page)
    # First click tracks position; no write is made until the second click hits a wire.
    q("#placeTag").click()
    expect(q("#placeTag")).to_have_attribute("aria-pressed","true")
    page.mouse.move(*screen(page,280,125))
    expect(q("[data-tag-preview]")).to_be_attached()
    a=q("[data-tag-preview-position]").get_attribute("transform")
    page.mouse.move(*screen(page,315,125))
    expect(q("[data-tag-preview-position]")).not_to_have_attribute("transform",a)
    page.mouse.click(*screen(page,315,125))
    frozen=q("[data-tag-preview-position]").get_attribute("transform")
    page.mouse.click(*screen(page,290,135))
    expect(q("#status")).to_contain_text("完整线网")
    expect(q("[data-tag-preview-position]")).to_have_attribute("transform",frozen)
    assert project()==original
    page.keyboard.press("Escape")
    expect(q("[data-tag-preview]")).to_have_count(0)
    assert project()==original
    q("#placeTag").click()
    page.mouse.click(*screen(page,315,125))
    page.mouse.move(*screen(page,260,80))
    expect(q("[data-tag-preview] path")).to_have_count(1)
    page.mouse.click(*screen(page,260,80))
    tag=q('[data-module-port="@marker_1"]')
    expect(tag.locator("[data-role=tag-label]")).to_have_text("rst")
    expect(q("[data-tag-preview]")).to_have_count(0)
    state=project()
    mr=state["net_markers"]["top"]["@marker_1"]
    assert mr["label"]=="rst" and mr["width"]==1 and not mr["ends"] and abs(mr["xy"][0]-315)<=2 and abs(mr["xy"][1]-125)<=2, mr
    assert state["design"]==original["design"] and routes(page)==old_routes
    assert state["revision"]==original["revision"]+1
    page.reload()
    expect(tag).to_be_attached()
    page.keyboard.press("Control+z")
    expect(tag).not_to_be_attached()
    assert project()["design"]==original["design"]
    print("PASS Dock TAG pointer preview, position freeze, invalid hit + cancel, signal binding, netlist unchanged, reload and undo",flush=True)

if __name__=="__main__":run(fixture,check)
