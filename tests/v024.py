"""Browser checks for world-aligned grid and the persisted snap setting."""
import asyncio,json,os,socket,subprocess,sys,tempfile,time
from pathlib import Path
from urllib.request import urlopen
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import engine as e

def sample():
    p=e.blank()
    e.apply(p,"top",[
        {"op":"port","name":"a","direction":"input","width":1},
        {"op":"port","name":"y","direction":"output","width":1},
        {"op":"cell","name":"u_probe","type":"DCV_BUF","x":240,"y":80},
        {"op":"connect","cell":"u_probe","pin":"A","net":"a"},
        {"op":"connect","cell":"u_probe","pin":"Y","net":"y"},
    ])
    return p

async def check(url):
    async with async_playwright() as w:
        br=await w.chromium.launch(executable_path=os.environ["CHROMIUM"],args=["--no-sandbox","--disable-dev-shm-usage"])
        pg=await br.new_page(viewport={"width":1420,"height":850},accept_downloads=True)
        page_errors=[]
        pg.on("pageerror",lambda ex:page_errors.append(str(ex)))
        await pg.goto(url)
        await expect(pg.locator("#status")).to_contain_text("就绪")
        loc=pg.locator('[data-cell="u_probe"] [data-hit]')
        switch=pg.get_by_role("switch",name="拖动吸附网格")
        await expect(loc).to_have_count(1)
        async def view():return await pg.evaluate('async()=>await (await fetch("/api/view")).json()')
        def probe(v):return next(c for c in v["cells"] if c["name"]=="u_probe")
        async def drag(dx,dy):
            pos=await loc.bounding_box()
            sc=await pg.locator("#canvas").evaluate("(s)=>s.getScreenCTM().a")
            start=(pos["x"]+14,pos["y"]+12)
            await pg.mouse.move(*start);await pg.mouse.down()
            await pg.mouse.move(start[0]+dx*sc,start[1]+dy*sc,steps=6);await pg.mouse.up()
        choice=pg.get_by_label("网格步长（画布单位）")
        custom=pg.get_by_label("自定义步长",exact=True)
        done=pg.get_by_role("button",name="完成")
        canvas=pg.locator("#canvas")
        minor=canvas.locator("#dc-grid-minor")
        major=canvas.locator("#dc-grid-major")
        async def step(n):
            await expect(minor).to_have_attribute("width",str(n))
            await expect(major).to_have_attribute("width",str(5*n))
            await expect(pg.locator("#gridStatus")).to_have_text("吸附 · "+str(n))
        before=await view()
        await step(20)
        for n in [5,10,40]:
            await pg.locator("#settings").click()
            await choice.select_option(str(n))
            await expect(custom).to_be_hidden()
            await done.click()
            await step(n)
            assert (await view())["revision"]==before["revision"]
        await drag(25,25)
        await expect(pg.locator("#status")).to_contain_text("已保存")
        assert probe(await view())["xy"]==[280,120]
        await pg.locator("#settings").click()
        await choice.select_option("custom")
        await custom.fill("0")
        await done.click()
        await expect(pg.locator("#settingsDialog")).to_be_visible()
        await custom.fill("1.5")
        await done.click()
        await expect(pg.locator("#settingsDialog")).to_be_visible()
        await custom.fill("201")
        await done.click()
        await expect(pg.locator("#settingsDialog")).to_be_visible()
        await custom.fill("13")
        await done.click()
        await step(13)
        assert probe(await view())["xy"]==[280,120]
        await pg.reload()
        await step(13)
        await drag(13,12)
        await expect(pg.locator("#status")).to_contain_text("已保存")
        after=await view()
        assert probe(after)["xy"]==[299,130],probe(after)
        assert before["edges"]==after["edges"]
        await pg.locator("#settings").click()
        await expect(choice).to_have_value("custom")
        await expect(custom).to_have_value("13")
        await switch.uncheck()
        await done.click()
        await pg.reload()
        await expect(pg.locator("#gridStatus")).to_have_text("自由拖动")
        await expect(minor).to_have_attribute("width","13")
        await pg.locator("#settings").click()
        await switch.check()
        await done.click()
        await step(13)
        await pg.locator("#theme").click()
        await pg.locator("#settings").click()
        await pg.screenshot(path=Path(os.environ.get("DC_TEST_OUTPUT","/tmp"))/"Digital-Canvas-v0.2.4.png")
        await done.click()
        await pg.evaluate("localStorage.setItem('dc-grid-step', '2000')")
        await pg.reload()
        await step(20)
        assert not page_errors,page_errors
        await br.close()

if __name__=="__main__":
    with tempfile.TemporaryDirectory() as d:
        with socket.socket() as sk:sk.bind(("127.0.0.1",0));port=sk.getsockname()[1]
        f=Path(d)/"grid.canvas.json";f.write_text(json.dumps(sample()),encoding="utf-8")
        url=f"http://127.0.0.1:{port}"
        p=subprocess.Popen([sys.executable,str(ROOT/"server.py"),"--port",str(port),"--project",str(f)])
        try:
            for _ in range(70):
                try:urlopen(url+"/api/meta",timeout=1).read();break
                except OSError:time.sleep(.1)
            asyncio.run(check(url))
        finally:p.terminate();p.wait(timeout=10)
    print("PASS: presets, custom validation, persisted custom drag and grid, no layout or wiring change on setting, independent switch")
