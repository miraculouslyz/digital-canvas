"""Real browser: file picker -> import -> structural and legacy Verilog downloads."""
import json,os,socket,sys,tempfile,threading
from pathlib import Path
import zipfile
from playwright.sync_api import expect,sync_playwright
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import server
def run():
    with socket.socket() as sk:sk.bind(("127.0.0.1",0));port=sk.getsockname()[1]
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
        folder=Path(tmp);src=folder/"example.v"
        if os.getenv("TEST_VERILOG"):src=Path(os.environ["TEST_VERILOG"]);top=os.environ["TEST_TOP"]
        else:src.write_text("module example(input a,b,output z);assign z=a^b;endmodule");top="example"
        http=server.app(folder/"trial.canvas.json",port)
        th=threading.Thread(target=http.serve_forever,daemon=True);th.start()
        br=pw.chromium.launch(headless=True,executable_path=os.environ.get("CHROMIUM"))
        try:
            page=br.new_page(accept_downloads=True,viewport={"width":1440,"height":900});errors=[]
            page.on("pageerror",lambda err:errors.append(str(err)))
            url=f"http://127.0.0.1:{port}";page.goto(url);page.locator("#import").click()
            page.locator("#hdlFiles").set_input_files(str(src));page.locator("#topName").fill(top)
            page.locator("#submitImport").click();expect(page.locator("#importDialog")).not_to_be_visible(timeout=90000)
            project=page.request.get(url+"/api/project").json();assert project["top"]==top
            for button,suffix in (("exportGates",".top.gates.v"),("exportV",".rtl.zip"),("exportSVG",".svg")):
                page.locator("#exportMenu").click()
                if button=="exportSVG":
                    page.locator("#exportImageMode").click()
                else:
                    page.locator("#"+button).click()
                    expect(page.locator("#gateExportScope")).to_have_value("scope")
                    page.locator('input[name="gatePart"][value="children"]').set_checked(button=="exportV")
                    page.locator('input[name="gatePart"][value="models"]').set_checked(button=="exportV")
                with page.expect_download(timeout=120000) as result:
                    page.locator("#"+("exportSVG" if button=="exportSVG" else "submitGateParts")).click()
                dl=result.value;assert dl.suggested_filename.endswith(suffix),dl.suggested_filename
                if button=="exportV":
                    with zipfile.ZipFile(dl.path()) as z:assert "module "+top in z.read(top+".top.rtl.v").decode()
                elif button=="exportGates":
                    v=dl.path().read_text();assert "module "+top in v and "GENERIC gate-level" in v and "DCG_" in v
                else:assert "<svg" in dl.path().read_text()
            page.locator("#exportMenu").click();page.keyboard.press("Escape");expect(page.locator("#exportMenuDialog")).to_be_hidden();expect(page.locator("#exportMenu")).to_be_focused()
            page.locator("#exportMenu").click();page.locator("#theme").click();expect(page.locator("#exportMenuDialog")).to_be_hidden()
            assert project==page.request.get(url+"/api/project").json()
            assert not errors,errors
            print("PASS actual Chromium import, gate and legacy export; project unchanged",br.version)
        finally:br.close();http.shutdown();http.server_close();th.join(5)
if __name__=="__main__":run()
