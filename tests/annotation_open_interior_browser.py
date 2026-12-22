"""A rectangle around a cell leaves the cell selectable and draggable."""
from route_drag_browser import circuit, expect, run, screen

def fixture():
    p=circuit()
    p["figures"]={"top":{"frame":dict(kind="rect",x=456,y=413,width=218,height=164,stroke=2,style="dash",text="")}}
    return p

def check(page,mode,project):
    if mode=="live": return
    q=page.locator
    if mode=="offline":q("#offlineArrange").click()
    q("#smartGuide").evaluate("e=>{e.checked=false;e.dispatchEvent(new Event('change'));}")
    figure=q('[data-figure="frame"]')
    expect(figure).to_be_attached()
    cell=q('[data-cell="branch"]')
    old=project()
    def px(a):return screen(page,*a)
    def target(a,selector):
        return page.evaluate("([p,s])=>Boolean(document.elementFromPoint(...p)?.closest(s))",[px(a),selector])
    assert target((517,465),'[data-cell="branch"]')
    assert target((550,413),'[data-figure-outline-hit]')
    page.mouse.click(*px((517,465)))
    expect(q("#selection h3")).to_contain_text("branch")
    def drag(a,b):
        page.mouse.move(*px(a));page.mouse.down();page.mouse.move(*px(b),steps=7);page.mouse.up()
    drag((517,465),(547,482))
    if mode=="rtl":
        expect(q("#status")).to_contain_text("已保存")
        assert project()["positions"]["top"]["branch"]==[509,460],project()["positions"]["top"]["branch"]
    else:
        expect(q("#status")).to_contain_text("已移动对象")
        expect(cell).to_have_attribute("transform","translate(30 17)")
    assert project()["figures"]["top"]["frame"]==old["figures"]["top"]["frame"]
    assert project()["design"]==old["design"]
    page.mouse.click(*px((540,413)))
    expect(q("#selection h3")).to_contain_text("矩形 · 标注")
    if mode=="rtl":
        q("#wire").click()
        assert not target((540,413),'[data-figure]')
    with page.expect_download() as png:
        q("#exportSVG").evaluate("e=>e.click()")
    svg=png.value.path().read_text(encoding="utf-8")
    assert "data-figure-outline-hit" not in svg and 'data-figure="frame"' in svg
    print("PASS",mode,"dashed border can be selected; cell inside moves alone, no extra hit ring in SVG",flush=True)
if __name__=="__main__":run(fixture,check)
