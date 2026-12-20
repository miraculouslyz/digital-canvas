"""Stable shared stem for a whole port bus with multiple separated loads."""
import json
from route_drag_browser import run, routes, points, expect
from port_trunk_browser import fixture as make_fixture

def fixture():
    p=make_fixture()
    m=p["design"]["modules"]["top"]
    keep={"EN0"}
    m["ports"]={k:v for k,v in m["ports"].items() if k in keep}
    del m["cells"]["dense"];del m["cells"]["new_load"]
    for i,name in enumerate(("a","b","c","d","e","f")):
        m["cells"][name]=m["cells"]["trunk"].copy()
        p["positions"]["top"][name]=[245,120+i*130]
    for name in ("trunk","branch","sibling","reversed_load","partial_load"):
        del m["cells"][name]
    p["wire_tracks"]["top"].clear();p["wire_junctions"]["top"].clear()
    p["port_positions"]["top"]["EN0"]=[150,365]
    return p

def verify(page):
    expect(page.locator("[data-route]")).to_have_count(6)
    expect(page.locator('[data-wire-branch="true"]')).to_have_count(5)
    dots=page.locator("[data-wire-junction]").evaluate_all(
        "els=>els.map(e=>[+e.getAttribute('cx'),+e.getAttribute('cy')])")
    assert len(dots)==5 and len(set(map(tuple,dots)))==5,dots
    paths=routes(page); starts=[points(s)[0] for s in paths.values()]
    assert sum(p not in set(map(tuple,dots)) for p in starts)==1,starts
    assert not page.locator("[data-route-blocked]").count()

def check(page,mode,project):
    verify(page)
    ready=routes(page)
    if mode=="offline":
        old=project()
        page.locator("#liveReroute").click()
        expect(page.locator("#status")).to_contain_text("已按当前位置重新布线")
        verify(page)
        assert project()==old
    print(mode,"PASS verified 16-bit input: one stem, five separate branches",flush=True)

if __name__=="__main__":
    run(fixture,check)
