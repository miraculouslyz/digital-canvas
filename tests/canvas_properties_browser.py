"""Canvas preferences operate on the view only, in all three workspaces."""
from route_drag_browser import circuit, expect, run

def check(page, mode, project):
    L = page.locator
    L("[data-route]").first.wait_for(state="attached")
    before = project()
    def open_settings(): L("#settings").click()
    def done(): L("#settingsForm button[type=submit]").click()
    def bg(): return L("#canvas").evaluate("e=>getComputedStyle(e).backgroundColor")
    def box(): return L("#canvas").get_attribute("viewBox")
    def pan(button="left"):
        p = L("#canvas").evaluate("""e=>{const r=e.getBoundingClientRect();for(let y=r.top+55;y<r.bottom-20;y+=16)for(let x=r.left+40;x<r.right-70;x+=20)if(document.elementFromPoint(x,y)?.hasAttribute('data-blank'))return [x,y];throw Error('blank unavailable')}""")
        page.mouse.move(*p); page.mouse.down(button=button)
        page.mouse.move(p[0]+28,p[1]+9,steps=5); page.mouse.up(button=button)
    open_settings(); expect(L("#canvasProperties legend")).to_have_text("画布属性")
    L("#canvasBlankPan").uncheck()
    L("#canvasGridStyle").select_option("none")
    assert not L("[data-grid]").count()
    L("#gridSnap").check(); assert not L("[data-grid]").count()
    L("#canvasGridStyle").select_option("lines"); L("#gridSnap").uncheck()
    expect(L("#dc-grid-minor path")).to_have_count(1)
    L("#gridStepChoice").select_option("custom"); L("#gridCustomStep").fill("17")
    L("#canvasBackground").fill("#123456")
    done()
    expect(L("#dc-grid-minor")).to_have_attribute("width","17")
    assert bg()=="rgb(18, 52, 86)",bg()
    a=box(); pan(); assert box()==a
    open_settings();L("#canvasBlankPan").check();done()
    a=box(); pan(); assert box()!=a,(mode,a,box())
    a=box(); pan("middle"); assert box()!=a
    if mode=="rtl":
        page.reload();L("[data-route]").first.wait_for(state="attached"); open_settings()
        expect(L("#canvasGridStyle")).to_have_value("lines")
        expect(L("#canvasBlankPan")).to_be_checked()
        expect(L("#canvasBackground")).to_have_value("#123456"); done()
        assert bg()=="rgb(18, 52, 86)"
        L("#theme").click(); assert bg()!="rgb(18, 52, 86)"
        L("#theme").click(); assert bg()=="rgb(18, 52, 86)"
        open_settings();L("#monoInk").check()
        expect(L("#canvasBackground")).to_be_disabled()
        assert bg()=="rgb(255, 255, 255)"
        L("#monoInk").uncheck();L("#canvasBgReset").click()
        assert bg()!="rgb(18, 52, 86)"
        L("#canvasGridStyle").select_option("dots");done()
        expect(L("#dc-grid-minor circle")).to_have_count(1)
    assert project()==before
    print(mode, "PASS grid style/step, display color and independent pan/snap; no project writes", flush=True)

if __name__=="__main__": run(circuit, check)
