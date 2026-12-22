"""Exercise quarter-turn, immutable selection clipboard and undo via real editor events."""
from route_drag_browser import *
from playwright.sync_api import expect

def model():
    p=engine.blank()
    def op(op,**kw):engine.apply(p,"top",[{"op":op,**kw}])
    for n in ("a","mid","out"):op("net",name=n,width=1)
    for n,x,inp,out in [("one",200,"a","mid"),("two",520,"mid","out")]:
        op("cell",name=n,type="DCV_NOT",x=x,y=170)
        op("connect",cell=n,pin="A",net=inp);op("connect",cell=n,pin="Y",net=out)
    for kind,x in [("text",60),("rect",200),("line",440),("ellipse",680)]:
        op("annotation",id=kind,value=dict(x=x,y=410,width=100,height=50,kind=kind,text="abc",style="solid",stroke=2))
    return p

def check(page,mode,project):
    if mode!="rtl":return
    cell=lambda n:page.locator('#canvas [data-cell="'+n+'"]')
    def click(n,mods=None):
        hit=cell(n).locator('[data-hit="cell"]')
        hit.click(modifiers=mods or [],position={"x":15,"y":16},force=True)
    click('one')
    l=page.get_by_role("button",name="顺时针旋转 90°")
    pin=page.locator('#canvas [data-pin="one.A"] [data-role=terminal-mark]')
    def loc():return pin.evaluate("e=>[+e.getAttribute('cx'),+e.getAttribute('cy')]")
    start=loc(); startRoutes=routes(page)
    for theta in [90,180,270,0]:
        l.click()
        if theta:expect(cell('one').locator('[data-rotation]')).to_have_attribute("data-rotation",str(theta))
        else:expect(cell('one').locator('[data-rotation]')).to_have_count(0)
        assert (loc()!=start)==bool(theta);assert set(routes(page))==set(startRoutes)
    page.get_by_role("button",name="顺时针旋转 90°").click();expect(cell('one').locator('[data-rotation]')).to_have_count(1)
    click('one');click('two',['Shift'])
    expect(page.locator('#selection')).to_contain_text('已选 2 个对象')
    page.keyboard.press('Control+c');page.keyboard.press('Control+v')
    expect(cell('one_copy')).to_have_count(1);expect(cell('two_copy')).to_have_count(1)
    m=project()['design']['modules']['top']['cells']
    assert m['one_copy']['connections']['Y']==m['two_copy']['connections']['A']!=m['one']['connections']['Y']
    assert m['one_copy']['connections']['A']==m['two_copy']['connections']['Y']==[]
    page.keyboard.press('Control+z');expect(cell('one_copy')).to_have_count(0);expect(cell('two_copy')).to_have_count(0)
    page.reload();expect(cell('one').locator('[data-rotation]')).to_have_attribute("data-rotation","90")
    for kind in ('line','rect','ellipse','text'):
        fig=page.locator(f'#canvas [data-figure="{kind}"]')
        f0=project()['figures']['top'][kind]
        if kind in ('rect','ellipse'):
            page.mouse.click(*screen(page,f0['x']+f0['width']/2,f0['y']))
        else:fig.click(force=True)
        expect(page.locator("#selection h3")).to_contain_text({"line":"直线","rect":"矩形","ellipse":"椭圆","text":"文本"}[kind])
        b=page.get_by_role("button",name="顺时针旋转 90°");b.click()
        page.wait_for_function("""k=>document.querySelector('#selection h3')?.textContent.includes('标注')""",arg=kind)
        for _ in range(50):
            f=project()['figures']['top'][kind]
            if f['height']==100:break
            page.wait_for_timeout(40)
        assert f['height']==100 and f['width']==(-50 if kind=='line' else 50),(kind,f)
        if kind=='text':assert f['rotation']==90
    print("PASS real editor: four rotation cycles, pin geometry, group copy/paste, one-step undo, project reload, four annotation types")

if __name__=='__main__':run(model,check)
