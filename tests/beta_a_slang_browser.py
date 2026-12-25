"""Actual import modal, selectable reader and source-file names; synthetic RTL only."""
import os, sys, tempfile, threading
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from beta_a_slang_http import PKG, CHILD, TOP, NAMES
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
def main():
    with tempfile.TemporaryDirectory() as td, sync_playwright() as p:
        root=Path(td)
        files=[dict(name=name,mimeType="text/plain",buffer=data.encode()) for name,data in zip(NAMES,(PKG,CHILD,TOP))]
        s=server.app(root/"trial.json",0)
        th=threading.Thread(target=s.serve_forever,daemon=True);th.start()
        br=p.chromium.launch(headless=True,executable_path=os.environ.get("CHROMIUM"))
        try:
            page=br.new_page(viewport={"width":1440,"height":900})
            errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
            url="http://127.0.0.1:"+str(s.server_port); page.goto(url)
            page.locator("#import").click();pick=page.locator("#rtlFrontend")
            expect(pick).to_have_value("classic");pick.select_option("slang")
            page.locator("#hdlFiles").set_input_files(files);page.locator("#topName").fill("board")
            with page.expect_response(lambda r:r.url.endswith("/api/import-merge"),timeout=95000) as imported:
                page.locator("#submitImport").click()
            assert imported.value.status==200,imported.value.text()
            expect(page.locator("#importDialog")).not_to_be_visible(timeout=20000)
            proj=page.request.get(url+"/api/project").json()
            assert proj["top"]=="board" and "u_leaf" in proj["design"]["modules"]["board"]["cells"]
            page.locator("#import").click();expect(pick).to_have_value("classic")
            assert not errs,errs
            print("PASS real Chromium "+br.version+"; default, choose Slang, three file selection, click merge, hierarchy, modal reset")
        finally:br.close();s.shutdown();s.server_close();th.join(5)
if __name__=="__main__":main()
