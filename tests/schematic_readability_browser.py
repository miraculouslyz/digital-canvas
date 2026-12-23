"""Editor, offline ZIP and mocked live scope: filtering and width marks are presentation only."""
from pathlib import Path
import xml.etree.ElementTree as ET
from route_drag_browser import circuit, expect, run, routes

def fixture():
    p=circuit(); m=p["design"]["modules"]["top"]
    for name,width,bit in [("payload",8,120),("clk_local",1,150)]:
        bits=list(range(bit,bit+width));m["ports"][name]=dict(direction="input",bits=bits)
        y=780 if width>1 else 920
        p["port_positions"]["top"][name]=[120,y]
        for i in range(2 if width>1 else 1):
            c=name+str(i);p["positions"]["top"][c]=[650+i*50,y-47+i*75]
            m["cells"][c]=dict(type="block",hide_name=0,attributes={},parameters={},connections={"I":bits},port_directions={"I":"input"})
    return p

def check(page,mode,project):
    l=page.locator
    groups=l("#canvas [data-reading-route]");expect(groups).to_have_count(18)
    before=project(); paths=routes(page)
    def members(name):return groups.filter(has=l(f'[data-route*="{name}"]'))
    def display(rows):return rows.evaluate_all("(els)=>els.map(el=>getComputedStyle(el).display)")
    def opacity(rows):return rows.evaluate_all("(els)=>els.map(el=>getComputedStyle(el).opacity)")
    clk,rst,bus=members("clk_local"),members("rst"),members("payload")
    cycle=l("#globalNetCycle"); expect(cycle).to_be_visible()
    expect(rst).to_have_count(3);expect(bus).to_have_count(2)
    expect(l("#canvas [data-bus-width]")).to_have_count(1)
    expect(l("#canvas [data-bus-width] text")).to_have_text("8")
    cycle.click();assert opacity(rst)==["0.19"]*3 and opacity(clk)==["1"];cycle.click()
    assert display(rst)==["none"]*3 and display(clk)!=["none"]
    assert routes(page)==paths
    def settings(): l("#settings").click()
    def done(): l("#settingsForm button[type=submit]").click()
    settings(); l("#readingPatterns").fill("pay*");l("#readingPatterns").press("Tab")
    assert display(bus)==["none"]*2 and display(rst)!=["none"]*3
    l("#readingFanout").fill("3");l("#readingFanout").press("Tab")
    assert display(bus)!=["none"]*2
    l("#readingBusWidths").uncheck();expect(l("#canvas [data-bus-width]")).to_have_count(0)
    l("#readingBusWidths").check();l("#readingFanout").fill("2");l("#readingFanout").press("Tab")
    l("#readingPatterns").fill("clk*, rst*, reset*");l("#readingPatterns").press("Tab")
    l("#monoInk").check();done()
    def export_svg():
        with page.expect_download() as ev: l("#exportSVG").evaluate("e=>e.click()")
        return ET.fromstring(Path(ev.value.path()).read_bytes())
    pic=export_svg(); marks=[e for e in pic.iter() if e.get('data-bus-width')=='8']
    assert len(marks)==1 and list(marks[0])[1].get("fill") in ("#000","#000000")
    masked=[e for e in pic.iter() if "rst" in e.get("data-reading-route","") and e.get("display")=="none"]
    assert len(masked)==3
    cycle.click(); assert display(rst)!=["none"]*3
    settings();l("#monoInk").uncheck();done()
    assert project()==before and routes(page)==paths
    print(mode,"PASS clock/reset, fan-out, custom mask, width, SVG, monochrome, unmodified model + routing",flush=True)

if __name__=="__main__":run(fixture,check)
