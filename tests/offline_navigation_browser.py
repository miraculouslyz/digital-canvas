"""Open/scope race regressions. Delay real loopback HTTP responses deterministically.
CHROMIUM=/path/to/chromium python tests/offline_navigation_browser.py
Only synthetic fixtures, no Verdi, external services, or private RTL required.
"""
import io
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZIP_DEFLATED, ZipFile

from route_drag_browser import ROOT, FORMAT, circuit, scope, routes
from playwright.sync_api import sync_playwright, expect


def snapshot(root):
    bits = io.BytesIO()
    p = circuit()
    with ZipFile(bits, "w", ZIP_DEFLATED) as z:
        scopes = {root: "scopes/0000.json", root + ".child": "scopes/0001.json"}
        z.writestr("manifest.json", json.dumps(dict(format=FORMAT, root=root, scopes=scopes,
                                                    omitted={}, summaries={})))
        for name, member in scopes.items():
            node = scope(p, name)
            node["entries"] = ([dict(scope=root+".child", name="child", definition="top")] if name == root else [])
            z.writestr(member, json.dumps(node))
    return dict(name=root+".zip", mimeType="application/zip", buffer=bits.getvalue())


def exercise(page, url, case):
    q = page.locator
    hold = []

    def pause(route):
        # Read a genuine response from the test server, but delay browser delivery.
        hold.append((route, route.fetch()))

    def release():
        route, response = hold.pop(0)
        route.fulfill(response=response)
        # Let fetch/json/finally callbacks process before inspecting UI.
        page.evaluate("() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")

    def child(root="top"):
        return q('[data-live-scope="'+root+'.child"] .hierarchy-label').first

    def upload(blob):
        q("#offlineKdbFile").set_input_files(blob)
        q("#openOfflineKdb").click()

    def picker():
        q("#changeLiveKdb").click()
        expect(q("#liveKdbAvailability")).not_to_have_text("正在检查本地 Verdi 服务…")

    def await_held():
        for _ in range(70):
            if hold:
                return
            page.wait_for_timeout(25)
        raise AssertionError("loopback response was never intercepted")

    page.goto(url+"/workspace/verdi")
    upload(snapshot("top"))
    expect(q("#scopePath")).to_have_text("top")
    before = routes(page)
    assert len(before) > 0
    if case == "hand":
        q("#panTool").click()
        q("#offlineArrange").click()
        expect(q("#pointer")).to_have_attribute("aria-pressed", "true")
        expect(q("#pictureWireTools")).to_be_visible()
        q("#pictureDrawWire").click()
        expect(q("#pictureDrawWire")).to_have_attribute("aria-pressed", "true")
        q("#offlineArrange").click()
        expect(q("#pictureWireTools")).to_be_hidden()
    elif case == "invalid":
        q("#offlineArrange").click()
        page.route("**/api/verdi-live/scope", pause)
        child().click()
        await_held()
        picker()
        upload(dict(name="bad.zip", mimeType="application/zip", buffer=b"broken ZIP fixture"))
        expect(q("#liveKdbError")).to_be_visible()
        q("#cancelLiveKdb").click()
        release()
        expect(q("#scopePath")).to_have_text("top")
        expect(q("#offlineArrange")).to_be_enabled()
        expect(q("#offlineArrange")).to_have_attribute("aria-pressed","true")
        assert routes(page) == before
        page.unroute("**/api/verdi-live/scope", pause)
        child().click()
        expect(q("#scopePath")).to_have_text("top.child")
    elif case == "replaced":
        page.route("**/api/verdi-live/scope", pause)
        child().click()
        await_held()
        picker()
        upload(snapshot("newtop"))
        expect(q("#scopePath")).to_have_text("newtop")
        release()
        expect(q("#scopePath")).to_have_text("newtop")
        expect(child("top")).to_have_count(0)
        page.unroute("**/api/verdi-live/scope", pause)
        child("newtop").click()
        expect(q("#scopePath")).to_have_text("newtop.child")
    elif case == "cancel":
        picker()
        page.route("**/api/verdi-live/offline-upload", pause)
        upload(snapshot("dropped"))
        await_held()
        q("#cancelLiveKdb").click()
        picker()
        expect(q("#openOfflineKdb")).to_be_enabled()
        release()
        expect(q("#liveKdbError")).to_be_hidden()
        expect(q("#submitLiveKdb")).to_be_disabled()  # No real Verdi server installed.
        q("#cancelLiveKdb").click()
        expect(q("#scopePath")).to_have_text("top")
        assert routes(page) == before
        child().click()
        expect(q("#scopePath")).to_have_text("top.child")
    print("PASS", case, flush=True)


def main():
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        file = Path(tmp)/"project.json"
        file.write_text(json.dumps(circuit()))
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port=probe.getsockname()[1]
        url=f"http://127.0.0.1:{port}"
        proc=subprocess.Popen([sys.executable, "-B", str(ROOT/"server.py"), "--port", str(port),
                               "--project", str(file)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            for _ in range(100):
                try:
                    with urlopen(url+"/api/meta", timeout=1): break
                except OSError: time.sleep(.05)
            with pw.chromium.launch(executable_path=os.environ["CHROMIUM"]) as browser:
                for case in sys.argv[1:] or ("hand","invalid","replaced","cancel"):
                    page=browser.new_page(viewport=dict(width=1600,height=950), reduced_motion="reduce")
                    page.set_default_timeout(3500)
                    errors=[]
                    page.on("pageerror", lambda e: errors.append(str(e)))
                    exercise(page,url,case)
                    assert not errors, errors
                    page.close()
        finally:
            proc.terminate()
            proc.wait(timeout=10)


if __name__ == "__main__":
    main()
