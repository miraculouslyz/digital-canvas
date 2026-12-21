"""Chromium via CHROMIUM=... python tests/offline_view_bookmarks_browser.py.
Invented hierarchical archive only. No commercial runtime or external service.
"""
import io, json
from zipfile import ZipFile
from route_drag_browser import FORMAT, circuit, expect, run, scope


def fixture():
    buf=io.BytesIO(); p=circuit()
    tree={"top":["a","b"],"top.a":["leaf"],"top.b":["leaf"],"top.a.leaf":[],"top.b.leaf":[]}
    files={name:f"scopes/{i:04}.json" for i,name in enumerate(tree)}
    with ZipFile(buf,"w") as z:
        z.writestr("manifest.json",json.dumps(dict(format=FORMAT,root="top",scopes=files,omitted={},summaries={})))
        for k,v in tree.items():
            obj=scope(p,k)
            obj["entries"]=[dict(scope=k+"."+n,name=n,definition="top") for n in v]
            z.writestr(files[k],json.dumps(obj))
    return dict(name="bookmarks.zip",mimeType="application/zip",buffer=buf.getvalue())


def exercise(page,mode,project):
    q=page.locator; trigger=q("#scopeBookmarks")
    if mode!="offline":
        expect(trigger).to_be_hidden(); return
    def upload():
        q("#changeLiveKdb").click()
        q("#offlineKdbFile").set_input_files(fixture()); q("#openOfflineKdb").click()
        expect(q("#liveKdbDialog")).to_be_hidden()
        expect(q("#scopePath")).to_have_text("top")
    def visit(path):
        q(f'[data-live-scope="{path}"] > .hierarchy-row > .hierarchy-label').click()
        expect(q("#scopePath")).to_have_text(path)
    def save(name):
        trigger.click(); q("#bookmarkName").fill(name); q("#bookmarkSubmit").click()
        page.keyboard.press("Escape"); expect(q("#bookmarkDialog")).to_be_hidden()
    def jump(name):
        trigger.click(); q("#bookmarkList").get_by_role("button",name=name,exact=True).click()
    def wheel(dx,dy):
        q("#canvas").evaluate("""(e,[x,y])=>{const r=e.getBoundingClientRect();e.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,clientX:r.x+310,clientY:r.y+170,deltaX:x,deltaY:y}))}""",[dx,dy])
    def camera():return [float(x) for x in q("#canvas").get_attribute("viewBox").split()]
    def near(a,b):assert all(abs(x-y)<1e-7 for x,y in zip(a,b)),(a,b)
    def observe():
        page.evaluate("""()=>{window.cameraObs?.disconnect();window.cameraWrites=0;
        window.cameraObs=new MutationObserver(rows=>cameraWrites+=rows.length);
        cameraObs.observe(document.querySelector('#canvas'),{attributes:true,attributeFilter:['viewBox']})}""")
    def wait_hold():
        for _ in range(100):
            if held:return
            page.wait_for_timeout(20)
        assert held
    def release():
        r,v=held.pop(); r.fulfill(response=v); page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    upload(); before=project()
    visit("top.a");visit("top.a.leaf");q("#offlineArrange").click()
    wheel(0,-120); c1=camera(); save("左路");wheel(27,18);wheel(0,-120);c2=camera();assert c2!=c1
    save("左路近景"); observe();jump("左路");near(camera(),c1);assert page.evaluate("cameraWrites")==1
    jump("左路近景");near(camera(),c2)
    visit("top.b");visit("top.b.leaf");wheel(26,15);cb=camera();evil="<b>右路</b>";save(evil)
    trigger.click();row=q("#bookmarkList li").filter(has_text=evil);assert row.locator("b").count()==0
    row.get_by_role("button",name="重命名").click();q("#bookmarkName").fill("右路");q("#bookmarkSubmit").click();page.keyboard.press("Escape")
    # Override the last remembered view with a different named view, not the cache for this scope.
    observe();jump("左路");expect(q("#scopePath")).to_have_text("top.a.leaf");near(camera(),c1)
    assert page.evaluate("cameraWrites")==1
    expect(q("#offlineArrange")).to_have_attribute("aria-pressed","true")
    # Resizing before restore must preserve model-space centre and CSS-pixel zoom, not old box dimensions.
    viewport=lambda:q("#canvas").evaluate("e=>[e.clientWidth,e.clientHeight]")
    w,h=viewport();page.set_viewport_size({"width":1530,"height":900});page.wait_for_timeout(80)
    jump("右路");expect(q("#scopePath")).to_have_text("top.b.leaf")
    w2,h2=viewport();res=camera();near([res[0]+res[2]/2,res[1]+res[3]/2,w2/res[2],h2/res[3]],
                                      [cb[0]+cb[2]/2,cb[1]+cb[3]/2,w/cb[2],h/cb[3]])
    cb=res
    # Failed or superseded fetch must neither apply bookmark geometry nor end in the wrong scope.
    endpoint="**/api/verdi-live/scope"
    page.route(endpoint,lambda r:r.fulfill(status=404,json={"error":"目标已不存在"}))
    jump("左路");expect(q("#status")).to_contain_text("目标已不存在");near(camera(),cb)
    page.unroute(endpoint)
    held=[]
    page.route(endpoint,lambda r:held.append((r,r.fetch())) if r.request.post_data_json["scope"]=="top.a.leaf" else r.continue_())
    jump("左路");wait_hold();expect(trigger).to_be_disabled()
    visit("top");rootcam=camera();release();expect(q("#scopePath")).to_have_text("top");near(camera(),rootcam)
    jump("左路");wait_hold();upload();release();expect(q("#scopePath")).to_have_text("top")
    page.unroute(endpoint)
    trigger.click();expect(q("#bookmarkList li")).to_have_count(0)
    for i in range(12):
        q("#bookmarkName").fill("标记"+str(i));q("#bookmarkSubmit").click()
    expect(q("#bookmarkList li")).to_have_count(12);expect(q("#bookmarkSubmit")).to_be_disabled()
    q("#bookmarkList li").first.get_by_role("button",name="删除").click();expect(q("#bookmarkSubmit")).to_be_enabled()
    expect(q("#bookmarkList li")).to_have_count(11);page.keyboard.press("Escape")
    assert before==project()
    print("PASS same scope cameras; exact duplicate leaf names; one-write cross-layer restore; markup as text; rename, delete and 12 cap; stale/failed navigation; snapshot replacement; original project unchanged")


if __name__=="__main__": run(check=exercise)
