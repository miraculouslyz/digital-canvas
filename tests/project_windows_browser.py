"""Two real browser workbenches on one localhost port: import, edit, undo, save and reopen."""
import json, os, re, sys, tempfile, threading
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import server, engine

def fixture(name):
    p=engine.blank()
    p["design"]["modules"][name]=p["design"]["modules"].pop("top")
    p["top"]=name
    return p

def launch(path,port):
    h=server.app(path,port)
    threading.Thread(target=h.serve_forever,daemon=True).start()
    return h

def import_project(page,data,name):
    page.locator("#import").click()
    page.locator("#jsonFile").set_input_files(dict(name=name+".canvas.json",mimeType="application/json",buffer=json.dumps(data).encode()))
    page.locator("#submitImport").click()
    expect(page.locator("#title")).to_have_text(name)
    expect(page.locator("#importDialog")).not_to_be_visible()

def add_port(page,name):
    page.locator("#addPortToolbar").click()
    page.locator("#createPortName").fill(name)
    page.locator('#createPortForm [type="submit"]').click()
    expect(page.locator('[data-module-port="'+name+'"]')).to_be_attached()

def save(page):
    page.locator("#save").click()
    with page.expect_download() as down:page.locator("#downloadProject").click()
    d=down.value
    p=json.loads(d.path().read_text())
    assert d.suggested_filename==p["top"]+".canvas.json"
    return p

def ports(p):
    return sorted(p["design"]["modules"][p["top"]]["ports"])

def main():
    with tempfile.TemporaryDirectory() as d, sync_playwright() as pw:
        path=Path(d)/"default.canvas.json"
        h=launch(path,0);port=h.server_port;base=f"http://127.0.0.1:{port}"
        try:
            browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM","/usr/bin/chromium"),ignore_default_args=["--disable-popup-blocking"])
            context=browser.new_context(viewport={"width":1720,"height":1050})
            errors=[];context.on("page",lambda p:p.on("pageerror",lambda e:errors.append(str(e))))
            first=context.new_page();first.goto(base)
            import_project(first,fixture("alpha_top"),"alpha_top")
            add_port(first,"alpha_in")
            with context.expect_page() as born:first.get_by_role("button",name="新工程窗口").click()
            second=born.value
            second.wait_for_url(re.compile(r".*project-window=[0-9a-f]{32}$"))
            expect(second.locator("#title")).to_have_text("top")
            key=parse_qs(urlsplit(second.url).query)["project-window"][0]
            second_url=second.url
            assert second.evaluate("!window.opener")
            import_project(second,fixture("beta_top"),"beta_top")
            expect(second).to_have_title("beta_top · Digital Canvas")
            expect(first).to_have_title("alpha_top · Digital Canvas")
            add_port(second,"beta_in")
            add_port(first,"alpha_out")
            second.locator("#undoCanvas").click()
            expect(second.locator('[data-module-port="beta_in"]')).not_to_be_attached()
            expect(first.locator('[data-module-port="alpha_out"]')).to_be_attached()
            assert ports(save(second))==[]
            second.locator("#redoCanvas").click()
            expect(second.locator('[data-module-port="beta_in"]')).to_be_attached()
            sa,sb=save(first),save(second)
            assert sa["top"]=="alpha_top" and ports(sa)==["alpha_in","alpha_out"]
            assert sb["top"]=="beta_top" and ports(sb)==["beta_in"]
            assert ports(json.loads(path.read_text()))==ports(sa)
            child=Path(str(path)+".windows")/(key+".canvas.json")
            assert ports(json.loads(child.read_text()))==ports(sb)
            second.locator("#verdiWorkspaceTab").click()
            expect(second.locator("iframe")).to_have_attribute("src","/workspace/verdi?project-window="+key)
            expect(second.frame_locator("iframe").locator("#openOfflineKdb")).to_be_visible()
            second.locator("#editorWorkspaceTab").click()
            requests=context.request
            assert requests.get(base+"/w/"+("f"*32)+"/api/project").status==404
            assert requests.post(base+"/project-windows/new",headers={"Origin":"http://outside.invalid"}).status==403
            first.close();second.close();h.shutdown();h.server_close();h=launch(path,port)
            again=context.new_page();again.goto(second_url)
            expect(again.locator('[data-module-port="beta_in"]')).to_be_attached()
            again2=context.new_page();again2.goto(base);expect(again2.locator('[data-module-port="alpha_out"]')).to_be_attached()
            # Force the popup-denied branch; the same user click must open a regular tab.
            again.evaluate("window.open=()=>null")
            with context.expect_page() as born:again.get_by_role("button",name="新工程窗口").click()
            third=born.value;third.wait_for_url(re.compile(r".*project-window=[0-9a-f]{32}$"))
            assert third.url!=again.url
            import_project(third,sa,"alpha_top")
            assert ports(save(third))==ports(sa) and ports(save(again))==ports(sb)
            bad=context.new_page();bad.goto(base+"/?project-window=")
            expect(bad.locator("#status")).to_contain_text("无效的工程窗口地址")
            assert ports(json.loads(path.read_text()))==ports(sa)
            assert not errors,errors
            browser.close()
            print("PASS real two-window scoped JSON imports/edits, undo/redo, downloads, independent Verdi pane, reload after server restart, reimport into third window, default project and invalid handles")
        finally:h.shutdown();h.server_close()
if __name__=="__main__":main()
