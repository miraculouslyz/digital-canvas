import argparse,copy,json,random,statistics,sys,time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from beta_b_bench import fixture, metrics
import engine as e

# Three wall-clock and child-inclusive CPU measurements, paired, alternate order.
# Warm filesystem caches (both engines start with one untimed working run).
def clocks():
    import os
    t=os.times()
    return time.perf_counter(),t.user+t.system+t.children_user+t.children_system

if __name__=="__main__":
    ap=argparse.ArgumentParser();ap.add_argument('--reps',type=int,default=5);args=ap.parse_args()
    for family in ['mesh','crossbar']:
        for n in [100,500]:
            base,sz,edges,w=fixture(n,family)
            runs={k:[] for k in ['graphviz','fast']}
            for i in range(args.reps+1):
                for kind in (['graphviz','fast'] if i%2==0 else ['fast','graphviz']):
                    p=copy.deepcopy(base)
                    t=clocks();e.apply(p,'top',[dict(op='layout',engine=kind)]);end=clocks()
                    assert p['design']==base['design']
                    if i:runs[kind].append([round((b-a)*1000,3) for a,b in zip(t,end)])
                    if i==args.reps:
                        rows=runs[kind]; m=metrics(p['positions']['top'],sz,edges,w)
                        print(json.dumps(dict(family=family,n=n,engine=kind,
                            median_op_ms=statistics.median(row[0] for row in rows),
                            median_process_tree_cpu_ms=statistics.median(row[1] for row in rows),
                            raw_ms_wall_cpu=rows,**m)),flush=True)
