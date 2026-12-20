"""Real pointer: pull the selected shared reset trunk up; original tees follow."""
from free_routes_browser import fixture, TRUNK, BRANCH, run, expect, points, screen, snapshot

def exercise(page, mode, project):
    opened=project()
    if mode=="offline":
        page.locator("#offlineArrange").click()
    expect(page.locator("[data-route]")).to_have_count(31)
    before, dots = snapshot(page)
    a=screen(page,280,80)
    b=screen(page,280,55)
    page.mouse.click(*a)
    page.mouse.move(*a)
    page.mouse.down()
    page.mouse.move(*b,steps=8)
    ghost=page.locator("[data-route-preview]")
    if mode=="live":
        expect(ghost).to_have_count(0)
        page.mouse.up()
        assert snapshot(page)==(before,dots)
        return
    expect(ghost).to_have_attribute("data-valid","true")
    assert ghost.get_attribute("d").count("M ")>1
    assert snapshot(page)==(before,dots)
    page.mouse.up()
    expect(ghost).to_have_count(0)
    expect(page.locator('[data-route]').first).to_be_visible()
    page.wait_for_function("""old=>[...document.querySelectorAll('[data-route]')].some(e=>e.dataset.route===old[0]&&e.getAttribute('d')!==old[1])""",arg=[TRUNK,before[TRUNK]])
    after,marks=snapshot(page)
    assert set(after)==set(before)
    mods={k for k in before if before[k]!=after[k]}
    assert TRUNK in mods and BRANCH in mods, (mode,mods)
    for k in mods-{TRUNK}:
        old,new=points(before[k]),points(after[k])
        assert old[0][0]==new[0][0] and abs(new[0][1]-55)<.01 and old[0][1]==80, (k,old,new)
        assert old[1:]==new[1:], (k,old,new)
    assert len(marks)==len(dots)
    for k in mods-{TRUNK}:
        old=points(before[k])[0]
        new=points(after[k])[0]
        assert list(old) in dots and list(new) in marks and list(old) not in marks, (k,old,new,marks)
    assert not page.locator("[data-route-fallback],[data-route-blocked]").count()
    if mode=="rtl":
        assert project()["design"]==opened["design"]
        assert project()["revision"]==opened["revision"]+1
        page.reload()
        expect(page.locator("[data-route]")).to_have_count(31)
        assert snapshot(page)==(after,marks)
    for redo,want in [(False,(before,dots)),(True,(after,marks))]:
        if mode=="rtl":
            page.keyboard.press("Control+y" if redo else "Control+z")
        else:
            page.locator("#offlineRedo" if redo else "#offlineUndo").click()
        page.wait_for_function("""wanted=>[...document.querySelectorAll('[data-route]')].every(e=>e.getAttribute('d')===wanted[e.dataset.route])""",arg=want[0])
        assert snapshot(page)==want
    print(mode,"PASS moved",len(mods)-1,"real tees and their first segment; other paths and all pins unchanged",flush=True)

if __name__=="__main__":
    run(fixture,exercise)
