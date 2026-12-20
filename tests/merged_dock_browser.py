"""Check both sides of the integration via real pointer and synthetic views."""
from playwright.sync_api import expect
from route_drag_browser import circuit, run


def check(page, mode, project):
    dock, grip = page.locator("#canvasDock"), page.locator("#dockGrip")
    expect(grip).to_be_visible()
    before = project()
    if mode == "rtl":
        page.locator("#figureTool").select_option("line")
        expect(page.locator("#figureTools")).to_have_attribute("data-active", "true")
        page.locator("#pointer").click()
        expect(page.locator("#figureTools")).to_have_attribute("data-active", "false")
        start = grip.bounding_box()
        x, y = start["x"] + start["width"] / 2, start["y"] + start["height"] / 2
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x + 95, y + 135, steps=10)
        page.mouse.up()
        expect(dock).to_have_attribute("data-dock-free","true")
        assert page.evaluate("localStorage.getItem('dc-dock-pos')") is not None
        page.reload()
        expect(dock).to_have_attribute("data-dock-free","true")
        restored = grip.bounding_box()
        assert abs(restored["y"] - start["y"] - 135) < 2
        grip.dblclick()
        expect(dock).not_to_have_attribute("data-dock-free","true")
        assert page.evaluate("localStorage.getItem('dc-dock-pos')") is None
    elif mode == "offline":
        page.locator("#offlineArrange").click()
        page.locator("#pictureStyleWire").click()
        line = page.locator("#pictureWirePreviewLine")
        page.locator("#pictureWireWidth").fill("4.5")
        page.locator("#pictureWirePattern").select_option("solid")
        expect(line).to_have_attribute("stroke-width","4.5")
        expect(line).not_to_have_attribute("stroke-dasharray","7 4")
        page.locator("#pictureWirePattern").select_option("dash")
        expect(line).to_have_attribute("stroke-dasharray","7 4")
        page.locator("#pictureWireStyleCancel").click()
    assert project()==before
    print(mode, "PASS integrated toolbar",flush=True)

if __name__ == "__main__":
    run(circuit,check)
