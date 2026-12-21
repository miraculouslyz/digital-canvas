"""Custom wire opacity is persisted and exported without changing the netlist."""
from xml.etree import ElementTree as ET
from route_drag_browser import circuit, expect, run

def check(page, mode, project):
    if mode != "rtl":
        return
    l = page.locator
    edge = l("#canvas [data-route]").first
    expect(edge).to_have_attribute("opacity", "0.86")
    initial = project()
    l("#settings").click()
    l("#wireOpacityPercent").fill("63")
    l("#wireOpacityPercent").press("Tab")
    l('#settingsForm button[type=submit]').click()
    expect(edge).to_have_attribute("opacity", "0.63")
    with page.expect_download() as grab:
        l("#exportSVG").evaluate("b=>b.click()")
    strokes = [e.get("opacity") for e in ET.parse(grab.value.path()).iter() if e.get("data-route")]
    assert len(strokes) > 10 and set(strokes) == {"0.63"}, strokes
    page.reload()
    expect(edge).to_have_attribute("opacity", "0.63")
    l("#settings").click()
    l("#applyUniformWires").click()
    expect(edge).to_have_attribute("opacity", "0.63")
    l("#resetWireOpacity").click()
    expect(edge).to_have_attribute("opacity", "1")
    l("#resetUniformWires").click()
    expect(edge).to_have_attribute("opacity", "0.86")
    assert project() == initial
    print("PASS normal/63% opacity, SVG, browser persistence, uniform and auto defaults, no project changes")

if __name__ == "__main__":
    run(circuit, check)
