"""Real pointer regression for the offline endpoint on an overlapping feed."""
from route_drag_browser import circuit, routes, run, screen, points, expect

RESET = ["p", "rst", "rst"]

def key(port):
    return '[["p","rst","rst"],["c","'+port+'","R"]]'

SELECTED, PEER, CHILD = map(key, ("branch", "trunk", "sibling"))

def fixture():
    p = circuit()
    p["wire_tracks"] = {"top": {
        SELECTED: dict(first="h", tracks=[380,490], free=True),
        PEER: dict(first="h", tracks=[740], free=True)}}
    p["wire_junctions"] = {"top": {
        CHILD: {"trunk": [RESET, ["c","branch","R"]], "anchor":[250,80]}}}
    return p

def test(page, mode, project):
    grip = page.locator('[data-wire-end-handle="source"] [data-wire-end-hit="source"]')
    if mode == "live":
        page.mouse.click(*screen(page,420,490))
        expect(grip).to_have_count(0)
        return
    if mode != "offline":
        return
    page.locator("#offlineArrange").click()
    expect(page.locator("[data-route]")).to_have_count(15)
    before = routes(page)
    pins = lambda: page.locator("[data-role=terminal-mark]").evaluate_all("rows=>rows.map(e=>e.outerHTML)")
    dots = lambda: points(" ".join(page.locator("[data-wire-junction]").evaluate_all(
        "rows=>rows.map(e=>'M '+e.getAttribute('cx')+' '+e.getAttribute('cy'))")))
    terminals = pins()
    assert (250,80) in dots()
    assert points(before[SELECTED])[:2] == [(154.325,80),(380,80)]
    assert points(before[PEER])[:2] == [(154.325,80),(750.75,80)]
    assert points(before[CHILD])[0] == (250,80)
    def drag(origin, dest, snap=True):
        page.mouse.click(*screen(page,*origin))
        expect(grip).to_have_count(1)
        b=grip.bounding_box()
        a=(b["x"] + b["width"]/2,b["y"] + b["height"]/2)
        page.mouse.move(*a)
        page.mouse.down()
        page.mouse.move(*screen(page,*dest),steps=8)
        expect(page.locator("[data-wire-end-preview] circle")).to_have_attribute("visibility","visible" if snap else "hidden")
        page.mouse.up()
        expect(page.locator("[data-wire-end-preview]")).to_have_count(0)
    drag((420,490),(313,80))
    expect(page.locator("#status")).to_contain_text("已移动 T 形接点")
    after=routes(page)
    assert abs(points(after[SELECTED])[0][0]-313)<.01 and points(after[SELECTED])[0][1]==80
    assert points(after[SELECTED])[-1] == points(before[SELECTED])[-1]
    assert before.keys()==after.keys()
    assert all(before[k]==after[k] for k in before.keys()-{SELECTED}) and pins()==terminals
    assert (250,80) in dots() and any(abs(x-313)<.01 and y==80 for x,y in dots())
    # Another net must not be used as a snap target.
    drag((420,490),(235,167),False)
    assert routes(page)==after and pins()==terminals
    page.locator("#offlineUndo").click()
    assert routes(page)==before and pins()==terminals
    page.locator("#offlineRedo").click()
    assert routes(page)==after and pins()==terminals
    for scope in ("top.child","top"):
        page.locator(f'[data-live-scope="{scope}"] .hierarchy-label').first.click()
        expect(page.locator("#scopePath")).to_have_text(scope)
    assert routes(page)==after and pins()==terminals
    print("PASS offline endpoint reanchor, unchanged pinned peer geometry, different-net and sole-feed protection, undo/redo and scope return",flush=True)

if __name__ == "__main__":
    run(fixture,test)
