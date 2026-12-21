"""Synthetic, real-browser checks of RTL and offline snapshot net endpoint navigation.
CHROMIUM=/path/to/chromium python tests/net_endpoint_navigator_browser.py
No installed EDA, private RTL, screenshots or access to any remote service required.
"""
import copy
import io
import json
from pathlib import Path
from zipfile import ZipFile

from playwright.sync_api import expect
import route_drag_browser as harness
import engine
from offline_kdb import FORMAT

def test_sidebar_identity():
    p=engine.blank()
    m=p["design"]["modules"]["top"]
    m["ports"]={"bus_in":{"direction":"input","bits":[10,11]},
                "full_out":{"direction":"output","bits":[10,11]},
                "slice_out":{"direction":"output","bits":[10]},
                "floating":{"direction":"input","bits":[99]}}
    for name,bits in [("full",[10,11]),("part",[10]),("repeat",[10,10]),("mixed",[10,"1"]),("floating",[99])]:
        m["netnames"][name]={"bits":bits,"hide_name":0}
    out=engine.view(p,"top")
    nets={n["name"]:n["signal_id"] for n in out["nets"]}
    assert nets=={"full":"10.11","part":"10","repeat":None,"mixed":None,"floating":None},nets
    assert all("signal_id" not in n for n in [*m["ports"].values(),*m["netnames"].values()])

def fixture():
    p=harness.circuit()
    mod=p["design"]["modules"]["top"]
    mod["netnames"]["reset_alias"]={"bits":[2],"hide_name":0}
    mod["netnames"]["not_drawn"]={"bits":[999],"hide_name":0}
    return p

def scope(p,name,replacement=False):
    hv=engine.view(p,"top")
    children=[dict(scope="top.child",name="child",definition="leaf")] if name=="top" else []
    # Deliberately identical display captions on distinct electrical nets, plus
    # an unresolved edge. Never infer identity from captions or width.
    for (a,b,w),meta in zip(hv["edges"],hv["wire_signals"]):
        meta["name"]="duplicate label"
        if a[1]=="D01":meta["id"]=None
    if name!="top" or replacement:
        for c in hv["cells"]:c["display_name"]=("replacement_" if replacement else "child_")+c["name"]
    return dict(scope=name,definition="leaf" if name!="top" else "top",entries=children,view=hv,report=dict(read_only=True))

def replacement_zip():
    f=io.BytesIO()
    with ZipFile(f,"w") as z:
        ss={"top":"scopes/0000.json","top.child":"scopes/0001.json"}
        z.writestr("manifest.json",json.dumps(dict(format=FORMAT,root="top",scopes=ss,omitted={},summaries={})))
        for name,member in ss.items():z.writestr(member,json.dumps(scope(fixture(),name,True)))
    return f.getvalue()

def wire(page,source,dest):
    # Real pointer click on an unobstructed part, never screen-coordinate a guess.
    # Fit first since prior successful endpoint jumps may place a different section onscreen.
    page.locator("#fit").evaluate("el=>el.click()")
    arg=[source,dest]
    xy=page.wait_for_function("""([src,dst])=>{
        for(const path of document.querySelectorAll('#canvas [data-route]')){
          const key=path.dataset.route,[a,b]=JSON.parse(key);if(a[1]!==src||b[1]!==dst)continue;
          const len=path.getTotalLength();
          for(const f of [.55,.4,.7,.26,.81,.12,.91]){
            const q=path.getPointAtLength(len*f).matrixTransform(path.getScreenCTM()),el=document.elementFromPoint(q.x,q.y);
            if(el?.dataset.route===key||el?.dataset.routeHit===key)return [q.x,q.y];
          }
        } return false;
    }""",arg=arg).json_value()
    page.mouse.click(*xy)

def monitor(page):
    page.evaluate("""()=>{let replacements=0;
      const svg=document.querySelector('#canvas'), layers=[...svg.querySelectorAll(':scope > [data-layer]')];
      const core=[...svg.querySelectorAll('[data-route],[data-cell],[data-endpoint-key]')];
      const paths=[...svg.querySelectorAll('[data-route]')].map(e=>[e,e.getAttribute('d')]);
      const info=document.querySelector('[data-endpoint-nav]');
      const ob=new MutationObserver(rs=>{for(const r of rs)if(r.attributeName==='d')replacements++;});
      for(const [p] of paths)ob.observe(p,{attributes:true,attributeFilter:['d']});
      window.checkNavScene=()=>({stable:layers.every(e=>e.isConnected)&&core.every(e=>e.isConnected)
        &&paths.every(([p,d])=>p.getAttribute('d')===d)&&info.isConnected,routesChanged:replacements});
      window.stopNavMonitor=()=>ob.disconnect();
    }""")

def centered(page):
    error=page.evaluate("""()=>{const svg=document.querySelector('#canvas'),r=svg.getBoundingClientRect(),
      ring=document.querySelector('[data-endpoint-locator]'),p=new DOMPoint(0,0).matrixTransform(ring.getScreenCTM()),
      mark=ring.parentElement.querySelector('[data-role=terminal-mark]').getBoundingClientRect();
      return [Math.abs(p.x-r.x-r.width/2),Math.abs(p.y-r.y-r.height/2),
              Math.abs(p.x-mark.x-mark.width/2),Math.abs(p.y-mark.y-mark.height/2)];
    }""")
    assert max(error)<1, error

def check(page,mode,project):
    nav=page.locator('[data-endpoint-nav]')
    prev,after=page.get_by_role("button",name="上一个网络端点"),page.get_by_role("button",name="下一个网络端点")
    counter=nav.get_by_role("status")
    expect(page.locator('#canvas [data-route]')).to_have_count(15)
    expect(nav).to_have_count(0);before=copy.deepcopy(project())
    wire(page,"rst","branch");expect(counter).to_have_text("本层可见端点：4 个")
    page.locator("#canvas").focus();page.keyboard.press("9")
    marks=lambda:page.locator('[data-pin-marks]').evaluate_all("els=>els.map(e=>e.parentElement.dataset.endpointKey).sort()")
    colored=marks();assert len(colored)==4,colored
    writes=[]
    def request(r):
        if r.method!="GET":writes.append((r.method,r.url))
    page.on('request',request)
    monitor(page)
    after.focus();page.keyboard.press("Space");expect(after).to_be_focused()
    labels=set()
    for i in range(4):
        if i:after.click()
        name=counter.inner_text().split(" · ")
        assert name[0]==f"{i+1}/4",name
        labels.add(name[1]);centered(page)
    assert labels=={"端口 rst","branch.R","trunk.R","sibling.R"}, labels
    after.click();expect(counter).to_contain_text("1/4");prev.focus();page.keyboard.press("Enter");expect(counter).to_contain_text("4/4")
    expect(prev).to_be_focused();page.keyboard.press("Tab");expect(after).to_be_focused()
    assert not writes,writes
    assert page.evaluate("checkNavScene()")=={"stable":True,"routesChanged":0}
    page.evaluate("stopNavMonitor()")
    assert marks()==colored and project()==before
    page.remove_listener("request",request)
    with page.expect_download() as dl:
        page.locator("#exportSVG").evaluate("e=>e.click()")
    svg=Path(dl.value.path()).read_text(encoding="utf8")
    assert "data-route=" in svg and "data-endpoint-locator" not in svg
    # A different conductor set with the very same caption and width stays distinct.
    wire(page,"D00","dense");expect(counter).to_have_text("本层可见端点：2 个")
    prev.click();centered(page);expect(counter).to_contain_text("2/2")
    after.click();expect(counter).to_contain_text("1/2");assert marks()==colored
    if mode!="rtl":
        wire(page,"D01","dense");expect(nav).to_have_count(0)
        expect(page.locator('[data-endpoint-locator]')).to_have_count(0)
    if mode=="rtl":
        # Explicit conductor metadata for a differently named alias, not fuzzy netQuery matches.
        row=page.locator('[data-signal-net="reset_alias"]')
        row.evaluate("e=>e.click()");expect(counter).to_have_text("本层可见端点：4 个")
        # Ordinary form inputs keep keyboard focus and don't step the navigator.
        field=page.locator('#netQuery');field.focus();field.press('Home');field.press('Space')
        expect(field).to_be_focused();expect(counter).to_have_text("本层可见端点：4 个")
        page.locator('[data-signal-net="not_drawn"]').evaluate("e=>e.click()");expect(nav).to_have_count(0)
    if mode=="offline":
        wire(page,"rst","branch");after.click();expect(counter).to_contain_text("1/4")
        page.locator('[data-live-scope="top.child"] > .hierarchy-row > .hierarchy-label').click()
        expect(page.locator('#scopePath')).to_have_text("top.child");expect(nav).to_have_count(0)
        expect(page.locator('[data-endpoint-locator]')).to_have_count(0)
        wire(page,"rst","branch");after.click();after.click();expect(counter).to_contain_text("child_")
        # Second archive has the same root, same bit IDs and instance keys.
        page.locator('#changeLiveKdb').click()
        page.locator('#offlineKdbFile').set_input_files(dict(name='second.zip',mimeType='application/zip',buffer=replacement_zip()))
        page.locator('#openOfflineKdb').click();expect(page.locator('#scopePath')).to_have_text("top")
        expect(nav).to_have_count(0);expect(page.locator('[data-endpoint-locator]')).to_have_count(0)
        wire(page,"rst","branch");after.click();after.click();expect(counter).to_contain_text("replacement_")
    print("PASS",mode,"1→3 exact fanout, camera, stable graph/no route changes, marks, no write, focused buttons",flush=True)

if __name__=="__main__":
    test_sidebar_identity()
    harness.scope=scope
    harness.run(fixture,check)
