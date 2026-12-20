"""Same-port fanout: move a feeder onto the real T at its branch's foot."""
import json, os
from pathlib import Path
from manual_no_cover_browser import fixture as initial
from offline_feed_endpoint_browser import SELECTED, PEER, CHILD
import route_drag_browser as harness
from route_drag_browser import run, routes, screen, points, expect

def fixture():
    p=initial()
    mod=p["design"]["modules"]["top"]
    bits=list(range(70,86))
    port=mod["ports"].pop("rst")
    port["bits"]=bits
    mod["ports"]["EN0"]=port
    mod["netnames"]["enable_0"]={"bits":bits,"hide_name":0,"attributes":{}}
    for name in ("trunk","branch","sibling"):
        mod["cells"][name]["connections"]["R"]=bits
    reverse,subset=list(reversed(bits)),bits[:8]
    p["design"]["modules"]["load16"]={"attributes":{"blackbox":"1"},"ports":{"R":{"direction":"input","bits":list(range(2,18))}},"netnames":{},"cells":{}}
    mod["ports"]["D00"]["bits"]=list(range(100,116))
    mod["cells"]["dense"]["connections"]["D00"]=list(range(100,116))
    for name,x,y,lanes in [("reversed_load",710,775,reverse),("partial_load",710,910,subset),("new_load",620,560,[])]:
        mod["cells"][name]=dict(type="load16" if name=="new_load" else "block",hide_name=0,attributes={},parameters={},
            connections={"R":lanes},port_directions={"R":"input"})
        p["positions"]["top"][name]=[x,y-47]
    p["port_positions"]["top"]["EN0"]=p["port_positions"]["top"].pop("rst")
    # Convert normalized endpoints without altering any other fixture route.
    for group in ("wire_tracks","wire_junctions"):
        slots=p[group]["top"]
        rename=lambda edge:[["p","EN0","EN0"] if x==["p","rst","rst"] else x for x in edge]
        p[group]["top"]={json.dumps(rename(json.loads(k)),separators=(",",":")):
            dict(row,trunk=rename(row["trunk"])) if "trunk" in row else row
            for k,row in slots.items()}
    for name,y in [("reversed_load",775),("partial_load",910)]:
        line=json.dumps([["p","EN0","EN0"],["c",name,"R"]],separators=(",",":"))
        p["wire_tracks"]["top"][line]=dict(first="h",tracks=[185,y],free=True)
    return p

SELECTED, PEER, CHILD=[key.replace("rst","EN0") for key in (SELECTED,PEER,CHILD)]

def drag(page,start,target, expected=True):
    page.mouse.click(*screen(page,*start))
    grip=page.locator('[data-wire-end-hit="source"]')
    expect(grip).to_have_count(1)
    x,y=page.wait_for_function("""() => {
        const g=document.querySelector('[data-wire-end-hit="source"]'), b=g?.getBoundingClientRect();
        if(!b?.width)return false;
        const x=b.x+b.width/2,y=b.y+b.height/2;
        return document.elementFromPoint(x,y)===g?[x,y]:false;
    }""").json_value()
    page.mouse.move(x,y)
    page.mouse.down()
    page.mouse.move(*screen(page,*target),steps=7)
    ring=page.locator("[data-wire-end-preview] circle")
    anchor=ring.evaluate("e=>[e.getAttribute('visibility'),+e.getAttribute('cx'),+e.getAttribute('cy')]")
    page.mouse.up()
    return anchor

def check(page,mode,project):
    if mode=="live": return
    if mode=="offline": page.locator("#offlineArrange").click()
    expect(page.locator("[data-route]")).to_have_count(17)
    start=routes(page)
    dot=(250,80)
    assert points(start[CHILD])[0]==dot, start[CHILD]
    print(mode,"old parent",start[SELECTED],"dependent",start[CHILD],flush=True)
    old=project()
    def key(name): return json.dumps([["p","EN0","EN0"],["c",name,"R"]],separators=(",",":"))
    for target in ((380,167), *((643, points(start[key(n)])[-1][1]) for n in ("reversed_load","partial_load"))):
        missed=drag(page,(420,490),target)
        assert missed[0]=="hidden",(target,missed)
        assert routes(page)==start and project()==old
    corner=(220,130)
    assert corner in points(start[PEER])
    corner_snap=drag(page,(420,490),corner)
    assert corner_snap==["visible",220,130],corner_snap
    expect(page.locator("#status")).to_contain_text("已移动 T 形接点" if mode=="offline" else "已吸附")
    assert points(routes(page)[SELECTED])[0]==corner
    if mode=="offline":
        page.locator("#offlineUndo").click()
    else:
        page.keyboard.press("Control+z")
        expect(page.locator("#status")).to_contain_text("已撤销")
    assert routes(page)==start
    snap=drag(page,(420,490),dot)
    expected=mode=="offline" and "已移动 T 形接点" or "已吸附"
    status=page.locator("#status").inner_text()
    print(mode,"shared corner/tap preview",snap,"status",status,"route",routes(page)[SELECTED],flush=True)
    assert snap==["visible",250,80],snap
    expect(page.locator("#status")).to_contain_text(expected)
    after=routes(page)
    assert points(after[SELECTED])[0]==dot,after[SELECTED]
    assert points(after[CHILD])[0]==points(start[SELECTED])[0],after[CHILD]
    assert points(after[CHILD])[-1]==points(start[CHILD])[-1]
    assert all(after[k]==v for k,v in start.items() if k not in {SELECTED,CHILD})
    assert project()["design"]==old["design"]
    if mode=="offline":
        page.locator("#offlineUndo").click();assert routes(page)==start
        page.locator("#offlineRedo").click();assert routes(page)==after
    else:
        page.reload();expect(page.locator("[data-route]")).to_have_count(17)
        assert routes(page)==after
        # A newly drawn branch on the real tee shares exactly that point.
        page.locator("#wire").click()
        page.mouse.click(*screen(page,*dot))
        expect(page.locator("#status")).to_contain_text("EN0")
        pin=next(el for el in page.locator("[data-wire-pin-key]").all() if
            json.loads(el.get_attribute("data-wire-pin-key"))==["c","new_load","R"])
        pin.locator("[data-role=terminal-mark]").click(force=True)
        expect(page.locator("#status")).to_contain_text("已连接")
        assert points(routes(page)[key("new_load")])[0]==dot

if __name__=="__main__":
    if os.getenv("CANVAS_SOURCE"):
        harness.ROOT=Path(os.environ["CANVAS_SOURCE"])
    run(fixture,check)
