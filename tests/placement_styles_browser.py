"""Editor placement, annotation click-through and uniform electrical wire rendering."""
from xml.etree import ElementTree as ET
from route_drag_browser import circuit, expect, run

def fixture():
    p=circuit()
    top=p["design"]["modules"]["top"]
    top["ports"]["D00"]["bits"].append(88);top["cells"]["dense"]["connections"]["D00"].append(88)
    p["figures"]={"top":{"enclosure":dict(kind="rect",x=75,y=50,width=150,height=85,stroke=2,style="solid",color="#888888",text="")}}
    return p

def check(page,mode,project):
    if mode!="rtl": return
    L=page.locator
    wire=L("#canvas [data-route]").first
    expect(wire).to_be_attached()
    def view():return [float(v) for v in L("#canvas").get_attribute("viewBox").split()]
    # The same screen coordinate is deliberately occluded by an annotation in select mode.
    def target():
        return L("#canvas").evaluate("""s=>{let p=new DOMPoint(150,80).matrixTransform(s.getScreenCTM());let e=document.elementFromPoint(p.x,p.y);return [!!e.closest('[data-figure]'), !!e.closest('[data-module-port],[data-endpoint-key],[data-wire-tap]')]}""")
    assert target()[0], target()
    L("#wire").click();assert target()==[False,True],target()
    L("#zoomIn").click()
    page.wait_for_timeout(360)
    prior=view();cx,cy=prior[0]+prior[2]/2,prior[1]+prior[3]/2
    L("#addPortToolbar").click();L("#createPortName").fill("mid_input")
    L('#createPortForm [type="submit"]').click()
    expect(L('[data-port-ring="mid_input"]')).to_be_attached()
    assert view()==prior,(view(), prior)
    data=project();p=data.get("project",data)
    xy=p["port_positions"]["top"]["mid_input"];assert abs(xy[0]-cx)<1 and abs(xy[1]-cy)<1,(xy,cx,cy)
    L("#gates button").filter(has_text="DFF").first.evaluate("b=>b.click()")
    expect(L('[data-cell^="u_dff"]')).to_be_attached()
    assert view()==prior
    p=project();p=p.get("project",p)
    inst=next(n for n in p["positions"]["top"] if n.startswith("u_dff"))
    x,y=p["positions"]["top"][inst]
    assert abs(x+56-cx)<=1 and abs(y+72-cy)<=1,(inst,x,y,cx,cy)
    dropped=page.evaluate("""()=>{const s=document.querySelector('#canvas'),r=s.getBoundingClientRect(),t=new DataTransfer(),cx=Math.round(r.x+r.width*.65),cy=Math.round(r.y+r.height*.62);t.setData('text/x-dc-cell-type','DCV_AND');const w=new DOMPoint(cx,cy).matrixTransform(s.getScreenCTM().inverse());document.querySelector('#viewport').dispatchEvent(new DragEvent('drop',{clientX:cx,clientY:cy,bubbles:true,dataTransfer:t}));return [w.x-85,w.y-44]}""")
    expect(L('[data-cell="u_and1"]')).to_be_attached()
    p=project(); p=p.get("project",p)
    assert max(abs(a-b) for a,b in zip(dropped,p["positions"]["top"]["u_and1"]))<1
    assert view()==prior
    L("#settings").click();L("#uniformWireColor").fill("#9023ae");L("#strokeWire").fill("2.75")
    L("#applyUniformWires").click();L("#settingsForm button[type=submit]").click()
    expect(wire).to_have_attribute("stroke","#9023ae")
    expect(wire).to_have_attribute("stroke-width","2.75")
    expect(wire).to_have_attribute("opacity","1")
    with page.expect_download() as grab:L("#exportSVG").evaluate("b=>b.click()")
    svg=ET.parse(grab.value.path()); strokes=[(e.get("stroke"),e.get("stroke-width")) for e in svg.iter() if e.get("data-route")]
    assert len(strokes)>10 and set(strokes)=={("#9023ae","2.75")},strokes
    page.reload();expect(wire).to_have_attribute("stroke","#9023ae")
    L("#settings").click();L("#monoInk").check();expect(wire).not_to_have_attribute("stroke","#9023ae")
    L("#monoInk").uncheck();L("#resetUniformWires").click();expect(wire).not_to_have_attribute("stroke","#9023ae")
    L("#settingsForm button[type=submit]").click()
    print("PASS annotation click-through, centred gate/port, viewport stable, port selection, all-wire color+width persistence and monochrome precedence",flush=True)

if __name__=="__main__": run(fixture,check)
