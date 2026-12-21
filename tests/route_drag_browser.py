"""Synthetic route geometry and real pointer regression. Set CHROMIUM, install Playwright."""
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import engine
from offline_kdb import FORMAT


def circuit():
    p = engine.blank()
    top = p["design"]["modules"]["top"]
    xy = p["positions"]["top"] = {}
    ports = p["port_positions"] = {"top": {}}

    def source(name, bit, y):
        top["ports"][name] = dict(direction="input", bits=[bit])
        ports["top"][name] = [150, y]

    def sink(name, x, y, pins):
        xy[name] = [x, y - 47]
        top["cells"][name] = dict(type="block", hide_name=0, attributes={}, parameters={},
                                  connections={k: [b] for k, b in pins.items()},
                                  port_directions={k: "input" for k in pins})

    source("rst", 2, 80)
    sink("trunk", 760, 80, {"R": 2})
    sink("branch", 479, 490, {"R": 2})
    sink("sibling", 710, 610, {"R": 2})
    data = {f"D{i:02}": 10+i for i in range(12)}
    for i, name in enumerate(data):
        source(name, 10+i, 167+20*i)
    sink("dense", 460, 167, data)
    return p


BRANCH = '[["p","rst","rst"],["c","branch","R"]]'


def scope(p, name):
    return dict(scope=name, definition="top", view=engine.view(p, "top"), report=dict(read_only=True),
                entries=[dict(scope="top.child", name="child", definition="top")] if name == "top" else [])


def routes(page):
    return page.locator("#canvas [data-route]").evaluate_all(
        "els=>Object.fromEntries(els.map(e=>[e.dataset.route,e.getAttribute('d')]))")


def points(path):
    return [tuple(map(float, pair)) for pair in re.findall(r"[ML] ([-.\d]+) ([-.\d]+)", path)]


def vertical(path):
    pts = points(path)
    return next(x for (x, y), (u, v) in zip(pts, pts[1:]) if x == u and abs(y - v) > 300)


def inspect(page):
    expect(page.locator("#canvas [data-route]")).to_have_count(15)
    original = routes(page)
    x = vertical(original[BRANCH])
    print("reset", original[BRANCH], "pin gap", 450.75-x)
    assert x <= 450.75 - 15 - 8, original[BRANCH]
    assert points(original[BRANCH]) == [(x, 80), (x, 490), (469.75, 490)]
    assert all(len(points(path)) == 2 for k, path in original.items() if '"dense"' in k or '"trunk"' in k)
    dots = page.locator("[data-wire-junction]").evaluate_all("els=>els.map(e=>[+e.getAttribute('cx'),+e.getAttribute('cy')])")
    assert len(dots) == 2 and all(y == 80 for _, y in dots), dots
    assert not page.locator("[data-route-blocked]").count()
    return original


def screen(page, x, y):
    return page.locator("#canvas").evaluate(
        "(e,p)=>{const q=new DOMPoint(...p).matrixTransform(e.getScreenCTM());return [q.x,q.y]}", [x, y])


def handle_box(page):
    # Fitting the viewport rebuilds the SVG handles. Read the current hit
    # target and its bounds together, not a detached Playwright node.
    return page.wait_for_function("""() => {
        const g = document.querySelector('[data-route-handle][data-route-axis="0"]');
        if (!g) return false;
        const {x,y,width,height} = g.getBoundingClientRect();
        const hit = document.elementFromPoint(x+width/2, y+height/2);
        return hit?.closest('[data-route-handle]') === g && {x,y,width,height};
    }""").json_value()


def exercise(page, mode, project):
    original = inspect(page)
    x = vertical(original[BRANCH])
    mouse, preview = page.mouse, page.locator("[data-route-preview]")
    handle = page.locator('[data-route-handle][data-route-axis="0"]').first
    pos = screen(page, x, 248)
    mouse.click(*pos)
    if mode != "rtl":
        mouse.move(*pos)
        mouse.down()
        mouse.move(pos[0]-40, pos[1], steps=3)
        expect(preview).to_have_count(0)
        mouse.up()
        assert not handle.count() and not page.locator("[data-wire-end-handle]").count()
        assert routes(page) == original
        if mode == "live":
            expect(page.locator("#offlineArrange")).to_be_hidden()
            print("PASS live read-only")
            return
        page.locator("#offlineArrange").click()
    expect(handle).to_be_visible()
    expect(page.locator("#editAutoBranch")).to_have_count(1)

    def drag(start, dx, valid=True, cancel=False):
        before = routes(page)
        mouse.move(*start)
        mouse.down()
        mouse.move(start[0] + dx, start[1], steps=4)
        expect(preview).to_have_attribute("data-valid", str(valid).lower())
        assert routes(page) == before
        if cancel:
            page.keyboard.press("Escape")
        mouse.up()
        expect(preview).to_have_count(0)
        if not valid or cancel:
            assert routes(page) == before
        else:
            if mode == "rtl":
                page.wait_for_function("""([key,old])=>[...document.querySelectorAll('[data-route]')]
                    .some(e=>e.dataset.route===key && e.getAttribute('d')!==old)""", arg=[BRANCH, before[BRANCH]])
                expect(page.locator("#status")).to_contain_text("已保存")
            expect(page.locator("#selection")).to_contain_text("手动 T 形分支" if mode=="rtl" else "手动走线")
            after = routes(page)
            assert after[BRANCH] != before[BRANCH]
            assert {k: v for k, v in after.items() if k != BRANCH} == {k: v for k, v in before.items() if k != BRANCH}
            assert points(after[BRANCH])[0] == ((vertical(after[BRANCH]),80) if mode=="rtl" else (154.325, 80))
            assert points(after[BRANCH])[-1] == (469.75, 490)
            expect(page.locator("[data-wire-junction]")).to_have_count(2)

    drag(pos, -35, cancel=True)
    drag(pos, screen(page, 475, 248)[0]-pos[0], cancel=True)
    if mode == "rtl":
        assert project()["revision"] == 0
    # A new route over the occupied terminal glyphs must remain editable.
    drag(pos, screen(page, 452.5, 248)[0]-pos[0])
    sticky = routes(page)
    assert abs(vertical(sticky[BRANCH])-452.5) < .01
    box = handle_box(page)
    assert 21 <= box["width"] <= 23, box
    grip = [box["x"]+box["width"]/2, box["y"]+box["height"]/2]
    assert page.evaluate("p=>!!document.elementFromPoint(...p).closest('[data-route-handle]')", grip)
    drag(grip, screen(page, 365, 248)[0]-screen(page, vertical(sticky[BRANCH]), 248)[0])
    moved = routes(page)
    assert abs(vertical(moved[BRANCH])-365) < .01
    print(mode, "x coordinates", x, vertical(sticky[BRANCH]), vertical(moved[BRANCH]))
    if mode == "rtl":
        saved = project()
        assert saved["revision"] == 2 and list(saved["wire_junctions"]["top"]) == [BRANCH]
        assert saved["design"] == circuit()["design"]
        page.keyboard.press("Control+z")
        expect(page.locator("#status")).to_contain_text("已撤销")
        assert routes(page) == sticky
        page.keyboard.press("Control+z")
        page.wait_for_selector("[data-route][data-wire-branch]", state="attached")
        expect(page.locator("[data-wire-branch]")).to_have_count(2)
        assert project()["design"] == circuit()["design"]
    else:
        page.locator('[data-live-scope="top.child"] .hierarchy-label').first.click()
        expect(page.locator("#scopePath")).to_have_text("top.child")
        assert routes(page) == original
        page.locator('[data-live-scope="top"] .hierarchy-label').first.click()
        expect(page.locator("#scopePath")).to_have_text("top")
        assert routes(page) == moved
        for expected in (sticky, original):
            page.locator("#offlineUndo").click()
            assert routes(page) == expected
        page.locator("#offlineRedo").click()
        assert routes(page) == sticky
        page.locator("#offlineUndo").click()
    assert routes(page) == original
    # Conversion without a drag must persist the original pins, not the
    # projected point, and must be reversible as a single action.
    mouse.click(*pos)
    page.locator("#editAutoBranch").click()
    expect(page.locator("[data-wire-branch]")).to_have_count(1)
    converted = routes(page)
    assert points(converted[BRANCH]) == [(154.325, 80), *points(original[BRANCH])]
    assert [k for k in original if original[k] != converted[k]] == [BRANCH]
    expect(page.locator("[data-wire-junction]")).to_have_count(2)
    if mode == "rtl":
        assert list(project()["wire_tracks"]["top"]) == [BRANCH]
        page.keyboard.press("Control+z")
    else:
        page.locator("#offlineUndo").click()
    expect(page.locator("[data-wire-branch]")).to_have_count(2)
    assert routes(page) == original

    # An aligned, isolated line has no middle track before the first drag.
    direct = next(k for k in original if "D00" in k)
    start = screen(page, 245, 167)
    mouse.click(*start)
    mouse.move(*start)
    mouse.down()
    mouse.move(start[0], start[1]-26, steps=4)
    expect(preview).to_have_attribute("data-valid", "true")
    assert routes(page) == original
    mouse.up()
    page.wait_for_function("""([key,old])=>[...document.querySelectorAll('[data-route]')]
        .some(e=>e.dataset.route===key && e.getAttribute('d')!==old)""", arg=[direct, original[direct]])
    changed = routes(page)
    assert [k for k in original if original[k] != changed[k]] == [direct]
    jog = points(changed[direct])
    assert len(jog) == 6 and [jog[0], jog[-1]] == points(original[direct])
    if mode == "rtl":
        assert project()["design"] == circuit()["design"]
        assert list(project()["wire_tracks"]["top"]) == [direct]
        page.keyboard.press("Control+z")
    else:
        page.locator("#offlineUndo").click()
    page.wait_for_function("""([key,old])=>[...document.querySelectorAll('[data-route]')]
        .some(e=>e.dataset.route===key && e.getAttribute('d')===old)""", arg=[direct, original[direct]])
    assert routes(page) == original
    print("PASS", mode, "direct move, handle, preview, pin overlap, Escape, unchanged siblings, undo")


def run(make_project=circuit, check=exercise):
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        p = make_project()
        file = Path(tmp)/"synthetic.json"
        file.write_text(json.dumps(p))
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        url = f"http://127.0.0.1:{port}"
        proc = subprocess.Popen([sys.executable, "-B", str(ROOT/"server.py"), "--port", str(port),
                                 "--project", str(file)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(80):
                try:
                    with urlopen(url+"/api/meta", timeout=1):
                        break
                except OSError:
                    time.sleep(.05)
            browser = pw.chromium.launch(executable_path=os.environ["CHROMIUM"])
            page = browser.new_page(viewport=dict(width=1650, height=960), reduced_motion="reduce")
            page.set_default_timeout(4500)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.add_init_script("localStorage.setItem('dc-snap-grid','off');localStorage.setItem('dc-theme','dark')")
            page.goto(url)
            project = lambda: page.request.get(url+"/api/project").json()
            check(page, "rtl", project)
            archive = Path(tmp)/"synthetic.zip"
            with ZipFile(archive, "w") as z:
                scopes = {"top": "scopes/0000.json", "top.child": "scopes/0001.json"}
                z.writestr("manifest.json", json.dumps(dict(format=FORMAT, root="top", scopes=scopes,
                                                          omitted={}, summaries={})))
                for name, member in scopes.items():
                    z.writestr(member, json.dumps(scope(p, name)))
            baseline = file.read_bytes(), archive.read_bytes()
            writes = []
            page.on("request", lambda r: writes.append(r.url) if r.method == "POST" and
                    not r.url.endswith(("/offline-upload", "/scope", "/open")) else None)
            page.goto(url+"/workspace/verdi")
            page.locator("#offlineKdbFile").set_input_files(archive)
            page.locator("#openOfflineKdb").click()
            expect(page.locator("#scopePath")).to_have_text("top")
            check(page, "offline", project)
            page.route("**/api/verdi-live/status", lambda r: r.fulfill(json=dict(available=True, can_mutate=False)))
            page.route("**/api/verdi-live/open", lambda r: r.fulfill(json=dict(
                **scope(p, "top"), session="mock", revision="1", root="top")))
            page.reload()
            page.locator("#liveKdbDir").fill("synthetic")
            page.locator("#liveKdbRoot").fill("top")
            page.locator("#submitLiveKdb").click()
            expect(page.locator("#scopePath")).to_have_text("top")
            check(page, "live", project)
            assert not writes, writes
            assert (file.read_bytes(), archive.read_bytes()) == baseline
            assert not errors, errors
            browser.close()
        finally:
            proc.terminate()
            proc.wait(timeout=10)


if __name__ == "__main__":
    run()
