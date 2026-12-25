"""Real Chromium, isolated minimap renderer & pixel regression. No user files or packages in production.
CHROMIUM=/path/to/chrome python tests/minimap_cache_browser.py [--baseline /path/to/0.5.6]
"""
import argparse, json, os, threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
def main():
    a=argparse.ArgumentParser()
    a.add_argument('--baseline',type=Path);a.add_argument('--json',type=Path)
    args=a.parse_args()
    scripts={'/candidate':(ROOT/'ui/minimap.js').read_bytes(),'/baseline':((args.baseline or ROOT)/'ui/minimap.js').read_bytes()}
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            v=scripts.get(self.path,b'<meta charset=utf-8>')
            self.send_response(200);self.send_header('Content-type','text/javascript' if self.path in scripts else 'text/html')
            self.end_headers();self.wfile.write(v)
        def log_message(self,*_):pass
    http=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=http.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as p:
            b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
            output={'browser':b.version,'note':'Real Canvas2D JS render call wall time (five batch means; summarize using median across five batches); excludes full application and display latency','samples':{}}
            for dpr in [1,1.25,2]:
                page=b.new_page(device_scale_factor=dpr);page.goto(f'http://127.0.0.1:{http.server_port}')
                result=page.evaluate("""async ({measure})=>{
                 const candidate=(await import('/candidate')).createMinimap,base=(await import('/baseline')).createMinimap;
                 function cmp(ok,msg){if(!ok)throw Error(msg)}
                 const make=(n)=>{
                  const cols=Math.max(8,Math.ceil(Math.sqrt(n)));
                  const cells=Array.from({length:n},(_,i)=>({name:'u'+i,xy:[i%cols*140,Math.floor(i/cols)*100],dim:[80,50],child:i%6===0}));
                  const ports=[{name:'src',direction:'input',xy:[-50,30]},{name:'y',direction:'output',drawXY:[cols*140,30]}];
                  const edges=cells.map((c,i)=>[['c',c.name,'Q'],i===n-1?['p','y','y']:['c',cells[i+1].name,'D']]);
                  edges.push([['p','src','src'],['c',cells[0].name,'D']]);
                  return {cells,ports,edges};
                 };
                 function setup(fn,state){
                  const canvasEl=document.createElement('canvas');document.body.append(canvasEl);
                  const cardEl={hidden:false};let lastPan;
                  const api=fn({canvasEl,cardEl,getState:()=>state,onPanTo:(x,y)=>{lastPan=[x,y]}});
                  // Unit event coordinates; pointer capture itself is covered by app smoke.
                  canvasEl.setPointerCapture=()=>{};
                  function pointerResult(){
                    lastPan=null;const r=canvasEl.getBoundingClientRect();
                    canvasEl.dispatchEvent(new PointerEvent('pointerdown',{clientX:r.x+75,clientY:r.y+52,pointerId:1,button:0}));
                    canvasEl.dispatchEvent(new PointerEvent('pointerup',{pointerId:1}));
                    return lastPan;
                  }
                  return {canvasEl,cardEl,api,pointerResult};
                 }
                 let scene=make(500),state={scene,bounds:[-100,-100,4900,3800],viewBox:[400,420,800,600],selected:'',arrangedKeys:new Map(),light:false,monochrome:false};
                 const c=setup(candidate,state),r=setup(base,state);
                 function pixels(note){c.api.render();r.api.invalidate?.();r.api.render();
                  cmp(c.canvasEl.toDataURL()===r.canvasEl.toDataURL(),'pixel mismatch: '+note);
                  if(state.scene)cmp(JSON.stringify(c.pointerResult())===JSON.stringify(r.pointerResult()),'world mapping: '+note);
                  else cmp(c.pointerResult()===null,'stale world mapping after empty scene');
                 }
                 pixels('cold');for(let i=0;i<7;i++){state.viewBox[0]+=37;pixels('pan')}
                 state.selected='u109';pixels('selection');
                 state.arrangedKeys.set(JSON.stringify(['cell','u5']),1);pixels('multi');
                 state.arrangedKeys.clear();state.arrangedKeys.set(JSON.stringify(['cell','u6']),1);pixels('multi same size');
                 state.light=true;pixels('light');state.monochrome=true;pixels('mono');
                 state.scene.ports[0].xy=[400,100];state.scene.cells[6].xy=[-35,600];c.api.invalidate();pixels('geometry');
                 state.viewBox[0]=-950;pixels('outside diagram');state.scene=make(250);pixels('scope');
                 state.scene=make(3);pixels('small');state.scene=null;pixels('empty');
                 c.cardEl.hidden=true;c.api.render();
                 c.canvasEl.remove();r.canvasEl.remove();
                 if(!measure)return {pixels:'passed'};
                 const result={pixels:'passed'};
                 for(const n of [100,590,1500,10000]){
                  state={scene:make(n),bounds:[-100,-100,20000,20000],viewBox:[100,100,1000,700],selected:'',arrangedKeys:new Map(),light:true,monochrome:false};
                  const A=setup(base,state),B=setup(candidate,state);
                  function batch(w,loops){const t=performance.now();for(let j=0;j<loops;j++){state.viewBox[0]=300+(j%40)*8;w.api.render();}return (performance.now()-t)/loops}
                  batch(A,8);batch(B,8);
                  const a=[],b=[];for(let k=0;k<5;k++){if(k%2===0){a.push(batch(A,48));b.push(batch(B,48));}else{b.push(batch(B,48));a.push(batch(A,48));}}
                  A.canvasEl.remove();B.canvasEl.remove();result[n]={baseline:a,candidate:b};
                 }
                 return result;
                }""",{'measure':dpr==1 and args.baseline is not None})
                output['samples'][str(dpr)]=result;page.close()
            b.close()
            print(json.dumps(output,indent=2))
            if args.json:args.json.write_text(json.dumps(output,indent=2)+'\n')
    finally:http.shutdown();http.server_close()
if __name__=='__main__':main()
