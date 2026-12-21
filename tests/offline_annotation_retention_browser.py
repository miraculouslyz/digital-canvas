"""Synthetic ZIP; exercises real scope navigation, mouse drawings and snapshot replacement.
Set CHROMIUM to a Chromium executable and run with Playwright installed.
"""
import io
import json
from zipfile import ZipFile, ZIP_DEFLATED

from route_drag_browser import FORMAT, circuit, expect, routes, run, scope, screen


def archive():
    p = circuit()
    names = ["top", *(f"top.u{i:02d}" for i in range(70))]
    members = {name: f"scopes/{i:04d}.json" for i, name in enumerate(names)}
    out = io.BytesIO()
    with ZipFile(out, "w", ZIP_DEFLATED) as z:
        z.writestr("manifest.json", json.dumps(dict(format=FORMAT, root="top", scopes=members,
                                                   omitted={}, summaries={})))
        for name, path in members.items():
            data = scope(p, name)
            data["entries"] = ([dict(scope=n, name=n.split(".")[-1], definition="top")
                                for n in names[1:]] if name == "top" else [])
            z.writestr(path, json.dumps(data))
    return out.getvalue()


def exercise(page, mode, project):
    if mode != "offline":
        return
    snapshot = archive()
    before = project()
    def open_snapshot():
        page.locator("#changeLiveKdb").click()
        page.locator("#offlineKdbFile").set_input_files(dict(name="synthetic.zip", mimeType="application/zip", buffer=snapshot))
        page.locator("#openOfflineKdb").click()
        expect(page.locator("#liveKdbDialog")).not_to_be_visible()
        expect(page.locator("#scopePath")).to_have_text("top")

    def visit(name):
        page.locator(f'[data-live-scope="{name}"] .hierarchy-label').first.click()
        expect(page.locator("#scopePath")).to_have_text(name)

    def draw():
        page.locator("#pictureDrawWire").click()
        page.mouse.click(*screen(page, 154,80))
        page.mouse.click(*screen(page, 470,490))
        expect(page.locator("[data-picture-wire]")).to_have_count(1)
        page.keyboard.press("Escape")

    open_snapshot()
    page.locator("#offlineArrange").click()
    initial = routes(page)
    draw()
    picture = page.locator("[data-picture-wire]").get_attribute("d")
    page.locator("#pictureEraseWire").click()
    page.mouse.click(*screen(page,245,167))
    expect(page.locator("[data-route][data-picture-hidden]")).to_have_count(1)
    page.keyboard.press("Escape")
    page.locator("#figureTool").select_option("rect")
    page.mouse.move(*screen(page,290,280))
    page.mouse.down()
    page.mouse.move(*screen(page,350,320), steps=4)
    page.mouse.up()
    figure = page.locator("#canvas [data-figure]")
    expect(figure).to_have_count(1)
    page.keyboard.press("Escape")
    # Leave a second scope with undone annotation and verify future-only edits too.
    visit("top.u00")
    page.locator("#figureTool").select_option("ellipse")
    page.mouse.move(*screen(page,300,360))
    page.mouse.down()
    page.mouse.move(*screen(page,365,385), steps=4)
    page.mouse.up()
    expect(figure).to_have_count(1)
    page.locator("#offlineUndo").click()
    expect(figure).to_have_count(0)
    for i in range(1,70):
        visit(f"top.u{i:02d}")
        if i <= 26:  # Other edited scopes must not evict an older user's drawing.
            draw()
        else:
            expect(page.locator("#pictureResetWires")).to_be_disabled()
    visit("top")
    expect(page.locator("[data-picture-wire]")).to_have_attribute("d",picture)
    expect(page.locator("[data-route][data-picture-hidden]")).to_have_count(1)
    expect(figure).to_have_count(1)
    page.locator("#offlineUndo").click()
    expect(figure).to_have_count(0)
    page.locator("#offlineRedo").click()
    expect(figure).to_have_count(1)
    page.locator("#pictureResetWires").click()
    expect(page.locator("[data-picture-wire], [data-picture-hidden]")).to_have_count(0)
    assert initial == routes(page)
    visit("top.u00")
    expect(figure).to_have_count(0)
    page.locator("#offlineRedo").click()
    expect(figure).to_have_count(1)
    visit("top.u01")
    expect(page.locator("[data-picture-wire]")).to_have_count(1)
    visit("top")
    expect(page.locator("#pictureResetWires")).to_be_disabled()
    expect(figure).to_have_count(1)
    open_snapshot()  # New session, even if the ZIP has identical scope names and bytes.
    expect(figure).to_have_count(0)
    visit("top.u01")
    expect(page.locator("[data-picture-wire]")).to_have_count(0)
    assert initial == routes(page) and project() == before
    print("PASS 70 sibling scopes, 27 edited wire layers; masks, figures, undo/redo, per-layer reset, new session and read-only graph", flush=True)


if __name__ == "__main__":
    run(circuit,exercise)
