"""UI acceptance: persistent theme/pan, custom Liberty symbol and true KDB snapshot."""
import asyncio, json, os, socket, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.request import urlopen
from playwright.async_api import async_playwright, expect
root=Path(__file__).resolve().parents[1]
output=Path(os.environ.get("DC_TEST_OUTPUT","/tmp"))
async def check(url):
    async with async_playwright() as w:
        browser=await w.chromium.launch(executable_path=os.environ["CHROMIUM"],args=["--no-sandbox","--disable-dev-shm-usage"])
        page=await browser.new_page(viewport={"width":1450,"height":960})
        errors=[]
        page.on("pageerror",lambda x:errors.append(str(x)))
        page.on("dialog",lambda d:d.accept())
        await page.goto(url)
        await expect(page.locator("#status")).to_contain_text("就绪")
        await page.locator("#theme").click()
        await expect(page.locator("html")).to_have_attribute("data-theme","light")
        assert "rgb(255, 255, 255)" in await page.locator(".viewport").evaluate("(x)=>getComputedStyle(x).background")
        await page.reload()
        await expect(page.locator("html")).to_have_attribute("data-theme","light")
        canvas=page.locator("#canvas")
        await expect(page.locator("#status")).to_contain_text("就绪")
        box=await canvas.bounding_box()
        x=box["x"]+box["width"]*.83;y=box["y"]+box["height"]*.80
        async def drag():
            await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+40,y+35,steps=6);await page.mouse.up()
        before=await canvas.get_attribute("viewBox")
        await drag()
        assert await canvas.get_attribute("viewBox")==before
        await page.locator("#panLock").click()
        await drag()
        assert await canvas.get_attribute("viewBox")!=before
        await page.locator("#panLock").click()
        await page.locator("#import").click()
        await page.locator("#jsonFile").set_input_files(root/"docs/cloud-example.canvas.json")
        await page.get_by_role("button",name="导入并布局").click()
        await expect(page.locator("#title")).to_have_text("logic_select_demo",timeout=90000)
        await page.locator('[data-cell="u_sample"] [data-hit]').click()
        await expect(page.locator("#selection .chip")).to_have_text("DFF_X1")
        await page.locator("#selection").get_by_role("button",name="编辑符号").click()
        await page.locator("#symbolKind").select_option("custom")
        b=await page.locator("#symbolPreview").bounding_box()
        for x,y in [(18,20),(81,20),(81,82),(18,82),(18,20)]:
            await page.mouse.click(b["x"]+b["width"]*x/100,b["y"]+b["height"]*y/100)
        await page.get_by_label("引脚位置 CK",exact=True).fill("75")
        await page.locator("#saveSymbol").click()
        await expect(page.locator("#symbolDialog")).not_to_be_visible()
        await expect(page.locator('[data-cell="u_sample"] [data-symbol="custom"] polyline')).to_have_count(1)
        await page.reload()
        await expect(page.locator('[data-cell="u_sample"] [data-symbol="custom"] polyline')).to_have_count(1)
        await page.screenshot(path=output/"Digital-Canvas-v0.2.1-light.png")
        await page.locator("#import").click()
        await page.locator("#openVerdi").click()
        await page.locator("#kdbSnapshot").set_input_files(root/"tests/fixtures/example-verdi.npi.tsv")
        await page.get_by_role("button",name="导入 Verdi",exact=True).click()
        await expect(page.locator("#title")).to_have_text("example_top")
        await expect(page.locator('[data-pin="u_source.link_o"]')).to_have_count(1)
        await expect(page.locator('[data-pin="u_sink.link_i"]')).to_have_count(1)
        await expect(page.locator("#diagnostic")).to_contain_text("未绘制连接 1")
        await expect(page.locator("#exportV")).to_be_disabled()
        await page.locator("#netQuery").fill("sample_link")
        await page.locator('[data-cell="u_source"] [data-hit]').click()
        await expect(page.get_by_label("u_source.link_o",exact=True)).to_have_value("sample_link")
        await page.screenshot(path=output/"Digital-Canvas-v0.2.1-Verdi.png")
        await page.get_by_role("button",name="进入子模块").click()
        await expect(page.locator("#title")).to_have_text("example_source")
        assert await page.locator("#canvas [data-cell]").count()==1
        assert not errors,errors
        await browser.close()
if __name__=="__main__":
    with tempfile.TemporaryDirectory() as d:
        with socket.socket() as s:s.bind(("127.0.0.1",0));port=s.getsockname()[1]
        url=f"http://127.0.0.1:{port}"
        p=subprocess.Popen([sys.executable,str(root/"server.py"),"--port",str(port),"--project",d+"/test.json"])
        try:
            for _ in range(60):
                try:urlopen(url+"/api/meta",timeout=1).read();break
                except OSError:time.sleep(.1)
            asyncio.run(check(url))
        finally:p.terminate();p.wait(timeout=10)
    print("PASS: light theme reload, locked/unlocked pan, Liberty symbol draw/persist, Verdi import and hierarchy.")
