"""Actual UI: Slang detects candidates and prompts without modifying project."""
import os,sys,tempfile,threading
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from beta_a_slang_http import PKG,CHILD,TOP,NAMES
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server

def main():
    with tempfile.TemporaryDirectory() as td,sync_playwright() as pw:
        s=server.app(Path(td)/"trial.json",0)
        t=threading.Thread(target=s.serve_forever,daemon=True);t.start()
        browser=pw.chromium.launch(executable_path=os.environ["CHROMIUM"])
        try:
            page=browser.new_page(viewport={"width":1440,"height":900})
            url=f"http://127.0.0.1:{s.server_port}";page.goto(url)
            expect(page.locator("#title")).to_have_text("top")
            q=page.locator
            before=page.request.get(url+"/api/project").json()
            q("#import").click();q("#rtlFrontend").select_option("slang")
            files=[dict(name=n,mimeType="text/plain",buffer=x.encode()) for n,x in zip([*NAMES,"spare.sv"],[PKG,CHILD,TOP,"module spare(input x,output y);assign y=x;endmodule"])]
            q("#hdlFiles").set_input_files(files)
            q("#submitImport").click()
            expect(q("#slangTopChoice")).to_be_visible(timeout=90000)
            assert q("#slangTopCandidates option").all_text_contents()==["请选择顶层","board","spare"]
            assert page.request.get(url+"/api/project").json()==before
            q("#slangTopCandidates").select_option("board")
            q("#submitImport").click()
            expect(q("#importDialog")).not_to_be_visible(timeout=90000)
            expect(q("#title")).to_have_text("board")
            assert page.request.get(url+"/api/project").json()["top"]=="board"
            print("PASS real Chromium: multiple-top picker, no mutation before choosing, chosen hierarchy loaded")
        finally:browser.close();s.shutdown();s.server_close();t.join(5)
if __name__=="__main__":main()
