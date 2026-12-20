"""Read-only live layout/routing acceptance: real browser/renderer, synthetic NPI responses.
CHROMIUM=/usr/bin/chromium python tests/live_layout_browser.py
No KDB, customer RTL, commercial EDA, Yosys, Graphviz or network service needed.
"""
import json, os, re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from verdi_live_test import fixture, pin, convert

BASE=Path(__file__).resolve().parents[1]
def sample(session="fixtureA"):
    q=fixture()
    for name, pins in [("u_driver",[pin("Y","output","link")]),("u_sink",[pin("A","input","link")]),
                       ("u_obstacle",[])]:
        q["children"].append(dict(name=name,scope="root."+name,definition=name[2:],
            instance_kind="npiNlHierInst",cell="",pins=pins))
    root=convert(q,"root")
    # A deliberately bad view placement: the middle box blocks the direct path.
    for c in root["view"]["cells"]:
        c["xy"]={"u_driver":[240,500],"u_obstacle":[540,500],"u_sink":[860,500]}.get(c["name"],c["xy"])
    sub="root.u_branch"
    subq=dict(format=1,root=dict(scope=sub,name="u_branch",definition="leaf",instance_kind="npiNlHierInst"),
              hierarchy_only="child_limit",hierarchy=[],scope_summary=dict(objects=656,scanned_objects=656,
              objects_exact=True,port_count=5,rtl_objects=656,hierarchy_exact=True,hierarchical_children=0,cell_types=[]))
    return {key:dict(res,session=session,revision="synthetic1",root="root",cached=False)
            for key,res in [("root",root),(sub,convert(subq,sub))]}

def run():
    scopes=sample()
    calls=[];errors=[];writes=[];flags={"session":"fixtureA"}
    with sync_playwright() as w:
        browser=w.chromium.launch(executable_path=os.environ.get("CHROMIUM","/usr/bin/chromium"),
            args=["--no-sandbox","--disable-dev-shm-usage"])
        page=browser.new_page(viewport=dict(width=1660,height=940))
        page.on("pageerror",lambda e:errors.append(str(e)))
        def handle(req):
            path=req.request.url.split("fixture.invalid",1)[-1].split("?",1)[0]
            if path.startswith("/api/"):
                calls.append(path)
                if path=="/api/verdi-live/status":body=dict(available=True,can_mutate=False)
                elif path in ("/api/verdi-live/open","/api/verdi-live/scope"):
                    key=(req.request.post_data_json or {}).get("scope","root")
                    body=dict(scopes[key],session=flags["session"])
                else:
                    writes.append(path);return req.fulfill(status=405,body="{}")
                return req.fulfill(json=body)
            if path == "/shortcuts.js" or re.fullmatch(r"/ui/[a-z-]+\.js",path):
                return req.fulfill(body=(BASE/path[1:]).read_bytes(),content_type="text/javascript; charset=utf-8")
            if path in ("/","/workspace/verdi","/style.css","/app.js","/workspace-tabs.js"):
                file="index.html" if path in ("/","/workspace/verdi") else path.strip("/")
                return req.fulfill(body=(BASE/file).read_bytes(),content_type=
                    {"index.html":"text/html","style.css":"text/css","app.js":"text/javascript","workspace-tabs.js":"text/javascript"}[file]+"; charset=utf-8")
            req.fulfill(status=404,body="not found")
        page.route("http://fixture.invalid/**",handle)
        page.goto("http://fixture.invalid/workspace/verdi")
        def open_db():
            page.locator("#liveKdbDir").fill("example/simv.daidir")
            page.locator("#liveKdbRoot").fill("root")
            page.locator("#submitLiveKdb").click()
            expect(page.locator("#liveKdbDialog")).not_to_be_visible()
            expect(page.locator("#scopePath")).to_have_text("root")
        open_db()
        def edges():
            return page.locator("#canvas path[data-route]").evaluate_all(
                "(a)=>Object.fromEntries(a.map(n=>[n.dataset.route,[n.getAttribute('aria-label'),n.getAttribute('d'),!!n.dataset.routeBlocked]]))")
        def positions():
            return page.locator("#canvas [data-cell]").evaluate_all(
                """a=>Object.fromEntries(a.map(n=>{const r=n.querySelector('[data-hit=cell]'),b=r.getBBox(),g=r.getCTM(),m=n.ownerSVGElement.getCTM().inverse().multiply(g);return [n.dataset.cell,[m.a*b.x+m.e,m.d*b.y+m.f,m.a*b.width,m.d*b.height].map(x=>+x.toFixed(4))]}))""")
        def graph(e):return sorted((k,v[0]) for k,v in e.items())
        def port_geometry():
            return page.locator("#canvas [data-module-port]").evaluate_all(
                "a=>a.map(n=>[n.dataset.modulePort,n.querySelector('[data-role=port-outline]').getAttribute('d')])")
        original=edges();before=positions();expected=len(scopes["root"]["view"]["edges"])
        assert len(original)==expected and expected==6
        keys=[k for k in original if "u_driver" in k and "u_sink" in k];assert len(keys)==1
        count=len(calls)
        beforeports=port_geometry()
        page.locator("#liveReroute").click();rerouted=edges()
        assert len(calls)==count and graph(rerouted)==graph(original)
        assert before==positions() and beforeports==port_geometry()
        def verify_obstacle(route):
            _,d,blocked=route
            assert not blocked and d.count("M")==1,d
            points=[tuple(map(float,p)) for p in re.findall(r"[ML]\s+([\d.\-]+)\s+([\d.\-]+)",d)]
            x,y,wid,h=before["u_obstacle"]
            assert len(points)>=4,points
            for (a,b),(c,f) in zip(points,points[1:]):
                assert a==c or b==f,(a,b,c,f)
                assert not (a==c and x<a<x+wid and max(b,f)>y and min(b,f)<y+h or
                    b==f and y<b<y+h and max(a,c)>x and min(a,c)<x+wid),points
        verify_obstacle(rerouted[keys[0]])
        page.locator("#liveAutoLayout").click();after=positions();new=edges()
        assert graph(original)==graph(new) and before!=after and len(calls)==count
        assert after["u_driver"][0]<after["u_sink"][0]
        assert after["u_obstacle"][1]>after["u_driver"][1]
        assert all(not v[2] for v in new.values()),new
        expect(page.locator("#diagnostic")).to_contain_text("未绘制关系：2")
        expect(page.locator("#status")).to_contain_text("仅更改显示")
        assert len(after)==5
        for i,(k,(x,y,ww,hh)) in enumerate(after.items()):
            for kk,(xx,yy,www,hhh) in list(after.items())[i+1:]:
                assert not (x<xx+www and x+ww>xx and y<yy+hhh and y+hh>yy),(k,kk)
        # A repeated layout on the same view is deterministic, not a shuffle.
        page.locator("#liveAutoLayout").click()
        assert after==positions() and new==edges()
        page.locator('[data-live-scope="root.u_branch"] .hierarchy-label').first.click()
        expect(page.locator("#scopePath")).to_have_text("root.u_branch")
        expect(page.locator("#liveAutoLayout")).to_be_disabled();expect(page.locator("#liveReroute")).to_be_disabled()
        expect(page.locator("#liveHierarchyStats")).to_contain_text("656")
        assert not edges()
        page.locator('[data-live-scope="root"] .hierarchy-label').first.click()
        expect(page.locator("#scopePath")).to_have_text("root")
        assert after==positions() and new==edges()
        flags["session"]="fixtureB";page.locator("#changeLiveKdb").click();open_db()
        assert before==positions() and graph(original)==graph(edges())
        assert not writes and not errors,(writes,errors)
        browser.close()
        print(f"PASS: {expected} verified connections / 5 nodes; obstacle detour; fixed geometry on reroute; graph and labels unchanged; deterministic layout; per-scope restore and session isolation; 656-object summary guarded; no edit API calls.")

if __name__=="__main__":run()
