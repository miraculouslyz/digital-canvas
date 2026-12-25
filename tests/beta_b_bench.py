"""Offline reproducible positioning benchmark. No user files, no HDL compiler, no network.
Optional ELK: DCV_BENCH_ELK=/absolute/path/to/elk.bundled.js; requires Node.
Measures positioning kernel incl cold process invocation; does not time drawing or wire routing.
Separately times actual v0.5.6-Beta-B layout op up to the unchanged 600-cell product limit.
"""
import argparse, json, math, os, statistics, subprocess, sys, time
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import engine as e
from fast_layer_layout import layer_boxes

def fixture(n, family="mesh"):
    # Three test shapes: near-neighbor bank, shuffled crossbar, or lanes of feed-forward stages.
    import random
    width={100:10,500:25,1500:50}.get(n,max(2,round(math.sqrt(n))))
    stages=(n+width-1)//width
    p=e.blank();m=p["design"]["modules"]["top"]; p["positions"]["top"]={}
    ids=lambda i:f"u_{i:05d}"
    for j in range(min(width,n)):
        m["ports"][f"in_{j}"]={"direction":"input","bits":[2+j]}
    rng=random.Random(347+width)
    for t in range(stages):
        perm=list(range(width))
        if family=="crossbar":rng.shuffle(perm)
        for j in range(width):
            i=t*width+j
            if i>=n:break
            a=2+j if t==0 else 2+width+(i-width)
            jj=(j+(1 if t%2 else -1))%width if family=="mesh" else perm[j] if family=="crossbar" else j
            b=2+j if t==0 else 2+width+(t-1)*width+jj
            m["cells"][ids(i)]={"type":"DCV_AND","parameters":{},"attributes":{},"port_directions":{"A":"input","B":"input","Y":"output"},
                           "connections":{"A":[a],"B":[b],"Y":[2+width+i]}}
            if t==stages-1:m["ports"][f"out_{j}"]={"direction":"output","bits":[2+width+i]}
    sizes={k:e.layout_cell_size(p,"top",k,c) for k,c in m["cells"].items()}
    edges=sorted({(a[1],b[1]) for a,b,_ in e.links(p,m)[0] if a[0]==b[0]=="c" and a[1]!=b[1]})
    return p,sizes,edges,width

def gv(sizes,edges):
    keys=sorted(sizes); lut={k:i for i,k in enumerate(keys)}
    graph=['digraph G { graph [rankdir=LR,ranksep=1.12,nodesep=0.78,pack=false];']
    for k,i in lut.items():
        w,h=sizes[k];graph.append(f'n{i} [shape=box,width={w/75:.8f},height={h/75:.8f},fixedsize=true,label=""];')
    graph.extend(f'n{lut[u]} -> n{lut[v]};' for u,v in edges);graph.append('}')
    q=subprocess.run([os.environ.get("DIGITAL_CANVAS_DOT","dot"),"-Tplain"],input='\n'.join(graph),text=True,capture_output=True,check=True,timeout=40)
    lines=q.stdout.splitlines();H=float(lines[0].split()[3]);coords={}
    for line in lines:
        a=line.split()
        if a[0]=='node':
            k=keys[int(a[1][1:])];w,h=sizes[k];x,y=map(float,a[2:4]);coords[k]=[230+round(75*x-w/2),60+round(75*(H-y)-h/2)]
    return coords

def elk(sizes,edges):
    cmd=['node',str(Path(__file__).with_name('beta_b_elk_bench.cjs'))]
    out=subprocess.run(cmd,input=json.dumps([sizes,edges]),text=True,capture_output=True,check=True,timeout=60)
    return json.loads(out.stdout)

def metrics(c,sizes,edges,width):
    # Simplified quality proxies, NOT post-router wire crossings/length. All fixture edges
    # are adjacent-stage. Count reversed endpoint vertical order with distinct endpoints.
    n=len(sizes);order=sorted(c); Y={k:c[k][1]+sizes[k][1]/2 for k in order}
    X={k:c[k][0]+sizes[k][0]/2 for k in order};layers={}
    for u,v in edges:layers.setdefault(int(u[2:])//width,[]).append((u,v))
    cross=0
    for layer in layers.values():
        for i,(a,b) in enumerate(layer):
            for u,v in layer[:i]:
                if (Y[a]-Y[u])*(Y[b]-Y[v])<0:cross+=1
    sweep=sorted(order,key=lambda k:c[k][0]); overlap=0;active=[]
    for k in sweep:
        x,y=c[k];w,h=sizes[k];active=[j for j in active if c[j][0]+sizes[j][0]>x+.5]
        overlap+=sum(y+.5<c[j][1]+sizes[j][1] and c[j][1]+.5<y+h for j in active);active.append(k)
    length=sum(abs(X[u]-X[v])+abs(Y[u]-Y[v]) for u,v in edges)
    return dict(overlap_pairs=overlap,reversed_adjacent_pairs=cross,mean_center_manhattan_px=round(length/max(len(edges),1),2),
                width_px=round(max(c[k][0]+sizes[k][0] for k in c)-min(x for x,y in c.values())),
                height_px=round(max(c[k][1]+sizes[k][1] for k in c)-min(y for x,y in c.values())))

def timed(fn,reps):
    data=[]
    for i in range(reps):
        t=time.perf_counter();v=fn();data.append(round(1e3*(time.perf_counter()-t),3))
    return v,dict(median_ms=statistics.median(data),runs_ms=data)

if __name__=="__main__":
    ap=argparse.ArgumentParser();ap.add_argument('--sizes',nargs='+',type=int,default=[100,500,1500]);ap.add_argument('--reps',type=int,default=3)
    ap.add_argument('--families',nargs='+',default=['mesh','crossbar']);ap.add_argument('--omit-elk',action='store_true');args=ap.parse_args()
    for family in args.families:
        for n in args.sizes:
            p,sizes,edges,width=fixture(n,family)
            for kind,fn in [('graphviz',lambda:gv(sizes,edges)),('fast',lambda:layer_boxes(sizes,sizes,edges)),('elk',lambda:elk(sizes,edges))]:
                if kind=='elk' and (args.omit_elk or not os.getenv('DCV_BENCH_ELK')):continue
                try:
                    coords,t=timed(fn,args.reps); q=metrics(coords,sizes,edges,width)
                    record=dict(family=family,n=n,n_edges=len(edges),engine=kind,kernel=t,**q)
                    if n<=600 and kind!='elk':
                        _,t2=timed(lambda:e.apply(p,'top',[{'op':'layout','engine':kind}]),args.reps)
                        record['real_layout_op']=t2
                        record['post_op_geometry']=metrics(p['positions']['top'],sizes,edges,width)
                except (subprocess.SubprocessError,ValueError) as ex:record=dict(family=family,n=n,engine=kind,error=str(ex))
                print(json.dumps(record),flush=True)
