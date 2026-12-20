"""Chromium/Playwright UI + actual MCP stdio + live shared project."""
import asyncio, os, subprocess, sys, tempfile, urllib.request, json, time
from pathlib import Path
from playwright.async_api import async_playwright, expect
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
ROOT=Path(__file__).resolve().parents[1]
PORT=int(os.environ.get("TEST_PORT","8767"))
URL=f"http://127.0.0.1:{PORT}"
OUT=Path(os.environ.get("DC_TEST_OUTPUT","/tmp")).resolve()
def fetch(route,json_body=None):
    req=urllib.request.Request(URL+"/api/"+route,data=json.dumps(json_body).encode() if json_body is not None else None,headers={"Content-Type":"application/json"})
    with urllib.request.urlopen(req,timeout=45) as r:return json.load(r)

async def browser():
    async with async_playwright() as pw:
        br=await pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"),headless=True,args=["--no-sandbox"])
        page=await br.new_page(viewport={"width":1400,"height":880},accept_downloads=True)
        errors=[];page.on("pageerror",lambda err:errors.append(str(err)))
        page.on("dialog",lambda dialog:dialog.accept())
        await page.goto(URL)
        await expect(page.locator("#status")).to_contain_text("就绪")
        await page.locator("#import").click()
        await page.locator("#hdlFiles").set_input_files(ROOT/"examples/demo.v")
        await page.locator("#libFiles").set_input_files(ROOT/"examples/demo.lib")
        await page.locator("#topName").fill("logic_select_demo")
        await page.get_by_role("button",name="导入并布局").click()
        await expect(page.locator("#title")).to_have_text("logic_select_demo",timeout=60000)
        await expect(page.locator('[data-cell="u_sample"]')).to_have_count(1)
        await page.screenshot(path=OUT/"Digital Canvas 云端试运行.png")
        await page.locator('[data-cell="u_source"] rect').click()
        await page.get_by_role("button",name="进入子模块").click()
        await expect(page.locator("#title")).to_have_text("select_pair")
        await expect(page.locator('[data-cell="u_select"]')).to_have_count(1)
        await page.locator("#hierarchy .hierarchy-label").first.click()
        for button,suffix in [("#exportV",".v"),("#exportSVG",".svg"),("#save",".canvas.json")]:
            async with page.expect_download(timeout=60000) as event:await page.locator(button).click()
            dl=await event.value
            assert dl.suggested_filename.endswith(suffix)
            await dl.save_as(OUT/("browser_export"+suffix))
        await page.locator("#netQuery").fill("next_state")
        await page.locator("#focus").click()
        await expect(page.locator("#counts")).to_contain_text("2/2 实例")
        await page.locator("#unfocus").click()
        await expect(page.locator("#counts")).not_to_contain_text("2/2 实例")
        await page.locator("#new").click()
        await expect(page.locator("#title")).to_have_text("top")
        async with stdio_client(StdioServerParameters(command=sys.executable,args=[str(ROOT/"mcp_server.py")],env={**os.environ,"DIGITAL_CANVAS_PORT":str(PORT)})) as (r,w):
            async with ClientSession(r,w) as session:
                await session.initialize()
                listed=await session.list_tools()
                assert {"digital_canvas_edit","digital_canvas_inspect","digital_canvas_wave_signals"} <= {t.name for t in listed.tools}
                async def call(tool,params):
                    out=await session.call_tool(tool,params)
                    assert not out.is_error,out
                    return out.structured_content if out.structured_content is not None else json.loads(out.content[0].text)
                meta=await call("digital_canvas_modules",{})
                ops=[{"op":"port","name":n,"direction":d} for n,d in [("a","input"),("b","input"),("y","output")]]
                res=await call("digital_canvas_edit",{"module":"top","revision":meta["revision"],"operations":ops})
                stale=await session.call_tool("digital_canvas_edit",{"module":"top","revision":meta["revision"],"operations":[{"op":"net","name":"should_not_exist"}]})
                assert stale.is_error and "项目已更新" in stale.content[0].text
                bad_batch=await session.call_tool("digital_canvas_edit",{"module":"top","revision":res["revision"],"operations":[{"op":"net","name":"rollback_me"},{"op":"made_up"}]})
                assert bad_batch.is_error and "Unknown operation" in bad_batch.content[0].text
                verify=await call("digital_canvas_inspect",{"module":"top"})
                assert ["a","b","y"]==[n["name"] for n in verify["nets"]]
                await expect(page.locator("#counts")).to_contain_text("3 端口",timeout=10000)
                await page.get_by_role("button",name="AND",exact=True).click()
                await expect(page.locator('[data-cell="u_and1"] [data-symbol="AND"]')).to_have_count(1)
                await page.locator("#wire").click()
                for a,b in [("p:a","u_and1.A"),("p:b","u_and1.B"),("u_and1.Y","p:y")]:
                    await page.locator('[data-pin="'+a+'"] circle').first.click()
                    await page.locator('[data-pin="'+b+'"] circle').first.click()
                    await expect(page.locator("#status")).to_contain_text("已保存")
                await page.locator("#pointer").click()
                before=await call("digital_canvas_inspect",{"module":"top"})
                loc=page.locator('[data-cell="u_and1"] [data-hit]')
                bb=await loc.bounding_box()
                await page.mouse.move(bb["x"]+60,bb["y"]+14);await page.mouse.down();await page.mouse.move(bb["x"]+115,bb["y"]+67,steps=8);await page.mouse.up()
                await expect(page.locator("#status")).to_contain_text("已保存")
                g=await call("digital_canvas_inspect",{"module":"top"})
                assert len(g["edges"])==3 and g["cells"][0]["xy"]!=before["cells"][0]["xy"],g
                out=await call("digital_canvas_export_verilog",{})
                assert "DCV_AND u_and1" in out["verilog"] and not out["unresolved"]
                sig=await call("digital_canvas_wave_signals",{"module":"top","scope":"tb.dut","net_names":["y"]})
                assert sig["candidates"][0]["path"]=="tb.dut.y" and not sig["verified_in_waveform"]
        assert not errors,errors
        await br.close()
    print("BROWSER + MCP PASS: import, hierarchy, exports, place, wire, drag, live sync, stale write and rollback, candidate waveform path")
if __name__=="__main__":
    with tempfile.TemporaryDirectory() as d, (OUT/"canvas_server.log").open("w") as log:
        p=subprocess.Popen([sys.executable,str(ROOT/"server.py"),"--port",str(PORT),"--project",d+"/test.json"],stdout=log,stderr=log)
        try:
            for i in range(50):
                try:fetch("meta");break
                except OSError:time.sleep(.1)
            else:raise RuntimeError("server did not start")
            asyncio.run(browser())
        finally:
            p.terminate();p.wait(timeout=10)
