"""Real pointer gestures against synthetic RTL, a generated ZIP and a mock live service."""
import json
from playwright.sync_api import expect
from route_drag_browser import BRANCH, circuit, engine, handle_box, points, routes, run, screen, vertical

ALT = BRANCH.replace('"R"', '"Alt"')
MANUAL = '[["p","D10","D10"],["c","dense","D10"]]'
NEAR = '[["p","D02","D02"],["c","dense","D02"]]'


def sample():
    p = circuit()
    modules = p["design"]["modules"]
    cells = modules["top"]["cells"]
    p["port_positions"]["top"]["D02"][1] = 197
    p["wire_tracks"] = {"top": {MANUAL: dict(first="h", tracks=[200, 358, 322])}}
    modules["rx"] = {**engine.pad(), "ports": {n:dict(direction="input", bits=[40+i])
                                                for i, n in enumerate(["R", "Alt"])}}
    cells["branch"]["type"] = "rx"
    cells["bank"] = {**cells["sibling"], "connections": {"R"+str(i):[2] for i in range(16)},
                     "port_directions": {"R"+str(i):"input" for i in range(16)}}
    p["positions"]["top"]["bank"] = [745, 128]
    return p


def snapshot(page):
    dots = page.locator("[data-wire-junction]").evaluate_all(
        "els=>els.map(e=>[+e.getAttribute('cx'),+e.getAttribute('cy')])")
    return routes(page), sorted(dots)


def check(page, mode, project):
    expect(page.locator("[data-route]")).to_have_count(31)
    before = snapshot(page)
    assert len(before[1]) == 18
    assert len(points(before[0][MANUAL])) == 6
    x = vertical(before[0][BRANCH])
    occupied = points(before[0][NEAR])[1][0]
    assert x == 414.75 and occupied == 307.866
    fixed = {k:v for k,v in before[0].items() if k != BRANCH}
    fixed_dots = [p for p in before[1] if p != [x,80]]
    assert len(fixed) == 30 and len(fixed_dots) == 17
    mouse, start = page.mouse, screen(page,x,257)
    preview = page.locator("[data-route-preview]")

    def state(target, vertex=None):
        paths, dots = snapshot(page)
        assert set(paths) == set(fixed) | {target}
        for k, old in fixed.items():
            assert paths[k] == old, (mode, k, old, paths[k])
        for p in fixed_dots:
            assert dots.count(p) == 1, (p,dots)
        assert not page.locator("[data-route-blocked]").count()
        if vertex is not None:
            assert abs(vertical(paths[target])-vertex) < .01
        assert len(dots) in (len(fixed_dots), len(fixed_dots)+1)
        return paths, dots

    def drag(a, b, valid=None):
        orig = snapshot(page)
        mouse.move(*a)
        mouse.down()
        mouse.move(*b, steps=6)
        if valid is not None:
            expect(preview).to_have_attribute("data-valid",str(valid).lower(),timeout=1500)
        assert snapshot(page) == orig
        mouse.up()
        expect(preview).to_have_count(0)

    if mode != "rtl":
        mouse.click(*start)
        drag(start,screen(page,365,257))
        assert snapshot(page) == before
        assert not page.locator("[data-route-handle],[data-wire-end-handle]").count()
        if mode == "live":
            expect(page.locator("#offlineArrange")).to_be_hidden()
            print("live: no writes, handles or geometry change")
            return
        page.locator("#offlineArrange").click()

    # Shared-trunk drag is covered by follow_trunk_browser.py.
    mouse.click(*start)
    drag(start,screen(page,365,257),True)
    expect(page.locator("#selection .wire-inspector-types")).to_contain_text("手动 T 形分支" if mode=="rtl" else "手动走线")
    first = state(BRANCH,365)
    assert first[0][BRANCH] != before[0][BRANCH]
    if mode == "rtl":
        expect(page.locator("#status")).to_contain_text("已保存")
        assert project()["revision"] == 1 and project()["design"] == sample()["design"]

        def load():
            h = page.locator('[data-wire-end-hit="load"]')
            expect(h).to_have_count(1)
            return h.evaluate("e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}")

        # A load cannot be dropped onto another net or an occupied input.
        drag(load(), screen(page,450.75,247))
        expect(page.locator("#status")).to_contain_text("没有落到兼容")
        assert project()["revision"] == 1 and snapshot(page) == first
        drag(load(), screen(page,474.375,510))
        dialog = page.locator("dialog[open]")
        expect(dialog).to_contain_text("只修改这条线")
        assert project()["revision"] == 1
        dialog.locator("[type=submit]").click()
        expect(page.locator("#status")).to_contain_text("已更换所选线的终点")
        target = ALT
        saved = project()
        expected = sample()["design"]
        expected["modules"]["top"]["cells"]["branch"]["connections"] = {"Alt":[2]}
        assert saved["revision"] == 2 and saved["design"] == expected
        assert saved["wire_tracks"]["top"] == sample()["wire_tracks"]["top"]
        expect(page.locator("[data-selected-wire]")).to_have_attribute("data-route",ALT)
    else:
        h = page.locator('[data-wire-end-hit="source"]')
        expect(h).to_have_count(1)
        expect(page.locator('[data-wire-end-hit="load"]')).to_have_count(0)
        def grip():
            return h.evaluate("e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}")
        assert page.evaluate("p=>!!document.elementFromPoint(...p).closest('[data-wire-end-handle]')",grip())
        drag(grip(),screen(page,230,247))
        assert snapshot(page) == first
        assert not page.locator("dialog[open]").count()
        drag(grip(),screen(page,345,80))
        assert routes(page)[BRANCH] != first[0][BRANCH]
        assert not page.locator("dialog[open]").count()
        # Shared runner verifies no engineering writes or snapshot mutations.
        target = BRANCH
    second = state(target)
    print(mode, "endpoint", second[0][target])
    assert second != first
    expect(page.locator('[data-route-handle][data-route-axis="0"]').first).to_be_visible()
    # No reselection. The same branch must be draggable immediately.
    drag(screen(page,vertical(second[0][target]),257),screen(page,390,257),True)
    expect(page.locator("#selection .wire-inspector-types")).to_contain_text("手动 T 形分支" if mode=="rtl" else "手动走线")
    if mode == "rtl":
        expect(page.locator("#status")).to_contain_text("已保存")
        assert project()["revision"] == 3 and project()["design"] == expected
        assert set(project()["wire_tracks"]["top"]) == {MANUAL}
        assert project()["wire_junctions"]["top"][ALT]["trunk"]==json.loads(BRANCH.replace('"branch"','"trunk"'))
    third = state(target,390)
    if mode == "rtl":
        page.reload()
        expect(page.locator("[data-route]")).to_have_count(31)
        assert snapshot(page) == third
    else:
        for scope, goal in [("top.child",before),("top",third)]:
            page.locator(f'[data-live-scope="{scope}"] .hierarchy-label').first.click()
            expect(page.locator("#scopePath")).to_have_text(scope)
            assert snapshot(page) == goal
        page.locator("#liveReroute").click()
        expect(page.locator("#status")).to_contain_text("已按当前位置重新布线")
        assert routes(page)[MANUAL] != before[0][MANUAL]
        page.locator("#offlineUndo").click()
        assert snapshot(page) == third

    for i, goal in enumerate([second,first,before,first,second,third]):
        redo = i>=3
        if mode == "rtl":
            page.keyboard.press("Control+y" if redo else "Control+z")
            page.wait_for_function("""expected=>[...document.querySelectorAll('[data-route]')].every(
                e=>e.getAttribute('d')===expected[e.dataset.route]) && document.querySelectorAll('[data-route]').length===31""",
                arg=goal[0])
            expect(page.locator("#status")).to_contain_text("已重做" if redo else "已撤销")
            assert project()["revision"] == i+4
            assert project()["design"] == (expected if ALT in goal[0] else sample()["design"])
        else:
            page.locator("#offlineRedo" if redo else "#offlineUndo").click()
        assert snapshot(page) == goal, (mode,i)
        state(ALT if ALT in goal[0] else BRANCH)
    print(mode,"PASS 30 fixed SVG paths and 17 fixed dots, stable peers, segment / endpoint / segment, restore, 3 undo + 3 redo")


def sticky():
    p = sample()
    p["wire_tracks"]["top"][BRANCH] = dict(first="h", tracks=[452.5])
    return p


def recover(page, mode, project):
    if mode == "live":
        return
    expect(page.locator("[data-route]")).to_have_count(31)
    if mode == "offline":
        page.locator("#offlineArrange").click()
    before = snapshot(page)
    assert vertical(before[0][BRANCH]) == 452.5
    page.mouse.click(*screen(page,452.5,128))
    grip = page.locator('[data-route-handle][data-route-axis="0"]').first
    expect(grip).to_be_visible()
    r = handle_box(page)
    assert 21 <= r["width"] <= 23, r
    x,y = r["x"] + r["width"]/2, r["y"] + r["height"]/2
    page.mouse.move(x,y)
    page.mouse.down()
    page.mouse.move(x+screen(page,365,257)[0]-screen(page,452.5,257)[0],y,steps=6)
    expect(page.locator("[data-route-preview]")).to_have_attribute("data-valid","true")
    page.mouse.up()
    expect(page.locator("#status")).to_contain_text("已保存" if mode=="rtl" else "已调整线段")
    paths, dots = snapshot(page)
    assert abs(vertical(paths[BRANCH])-365) < .01
    assert [k for k in paths if paths[k]!=before[0][k]] == [BRANCH]
    assert [p for p in dots if p not in before[1]] == [[vertical(paths[BRANCH]),80]]
    assert [p for p in before[1] if p not in dots] == [[452.5,80]]
    if mode=="rtl":
        page.keyboard.press("Control+z")
        expect(page.locator("#status")).to_contain_text("已撤销")
    else:
        page.locator("#offlineUndo").click()
    assert snapshot(page) == before
    print(mode,"PASS pre-existing x=452.5 pin overlap recovered via grip and undone")


if __name__ == "__main__":
    run(sample,check)
    run(sticky,recover)
