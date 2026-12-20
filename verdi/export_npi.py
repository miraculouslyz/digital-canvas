"""Read a bounded RTL snapshot from a VCS KDB using Verdi Python NPI."""
import argparse
import os
import re
from pathlib import Path
from pynpi import npisys as sysnpi, netlist as nl

parser = argparse.ArgumentParser()
parser.add_argument("--dbdir", type=Path, required=True)
parser.add_argument("--root", required=True)
parser.add_argument("--net", required=True, help="Fully qualified net in the root")
parser.add_argument("--depth", type=int, choices=(1,2), default=2)
parser.add_argument("--out", type=Path, required=True)
args = parser.parse_args()
if not args.dbdir.is_dir():
    parser.error("VCS daidir directory not found")
if not args.net.startswith(args.root + "."):
    parser.error("--net must be local to --root")
rows = []
def row(tag,*values):
    if len(rows)>=50000:
        raise RuntimeError("Scope too large; choose a smaller root")
    rows.append("\t".join((tag,*(str(v).encode("utf-8").hex() for v in values))))
def bounds(h):
    w = h.size()
    if w == 1:
        return (1,0,0) if "[" not in h.name() else (1,h.left(),h.right())
    return w,h.left(),h.right()
def pin(tag,scope,child,p):
    name = p.name()
    w,l,r = bounds(p)
    if w>1:
        name = re.sub(r"\[-?\d+:-?\d+\]$", "", name)
    net = p.connected_net()
    if tag=="P" and (not net or not net.full_name().startswith(scope+".")):
        net = nl.get_net(p.full_name())
    if not net:
        row(tag,scope,child,name,p.direction(),w,l,r,"","",0,0,0)
    else:
        row(tag,scope,child,name,p.direction(),w,l,r,net.full_name(),net.type(),*bounds(net))
def walk(h,parent,level):
    full=h.full_name()
    definition=h.def_name()
    if not definition or definition=="None":
        definition=h.name().rsplit(":",1)[-1]
    row("I",full,parent,h.name(),definition,h.type(),int(level<args.depth))
    for p in h.port_list():
        pin("P",full,full,p)
    if parent:
        for p in h.instport_list():
            pin("K",parent,full,p)
    if level<args.depth:
        for child in sorted(h.inst_list(), key=lambda x:x.full_name()):
            walk(child,full,level+1)
if not sysnpi.init([__file__]):
    raise RuntimeError("Verdi NPI initialization failed")
try:
    if not sysnpi.load_design([__file__,"-simflow","-dbdir",str(args.dbdir.resolve())]):
        raise RuntimeError("Could not open the VCS KDB")
    top=nl.get_inst(args.root)
    q=nl.get_net(args.net)
    if not top or not q:
        raise RuntimeError("KDB does not contain the requested scope or net")
    row("H",1,"verdi-npi",args.root,args.net,args.depth)
    walk(top,"",0)
    row("Q",args.net,q.full_name(),q.type(),q.size())
    for tag,vals in (("driver",q.driver_list()),("load",q.load_list())):
        for h in vals:
            row("E",tag,h.full_name(),h.type())
    row("Z",len(rows))
    with args.out.open("x",encoding="ascii",newline="\n") as f:
        f.write("\n".join(rows)+"\n")
finally:
    sysnpi.end()
