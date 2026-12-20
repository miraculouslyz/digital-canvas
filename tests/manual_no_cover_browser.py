"""Real drag on a 32-bit feed with a dependent and no co-located support."""
import os
from pathlib import Path
from offline_feed_endpoint_browser import fixture as shared, SELECTED, PEER, CHILD
import route_drag_browser as browser
from route_drag_browser import routes, screen, points, expect

def fixture():
    p=shared()
    top=p["design"]["modules"]["top"]
    bits=list(range(70,102))
    top["ports"]["rst"]["bits"]=bits
    for name in ("trunk","branch","sibling"):
        top["cells"][name]["connections"]["R"]=bits
    p["wire_tracks"]["top"][PEER]["tracks"]=[220,130,700,80]
    return p

def drag_endpoint(page, start, finish):
    page.mouse.click(*screen(page,*start))
    grip=page.locator('[data-wire-end-hit="source"]')
    expect(grip).to_have_count(1)
    x,y=page.wait_for_function("""() => {
      const g=document.querySelector('[data-wire-end-hit="source"]');
      const b=g?.getBoundingClientRect();
      if(!b||!b.width)return false;
      const x=b.x+b.width/2,y=b.y+b.height/2;
      return document.elementFromPoint(x,y)===g?[x,y]:false;
    }""").json_value()
    page.mouse.move(x,y)
    page.mouse.down()
    page.mouse.move(*screen(page,*finish),steps=8)
    expect(page.locator("[data-wire-end-preview] circle")).to_have_attribute("visibility","visible")
    page.mouse.up()

def check(page, mode, project):
    if os.getenv("CANVAS_BASELINE") and mode!="offline": return
    if mode=="live":
        page.mouse.click(*screen(page,420,490))
        expect(page.locator("[data-wire-end-hit]")).to_have_count(0)
        return
    if mode=="offline": page.locator("#offlineArrange").click()
    expect(page.locator("[data-route]")).to_have_count(15)
    before=routes(page)
    assert (250,80)==points(before[CHILD])[0],before
    assert points(before[PEER])[:3]==[(154.325,80),(220,80),(220,130)],before[PEER]
    original=project()
    drag_endpoint(page,(420,490),(412,130))
    expect(page.locator("#status")).to_contain_text("已吸附" if mode=="rtl" else "已移动 T 形接点",timeout=2500)
    after=routes(page)
    assert abs(points(after[SELECTED])[0][0]-412)<.01,after
    assert points(after[SELECTED])[0][1]==130
    assert points(after[SELECTED])[-1]==points(before[SELECTED])[-1]
    assert points(after[CHILD])[1:]==points(before[CHILD])
    assert points(after[CHILD])[0]==points(before[PEER])[0]
    assert after.keys()==before.keys() and all(after[k]==before[k] for k in before if k not in (SELECTED,CHILD))
    assert project()["design"]==original["design"]
    if mode=="rtl":
        page.reload()
        expect(page.locator("[data-route]")).to_have_count(15)
        assert routes(page)==after
        page.keyboard.press("Control+z")
        expect(page.locator("#status")).to_contain_text("已撤销")
        assert routes(page)==before
    else:
        page.locator("#offlineUndo").click()
        assert routes(page)==before
        page.locator("#offlineRedo").click()
        assert routes(page)==after
        page.locator('[data-live-scope="top.child"] .hierarchy-label').first.click()
        expect(page.locator("#scopePath")).to_have_text("top.child")
        page.locator('[data-live-scope="top"] .hierarchy-label').first.click()
        expect(page.locator("#scopePath")).to_have_text("top")
        assert routes(page)==after
    print(mode,"PASS 32-bit true shared feed, old branch and pins stay connected, other paths unchanged",flush=True)
    if mode=="offline":
        page.locator("#offlineUndo").click()
        assert routes(page)==before
    # A descendant is a valid new visual target: keep its original feed,
    # then attach the edited route without forming a parent cycle.
    child_path=points(before[CHILD])
    a,b=child_path[1:3]
    drag_endpoint(page,(420,490),((a[0]+b[0])/2,a[1]))
    expect(page.locator("#status")).to_contain_text("已吸附" if mode=="rtl" else "已移动 T 形接点")
    rejoined=routes(page)
    assert points(rejoined[SELECTED])[0][1]==a[1]
    assert points(rejoined[CHILD])[1:]==child_path and len(points(rejoined[CHILD]))==len(child_path)+1
    assert project()["design"]==original["design"]
    if mode=="rtl":
        page.keyboard.press("Control+z")
        expect(page.locator("#status")).to_contain_text("已撤销")
    else:
        page.locator("#offlineUndo").click()
    assert routes(page)==before
    # Moving the head past a dependent's first short turn must still move.
    # The old branch retains its stem when the tee cannot follow naturally.
    page.mouse.click(*screen(page,420,490))
    start, finish=screen(page,235,80),screen(page,235,55)
    page.mouse.move(*start)
    page.mouse.down()
    page.mouse.move(*finish,steps=8)
    expect(page.locator("[data-route-preview]")).to_have_attribute("data-valid","true")
    page.mouse.up()
    expect(page.locator("#status")).to_contain_text("已保存" if mode=="rtl" else "已调整线段")
    new=routes(page)
    assert any(abs(y-55)<.01 for x,y in points(new[SELECTED])),new[SELECTED]
    assert points(new[CHILD])[1:]==child_path
    assert all(new[k]==before[k] for k in before if k not in (SELECTED,CHILD))
    assert project()["design"]==original["design"]
    print(mode,"PASS former descendant rejoin and shared segment moved beyond branch turn",flush=True)

if __name__ == "__main__":
    if os.getenv("CANVAS_BASELINE"):
        browser.ROOT=Path(os.environ["CANVAS_BASELINE"])
    browser.run(fixture,check)
