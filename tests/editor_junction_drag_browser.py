"""Drag the actual fan-out dot in the project editor, not its inspector or source pin."""
from route_drag_browser import circuit,run,screen,points,routes,inspect,BRANCH,expect

def exercise(page, mode, project):
    if mode != "rtl":
        return
    original=inspect(page)
    original_design=project()["design"]
    posts=[]
    page.on("request", lambda r: posts.append(r.post_data_json) if r.url.endswith("/api/ops") else None)
    def drag_dot(x, cancel=False, y=80):
        old=routes(page)
        # Click the branch's own dot without preselecting the wire.
        px,py=points(old[BRANCH])[0]
        src=screen(page,px,py); dst=screen(page,x,y)
        assert page.evaluate("p=>!!document.elementFromPoint(...p)?.closest('[data-editor-junction-hit]')",src), (px,py,src)
        page.mouse.move(*src);page.mouse.down();page.mouse.move(*dst,steps=6)
        if cancel: page.keyboard.press("Escape")
        page.mouse.up()
        if cancel or y!=80:
            assert routes(page)==old and project()["design"]==original_design
            return old
        page.wait_for_function("""([k,old])=>[...document.querySelectorAll('[data-route]')].find(e=>e.dataset.route===k)?.getAttribute('d')!==old""",arg=[BRANCH,old[BRANCH]])
        got=routes(page)
        assert abs(points(got[BRANCH])[0][0]-x)<1
        assert [k for k,v in old.items() if got[k]!=v]==[BRANCH]
        assert project()["design"]==original_design
        return got
    drag_dot(310,cancel=True)
    drag_dot(350,y=167)
    first=drag_dot(315)
    second=drag_dot(265)
    assert len(posts)==2 and all([r["op"] for r in post["ops"]]==["route_wire"] for post in posts),posts
    page.keyboard.press("Control+z")
    expect(page.locator("#status")).to_contain_text("已撤销")
    assert routes(page)==first
    page.reload()
    expect(page.locator("[data-route]")).to_have_count(15)
    assert routes(page)==first and project()["design"]==original_design
    print("PASS direct editor dot, cross-net rejection, Escape, repeated moves, untouched siblings/design, undo and reload",flush=True)
if __name__=="__main__":run(circuit,exercise)
