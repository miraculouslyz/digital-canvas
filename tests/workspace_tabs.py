"""Chromium: exercise real workspace UI; ONLY the Verdi service replies are synthetic."""
import json, os, runpy, shutil, socket, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.request import urlopen
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from verdi.live_model import convert
from engine import blank, apply
fixture=runpy.run_path(str(ROOT/"tests/verdi_live_test.py"))["fixture"]

def payload(scope):
    raw=fixture()
    if scope!="root":
        raw["root"]={"scope":scope,"name":"u_branch","definition":"leaf","instance_kind":"npiNlHierInst","pins":[]}
        raw["children"]=[]
    return {**convert(raw,scope),"scope":scope,"root":"root","session":"demo-local","revision":"rev1"}

def run(url,project):
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or shutil.which("chromium"),args=["--no-sandbox","--disable-dev-shm-usage"])
        page=browser.new_page(reduced_motion="reduce",viewport={"width":1400,"height":900})
        errors=[]; requests=[]
        page.on("pageerror",lambda x:errors.append(str(x)))
        page.on("request",lambda r:requests.append((r.method,urlparse(r.url).path)))
        def mock(route):
            r=route.request
            if r.url.endswith("/status"): obj={"available":True,"can_mutate":False}
            elif r.url.endswith("/open"): obj=payload("root")
            else: obj=payload(r.post_data_json["scope"])
            route.fulfill(json=obj)
        page.route("**/api/verdi-live/**",mock)
        page.goto(url)
        editor=page.get_by_role("tab",name="编辑工程"); live=page.get_by_role("tab",name="Verdi 浏览")
        expect(page.locator("#status")).to_contain_text("就绪")
        expect(page.locator("iframe")).to_have_count(0)
        page.locator('[data-cell="u_local"] [data-hit]').first.click()
        expect(page.locator("#selection")).to_contain_text("u_local")
        page.locator("#zoomIn").click()
        editorbox=page.locator("#canvas").get_attribute("viewBox")
        original=project.read_bytes()
        live.click(); expect(live).to_have_attribute("aria-selected","true")
        frame=page.frame_locator("#verdiWorkspace iframe")
        expect(frame.locator("#liveKdbDialog")).to_be_visible()
        frame.locator("#liveKdbDir").fill("synthetic/simv.daidir")
        frame.locator("#liveKdbRoot").fill("root")
        frame.locator("#submitLiveKdb").click()
        expect(frame.locator("#scopePath")).to_have_text("root")
        # The integrated display-only controls also work through the actual workbench tab.
        expect(frame.locator("#liveAutoLayout")).to_be_enabled()
        frame.locator("#liveAutoLayout").click()
        expect(frame.locator("#status")).to_contain_text("仅更改显示")
        frame.locator("#liveReroute").click()
        expect(frame.locator("#status")).to_contain_text("仅更改显示")
        row=frame.locator('[data-live-scope="root.u_branch"] .hierarchy-label')
        row.focus();row.press("Enter")
        expect(frame.locator("#scopePath")).to_have_text("root.u_branch")
        frame.locator("#zoomIn").click()
        livebox=frame.locator("#canvas").get_attribute("viewBox")
        live_tree=frame.locator("#hierarchy").inner_text()
        # Guardrails: Delete/Ctrl+Z must not edit, and hidden control can't post edits.
        frame.locator("#canvas").focus()
        writes=len([r for r in requests if r[0]=="POST" and not r[1].startswith("/api/verdi-live/")])
        page.keyboard.press("Delete");page.keyboard.press("Control+z")
        expect(frame.locator("#wire")).not_to_be_visible()
        editor.click();expect(page.locator("#selection")).to_contain_text("u_local")
        assert page.locator("#canvas").get_attribute("viewBox")==editorbox
        page.go_back();expect(live).to_have_attribute("aria-selected","true")
        expect(frame.locator("#scopePath")).to_have_text("root.u_branch")
        assert frame.locator("#canvas").get_attribute("viewBox")==livebox
        assert frame.locator("#hierarchy").inner_text()==live_tree
        assert sum(r==("POST","/api/verdi-live/open") for r in requests)==1
        assert sum(r==("POST","/api/verdi-live/scope") for r in requests)==1
        assert len([r for r in requests if r[0]=="POST" and not r[1].startswith("/api/verdi-live/")])==writes==0
        assert project.read_bytes()==original
        # A refresh of the public deep link opens the picker, but never opens the editor.
        requests.clear()
        page.goto(url+"/?verdi-live=1");expect(frame.locator("#liveKdbDialog")).to_be_visible()
        page.wait_for_timeout(1700)
        assert not [(m,p) for m,p in requests if p.startswith("/api/") and not p.startswith("/api/verdi-live/")],requests
        # Tab switch while live picker is up must work; return preserves the dialog.
        editor.click();expect(page.locator("#status")).to_contain_text("就绪")
        editor.focus();editor.press("End")
        expect(frame.locator("#liveKdbDialog")).to_be_visible()
        expect(live).to_be_focused()
        # Editor is neither interactive nor visible when parked; frame remains singular.
        assert page.locator("#editorWorkspace").evaluate("(x)=>x.inert")
        expect(page.locator("#save")).not_to_be_visible()
        expect(page.locator("iframe")).to_have_count(1)
        assert not errors,errors
        browser.close()

if __name__=="__main__":
    with tempfile.TemporaryDirectory() as tmp:
        project=Path(tmp)/"editor.json"
        p=blank()
        apply(p,"top",[{"op":"module","name":"local_block"},{"op":"cell","name":"u_local","type":"local_block","x":100,"y":60}])
        project.write_text(json.dumps(p))
        with socket.socket() as s:s.bind(("127.0.0.1",0));port=s.getsockname()[1]
        url=f"http://127.0.0.1:{port}"
        proc=subprocess.Popen([sys.executable,str(ROOT/"server.py"),"--port",str(port),"--project",str(project)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            for _ in range(100):
                try:
                    with urlopen(url,timeout=1) as r: assert "frame-ancestors 'none'" in r.headers["Content-Security-Policy"]
                    break
                except OSError:time.sleep(.05)
            with urlopen(url+"/workspace/verdi") as r: assert "frame-ancestors 'self'" in r.headers["Content-Security-Policy"]
            run(url,project)
        finally:proc.terminate();proc.wait(timeout=10)
    print("PASS: editor/live tab isolation; direct link; Enter to child; selection, viewBox, tree and picker retention; history; zero project reads on direct live entry and zero project writes.")
