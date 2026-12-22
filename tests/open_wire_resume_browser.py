"""Use both directions and drag-and-drop to close actual visible draft ends."""
from route_drag_browser import circuit, expect, points, routes, run, screen

def fixture():
    p=circuit()
    m=p["design"]["modules"]["top"]
    m["netnames"]["rst"]={"bits":[2],"attributes":{},"hide_name":0}
    for name,xy in [("extraA",[730,210]),("extraB",[730,355])]:
        m["cells"][name]=dict(type="block",hide_name=0,attributes={},parameters={},
            connections={"R":[]},port_directions={"R":"input"})
        p["positions"]["top"][name]=xy
    p["open_wires"]={"top":{
        "stub_reverse":{"endpoint":["p","rst","rst"],"path":[[155,80],[240,80],[240,222],[295,222],[295,255],[620,255],[620,315],[310,315],[310,385],[540,385]]},
        "stub_drag":{"endpoint":["c","extraB","R"],"path":[[721,402],[570,402],[570,145]]},
    }}
    return p

def check(page, mode, project):
    if mode!="rtl": return
    q=page.locator
    def tip(id):return q(f'[data-open-end="{id}"]')
    def dot(locator):
        b=locator.bounding_box()
        return [b["x"]+b["width"]/2,b["y"]+b["height"]/2]
    def pin(name):
        return q(f'[data-cell="{name}"]').evaluate("""e=>{
            const pin=[...document.querySelectorAll("[data-endpoint-key]")].find(pin=>JSON.parse(pin.dataset.endpointKey)[1]===e.dataset.cell);
            const r=pin.querySelector("[data-role=terminal-mark]").getBoundingClientRect();
            return [r.x+r.width/2,r.y+r.height/2];
        }""")
    def bits(name):return project()["design"]["modules"]["top"]["cells"][name]["connections"]["R"]
    old=project()["design"]; peers=routes(page)
    expect(q('[data-open-wire="stub_reverse"]')).to_have_attribute("data-open-wire-net","rst")
    expect(tip("stub_reverse").locator("title")).to_have_text("rst · 1 bit · 末端悬空；可从任一端续接。")
    page.mouse.click(*screen(page,270,222))
    expect(q('[data-open-wire="stub_reverse"]')).to_have_attribute("data-selected-open-wire","yes")
    expect(q("#selection h3")).to_have_text("悬空线 · rst")
    expect(q("[data-selected-net-wire]")).to_have_count(3)
    page.keyboard.press("9")
    expect(q("[data-marked-wire]")).to_have_count(3)
    page.keyboard.press("0")
    expect(q("[data-marked-wire]")).to_have_count(0)
    page.keyboard.press("Escape")
    expect(q("[data-selected-open-wire]")).to_have_count(0)
    assert project()["design"]==old
    q("#wire").click()
    page.mouse.click(*pin("extraA"))
    page.mouse.click(*dot(tip("stub_reverse")))
    expect(q("#status")).to_contain_text("已连接")
    expect(tip("stub_reverse")).to_have_count(0)
    assert bits("extraA")==[2] and "stub_reverse" not in project()["open_wires"]["top"]
    snap=routes(page)
    new_key='[["p","rst","rst"],["c","extraA","R"]]'
    path=points(snap[new_key])
    assert len(path)<=6,(new_key,path)
    assert all(snap[k]==v for k,v in peers.items()),(snap,peers)
    # Same connection persists after reload; the other stub still exists.
    page.reload()
    expect(tip("stub_drag")).to_be_attached()
    expect(tip("stub_reverse")).to_have_count(0)
    # From selection mode, drag the hollow end of a free input's stub onto rst.
    a=dot(tip("stub_drag")); b=screen(page,563,80)
    page.mouse.move(*a);page.mouse.down();page.mouse.move(*b,steps=8);page.mouse.up()
    expect(q("#status")).to_contain_text("已连接")
    expect(tip("stub_drag")).to_have_count(0)
    assert bits("extraB")==[2] and not project()["open_wires"]["top"]
    page.reload()
    expect(q("[data-route]")).to_have_count(17)
    expect(q("[data-open-end]")).to_have_count(0)
    page.keyboard.press("Control+z")
    expect(tip("stub_drag")).to_be_attached()
    assert not bits("extraB") and bits("extraA")==[2]
    print("PASS reverse pin-to-stub, stub drag to existing wire, bound-net caption, reload, undo",flush=True)
if __name__=="__main__":run(fixture,check)
