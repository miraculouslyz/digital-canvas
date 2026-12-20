"""Check the app's actual gate shapes, wiring geometry and exports."""
import asyncio, json, os, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.request import urlopen
from xml.etree import ElementTree
from playwright.async_api import async_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
orig=ROOT/"examples/counter3/counter3-gates.canvas.json"
OUT=Path(os.environ.get("DC_TEST_OUTPUT","/tmp")).resolve()
PORT=int(os.environ.get("DC_SYMBOL_PORT","8770")); URL=f"http://127.0.0.1:{PORT}"
async def run():
    async with async_playwright() as w:
        b=await w.chromium.launch(executable_path=os.environ.get("CHROMIUM"),headless=True,args=["--no-sandbox"])
        p=await b.new_page(viewport={"width":1500,"height":855},accept_downloads=True)
        errors=[];p.on("pageerror",lambda e:errors.append(str(e)))
        await p.goto(URL)
        await expect(p.locator("#title")).to_have_text("top")
        await p.locator("#import").click()
        await p.locator("#jsonFile").set_input_files(orig)
        await p.get_by_role("button",name="导入并布局").click()
        await expect(p.locator("#counts")).to_have_text("7 实例 · 5 端口")
        for typ,n,body in [("NOT",1,"path"),("XOR",2,"path"),("AND",1,"path"),("DFFR",3,"rect")]:
            shape=p.locator(f'[data-symbol="{typ}"] {body}[data-role="symbol-body"]')
            await expect(shape).to_have_count(n)
        await expect(p.locator('[data-role="xor-arc"]')).to_have_count(2)
        await expect(p.locator('[data-role="inversion-bubble"]')).to_have_count(1)
        await expect(p.locator('[data-role="reset-bubble"]')).to_have_count(3)
        await expect(p.locator('[data-role="clock-edge"]')).to_have_count(3)
        # Output midpoint of a two-input gate equals the horizontal centerline.
        ox=await p.locator('[data-pin="u_xor2.Y"] circle').first.get_attribute("cy")
        ia=await p.locator('[data-pin="u_xor2.A"] circle').first.get_attribute("cy")
        ib=await p.locator('[data-pin="u_xor2.B"] circle').first.get_attribute("cy")
        assert float(ox)==(float(ia)+float(ib))/2
        await p.locator("#fit").click()
        await p.screenshot(path=OUT/"Digital-Canvas-v0.1.1-Counter.png")
        for button,fn in [("#exportSVG","Digital-Canvas-v0.1.1-Counter.svg"),("#save","Digital-Canvas-v0.1.1-Counter.canvas.json")]:
            async with p.expect_download() as ev:await p.locator(button).click()
            await (await ev.value).save_as(OUT/fn)
        assert not errors,errors
        await b.close()
    actual=json.loads((OUT/"Digital-Canvas-v0.1.1-Counter.canvas.json").read_text())
    assert actual["design"]==json.loads(orig.read_text())["design"]
    exported=ElementTree.parse(OUT/"Digital-Canvas-v0.1.1-Counter.svg")
    assert len([x for x in exported.iter() if x.attrib.get("data-symbol")])==7

if __name__=="__main__":
    with tempfile.TemporaryDirectory() as d, (OUT/"symbol_test_server.log").open("w") as log:
        srv=subprocess.Popen([sys.executable,str(ROOT/"server.py"),"--port",str(PORT),"--project",d+"/counter.json"],stdout=log,stderr=log)
        try:
            for _ in range(60):
                try:
                    with urlopen(URL+"/api/meta",timeout=1) as f:f.read()
                    break
                except OSError:time.sleep(.1)
            else:raise RuntimeError("Local server not ready")
            asyncio.run(run())
        finally:srv.terminate();srv.wait(timeout=10)
    print("SYMBOL PASS: standard body paths and clock/reset marks, native SVG and unchanged project connectivity")
