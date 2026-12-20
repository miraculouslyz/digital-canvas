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
        await pg.locator("#settings").click()
        await expect(switch).to_be_checked()
        await pg.get_by_role("button",name="完成").click()
        before=await view()
        assert probe(before)["xy"]==[240,80]
        # Routes now use a custom tooltip. Identify the exact output edge.
        wire=pg.locator("""#canvas path[data-route='[["c","u_probe","Y"],["p","y","y"]]']""")
        oldwire=await wire.get_attribute("d")
        await drag(6,0)
        assert (await view())["revision"]==before["revision"]
        await drag(14,15)
        await expect(pg.locator("#status")).to_contain_text("已保存")
        aligned=await view()
        assert probe(aligned)["xy"]==[260,100],probe(aligned)
        assert await wire.get_attribute("d")!=oldwire
        assert aligned["edges"]==before["edges"]
        await pg.locator("#settings").click()
        await switch.uncheck()
        await pg.get_by_role("button",name="完成").click()
        await pg.reload()
        await expect(pg.locator("#gridStatus")).to_have_text("自由拖动")
        assert probe(await view())["xy"]==[260,100]
        await drag(13,7)
        await expect(pg.locator("#status")).to_contain_text("已保存")
        free=probe(await view())["xy"]
        assert 271<=free[0]<=275 and 105<=free[1]<=109,free
        await pg.locator("#settings").click()
        await switch.check()
        await pg.get_by_role("button",name="完成").click()
        assert probe(await view())["xy"]==free
        canvas=pg.locator("#canvas")
        assert await canvas.locator('[data-grid="major"]').count()==1
        vb=await canvas.get_attribute("viewBox")
        box=await canvas.bounding_box()
        await pg.mouse.move(box["x"]+box["width"]/2,box["y"]+box["height"]/2)
        await pg.mouse.wheel(0,-100)
        assert await canvas.get_attribute("viewBox")!=vb
        await drag(12,10)
        await expect(pg.locator("#status")).to_contain_text("已保存")
        assert all(n%20==0 for n in probe(await view())["xy"])
        async with pg.expect_download() as event:await pg.locator("#exportSVG").click()
        svg=await (await event.value).path()
        assert "dc-grid-" not in Path(svg).read_text()
        await pg.locator("#theme").click()
        await pg.locator("#settings").click()
        await expect(switch).to_be_checked()
        await pg.screenshot(path=Path(os.environ.get("DC_TEST_OUTPUT","/tmp"))/"Digital-Canvas-v0.2.3.png")
        await pg.get_by_role("button",name="完成").click()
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
    print("PASS: snapped drag and stable wiring; free movement and persistence; zoom, grid-free export, unchanged old positions")
