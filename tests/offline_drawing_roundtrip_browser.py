"""End-to-end portable visual drawing test; synthetic KDB only, no commercial tools."""
import io
import json
from zipfile import ZipFile
from pathlib import Path
from offline_view_bookmarks_browser import fixture
from route_drag_browser import expect, routes, run, screen


def check(page, mode, project):
    if mode != "offline":
        return
    q = page.locator
    base = fixture()
    before = project()
    figures = q("#canvas [data-figure]")

    def open_archive(bundle):
        # Start a clean browser document; don't rely on geometry still in JS memory.
        page.reload()
        q("#offlineKdbFile").set_input_files(bundle)
        q("#openOfflineKdb").click()
        expect(q("#scopePath")).to_have_text("top")

    def drag(a, b):
        page.mouse.move(*screen(page, *a))
        page.mouse.down()
        page.mouse.move(*screen(page, *b), steps=5)
        page.mouse.up()

    def load(sidecar):
        with page.expect_file_chooser() as event:
            q("#offlineLoadDrawing").click()
        assert event.value.element.get_attribute("id") == "offlineDrawingFile"
        event.value.set_files(sidecar)

    open_archive(base)
    q("#offlineArrange").click()
    q("#pictureDrawWire").click()
    page.mouse.click(*screen(page,154,80))
    page.mouse.click(*screen(page,470,490))
    expect(q("[data-picture-wire]")).to_have_count(1)
    page.keyboard.press("Escape")

    old = routes(page)
    drag((498, 470), (518, 502))
    expect(q("#status")).to_contain_text("已移动对象")
    moved = routes(page)
    assert old != moved
    q("#figureTool").select_option("rect")
    drag((290, 280), (350, 320))
    expect(figures).to_have_count(1)
    page.keyboard.press("Escape")
    picture = q("[data-picture-wire]").get_attribute("d")

    def visit(path):
        q(f'[data-live-scope="{path}"] .hierarchy-label').first.click()
        expect(q("#scopePath")).to_have_text(path)
    visit("top.a")
    q("#figureTool").select_option("ellipse")
    drag((290,280),(350,320))
    page.keyboard.press("Escape")
    visit("top")

    q("#scopeBookmarks").click()
    q("#bookmarkName").fill("roundtrip view")
    q("#bookmarkSubmit").click()
    page.keyboard.press("Escape")
    with page.expect_download() as event:
        q("#offlineSaveDrawing").click()
    downloaded = event.value
    data = Path(downloaded.path()).read_bytes()
    assert json.loads(data)
    sidecar = dict(name=downloaded.suggested_filename, mimeType="application/json", buffer=data)

    open_archive(base)
    load(sidecar)
    expect(figures).to_have_count(1)
    assert routes(page) == moved
    expect(q("[data-picture-wire]")).to_have_attribute("d",picture)
    visit("top.a")
    expect(figures).to_have_count(1)
    expect(q("[data-picture-wire]")).to_have_count(0)
    visit("top")
    q("#scopeBookmarks").click()
    expect(q("#bookmarkList")).to_contain_text("roundtrip view")
    page.keyboard.press("Escape")

    # Same filename, root, and paths; changed model data must reject the old drawing.
    out = io.BytesIO()
    with ZipFile(io.BytesIO(base["buffer"])) as src, ZipFile(out, "w") as dst:
        for path in src.namelist():
            blob = src.read(path)
            if path == "scopes/0000.json":
                root = json.loads(blob)
                root["definition"] = "different_root_definition"
                blob = json.dumps(root).encode()
            dst.writestr(path, blob)
    open_archive(dict(base, buffer=out.getvalue()))
    unchanged = routes(page)
    expect(figures).to_have_count(0)
    load(sidecar)
    page.wait_for_function("""() => /不匹配|不一致|不是|不属于|不同|不相符|mismatch/i.test(document.querySelector('#status').textContent)""",timeout=4500)
    expect(figures).to_have_count(0)
    assert routes(page) == unchanged and project() == before
    print("PASS offline drawing: geometry, two-layer annotation, picture wires and bookmarks round trip; different archive rejected; no project writes")


if __name__ == "__main__":
    run(check=check)
