"""Hierarchy and custom standard-cell functionality, against the actual browser UI."""
import asyncio,json,os,socket,subprocess,sys,tempfile,time
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import engine as e

def fail(fn,fragment):
    try:fn()
    except (ValueError,TypeError) as err:assert fragment in str(err),err
    else:raise AssertionError(fragment)

def sample():
    p=e.blank()
    e.apply(p,"top",[{"op":"module","name":x} for x in ["block_unit","filter_unit","standalone"]])
    e.apply(p,"top",[
        {"op":"cell","name":"u_first","type":"block_unit","x":250,"y":45},
        {"op":"cell","name":"u_second","type":"block_unit","x":475,"y":95}
    ])
    e.apply(p,"block_unit",[{"op":"cell","name":"u_filter","type":"filter_unit"}])
    return p

def unit():
    p=sample()
    assert [i["name"] for i in e.hierarchy(p,[])["children"]]==["u_first","u_second"]
    for i in ["u_first","u_second"]:
        assert e.hierarchy(p,[i,"u_filter"])["module"]=="filter_unit"
    fail(lambda:e.hierarchy(p,["block_unit"]),"找不到")
    e.apply(p,"top",[{"op":"standard_cell","name":"MY_BUFFER","ports":[
        {"name":"A","direction":"input","width":8},{"name":"Y","direction":"output","width":8}
    ]},{"op":"cell","name":"u_buffer","type":"MY_BUFFER"}])
    assert "MY_BUFFER" in e.view(p,"top")["standard_cell_types"]
    assert "MY_BUFFER" not in e.view(p,"top")["submodule_types"]
    assert e.view(p,"top")["standard_cell_origins"]["MY_BUFFER"]=="自建"
    pins=next(c["pins"] for c in e.view(p,"top")["cells"] if c["name"]=="u_buffer")
    assert [(a["name"],a["width"]) for a in pins]==[("A",8),("Y",8)]
    assert all(c["name"]!="u_buffer" for c in e.hierarchy(p,[])["children"])
    e.apply(p,"top",[{"op":"symbol","type":"MY_BUFFER","value":{"kind":"custom","paths":[[[0,0],[80,50],[0,100],[0,0]]],"anchors":{"A":50,"Y":50}}}])
    fail(lambda:e.add_standard_cell(p,"block_unit",[{"name":"a","direction":"input","width":1}]),"已被")
    fail(lambda:e.add_standard_cell(p,"M",[
        {"name":"a","direction":"input","width":1},{"name":"a","direction":"output","width":1}]),"重复")
    fail(lambda:e.add_standard_cell(p,"N",[{"name":"a","direction":"input","width":0}]),"位宽")
    p2=sample()
    e.apply(p2,"top",[{"op":"cell","name":f"u_{i:03}","type":"filter_unit"} for i in range(105)])
    assert len(e.hierarchy(p2,[])["children"])==100 and e.hierarchy(p2,[])["next_offset"]==100
    assert len(e.hierarchy(p2,[],100)["children"])==7
    p2["design"]["modules"]["filter_unit"]["cells"]["self_ref"]={"type":"filter_unit"}
    hit=e.hierarchy(p2,["u_first","u_filter"])["children"][0]
    assert hit["recursive"] and not hit["expandable"]
    fail(lambda:e.hierarchy(p2,["u_first","u_filter","self_ref"]),"递归")

async def browser(url,fixture):
    async with async_playwright() as w:
        br=await w.chromium.launch(executable_path=os.environ["CHROMIUM"],args=["--no-sandbox","--disable-dev-shm-usage"])
        page=await br.new_page(viewport={"width":1450,"height":900},accept_downloads=True)
        errs=[];page.on("pageerror",lambda ex:errs.append(str(ex)))
        page.on("dialog",lambda d:d.accept())
        await page.goto(url)
        await expect(page.locator("#status")).to_contain_text("就绪")
        await page.locator("#import").click()
        await page.locator("#jsonFile").set_input_files(fixture)
        await page.get_by_role("button",name="导入并布局").click()
        tree=page.locator("#hierarchy")
        await expect(tree.get_by_role("button",name="展开 u_first",exact=True)).to_be_visible()
        await tree.get_by_role("button",name="展开 u_second",exact=True).click()
        await expect(page.locator("#scopePath")).to_have_text("top")
        await tree.get_by_role("button",name="u_filter filter_unit",exact=True).click()
        await expect(page.locator("#scopePath")).to_have_text("top.u_second.u_filter")
        await tree.get_by_role("button",name="折叠 u_second",exact=True).click()
        await expect(tree.get_by_role("button",name="u_filter filter_unit",exact=True)).to_have_count(0)
        await tree.get_by_role("button",name="展开 u_first",exact=True).click()
        await tree.get_by_role("button",name="u_filter filter_unit",exact=True).click()
        await expect(page.locator("#scopePath")).to_have_text("top.u_first.u_filter")
        await tree.get_by_role("button",name="top",exact=True).click()
        await expect(page.locator("#title")).to_have_text("top")
        await page.locator("#newStd").click()
        await page.locator("#stdName").fill("CUSTOM_BUFFER")
        await page.get_by_role("spinbutton",name="位宽",exact=True).first.fill("8")
        await page.get_by_role("spinbutton",name="位宽",exact=True).nth(1).fill("8")
        await page.locator("#saveStd").click()
        await expect(page.locator("#stdDialog")).not_to_be_visible()
        await expect(page.locator("#stdTypes")).to_have_value("CUSTOM_BUFFER")
        assert "CUSTOM_BUFFER" not in await page.locator("#types").inner_text()
        await page.locator("#placeStd").click()
        await expect(page.locator('[data-cell="u_custom_buffer1"]')).to_have_count(1)
        await page.locator('[data-cell="u_custom_buffer1"] [data-hit]').click()
        await expect(page.locator("#selection")).to_contain_text("8 bit")
        await expect(page.get_by_role("button",name="进入子模块")).to_have_count(0)
        await page.reload()
        await expect(page.locator("#stdTypes")).to_have_value("CUSTOM_BUFFER")
        assert "CUSTOM_BUFFER" not in await tree.inner_text()
        await page.locator("#theme").click()
        await tree.get_by_role("button",name="展开 u_first",exact=True).click()
        await expect(tree.get_by_role("button",name="u_filter filter_unit",exact=True)).to_be_visible()
        await page.screenshot(path=Path(os.environ.get("DC_TEST_OUTPUT","/tmp"))/"Digital-Canvas-v0.2.2.png")
        assert not errs,errs
        await br.close()

if __name__=="__main__":
    unit()
    with tempfile.TemporaryDirectory() as d:
        with socket.socket() as so:so.bind(("127.0.0.1",0));port=so.getsockname()[1]
        f=Path(d)/"hierarchy-fixture.canvas.json";f.write_text(json.dumps(sample()))
        url=f"http://127.0.0.1:{port}"
        proc=subprocess.Popen([sys.executable,str(ROOT/"server.py"),"--port",str(port),"--project",d+"/current.json"])
        try:
            for _ in range(60):
                try:urlopen(url+"/api/meta",timeout=1).read();break
                except OSError:time.sleep(.1)
            asyncio.run(browser(url,f))
        finally:proc.terminate();proc.wait(timeout=10)
    print("PASS: real instance tree, shared definition distinct paths, collapsed branches, 8-bit custom library cell, persistence, and safe pagination.")
