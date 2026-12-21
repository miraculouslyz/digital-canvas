"""Free orthogonal drags in an isolated real browser. No existing project is opened."""
import json
from fixed_routes_browser import (BRANCH, NEAR, MANUAL, sample, snapshot, screen,
                                  run, expect, vertical, points)

TRUNK = BRANCH.replace('"branch"', '"trunk"')
DATA = NEAR.replace("D02", "D00")


def fixture():
    p = sample()
    p["design"]["modules"]["top"]["cells"]["dense"]["port_directions"]["NC"] = "input"
    # Leave enough room to grab the private tail beyond the last shared tee.
    p["positions"]["top"]["trunk"][0] += 120
    return p


def exercise(page, mode, project):
    if mode == "live":
        return
    if mode == "offline":
        page.locator("#offlineArrange").click()
    expect(page.locator("[data-route]")).to_have_count(31)
    nc=page.locator('[aria-label="引脚 NC"] [data-role="terminal-mark"]')
    expect(nc).to_have_count(1)
    assert nc.get_attribute("stroke-dasharray")
    original = snapshot(page)
    paths, dots = original
    assert len(dots) == 18
    x, y = vertical(paths[BRANCH]), 257
    occupied = points(paths[NEAR])[1][0]
    print(mode,"baseline",x,occupied,paths[TRUNK],flush=True)
    assert x == 414.75 and occupied == 307.866
    assert points(paths[DATA]) == [(154.325,167),(450.75,167)]
    base = fixture()["design"]
    mouse = page.mouse
    preview = page.locator("[data-route-preview]")

    def gesture(key, start, end):
        assert snapshot(page)==original
        a,b = screen(page,*start),screen(page,*end)
        mouse.click(*a)
        mouse.move(*a)
        mouse.down()
        mouse.move(*b,steps=5)
        expect(preview).to_have_attribute("data-valid","true")
        assert snapshot(page)==original
        predicted=preview.get_attribute("d")
        mouse.up()
        expect(preview).to_have_count(0)
        expect(page.locator("#status")).to_contain_text("已保存" if mode=="rtl" else "已调整线段")
        changed,marks=snapshot(page)
        assert set(changed)==set(paths)
        assert [k for k in paths if paths[k]!=changed[k]]==[key]
        assert changed[key]==predicted, (predicted,changed[key])
        assert not page.locator("[data-route-fallback],[data-route-blocked]").count()
        if mode=="rtl":
            saved=project()
            assert saved["design"]==base
            if key==BRANCH:
                assert saved["wire_junctions"]["top"][key]["trunk"]==json.loads(TRUNK)
                assert set(saved["wire_tracks"]["top"])=={MANUAL}
            else:
                assert saved["wire_tracks"]["top"][key]["free"] is True
                assert set(saved["wire_tracks"]["top"])=={MANUAL,key}
        return changed,marks

    def verify(changed):
        if mode=="rtl":
            page.reload()
            expect(page.locator("[data-route]")).to_have_count(31)
        else:
            for scope in ("top.child","top"):
                page.locator(f'[data-live-scope="{scope}"] .hierarchy-label').first.click()
                expect(page.locator("#scopePath")).to_have_text(scope)
                if scope=="top.child":
                    assert snapshot(page)==original
        assert snapshot(page)==changed
        assert nc.get_attribute("stroke-dasharray")
        for redo,goal in [(False,original),(True,changed),(False,original)]:
            if mode=="rtl":
                page.keyboard.press("Control+y" if redo else "Control+z")
                expect(page.locator("#status")).to_contain_text("已重做" if redo else "已撤销")
                assert project()["design"]==base
            else:
                page.locator("#offlineRedo" if redo else "#offlineUndo").click()
            assert snapshot(page)==goal

    # The D02 elbow, a 5-unit gap, the old channel margin, an unconnected
    # pin and its glyph, the real module boundary, and through the body.
    for pos in [occupied,occupied+5,427.5,449.75,450.75,452.5,459,460,475]:
        changed,marks=gesture(BRANCH,(x,y),(pos,y))
        new_x=vertical(changed[BRANCH])
        assert abs(new_x-pos)<.01, (pos,new_x)
        assert marks==sorted([p for p in dots if p!=[x,80]]+[[new_x,80]])
        verify((changed,marks))
        print(mode,"accepted x",pos,flush=True)

    # Passing across an existing foreign tee must neither erase it nor
    # create new dots where the horizontal leg overlaps the reset trunk.
    # Grid setting makes this an exact coincidence, immune to fractional
    # screen -> viewBox conversion. The wire itself is still mouse-dragged.
    page.locator("#gridSnap").evaluate("e=>{if (!e.checked) e.click()}")
    changed,marks=gesture(DATA,(245,167),(245,80))
    assert marks==dots
    overlaps=points(changed[DATA])
    assert any(a[1]==b[1]==80 and a[0]<x<b[0] for a,b in zip(overlaps,overlaps[1:]))
    verify((changed,marks))
    page.locator("#gridSnap").evaluate("e=>{if (e.checked) e.click()}")
    # The selected trunk has a truly shared prefix, followed by a free tail.
    changed,marks=gesture(TRUNK,(790,80),(790,49))
    jog=points(changed[TRUNK])
    assert marks==dots and len(jog)==6 and jog[1][0]>720.75 and abs(jog[2][1]-49)<.01, jog
    verify((changed,marks))
    print(mode,"PASS 11 manual placements, reload or return, undo/redo, 30 stable peers, no false dots")


if __name__=="__main__":
    run(fixture,exercise)
