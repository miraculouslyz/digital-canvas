"""A literal 90-degree corner is a legal attachment, unlike a different-net crossing."""
import json
from offline_feed_endpoint_browser import fixture as shared, SELECTED, CHILD
from route_drag_browser import run, routes, screen, points, expect

NEW = '[["p","rst","rst"],["c","new_load","R"]]'
CORNER = (380, 490)

def fixture():
    p = shared()
    p["design"]["modules"]["top"]["cells"]["new_load"] = dict(
        type="block", hide_name=0, attributes={}, parameters={},
        connections={"R":[]}, port_directions={"R":"input"})
    p["positions"]["top"]["new_load"] = [710,494]
    return p

def check(page, mode, project):
    if mode == "live": return
    if mode == "offline": page.locator("#offlineArrange").click()
    page.locator("[data-route]").first.wait_for(state="attached")
    baseline=routes(page)
    assert CORNER in points(baseline[SELECTED])
    if mode == "rtl":
        base=project()
        page.locator("#wire").click()
        page.mouse.click(*screen(page,380,167))
        expect(page.locator("#status")).to_contain_text("不同网络的线重叠")
        assert project()==base
        page.mouse.click(*screen(page,*CORNER))
        expect(page.locator("#status")).to_contain_text("rst")
        pin=page.locator("[data-wire-pin-key]").filter(has=page.locator('[data-role="terminal-mark"]')).locator("xpath=self::*").all()
        pin=next(p.locator('[data-role="terminal-mark"]') for p in pin if json.loads(p.get_attribute("data-wire-pin-key"))==["c","new_load","R"])
        pin.click(force=True)
        expect(page.locator("#status")).to_contain_text("已连接")
        after=routes(page)
        assert points(after[NEW])[0]==CORNER,after.get(NEW)
        assert all(after[k]==d for k,d in baseline.items())
        edited=project()
        assert edited["revision"]==base["revision"]+1
        assert edited["wire_junctions"]["top"][NEW]["anchor"]==list(CORNER)
        page.reload()
        page.locator("[data-route]").first.wait_for(state="attached")
        assert routes(page)==after
    else:
        path=points(baseline[CHILD])
        a,b=path[-2:]
        page.mouse.click(*screen(page,a[0]+(b[0]-a[0])/2,a[1]+(b[1]-a[1])/2))
        grip=page.locator('[data-wire-end-hit="source"]')
        expect(grip).to_have_count(1)
        g=grip.bounding_box()
        page.mouse.move(g["x"]+g["width"]/2,g["y"]+g["height"]/2)
        page.mouse.down()
        page.mouse.move(*screen(page,*CORNER),steps=8)
        expect(page.locator("[data-wire-end-preview] circle")).to_have_attribute("visibility","visible")
        page.mouse.up()
        expect(page.locator("#status")).to_contain_text("已移动 T 形接点")
        after=routes(page)
        assert points(after[CHILD])[0]==CORNER,after[CHILD]
        assert all(after[k]==d for k,d in baseline.items() if k!=CHILD)
    print(mode,"PASS literal corner, fixed peers",flush=True)

if __name__ == "__main__":
    run(fixture,check)
