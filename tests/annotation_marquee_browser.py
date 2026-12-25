"""Regression: a marquee within a surrounding annotation must not select it."""
from route_drag_browser import circuit, expect, run, screen

def fixture():
    p=circuit()
    p["figures"]={"top":{"frame":dict(kind="rect",x=410,y=390,width=540,height=350,stroke=2,style="dash",text="")}}
    return p

def check(page,mode,project):
    if mode!="rtl": return
    q=page.locator
    expect(q('[data-cell="branch"]')).to_be_attached()
    q("#smartGuide").evaluate("e=>{e.checked=false;e.dispatchEvent(new Event('change'));}")
    def drag(a,b):
        page.mouse.move(*screen(page,*a));page.mouse.down();page.mouse.move(*screen(page,*b),steps=9);page.mouse.up()
    def selected():
        return set(q("[data-alignment-selection]").evaluate_all("els=>els.map(e=>e.dataset.alignmentSelection)"))
    before=project()
    drag((450,435),(900,710))
    assert selected()=={"branch","sibling"},selected()
    # Crossing only part of the border is also insufficient to select it.
    drag((395,435),(900,710))
    assert selected()=={"branch","sibling"},selected()
    drag((517,465),(547,482))
    expect(q("#status")).to_contain_text("已保存")
    after=project()
    for cell in ("branch","sibling"):
        assert after["positions"]["top"][cell]==[before["positions"]["top"][cell][0]+30,before["positions"]["top"][cell][1]+17]
    assert after["figures"]==before["figures"]
    assert after["design"]==before["design"]
    page.keyboard.press("Control+z")
    expect(q("#status")).to_contain_text("已撤销")
    assert project()["positions"]==before["positions"]
    # Deliberately include the entire outline: should still allow marquee selection.
    drag((395,375),(965,755))
    assert {"frame","branch","sibling"}.issubset(selected()),selected()
    # Selecting the dashed border directly must also still work.
    page.mouse.click(*screen(page,395,375))
    page.mouse.click(*screen(page,420,390))
    expect(q("#selection h3")).to_contain_text("矩形 · 标注")
    drag((420,390),(450,407))
    expect(q("#status")).to_contain_text("已保存")
    f=project()["figures"]["top"]["frame"]
    assert abs(f["x"]-440)<.01 and abs(f["y"]-407)<.01,f
    assert project()["positions"]==before["positions"]
    print("PASS: interior marquee excludes frame; group move and undo preserve wiring; full enclosure and direct border drag work",flush=True)

if __name__=="__main__": run(fixture,check)
