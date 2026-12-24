"""Editable borderless text, inspected and exported through both real UI modes."""
from pathlib import Path
from xml.etree import ElementTree as ET
import json

from offline_view_bookmarks_browser import fixture
from route_drag_browser import circuit, expect, run, screen

NS = {"s": "http://www.w3.org/2000/svg"}


def seeded():
    p = circuit()
    p["figures"] = {"top":{"old_note":dict(kind="text",x=160,y=200,width=220,height=60,text="legacy",stroke=2,style="solid")}}
    return p


def test(page, mode, project):
    if mode == "live":
        return
    q = page.locator
    tool = q("#figureTool")
    if mode == "rtl":
        old = q('[data-figure="old_note"]')
        expect(old.locator("rect")).not_to_have_attribute("stroke", "none")
        expect(old.locator("text")).to_have_attribute("font-size", "12.5")
    else:
        snap = fixture()
        page.reload()
        q("#offlineKdbFile").set_input_files(snap)
        q("#openOfflineKdb").click()
        expect(q("#scopePath")).to_have_text("top")
        q("#offlineArrange").click()

    edit = q("#inlineTextEditor")
    figures=q("#canvas [data-figure]")
    original=figures.count()
    revision=project()["revision"]
    for entry,action in [("", "blur"),("   \n ", "submit"),("discarded", "escape")]:
        tool.select_option("text")
        page.mouse.click(*screen(page,319,330))
        expect(edit).to_be_visible()
        expect(figures).to_have_count(original)
        edit.fill(entry)
        if action=="blur":edit.evaluate("e=>e.blur()")
        elif action=="submit":edit.press("Control+Enter")
        else:edit.press("Escape")
        expect(edit).not_to_be_visible()
        expect(figures).to_have_count(original)
        assert project()["revision"]==revision
    tool.select_option("text")
    page.mouse.click(*screen(page, 319, 330))
    expect(edit).to_be_visible()
    edit.fill("测试\nA")
    edit.press("Control+Enter")
    group = q("#canvas [data-figure]").filter(has_text="测试")
    expect(group.locator("text").first).to_have_attribute("font-size","14")
    expect(group.locator("rect")).to_have_attribute("stroke","none")
    if mode == "offline":
        page.keyboard.press("Escape")
    group.locator("rect").click(position={"x":8,"y":8})
    font = page.get_by_role("spinbutton",name="字号（画布单位）")
    frame = page.get_by_role("checkbox",name="显示文本边框")
    expect(frame).not_to_be_checked()
    font.fill("24")
    font.press("Tab")
    expect(group.locator("text").first).to_have_attribute("font-size","24")
    # Measured text viewport must fit the actual physical selection frame.
    # Compare transformed DOM bounds, rather than approximating font widths.
    def verify_bounds():
        return group.evaluate("""g=>{const frame=g.querySelector('rect'),r=frame.getBoundingClientRect(),v=g.querySelector('[data-role=annotation-text-viewport]').getBoundingClientRect();
          return v.left>=r.left-.5&&v.top>=r.top-.5&&v.right<=r.right+.5&&v.bottom<=r.bottom+.5;}""")
    assert verify_bounds()
    frame.check()
    expect(group.locator("rect")).not_to_have_attribute("stroke","none")
    frame.uncheck()
    expect(group.locator("rect")).to_have_attribute("stroke","none")

    def download(button):
        with page.expect_download() as event:
            q(button).click()
        d = event.value
        return d.suggested_filename, Path(d.path()).read_bytes()
    q("#exportMenu").click(); q("#exportImageMode").click()
    _, data = download("#exportSVG")
    svg = ET.fromstring(data)
    matches = [g for g in svg.findall(".//s:g[@data-figure]",NS) if "测试" in "".join(g.itertext())]
    assert len(matches)==1 and matches[0].find("s:rect",NS) is None
    assert matches[0].find(".//s:text",NS).get("font-size") == "24"
    if mode=="rtl":
        entry = next(v for k,v in project()["figures"]["top"].items() if k!="old_note")
        assert entry["fontSize"]==24 and entry["showFrame"] is False
        page.reload()
    else:
        name, sidecar = download("#offlineSaveDrawing")
        assert any(f.get("showFrame") is False and f.get("fontSize")==24
                   for sc in json.loads(sidecar)["scopes"].values() for f in sc.get("geometry",{}).get("figures",{}).values())
        page.reload()
        q("#offlineKdbFile").set_input_files(snap)
        q("#openOfflineKdb").click()
        expect(q("#scopePath")).to_have_text("top")
        with page.expect_file_chooser() as fc:
            q("#offlineLoadDrawing").click()
        fc.value.set_files(dict(name=name,mimeType="application/json",buffer=sidecar))
    expect(group.locator("text").first).to_have_attribute("font-size","24")
    expect(group.locator("rect")).to_have_attribute("stroke","none")
    print("PASS",mode,"borderless default, selectable text, font size, frame toggle, SVG and saved roundtrip")


if __name__ == "__main__":
    run(seeded,test)
