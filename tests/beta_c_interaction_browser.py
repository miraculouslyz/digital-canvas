"""Real localhost application exercise, synthetic RTL-editor and KDB-offline scenes.
CHROMIUM=/path/to/chrome python -B tests/beta_c_interaction_browser.py --baseline /path/to/0.5.6
"""
import argparse,json,os,socket,statistics,subprocess,sys,tempfile,time
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import engine
from offline_kdb import FORMAT

def fixture(n):
    p=engine.blank()
    top=p['design']['modules']['top']
    mk=lambda t,i,o:dict(type=t,hide_name=0,attributes={},parameters={},connections={'A':[i],'Y':[o]},port_directions={'A':'input','Y':'output'})
    p['positions']={'top':{},'child':{'inv':[190,80]}}
    child=dict(ports={'A':{'bits':[2],'direction':'input'},'Y':{'bits':[3],'direction':'output'}},cells={'inv':mk('DCV_NOT',2,3)},attributes={},netnames={})
    p['design']['modules']['child']=child
    for i in range(n):
        # Connected rows; separate adjacent rows intentionally do not chain across the sheet.
        a=10+2*i if i%20==0 else 9+2*i
        top['cells'][f'u{i}']=mk('child' if i==0 else 'DCV_NOT',a,11+2*i)
        p['positions']['top'][f'u{i}']=[200+245*(i%20),125+140*(i//20)]
    return p

def run(pw,src,data,arch,mode,counts_only=False):
    with socket.socket() as probe:
        probe.bind(('127.0.0.1',0));port=probe.getsockname()[1]
    url=f'http://127.0.0.1:{port}'
    proc=subprocess.Popen([sys.executable,'-B','server.py','--port',str(port),'--project',str(data)],cwd=src,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            try:
                with urlopen(url+'/api/meta',timeout=1): break
            except OSError: time.sleep(.1)
        br=pw.chromium.launch(executable_path=os.environ['CHROMIUM'])
        try:
            page=br.new_page(viewport={'width':1600,'height':920},reduced_motion='reduce')
            page.set_default_timeout(35000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            page.add_init_script("localStorage.setItem('dc-minimap','on');localStorage.setItem('dc-theme','light');localStorage.setItem('dc-smart-guide','off');localStorage.setItem('dc-snap-grid','off')")
            t=time.monotonic()
            if mode=='offline':
                page.goto(url+'/workspace/verdi');page.locator('#offlineKdbFile').set_input_files(arch)
                page.locator('#openOfflineKdb').click()
            else:page.goto(url)
            page.locator('#canvas [data-cell="u0"]').wait_for(state='attached')
            opened=(time.monotonic()-t)*1000;print('scene ready',mode,round(opened),flush=True)
            assert not page.locator('#minimapCard').evaluate('x=>x.hidden')
            # Zoom to the middle, since a full Fit intentionally extends beyond scene bounds on pan.
            for i in range(4):
                page.locator('#zoomIn').evaluate('e=>e.click()');page.wait_for_timeout(220)
            page.locator('#canvas').focus();print('camera ready',flush=True)
            result=page.evaluate("""async (fast)=>{
              const svg=document.querySelector('#canvas');
              const frame=()=>new Promise(r=>requestAnimationFrame(r));
              let before;
              function pan(key) {
                 const old=svg.getAttribute('viewBox');
                 const accepted=!svg.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,key,code:key}));
                 if(!accepted||svg.getAttribute('viewBox')===old)throw Error('Keyboard navigation inactive');
              }
              const batch=[],frames=[],panSync=[];
              // Count fill calls in a short untimed pass. Valid also at high system load.
              pan('ArrowRight');pan('ArrowLeft');
              const proto=CanvasRenderingContext2D.prototype,orig=proto.fillRect;
              let fills=0;
              try{
                proto.fillRect=function(...args){fills++;return orig.apply(this,args);};
                for(let j=0;j<8;j++)pan(j%2?'ArrowLeft':'ArrowRight');
              }finally{proto.fillRect=orig;}
              if(fast)return {cells:svg.querySelectorAll('[data-cell]').length,edges:svg.querySelectorAll('[data-route]').length,minimapFillCallsOnEightPans:fills};
              for(let k=-1;k<5;k++){
                let t=performance.now();
                for(let j=0;j<24;j++)pan(j%2?'ArrowLeft':'ArrowRight');
                if(k>=0)batch.push((performance.now()-t)/24);
                await frame();await frame();
              }
              for(let i=0;i<32;i++){
                const start=await frame();const t=performance.now();pan(i%2?'ArrowLeft':'ArrowRight');
                const h=performance.now()-t, span=(await frame())-start;
                if(i>=4){panSync.push(h);frames.push(span);}
              }
              const dock=[],n=document.querySelector('#panTool'),v=document.querySelector('#pointer');
              for(let i=0;i<10;i++){const t=performance.now();n.click();v.click();dock.push((performance.now()-t)/2);}
              const cells=svg.querySelectorAll('[data-cell]').length,edges=svg.querySelectorAll('[data-route]').length;
              // Isolate the exact old/new selector pair in a real populated SVG, check identical nodes before timing.
              const groups=Array.from(svg.querySelectorAll('[data-reading-route]')).slice(0,32);
              const get=(g,local)=>local?g.querySelectorAll('[data-route-hit]'):g.parentElement.querySelectorAll('[data-route-hit="'+CSS.escape(g.dataset.readingRoute)+'"]');
              for(const g of groups){const a=get(g,true),b=get(g,false);if(a.length!==b.length||[...a].some((el,i)=>el!==b[i]))throw Error('route hit mismatch');}
              function sample(local){const t=performance.now();let count=0;for(let j=0;j<8;j++)for(const g of groups)count+=get(g,local).length;return {ms:(performance.now()-t)/8,count};}
              const query={wholeLayer:[],routeLocal:[]};
              for(let i=0;i<5;i++){for(const local of i%2?[true,false]:[false,true]){const v=sample(local);query[local?'routeLocal':'wholeLayer'].push(v.ms);}}
              return {cells,edges,batch,panSync,frames,dock,query,minimapFillCallsOnEightPans:fills};
            }""",counts_only)
            # Actual sidebar -> actual instance highlight; use pointer input, not direct call.
            print('timed',mode,flush=True)
            if counts_only:
                assert not errors,errors
                return result
            cell=page.locator('[data-scope-cell="u2"]').first
            t=time.monotonic();cell.click()
            page.wait_for_function("document.querySelector('#selection')?.dataset.current==='u2'")
            result.update(firstScopeSelectedMs=(time.monotonic()-t)*1000,openMs=opened)
            # Actual hover by mouse over the selected body.
            target=page.locator('#canvas [data-cell="u2"] [data-hit]').first
            box=target.bounding_box();assert box;page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2);page.wait_for_timeout(60)
            if mode=='offline':
                t=time.monotonic()
                for scope in ['top.u0','top']:
                    page.locator(f'[data-live-scope="{scope}"] .hierarchy-label').first.click()
                    page.wait_for_function("s=>document.querySelector('#scopePath').textContent===s",arg=scope)
                result['hierarchyRoundtripMs']=(time.monotonic()-t)*1000
            assert not errors,errors
            return result
        finally:br.close()
    finally:proc.terminate();proc.wait(5)

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--baseline',type=Path);ap.add_argument('--json',type=Path);ap.add_argument('--cells',type=int,default=320);ap.add_argument('--counts-only',action='store_true');a=ap.parse_args()
    out={'note':'True app in headless Chromium. batch = event-handler ms in 5 batches of 24 keyboard pans. frames = interval to next rAF for individual pan, not physical-screen presentation. query = isolated ms for 32 hit-target lookups. open, first selection and hierarchy are single diagnostics, not comparative latency claims.','variants':{}}
    p=fixture(a.cells)
    with tempfile.TemporaryDirectory() as temp,sync_playwright() as pw:
        data=Path(temp)/'test.json';arch=Path(temp)/'snapshot.zip';data.write_text(json.dumps(p))
        with ZipFile(arch,'w') as z:
            ss={'top':'scopes/0000.json','top.u0':'scopes/0001.json'}
            z.writestr('manifest.json',json.dumps(dict(format=FORMAT,root='top',scopes=ss,omitted={},summaries={})))
            for s,src in [('top','top'),('top.u0','child')]:
                z.writestr(ss[s],json.dumps(dict(scope=s,definition=src,view=engine.view(p,src),entries=([dict(name='u0',definition='child',scope='top.u0')] if src=='top' else []),report={'read_only':True})))
        for label,src in ([('baseline',a.baseline)] if a.baseline else [])+[('candidate',ROOT)]:
            out['variants'][label]={}
            for mode in ['rtl','offline']:
                orig=data.read_bytes(),arch.read_bytes()
                print('running',label,mode,flush=True)
                r=run(pw,src.resolve(),data,arch,mode,a.counts_only);out['variants'][label][mode]=r
                assert orig==(data.read_bytes(),arch.read_bytes())
                if a.counts_only and r['cells']+r['edges']>=240 and label=='candidate':
                    assert r['minimapFillCallsOnEightPans']==8,'static background was redrawn on warm pans'
                print('done',r['cells'],r['edges'],*[round(statistics.median(r[k]),3) for k in ['batch','panSync','frames','dock'] if k in r],flush=True)
                if a.json:a.json.write_text(json.dumps(out,indent=2)+'\n')
if __name__=='__main__':main()
