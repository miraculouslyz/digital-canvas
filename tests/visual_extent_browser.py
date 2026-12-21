"""Regression for stale Fit/SVG envelopes after reversible incremental KDB moves."""
import time
from pathlib import Path
from xml.etree import ElementTree as ET
from playwright.sync_api import expect
from route_drag_browser import circuit, routes, run


def sample():
    p = circuit()
    p["figures"] = {"top": {"guide": dict(kind="rect", x=-110, y=-120, width=47,
                height=64, stroke=3, style="solid", color="#334455", text="")}}
    return p


def downloaded_bounds(page):
    old = page.locator("#canvas").get_attribute("viewBox")
    with page.expect_download() as result:
        # Button may live under its dock dropdown.
        page.locator("#exportSVG").evaluate("e=>e.click()")
    root = ET.fromstring(Path(result.value.path()).read_bytes())
    assert page.locator("#canvas").get_attribute("viewBox") == old, "export changed zoom or pan"
    box = tuple(map(float,root.attrib["viewBox"].split()))
    assert int(root.attrib["width"]) >= box[2] and int(root.attrib["height"]) >= box[3]
    return box


def check(page, mode, project):
    expect(page.locator("#canvas [data-route]")).to_have_count(15)
    src = project()["revision"]
    page.locator("#fit").evaluate("e=>e.click()")
    start = downloaded_bounds(page)
    if page.locator('[data-figure="guide"]').count():
        assert start[0] <= -110 and start[1] <= -120, (mode,start)
    if mode != "offline":
        print("PASS",mode,"SVG export at original envelope",start,flush=True)
        return
    expect(page.locator('[data-figure="guide"]')).to_have_count(1)
    page.locator("#offlineArrange").click()
    original = routes(page)
    first = page.locator("#canvas [data-route]").first.element_handle()
    cell = page.locator('[data-cell="sibling"] [data-hit="cell"]').first
    page.locator("#smartGuide").evaluate("e=>{e.checked=false;e.dispatchEvent(new Event('change'));}")
    page.locator("#canvas").evaluate("e=>window.originalFit=e.getAttribute('viewBox')")
    for _ in range(6):
        page.locator("#zoomOut").evaluate("e=>e.click()")
    def slide(world):
        start = cell.bounding_box()
        x, y = start["x"] + start["width"] * .58, start["y"] + start["height"] * .55
        scale = page.locator("#canvas").evaluate("e=>e.getScreenCTM().a")
        dest = x + world * scale
        assert page.evaluate("([x,y])=>!!document.elementFromPoint(x,y)?.closest('[data-cell=sibling]')",[x,y]), (x,y)
        page.mouse.move(x,y); page.mouse.down()
        page.mouse.move(dest,y,steps=4); page.mouse.up()
        expect(page.locator("#status")).to_contain_text("已移动对象")
        assert first.evaluate("e=>e.isConnected"), "movement unnecessarily rebuilt SVG"
    before = time.perf_counter()
    slide(850)
    far = downloaded_bounds(page)
    assert far[2] > start[2] + 450, (start,far)
    slide(-850)
    restored = downloaded_bounds(page)
    assert max(abs(a-b) for a,b in zip(start,restored)) < 2, (start,far,restored)
    page.locator("#fit").evaluate("e=>e.click()")
    cameras=page.locator("#canvas").evaluate("e=>[window.originalFit,e.getAttribute('viewBox')].map(s=>s.split(' ').map(Number))")
    assert max(abs(a-b) for a,b in zip(*cameras)) < 3, cameras
    assert routes(page) == original
    assert project()["revision"] == src
    print("PASS offline gate far/back; current SVG + Fit + negative annotation; no rerender/writes:",
          start,far,restored,round(time.perf_counter()-before,2),"s",flush=True)


if __name__=="__main__":
    run(sample,check)
