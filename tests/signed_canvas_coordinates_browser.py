"""No origin wall for editor / offline-KDB object drags; exercise the real SVG gestures."""
import json
from pathlib import Path
from playwright.sync_api import expect
from route_drag_browser import run, circuit, routes, screen
from offline_view_bookmarks_browser import fixture as offline_archive

def check(page, mode, project):
    if mode == "live": return
    q=page.locator
    before=project()
    count=15
    cell=q('[data-cell="branch"]')
    port=q('[data-module-port="rst"]')
    expect(q("[data-route]")).to_have_count(count)
    native={ "cell":(479,443), "port":(150,80) }
    target={ "cell":(-100,-110), "port":(-40,-179) }
    offset={"cell":(35,18),"port":(0,0)}
    def zoom_out():
        for _ in range(6): q("#zoomOut").click()
    def drag(name, a, b, group=False):
        off=offset[name]
        src=screen(page,a[0]+off[0],a[1]+off[1]); dst=screen(page,b[0]+off[0],b[1]+off[1])
        assert page.evaluate("""([p,kind])=>!!document.elementFromPoint(...p)?.closest(kind)""",
            [src,'[data-cell="branch"]' if name=="cell" else '[data-module-port="rst"]']), (name,a,src)
        page.mouse.move(*src); page.mouse.down(); page.mouse.move(*dst,steps=8)
        if group:
            tx=f"translate({b[0]-a[0]} {b[1]-a[1]})"
            expect(cell).to_have_attribute("transform",tx)
            expect(port).to_have_attribute("transform",tx)
        # Drop must stay where the pointer put it, not merely stop at x=0 or y=0.
        page.mouse.up()
        expect(q("#status")).to_contain_text("已保存" if mode=="rtl" else "已移动对象")
    def assert_editor(cellxy,portxy):
        page.wait_for_function("""([a,b])=>fetch('/api/project').then(r=>r.json()).then(p=>
          p.positions.top.branch.join()===a.join()&&p.port_positions.top.rst.join()===b.join())""",arg=[cellxy,portxy])
        assert project()["design"]==before["design"]
    def save_drawing():
        with page.expect_download() as event: q("#offlineSaveDrawing").click()
        dl=event.value
        data=Path(dl.path()).read_bytes()
        geometry=json.loads(data)["scopes"]["top"]["geometry"]
        assert dict(geometry["cells"])["branch"]==list(target["cell"]),geometry
        assert dict(geometry["ports"])["rst"]==list(target["port"]),geometry
        return dict(name=dl.suggested_filename,mimeType="application/json",buffer=data)
    if mode=="rtl": zoom_out()
    if mode=="rtl":
        q("#settings").click()
        q("#gridSnap").check()
        q("#smartGuide").check()
        q("#gridStepChoice").select_option("10")
        q("#settingsForm button[type=submit]").click()
        expect(q("#settingsDialog")).to_be_hidden()
        assert page.evaluate("localStorage.getItem('dc-grid-step')")=="10"
        # All explicit targets are grid multiples; a small deviation tests snap on negative coords.
        target={"cell":(-100,-120),"port":(-40,-60)}
        drag("cell", native["cell"],(-98,-118))
        assert_editor(target["cell"],native["port"])
        drag("port",native["port"],(-39,-61))
        assert_editor(target["cell"],target["port"])
        # Select cell and port then drag both from negative coordinates to another quadrant.
        page.mouse.click(*screen(page,-65,-102))
        page.keyboard.down("Shift")
        page.mouse.click(*screen(page,*target["port"]))
        page.keyboard.up("Shift")
        expect(q("[data-alignment-selection]")).to_have_count(2)
        drag("cell",target["cell"],(-180,-190),group=True)
        assert_editor((-180,-190),(-120,-130))
        page.keyboard.press("Control+z")
        expect(q("#status")).to_contain_text("已撤销")
        assert_editor(target["cell"],target["port"])
        page.reload()
        expect(q("[data-route]")).to_have_count(count)
        assert_editor(target["cell"],target["port"])
        zoom_out()
        drag("cell",target["cell"],(250,340))
        assert_editor((250,340),target["port"])
    else:
        archive=offline_archive()
        def open():
            q("#offlineKdbFile").set_input_files(archive)
            q("#openOfflineKdb").click()
            expect(q("#scopePath")).to_have_text("top")
        # The reopen below must use the same fingerprint as the original snapshot.
        page.reload();open();q("#offlineArrange").click();zoom_out()
        drag("cell",native["cell"],target["cell"])
        drag("port",native["port"],target["port"])
        changed=routes(page)
        assert changed
        page.locator("#offlineUndo").click()
        assert routes(page)!=changed
        page.locator("#offlineRedo").click()
        assert routes(page)==changed
        sidecar=save_drawing()
        page.reload();open()
        with page.expect_file_chooser() as event: q("#offlineLoadDrawing").click()
        event.value.set_files(sidecar)
        expect(q("#status")).to_contain_text("已载入图稿")
        assert routes(page)==changed and project()==before
    print("PASS",mode,"negative cell/port drag, undo, saved/reopened geometry and unchanged electrical design",flush=True)

if __name__=="__main__":run(circuit,check)
