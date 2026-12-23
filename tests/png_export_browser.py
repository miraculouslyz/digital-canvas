"""Real browser/PNG pixels, offline KDB, system clipboard, and failure paths."""
from pathlib import Path
from io import BytesIO
from PIL import Image
from playwright.sync_api import expect
from route_drag_browser import circuit, run
import struct

def check(page, mode, project):
    q=page.locator
    q("#canvas [data-route]").first.wait_for(state="attached")
    snap=project()
    def menu(scale, preset):
        q("#exportMenu").click();q("#exportImageMode").click()
        q("#pngExportScale").select_option(str(scale));q("#pngExportPreset").select_option(preset)
    def colors(im,alpha=False):
        return any(a>200 and max(r,g,b)-min(r,g,b)>35 for r,g,b,a in im.resize((200,140)).getdata())
    before=page.evaluate("document.documentElement.dataset.theme")
    base=None
    for scale,preset in ((2,'current'),(3,'white'),(2,'mono'),(2,'transparent')):
        menu(scale,preset)
        with page.expect_download(timeout=18000) as grab: q("#downloadPng").click()
        file=grab.value
        assert file.suggested_filename.endswith(f"-{scale}x.png")
        im=Image.open(file.path()).convert("RGBA"); im.load()
        if base is None:base=(im.width//scale,im.height//scale)
        assert im.size==(base[0]*scale,base[1]*scale),im.size
        pixel=im.getpixel((0,0))
        if preset=='current': assert pixel[3]==255 and max(abs(a-b) for a,b in zip(pixel,(16,18,25)))<=2,pixel
        if preset=='white': assert pixel==(255,255,255,255) and colors(im),pixel
        if preset=='mono':
            assert pixel==(255,255,255,255) and not colors(im)
            assert min(v[0] for v in im.resize((200,140)).getdata())<200
        if preset=='transparent':assert pixel[3]==0 and colors(im),pixel
    assert page.evaluate("document.documentElement.dataset.theme")==before and project()==snap
    print(mode,"pixels/pass",base)
    if mode!='rtl':return
    page.context.grant_permissions(["clipboard-read","clipboard-write"])
    menu(2,'transparent')
    q("#copyPng").click()
    expect(q("#exportMenuDialog")).not_to_be_visible(timeout=15000)
    png=page.evaluate("""async()=>{const [i]=await navigator.clipboard.read();const b=await i.getType('image/png');
      const r=new DataView(await b.arrayBuffer());return [r.getUint32(0),r.getUint32(16),r.getUint32(20)]}""")
    assert png==[0x89504e47,2*base[0],2*base[1]],png
    menu(3,'current')
    page.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined})")
    q("#copyPng").click();expect(q("#pngExportFeedback")).to_contain_text("下载 PNG")
    assert page.evaluate("""async()=>{const m=await import('/ui/image-export.js');try{m.pngDimensions(8000,8000,3)}catch(e){return e.message.includes('SVG')}return false}""")
    print("clipboard read-back + unavailable + allocation cap PASS")
if __name__=='__main__':run(circuit,check)
