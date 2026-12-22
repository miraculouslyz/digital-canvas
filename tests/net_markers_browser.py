"""Real Chromium editor menu and pointer gestures against local server, without EDA dependencies."""
import os,sys,time,tempfile,json,socket,subprocess
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1];sys.path.insert(0,str(root));import engine as e
p=e.blank();e.apply(p,"top",[{"op":"cell","type":"DCV_AND","name":"sink","x":480,"y":180},{"op":"cell","type":"DCV_BUF","name":"src","x":480,"y":260}])
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    f=Path(tmp)/"project.json";f.write_text(json.dumps(p))
    with socket.socket() as sock:sock.bind(("127.0.0.1",0));port=sock.getsockname()[1]
    url="http://127.0.0.1:"+str(port)
    with subprocess.Popen([sys.executable,"-B",str(root/"server.py"),"--port",str(port),"--project",str(f)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL) as proc:
        try:
            for i in range(100):
                try:urlopen(url+"/api/meta",timeout=1);break
                except OSError:time.sleep(.05)
            browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM","/tmp/chromium"));page=browser.new_page(viewport={"width":1440,"height":900},reduced_motion="reduce")
            errors=[];page.on("pageerror",lambda e:errors.append(str(e)));page.goto(url);page.set_default_timeout(5000)
            def add(kind,label,count):
                page.locator("#addPortToolbar").click()
                page.locator("#createPortDirection").select_option(kind)
                if label:page.locator("#createPortName").fill(label)
                page.locator("#createPortForm button[type=submit]").click();expect(page.locator("#createPortDialog")).not_to_be_visible()
                expect(page.locator('[data-module-port^="@marker_"]')).to_have_count(count)
            def endpoint(key):
                return page.locator('[data-endpoint-key]').evaluate_all('(els,key)=>{const g=els.find(e=>e.dataset.endpointKey===JSON.stringify(key)); if(!g)throw Error("missing endpoint "+key);const el=g.querySelector("circle")||g, r=el.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}',key)
            def drag(a,b):
                page.locator("#wire").click()
                for ep in (a,b):
                    xy=endpoint(ep);page.mouse.click(*xy)
            def wait_net(num):
                page.wait_for_function('(num)=>document.querySelectorAll("[data-route]").length>=num',arg=num,timeout=3000)
            # Connect each just-created label before placing the next at the same viewport center.
            add("tag","enable",1)
            tag=page.locator('[data-module-port="@marker_1"]')
            expect(tag.locator('rect[data-role="tag-outline"]')).to_have_count(1)
            expect(tag.locator('[data-role="tag-label"]')).to_have_text("enable")
            expect(tag.locator('[data-role="port-outline"]')).to_have_count(0)
            expect(tag.locator('circle[data-role="terminal-mark"]')).to_have_count(1)
            drag(["p","@marker_1","@marker_1"],["c","sink","A"]);wait_net(1)
            add("tag","enable",2);drag(["p","@marker_2","@marker_2"],["c","src","Y"]);wait_net(2)
            add("const1","",3)
            expect(page.locator('[data-module-port="@marker_3"] [data-role="tag-outline"]')).to_have_count(0)
            with page.expect_download() as picture:
                page.locator("#exportSVG").evaluate("e=>e.click()")
            svg=picture.value.path().read_text(encoding="utf-8")
            assert svg.count('data-role="tag-outline"')==2 and 'data-role="port-outline"' in svg
            page.locator("#wire").click()
            mark=["p","@marker_3","@marker_3"];pin=["c","sink","B"]
            page.mouse.click(*endpoint(mark))
            blanks=page.evaluate("""()=>{const b=document.getElementById("canvas").getBoundingClientRect();
              return [[.25,.2],[.38,.28]].map(([fx,fy])=>{for(let i=0;i<900;i++){
              const x=b.x+b.width*fx+2*(i%30),y=b.y+b.height*fy+2*Math.floor(i/30);
              if(document.elementFromPoint(x,y)?.hasAttribute("data-blank"))return [x,y];}});}""")
            assert all(blanks),blanks
            page.mouse.click(*blanks[0]);page.mouse.dblclick(*blanks[1])
            expect(page.locator("[data-open-end]")).to_have_count(1)
            partial=page.request.get(url+"/api/project").json()
            assert not partial["design"]["modules"]["top"]["cells"]["sink"]["connections"].get("B")
            page.reload();page.locator("#wire").click()
            page.locator("[data-open-end]").click(force=True)
            page.keyboard.down("Shift");page.mouse.click(*endpoint(pin));page.keyboard.up("Shift");wait_net(3)
            expect(page.locator("[data-open-end]")).to_have_count(0)
            actual=page.request.get(url+"/api/project").json()
            marker_route=actual["wire_tracks"]["top"][json.dumps([mark,pin],separators=(",",":"))]
            assert marker_route["free"] and len(marker_route["tracks"])>=2,marker_route
            m=actual["design"]["modules"]["top"]
            assert not m["ports"] and m["cells"]["sink"]["connections"]=={"A":m["netnames"]["enable"]["bits"],"B":["1"]} and not errors,(actual,errors)
            print("PASS Chromium: TAGs and constants, unfinished constant branch survives reload and keeps bends on reconnect; electrical state verified")
            browser.close()
        finally:proc.terminate()
