"""DFF active-low and falling-edge markers remain circular under asymmetric scaling."""
from route_drag_browser import engine, expect, run

def fixture():
    p=engine.blank()
    engine.apply(p,"top",[
        {"op":"cell","name":"wide","type":"DCV_DFFR","x":150,"y":120},
        {"op":"cell","name":"narrow","type":"DCV_DFFN","x":570,"y":120},
        {"op":"resize_cell","cell":"wide","width":310,"height":106},
        {"op":"resize_cell","cell":"narrow","width":68,"height":205},
    ])
    return p

def check(page,mode,project):
    if mode!="rtl":return
    get=lambda name,role:page.locator(f'[data-cell="{name}"] circle[data-role="{role}"]')
    def shape(name,role):
        dot=get(name,role)
        expect(dot).to_be_attached()
        ratio=dot.evaluate('e=>{const b=e.getBoundingClientRect();return b.width/b.height}')
        assert abs(ratio-1)<.007,(name,role,ratio)
        attached=dot.evaluate('''e=>{
          const root=e.parentElement,c=+e.getAttribute("cx"),r=+e.getAttribute("r"),y=+e.getAttribute("cy");
          const lead=[...root.querySelectorAll("path[data-pin-lead]")].find(p=>Math.abs(p.getPointAtLength(0).y-y)<.001);
          const body=root.querySelector("[data-role=symbol-body]");
          return !!lead && Math.abs(lead.getPointAtLength(lead.getTotalLength()).x-(c-r))<.001 &&
                 Math.abs(+body.getAttribute("x")-(c+r))<.001;
        }''')
        assert attached, (name,role)
    shape("wide","reset-bubble");shape("narrow","clock-bubble")
    page.locator('[data-cell="wide"] [data-hit="cell"]').click(position={"x":11,"y":10},force=True)
    page.get_by_role("button",name="顺时针旋转 90°").click()
    expect(page.locator('[data-cell="wide"] [data-rotation="90"]')).to_be_attached()
    shape("wide","reset-bubble")
    page.reload()
    shape("wide","reset-bubble");shape("narrow","clock-bubble")
    print("PASS stretched and rotated DFF bubbles are circular, tangent to lead and body",flush=True)
if __name__=="__main__":run(fixture,check)
