"""Real dock + batch-dialog TAG workflow for a nonzero-offset bus."""
from route_drag_browser import expect, run, screen
import engine

def fixture():
    p=engine.blank()
    m=p["design"]["modules"]["top"]
    for name,direction in (("data","input"),("bus_o","output")):
        m["ports"][name]=dict(direction=direction,bits=list(range(2,10)),offset=4)
        m["netnames"][name]=dict(bits=list(range(2,10)),offset=4,hide_name=0,attributes={})
    p["port_positions"]={"top":{"data":[150,120],"bus_o":[550,120]}}
    return p

def check(page,mode,project):
    if mode!="rtl":return
    q=page.locator; before=project()
    wire=q('#canvas path[data-route]').first
    expect(wire).to_be_attached()
    q("#placeTag").click()
    page.mouse.click(*screen(page,310,200))
    xy=wire.evaluate("""el=>{const p=el.getPointAtLength(el.getTotalLength()/2).matrixTransform(el.getScreenCTM());return [p.x,p.y]}""")
    page.mouse.click(*xy)
    expect(q("#tagBitPickerTitle")).to_have_text("TAG 选位")
    expect(q("#tagBitPicker .tag-bit-range")).to_contain_text("[11:4]")
    for i in (11,10,9,5):
        q(f'[data-tag-bit="{i}"]').click()
    q("#tagBitPicker").get_by_role("button",name="绑定所选位").click()
    first=q('[data-module-port="@marker_1"] [data-role="tag-label"]')
    expect(first).to_have_text("{data[11:9],data[5]} (4 bit)")
    assert project()["design"]==before["design"]
    assert project()["net_markers"]["top"]["@marker_1"]["width"]==4
    q("#addPortToolbar").click()
    q("#createPortDirection").select_option("tag")
    q("#createPortName").fill("data[7:6]")
    expect(q("#createPortWidth")).to_be_disabled()
    q('#createPortForm [type="submit"]').click()
    second=q('[data-module-port="@marker_2"] [data-role="tag-label"]')
    expect(second).to_have_text("data[7:6] (2 bit)")
    assert project()["design"]==before["design"]
    page.reload()
    expect(first).to_be_attached();expect(second).to_be_attached()
    page.keyboard.press("Control+z")
    expect(second).not_to_be_attached()
    assert project()["design"]==before["design"]
    print("PASS dock and batch bit-select, original design unchanged, save/reload and Undo",flush=True)

if __name__=="__main__":run(fixture,check)
