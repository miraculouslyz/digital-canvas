from route_drag_browser import expect,run,screen
from tag_bit_select_browser import fixture

def check(page,mode,project):
    if mode!="rtl": return
    original=project()
    q=page.locator
    wire=q('#canvas path[data-route]').first
    def open_picker():
        q("#placeTag").click()
        page.mouse.click(*screen(page,310,200))
        xy=wire.evaluate("""el=>{const p=el.getPointAtLength(el.getTotalLength()/2).matrixTransform(el.getScreenCTM());return [p.x,p.y]}""")
        page.mouse.click(*xy)
        d=q("#tagBitPicker");expect(d).to_be_visible()
        expect(d.locator("input")).to_have_count(0)
        return d
    d=open_picker()
    expect(d.locator(".tag-bit-range")).to_contain_text("[11:4]")
    expect(d.locator("[data-tag-bit]")).to_have_count(8)
    d.locator('[data-tag-bit="11"]').click()
    d.locator('[data-tag-bit="9"]').click(modifiers=["Shift"])
    d.locator('[data-tag-bit="5"]').click()
    expect(d.locator(".tag-bit-summary")).to_have_text("已选 4 / 8 位")
    d.get_by_role("button",name="绑定所选位").click()
    first=q('[data-module-port="@marker_1"] [data-role="tag-label"]')
    expect(first).to_have_text("{data[11:9],data[5]} (4 bit)")
    assert project()["design"]==original["design"]
    d=open_picker()
    d.locator('[data-tag-bit="4"]').click()
    d.get_by_role("button",name="清空").click()
    expect(d.get_by_role("button",name="绑定所选位")).to_be_disabled()
    d.get_by_role("button",name="绑定整根").click()
    expect(q('[data-module-port="@marker_2"]')).to_be_attached()
    assert project()["net_markers"]["top"]["@marker_2"]["width"]==8
    d=open_picker()
    d.get_by_role("button",name="取消").click()
    expect(q("#tagBitPicker")).to_have_count(0)
    assert len(project()["net_markers"]["top"])==2
    assert project()["design"]==original["design"]
    print("PASS mouse-only bit selection, range, sparse, full bus, clear and cancel",flush=True)
if __name__=="__main__": run(fixture,check)
