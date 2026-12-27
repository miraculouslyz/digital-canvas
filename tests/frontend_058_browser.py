"""0.5.8 import/settings/wrapper presentation smoke with real Chromium."""
import json, os, pathlib, sys, tempfile, threading
from playwright.sync_api import sync_playwright, expect
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import server

def main():
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        p=pathlib.Path(tmp)/"test.canvas.json"
        p.write_bytes((ROOT/"examples/manager_demo.canvas.json").read_bytes())
        http=server.app(p,0)
        th=threading.Thread(target=http.serve_forever,daemon=True); th.start()
        b=pw.chromium.launch(executable_path=os.environ["CHROMIUM"],args=["--no-sandbox","--disable-dev-shm-usage"])
        try:
            for width,height in [(1440,900),(1024,768),(760,600),(640,480)]:
                page=b.new_page(viewport={"width":width,"height":height}); errors=[]
                page.on("pageerror",lambda e:errors.append(str(e)))
                page.goto(f"http://127.0.0.1:{http.server_port}")
                q=page.locator
                q('[data-scope-cell="u_clock"]').wait_for(state='attached')
                def check(sel):
                    res=q(sel).evaluate("e=>({w:e.clientWidth,sw:e.scrollWidth,h:e.clientHeight,sh:e.scrollHeight})")
                    print(width,sel,res,flush=True)
                    assert res["sw"]<=res["w"]+2,(width,sel,res)
                q("#import").click()
                expect(q("#slangHelpNote")).to_be_hidden()
                q("#rtlFrontend").select_option("slang")
                expect(q("#slangHelpNote")).to_be_visible()
                q("#rtlFrontend").select_option("classic")
                expect(q("#slangHelpNote")).to_be_hidden()
                check("#importDialog")
                q("#closeImport").click()
                q("#settings").click()
                check("#settingsDialog")
                q("#editShortcuts").click()
                expect(q("#shortcutDialog")).to_be_visible()
                q("#shortcutDialog").evaluate("d=>d.close()")
                if not q("#createWrapper").is_visible(): q("#openPalette").click()
                q("#createWrapper").click()
                d=q("dialog.wrapper-dialog[open]")
                d.get_by_label("Wrapper 模块名").wait_for()
                expect(d.locator(".wrapper-copies")).to_be_hidden()
                d.get_by_role("button",name="＋ 添加重复实例").click()
                expect(d.locator(".wrapper-copies")).to_be_visible()
                check("dialog.wrapper-dialog[open]")
                d.get_by_role("button",name="×",exact=True).click()
                expect(d.locator(".wrapper-copies")).to_be_hidden()
                d.get_by_role("button",name="取消",exact=True).click()
                assert not errors,errors
                page.close()
        finally:
            b.close();http.shutdown();http.server_close();th.join(5)
if __name__=="__main__": main()
