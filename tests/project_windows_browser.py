"""Real Chromium: one browser page, isolated project tabs, safe close/restore."""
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

def import_project(work,data,name):
    work.locator("#import").click()
    work.locator("#jsonFile").set_input_files(dict(name=name+".canvas.json",mimeType="application/json",buffer=json.dumps(data).encode()))
    work.locator("#submitImport").click()
    expect(work.locator("#title")).to_have_text(name)
    expect(work.locator("#importDialog")).not_to_be_visible()

def add_port(work,name):
    work.locator("#addPortToolbar").click()
    work.locator("#createPortName").fill(name)
    work.locator('#createPortForm [type="submit"]').click()
    expect(work.locator('[data-module-port="'+name+'"]')).to_be_attached()

def save(browser_page,work):
    work.locator("#save").click()
    with browser_page.expect_download() as down:work.locator("#downloadProject").click()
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
            browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM","/usr/bin/chromium"))
            context=browser.new_context(viewport={"width":1720,"height":1050})
            # This test asserts the fallback download; native picker has its own test.
            context.add_init_script("Object.defineProperty(window, 'showSaveFilePicker', {value: undefined, configurable: true});")
            errors=[];context.on("page",lambda p:p.on("pageerror",lambda e:errors.append(str(e))))
            first=context.new_page();first.goto(base)
            import_project(first,fixture("alpha_top"),"alpha_top")
            add_port(first,"alpha_in")
            first.get_by_role("button",name="新工程窗口").click()
            iframe=first.locator("#projectSlotPanels iframe")
            expect(iframe).to_have_attribute("src",re.compile(r"^/workspace/project\?project-window=[0-9a-f]{32}$"))
            key=parse_qs(urlsplit(iframe.get_attribute("src")).query)["project-window"][0]
            second=iframe.content_frame
            expect(second.locator("#title")).to_have_text("top")
            assert len(context.pages)==1
            import_project(second,fixture("beta_top"),"beta_top")
            expect(first.get_by_role("tab",name="beta_top")).to_have_attribute("aria-selected","true")
            expect(first).to_have_title("beta_top · Digital Canvas")
            add_port(second,"beta_in")
            first.get_by_role("tab",name="alpha_top").click()
            expect(iframe).to_have_attribute("aria-hidden","true")
            add_port(first,"alpha_out")
            first.get_by_role("tab",name="beta_top").click()
            second.locator("#undoCanvas").click()
            expect(second.locator('[data-module-port="beta_in"]')).not_to_be_attached()
            assert ports(save(first,second))==[]
            second.locator("#redoCanvas").click()
            expect(second.locator('[data-module-port="beta_in"]')).to_be_attached()
            child=Path(str(path)+".windows")/(key+".canvas.json")
            assert ports(json.loads(child.read_text()))==["beta_in"]
            assert ports(json.loads(path.read_text()))==["alpha_in","alpha_out"]
            second.locator("#verdiWorkspaceTab").click()
            expect(second.locator("iframe")).to_have_attribute("src","/workspace/verdi?project-window="+key)
            expect(second.frame_locator("iframe").locator("#openOfflineKdb")).to_be_visible()
            first.get_by_role("tab",name="alpha_top").click()
            first.get_by_role("tab",name="beta_top").click()
            expect(second.frame_locator("iframe").locator("#openOfflineKdb")).to_be_visible()
            second.locator("#editorWorkspaceTab").click()
            first.reload()
            expect(first.get_by_role("tab",name="beta_top")).to_have_attribute("aria-selected","true")
            expect(second.locator('[data-module-port="beta_in"]')).to_be_attached()
            first.get_by_role("button",name="关闭 beta_top").click()
            expect(iframe).to_have_count(0)
            assert ports(json.loads(child.read_text()))==["beta_in"]
            first.get_by_role("button",name="恢复关闭的标签").click()
            expect(second.locator('[data-module-port="beta_in"]')).to_be_attached()
            first.get_by_role("tab",name="alpha_top").click()
            assert ports(save(first,first))==["alpha_in","alpha_out"]
            assert len(context.pages)==1
            requests=context.request
            assert requests.get(base+"/w/"+("f"*32)+"/api/project").status==404
            assert requests.get(base+"/workspace/project").status==400
            assert requests.get(base+"/workspace/project?project-window="+("f"*32)).status==404
            assert requests.post(base+"/project-windows/new",headers={"Origin":"http://outside.invalid","Accept":"application/json"}).status==403
            assert not errors,errors
            browser.close()
            print("PASS Chromium: one page, per-project stores and undo, Verdi retention, reload, close/reopen, export and invalid/cross-origin guards")
        finally:h.shutdown();h.server_close()
if __name__=="__main__":main()
