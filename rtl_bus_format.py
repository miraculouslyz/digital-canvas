"""Format canonical Yosys bit assignments without changing the electrical graph."""
import re
from collections import Counter
ID=r"[A-Za-z_][A-Za-z0-9_$]*"
DECL=re.compile(r"  (?:wire|input|output|inout|reg)(?: signed)?(?: \[(-?\d+):(-?\d+)\])? ("+ID+r");")
BIT=re.compile(r"("+ID+r")\[(-?\d+)\]")
ASSIGN=re.compile(r"  assign ("+ID+r")\[(-?\d+)\] = ("+ID+r"(?:\[-?\d+\])?|1'[bBhH][01xXzZ]);")

def concise_bus_assigns(module):
    lines=module.splitlines(keepends=True)
    ranges={}; conflicts=set(); writes=Counter()
    for hit in re.finditer(r"(?m)^  assign\s+([^=;]+)=",module):
        for name in set(re.findall(ID,hit[1])):writes[name]+=1
    for line in lines:
        m=DECL.fullmatch(line.rstrip("\r\n"))
        if m:
            name=m[3];rng=tuple(map(int,m.groups()[:2])) if m[1] is not None else None
            if name in ranges and ranges[name]!=rng:conflicts.add(name)
            if line.startswith(("  reg","  input","  inout")):conflicts.add(name)
            ranges[name]=rng
    def mline(n):return ASSIGN.fullmatch(lines[n].rstrip("\r\n"))
    def width_ok(name,index):
        rg=ranges.get(name);return rg is not None and min(rg)<=index<=max(rg)
    def compact(parts):
        out=[];i=0
        while i<len(parts):
            m=BIT.fullmatch(parts[i])
            if not m:
                token=parts[i]
                if not token.startswith("1'") and (token not in ranges or ranges[token] is not None):return None
                out.append(token);i+=1;continue
            name,start=m[1],int(m[2]);j=i+1
            if not width_ok(name,start):return None
            a,b=ranges[name];step=1 if a<b else -1
            while j<len(parts):
                nxt=BIT.fullmatch(parts[j]);idx=start+step*(j-i)
                if not nxt or nxt[1]!=name or int(nxt[2])!=idx or not width_ok(name,idx):break
                j+=1
            last=start+step*(j-i-1)
            if j-i>1:out.append(name if (start,last)==(a,b) else f"{name}[{start}:{last}]")
            else:out.append(parts[i])
            i=j
        return out[0] if len(out)==1 else "{"+", ".join(out)+"}"
    i=0;result=[]
    while i<len(lines):
        m=mline(i)
        if not m:result.append(lines[i]);i+=1;continue
        n=m[1];j=i+1;items=[(int(m[2]),m[3])]
        while j<len(lines):
            z=mline(j)
            if not z or z[1]!=n:break
            items.append((int(z[2]),z[3]));j+=1
        idx=[k for k,v in items]; rg=ranges.get(n)
        if len(items)>1 and writes[n]==len(items) and n not in conflicts and rg and (idx[0],idx[-1])==rg and len(items)==abs(rg[0]-rg[1])+1 and all(b-a==(1 if rg[0]<rg[1] else -1) for a,b in zip(idx,idx[1:])):
            rhs=compact([v for _,v in items])
            if rhs is not None:
                result.append(f"  assign {n} = {rhs};"+("\r\n" if lines[i].endswith("\r\n") else "\n"));i=j;continue
        result.extend(lines[i:j]);i=j
    return "".join(result)

PORT_NET_PAIR=re.compile(
    r"(?m)^  (input|output|inout)(?P<sig>(?: signed)?(?: \[-?\d+:-?\d+\])? (?:"
    +ID+r"|\\[^ \t\r\n;]+[ \t]+));(?P<nl>\r?\n)  wire(?P=sig);(?P=nl)"
)

def concise_port_declarations(module):
    """Merge only an adjacent port + plain wire with byte-identical declarators."""
    return PORT_NET_PAIR.sub(lambda m: "  "+m[1]+" wire"+m["sig"]+";"+m["nl"], module)


GENERATED_MODULE = re.compile(r"(?ms)^module[ \t]+.*?^endmodule\b")

def format_generated_verilog(text):
    """Compact each generated definition independently; never rewrite library source text."""
    return GENERATED_MODULE.sub(
        lambda match: concise_port_declarations(concise_bus_assigns(match.group())),
        text,
    )
