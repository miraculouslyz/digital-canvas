"""Convert a finite NPI snapshot into a Digital Canvas import.

Only equality of full declared wires is rendered by this pilot. Complex
connections stay visible as omissions in the report; no net is invented.
"""
import argparse, json, re
from collections import defaultdict
from pathlib import Path

LENGTHS = dict(H=5,I=6,P=12,K=12,Q=4,E=3,Z=1)
DIR = {"npiNlInput":"input","npiNlOutput":"output","npiNlInout":"inout"}
NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_$]*$")
def decode(path):
    raw=Path(path).read_bytes()
    if len(raw)>32*1024*1024:raise ValueError("Snapshot too large")
    rows=[]
    for line in raw.splitlines():
        line=line.decode("ascii")
        tag,*fields=line.split("\t")
        if tag not in LENGTHS or len(fields)!=LENGTHS[tag]:
            raise ValueError("Malformed snapshot record: "+tag)
        rows.append((tag,[bytes.fromhex(x).decode("utf-8") for x in fields]))
    if not rows or rows[0][0]!="H" or rows[-1][0]!="Z" or int(rows[-1][1][0])!=len(rows)-1:
        raise ValueError("Incomplete snapshot (missing header, footer, or correct row count)")
    version,backend,root,query,depth=rows[0][1]
    if version!="1" or backend not in ("verdi-npi","mock-npi") or int(depth) not in (1,2):raise ValueError("Unsupported snapshot header")
    data={k:[v for t,v in rows if t==k] for k in LENGTHS}
    if len(data["H"])!=1 or len(data["Z"])!=1 or len(data["Q"])!=1 or data["Q"][0][0]!=query:
        raise ValueError("Snapshot header/query mismatch")
    return backend,root,data

def unique(s,seen,prefix):
    s=re.sub(r"[^A-Za-z0-9_$]","_",s).strip("_")
    if not s or not NAME.fullmatch(s) or s in {"module","input","output","wire","reg","assign","always","parameter","and","or","not","nand","nor","xor","xnor","buf","inout","begin","end","endgenerate","generate"}:
        s=prefix+"_"+s
    n=s;i=2
    while n in seen:n=s+"_"+str(i);i+=1
    seen.add(n);return n

def numeric_row(row):
    scope,child,name,raw,w,left,right,net,kind,nw,nl,nr=row
    d=DIR.get(raw)
    vals=[int(i) for i in (w,left,right,nw,nl,nr)]
    w,left,right,nw,nl,nr=vals
    if not d or not 0<w<=4096 or abs(left-right)+1!=w:raise ValueError("Port width/direction unsupported: "+child+"."+name)
    return dict(scope=scope,child=child,name=name,direction=d,width=w,left=left,right=right,net=net,kind=kind,nw=nw,nl=nl,nr=nr)

def convert(path):
    backend,root,data=decode(path)
    inst={}
    for full,parent,local,definition,kind,expanded in data["I"]:
        if full in inst or not full or expanded not in ("0","1"):raise ValueError("Duplicate/invalid instance: "+full)
        inst[full]=dict(parent=parent,local=local,definition=definition,kind=kind,expanded=expanded=="1")
    if root not in inst or inst[root]["parent"]:raise ValueError("Root instance is missing")
    children=defaultdict(list)
    for full,z in inst.items():
        parent=z["parent"]
        if full==root:continue
        if parent not in inst or not full.startswith(parent+".") or not inst[parent]["expanded"]:raise ValueError("Invalid parent: "+full)
        children[parent].append(full)
    portrows=defaultdict(dict);pinrows=defaultdict(dict)
    for t,table in (("P",portrows),("K",pinrows)):
        for row in data[t]:
            p=numeric_row(row); z=p["child"];k=p["name"]
            if z not in inst or p["scope"] not in inst or k in table[z]:
                raise ValueError("Unknown or repeated pin: "+z+"."+k)
            if (t=="P" and p["scope"]!=z) or (t=="K" and p["scope"]!=inst[z]["parent"]):
                raise ValueError("Pin owner mismatch: "+z+"."+k)
            table[z][k]=p
    # Preserve raw full paths as metadata. Canonical Verilog-safe names are for drawing only.
    seen=set(); mods={}
    for z,entry in inst.items():
        base=entry["definition"]
        if base.startswith("npiNl") or not base:base=entry["local"]
        mods[z]=unique(base,seen,"scope")
    views={}; positions={}; warnings=[]; connected=[]; visible={}
    for z,entry in inst.items():
        internal=portrows[z]
        # Some primitive/blackbox APIs expose only instance terminals, not HDL ports.
        for k,p in pinrows[z].items():
            if k not in internal:
                internal[k]={**p,"scope":z,"net":"","kind":"","nw":0,"nl":0,"nr":0}
            else:
                q=internal[k]
                if (p["direction"],p["width"])!=(q["direction"],q["width"]):
                    raise ValueError("Port and actual terminal metadata disagree: "+z+"."+k)
        use=set()
        visible[z]={k:unique(k,use,"pin") for k in internal}
        views[mods[z]]={"attributes":({} if z==root or entry["expanded"] else {"blackbox":"1"}),"ports":{},"netnames":{},"cells":{}}
    for z,entry in inst.items():
        mv=views[mods[z]]
        nets={}; nid=2; names=set(visible[z].values())
        def bits(w):
            nonlocal nid
            seq=list(range(nid,nid+w));nid+=w;return seq
        def wire(p,label):
            net=p["net"]
            if not net:return None
            # Whole, declared wires only. Reject reversed/sliced/concatenated or width-mismatched relations.
            if p["kind"]!="npiNlDeclNet" or p["nw"]!=p["width"] or abs(p["nl"]-p["nr"])+1!=p["nw"] or not net.startswith(z+"."):
                warnings.append({"pin":label,"raw_net":net,"reason":"Not a same-scope full wire of matching width"})
                return None
            if net not in nets:
                leaf=net[len(z)+1:]
                offs=min(p["nl"],p["nr"])
                canonical=unique(leaf,names,"net")
                seq=bits(p["nw"])
                q={"hide_name":0,"bits":seq,"attributes":{}}
                if offs:q["offset"]=offs
                if p["nl"]<p["nr"]:q["upto"]=1
                mv["netnames"][canonical]=q
                nets[net]=(seq, p["nl"], p["nr"])
            seq,left,right=nets[net]
            if (left,right)!=(p["nl"],p["nr"]):raise ValueError("Inconsistent shape: "+net)
            return seq
        for name,p in portrows[z].items():
            # Only layer-internal nets belong to module port records.
            b=wire(p,z+"."+name) if not mv["attributes"].get("blackbox") else None
            if b is None:b=bits(p["width"])
            v={"direction":p["direction"],"bits":b}
            if min(p["left"],p["right"]):v["offset"]=min(p["left"],p["right"])
            if p["left"]<p["right"]:v["upto"]=1
            k=visible[z][name];mv["ports"][k]=v
            mv["netnames"][k]={i:v[i] for i in ("bits","offset","upto") if i in v}
        cellnames=set()
        for child in children[z]:
            cname=unique(inst[child]["local"],cellnames,"u")
            c={"hide_name":0,"type":mods[child],"attributes":{},"parameters":{},"port_directions":{},"connections":{}}
            mv["cells"][cname]=c
            for name,p in pinrows[child].items():
                key=visible[child][name]
                c["port_directions"][key]=p["direction"]
                b=wire(p,child+"."+name)
                if b is not None:
                    c["connections"][key]=b
                    connected.append({"scope":z,"net":p["net"],"endpoint":child+"."+name,"direction":p["direction"]})
        if mv["cells"]:
            # Per-module fit is handled by Canvas; deterministic placement avoids a Graphviz requirement here.
            positions[mods[z]]={n:[240+(i%3)*235,45+(i//3)*205] for i,n in enumerate(mv["cells"])}
    requested,actual,kind,w=data["Q"][0]
    matched=[x for x in connected if x["net"] in {requested,actual}]
    directions={k:sorted({x["endpoint"] for x in matched if x["direction"]==d}) for k,d in
                [("drivers","output"),("loads","input"),("bidirectional","inout")]}
    endpoints={}
    for dr,name,k in data["E"]:
        if not name or dr not in ("driver","load"):raise ValueError("Malformed driver/load result")
        endpoints[(dr,name,k)]={"role":dr,"path":name,"kind":k}
    report={"backend":backend,"root":root,"query":requested,"queried_object":actual,"width":int(w),
            "module_aliases":mods,"instances":len(inst),"port_count":sum(len(x) for x in portrows.values()),
            "direct_boundary_pins":directions,"raw_trace_endpoints":sorted(endpoints.values(),key=lambda x:(x["role"],x["path"],x["kind"])),
            "omissions":warnings}
    project={"version":1,"top":mods[root],"design":{"modules":views},"positions":positions,"revision":0,
             "verdi_connectivity_pilot":{"read_only_intent":True,"backend":backend,"paths":mods,
             "scope_limit":int(data["H"][0][-1]),"omissions":len(warnings)}}
    return project,report

if __name__=="__main__":
    ap=argparse.ArgumentParser()
    ap.add_argument("snapshot",type=Path)
    ap.add_argument("--out",type=Path,required=True)
    ap.add_argument("--report",type=Path,required=True)
    args=ap.parse_args()
    project,report=convert(args.snapshot)
    for dest,value in [(args.out,project),(args.report,report)]:
        with dest.open("x",encoding="utf-8") as stream:json.dump(value,stream,ensure_ascii=False,indent=2)
    print(json.dumps({"query":report["query"],"backend":report["backend"],**report["direct_boundary_pins"],
                      "raw_endpoints":len(report["raw_trace_endpoints"]),"omissions":len(report["omissions"])},ensure_ascii=False))
