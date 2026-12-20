"""Assert interaction reuse and preservation of off-scope camera and routes."""
from playwright.sync_api import expect
from route_drag_browser import run, circuit, routes, screen
import json

def check(page,mode,project):
    expect(page.locator("[data-route]")).to_have_count(15)
    old=routes(page)
    page.evaluate("window.fixtureFirstWire = document.querySelector('[data-route]')")
    page.locator("#panTool").click()
    expect(page.locator("#canvas")).to_have_class("pan")
    page.locator("#pointer").click()
    assert page.evaluate("window.fixtureFirstWire === document.querySelector('[data-route]')")
    if mode=="live": return
    if mode=="offline":
        page.locator("#offlineArrange").click()
    page.locator("#figureTool").select_option("rect")
    assert page.evaluate("window.fixtureFirstWire === document.querySelector('[data-route]')")
    page.locator("#pointer").click()
    assert routes(page)==old
    if mode!="offline": return
    old_revision=project()["revision"]
    page.locator("#canvas").evaluate("""e=>e.dispatchEvent(new WheelEvent('wheel',
      {deltaY:-100, clientX:e.getBoundingClientRect().x+450, clientY:e.getBoundingClientRect().y+200,cancelable:true}))""")
    zoom=page.locator("#canvas").get_attribute("viewBox")
    assert zoom
    from_point=screen(page,498,470)
    to_point=screen(page,518,502)
    page.mouse.move(*from_point)
    page.mouse.down()
    page.mouse.move(*to_point,steps=8)
    page.mouse.up()
    expect(page.locator("#status")).to_contain_text("已移动对象")
    new=routes(page)
    assert page.evaluate("window.fixtureFirstWire === document.querySelector('[data-route]')")
    changed=[k for k in old if new[k]!=old[k]]
    assert changed and all(json.loads(k)[1][1]=="branch" for k in changed),changed
    assert project()["revision"]==old_revision
    page.locator("#offlineUndo").click()
    assert routes(page)==old
    page.locator("#offlineRedo").click()
    assert routes(page)==new
    for scope in ("top.child","top"):
        page.locator(f'[data-live-scope="{scope}"] .hierarchy-label').first.click()
        expect(page.locator("#scopePath")).to_have_text(scope)
    assert routes(page)==new
    assert page.locator("#canvas").get_attribute("viewBox")==zoom
    print("PASS mode switches preserve SVG; local branch move, undo/redo and camera retain exact untouched paths",flush=True)

if __name__=="__main__":
    run(circuit,check)
