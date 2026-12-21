"""Real-browser offline camera regression/benchmark. Give it a multi-scope snapshot ZIP.
Usage: CHROMIUM=/path/to/chrome python tests/offline_wheel_camera_browser.py archive.zip
Optional --source points to the baseline; --baseline skips only the new one-write budgets.
"""
import argparse, json, os, socket, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

MEASURE = """async ({samples, mode}) => {
 const el=document.querySelector('#canvas'), rect=el.getBoundingClientRect();
 const box=()=>el.getAttribute('viewBox').trim().split(/ +/).map(Number);
 const pre=box(), near=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<Math.max(1e-6,Math.abs(v)*1e-8));
 let writes=0;
 const observer=new MutationObserver(records=>{writes+=records.length});
 observer.observe(el,{attributes:true,attributeFilter:['viewBox']});
 const pixel0=el.getScreenCTM(), inv=pixel0.inverse();
 const tic=()=>new Promise(requestAnimationFrame);
 const points=samples.map(([fx,fy,dx,dy])=>({x:Math.round(rect.x+fx*rect.width),y:Math.round(rect.y+fy*rect.height),dx,dy}));
 let target=pre.slice(),start=performance.now();
 for (const {x,y,dx,dy} of points) {
   const p=new DOMPoint(x,y).matrixTransform(inv), u=(p.x-pre[0])/pre[2], v=(p.y-pre[1])/pre[3];
   if(dx){target[0]+=dx/pixel0.a*target[2]/pre[2];target[1]+=dy/pixel0.d*target[3]/pre[3];}
   else {
     const r=dy>0?1.13:1/1.13;
     if(target[2]*r>=180&&target[2]*r<=300000)
       target=[target[0]+u*target[2]*(1-r),target[1]+v*target[3]*(1-r),target[2]*r,target[3]*r];
   }
   el.dispatchEvent(new WheelEvent('wheel',{clientX:x,clientY:y,deltaX:dx,deltaY:dy,cancelable:true,bubbles:true}));
 }
 // Camera must be committed before another input hit-tests, even in the same turn.
 if(mode==='key'){el.focus(); el.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',code:'ArrowRight',bubbles:true,cancelable:true}));
   target[0]+=48/pixel0.a*target[2]/pre[2];}
 if(mode==='pointer'){el.dispatchEvent(new PointerEvent('pointerdown',{clientX:rect.x+10,clientY:rect.y+10,bubbles:true,button:2}));}
 const handlerMs=performance.now()-start;
 while(!near(target,box())&&performance.now()-start<4000)await tic();
 // Next rAF after the first observation of the expected geometry (paint opportunity, not hardware display latency).
 await tic(); const paintMs=performance.now()-start;
 observer.disconnect();
 if(!near(target,box()))throw Error('camera mismatch '+JSON.stringify({mode,pre,target,actual:box()}));
 return {handlerMs:+handlerMs.toFixed(2),settleMs:+paintMs.toFixed(2),writes,final:box()};
}"""

def main():
    ap=argparse.ArgumentParser(); ap.add_argument('archive',type=Path)
    ap.add_argument('--source',type=Path,default=Path(__file__).resolve().parents[1])
    ap.add_argument('--baseline',action='store_true');ap.add_argument('--small',action='store_true')
    ap.add_argument('--samples',type=int,default=7);ap.add_argument('--output',type=Path)
    args=ap.parse_args(); snap=args.archive.resolve(); expect.set_options(timeout=90000)
    with tempfile.TemporaryDirectory() as tmp:
        with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
        srv=subprocess.Popen([sys.executable,'-B','server.py','--port',str(port),'--project',str(Path(tmp)/'unused.json')],cwd=args.source,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        url='http://127.0.0.1:'+str(port)
        try:
            for _ in range(100):
                try:
                    with urlopen(url+'/api/meta',timeout=1):break
                except OSError:time.sleep(.1)
            with sync_playwright() as p:
                b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--disable-dev-shm-usage','--disable-gpu','--disable-background-networking'])
                data={'browser':b.version,'fixture':snap.name,'samples':{}}
                page=b.new_page(viewport={'width':1600,'height':920}); errors=[]
                page.on('pageerror',lambda e: (errors.append(str(e)), print('Page error:', e, file=sys.stderr, flush=True)))
                page.goto(url+'/workspace/verdi');page.locator('#offlineKdbFile').set_input_files(snap);page.locator('#openOfflineKdb').click()
                print('Opened:',page.locator('#status').inner_text(),page.locator('#scopePath').inner_text(),file=sys.stderr,flush=True)
                expect(page.locator("#canvas [data-cell]").nth(15)).to_be_attached(timeout=60000);expect(page.locator("#liveKdbDialog")).not_to_be_visible()
                n=page.locator('#canvas [data-cell]').count(); data['cells']=n
                for motion in ('no-preference','reduce'):
                    page.emulate_media(reduced_motion=motion);page.wait_for_timeout(150)
                    out=[]
                    for i in range(args.samples+1):
                        # Alternate near-opposite ticks to avoid clamping (cropped 590-cell diagram stays visible).
                        delta=(-1 if i%2==0 else 1)*120
                        r=page.evaluate(MEASURE,{'samples':[[.62,.42,0,delta]],'mode':'wheel'})
                        if not args.baseline and not args.small:assert r['writes']==1,r
                        if i:out.append({k:v for k,v in r.items() if k!='final'})
                    data['samples'][motion]=out
                if args.output:args.output.write_text(json.dumps(data,indent=2)+'\n')
                if not args.baseline and not args.small:
                    seq=[[.3,.3,0,-120],[.7,.6,0,120],[.4,.62,19,7],[.38,.59,0,-120],[.61,.64,-4,-3]]
                    r=page.evaluate(MEASURE,{'samples':seq,'mode':'wheel'});assert r['writes']==1,r
                    for mode in ('key','pointer'):
                        page.evaluate(MEASURE,{'samples':seq[:2]+[seq[2]],'mode':mode})
                    data['burst_writes']=r['writes']
                    page.locator('#toggleMinimap').evaluate('e=>e.click()')
                    expect(page.locator('#minimapCard')).to_be_visible()
                    mini=page.locator('#minimapCanvas')
                    before=mini.evaluate('el=>el.toDataURL()')
                    page.evaluate(MEASURE,{'samples':[[.71,.37,0,-120],[.4,.5,16,0]],'mode':'wheel'})
                    assert mini.evaluate('el=>el.toDataURL()')!=before
                    page.locator('#toggleMinimap').evaluate('e=>e.click()')
                    data['minimap_repaint']=True
                # Return to same scope after zoom; current camera must restore, never bounce through Fit.
                svg=page.locator('#canvas');orig=svg.get_attribute('viewBox');root=page.locator('#scopePath').inner_text()
                labs=page.locator('[data-live-scope="'+root+'"] > ul [data-live-scope] > .hierarchy-row > .hierarchy-label')
                if not labs.count():labs=page.locator('[data-live-scope] > .hierarchy-row > .hierarchy-label').nth(1)
                labs.first.click();expect(page.locator("#scopePath")).not_to_have_text(root)
                page.evaluate("""()=>{window.cameraValues=[]; const el=document.querySelector('#canvas');
                  new MutationObserver(rs=>{for(let i=0;i<rs.length;i++)cameraValues.push(rs[i+1]?.oldValue??el.getAttribute('viewBox'));})
                  .observe(el,{attributes:true,attributeFilter:['viewBox'],attributeOldValue:true});}""")
                page.locator('[data-live-scope="'+root+'"] > .hierarchy-row > .hierarchy-label').first.click()
                expect(page.locator("#scopePath")).to_have_text(root)
                assert svg.get_attribute('viewBox')==orig
                vals=page.evaluate("cameraValues");data['scope_restore_writes']=len(vals)
                if not args.baseline:assert vals and all(v==orig for v in vals),vals
                assert not errors,errors
                b.close()
                print(json.dumps(data,indent=2),flush=True)
                if args.output:args.output.write_text(json.dumps(data,indent=2)+'\n')
        finally:srv.terminate();srv.wait(timeout=10)
if __name__=='__main__':main()
