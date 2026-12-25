"""Time complete HTTP imports, not just compiler runtime (no private designs)."""
import argparse,hashlib,json,os,platform,statistics,sys,tempfile,threading,time
from pathlib import Path
from urllib.request import Request,urlopen
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server

def circuit(n):
    return """module chain(input a,input [%d:0] mask,output y);
    wire [%d:0] t;
    assign t[0]=a;
    genvar i;
    generate for(i=0;i<%d;i=i+1) begin: stage
      assign t[i+1] = t[i] ^ mask[i];
    end endgenerate
    assign y=t[%d];
    endmodule
    module top(input a,input [%d:0] mask,output y);
      chain u(a,mask,y);
    endmodule"""%(n-1,n,n,n,n-1)

def run(output,reps,sizes):
    paths={k:os.environ[k] for k in ("BENCH_NATIVE","BENCH_WASM")}
    os.environ["DIGITAL_CANVAS_SLANG_YOWASP"]=paths["BENCH_WASM"]
    jobs=["wasm_classic","native_classic","wasm_slang"]
    samples=[];digest={};counts={}
    # Each job runs in a fresh disposable project, avoiding undo-history growth
    # and preserving the user's active tabs. Server startup is outside timing.
    for n in sizes:
      for turn in range(reps+1):
        for job in jobs[turn%3:]+jobs[:turn%3]:
            engine=paths["BENCH_NATIVE" if job=="native_classic" else "BENCH_WASM"]
            os.environ["DIGITAL_CANVAS_YOSYS"]=engine
            frontend="slang" if job=="wasm_slang" else "classic"
            with tempfile.TemporaryDirectory() as td:
                srv=server.app(Path(td)/"bench.canvas.json",0)
                thr=threading.Thread(target=srv.serve_forever,kwargs={"poll_interval":.01})
                thr.start();url=f"http://127.0.0.1:{srv.server_port}"
                try:
                    b=json.dumps(dict(sources=[circuit(n)],source_names=["chain.sv"],top="top",revision=0,frontend=frontend)).encode()
                    t=time.perf_counter()
                    with urlopen(Request(url+"/api/import",b,headers={"Origin":url,"Content-Type":"application/json"}),timeout=100) as resp:
                        result=json.load(resp); assert result["top"]=="top"
                    elapsed=(time.perf_counter()-t)*1000
                    with urlopen(url+"/api/project") as resp: p=json.load(resp)
                    mods=p["design"]["modules"]
                    d=hashlib.sha256(json.dumps(mods,sort_keys=True,separators=(",",":")).encode()).hexdigest()
                    c=sum(len(m["cells"]) for m in mods.values())
                    key=f"{n}/{job}";old=digest.setdefault(key,d);assert old==d
                    counts[key]=[len(mods),c]
                    if turn:samples.append(dict(size=n,backend=job,ms=round(elapsed,3)))
                finally:srv.shutdown();srv.server_close();thr.join(2)
    stats={}
    for key in digest:
        n,j=key.split("/"); vals=[x["ms"] for x in samples if x["size"]==int(n) and x["backend"]==j]
        stats[key]={"median_ms":statistics.median(vals),"range_ms":[min(vals),max(vals)],"modules_cells":counts[key]}
    results={"host":platform.platform(),"python":platform.python_version(),"repeats":reps,"warmup_per_case":1,"samples":samples,"summary":stats,"classic_json_equivalent":{str(n):digest[f"{n}/wasm_classic"]==digest[f"{n}/native_classic"] for n in sizes}}
    Path(output).write_text(json.dumps(results,indent=2))
    print(json.dumps({"summary":stats,"classic_json_equivalent":results["classic_json_equivalent"]},indent=2))
if __name__=="__main__":
    ap=argparse.ArgumentParser();ap.add_argument("output");ap.add_argument("--reps",type=int,default=5);ap.add_argument("--size",type=int,nargs="+",default=[100,500,1500])
    ns=ap.parse_args();run(ns.output,ns.reps,ns.size)
