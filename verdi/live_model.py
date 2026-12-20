"""Read-only view adapter for one live NPI hierarchy scope."""
from collections import Counter, defaultdict, deque
import re
import engine as engine
from verdi.snapshot import unique, DIR

HIER = "npiNlHierInst"
RTL = "npiNlRTLInst"
MAX_CONNECTIONS = 2400
MAX_EDGES_PER_NET = 150
MAX_WIDTH = 4096

native_display={
 "npiNlAdderCell":("+","Adder","arith"),
 "npiNlMinusCell":("−","Subtract","arith"),
 "npiNlSubCell":("−","Subtract","arith"),
 "npiNlMulCell":("×","Multiply","arith"),
 "npiNlSraCell":(">>>","Arithmetic shift right","arith"),
 "npiNlSlaCell":("<<<","Arithmetic shift left","arith"),
 "npiNlUnsignedCell":("U","Unsigned cast","helper"),
 "npiNlAssignCell":(":=","Assign","helper"),
 "npiNlLatchCell":("LAT","RTL latch","seq"),
 "npiNlSignedCell":("S","Signed cast","helper"),
 "npiNlConcatCell":("{}","Concatenate","helper"),
 "npiNlDivCell":("÷","Divide","arith"),
 "npiNlModCell":("%","Remainder","arith"),
 "npiNlSllCell":("<<","Shift left","arith"),
 "npiNlSrlCell":(">>","Shift right","arith"),
}
cmp={"npiNlEqCompCell":"CMP_EQ","npiNlGreateCompCell":"CMP_GT","npiNlLessCompCell":"CMP_LT"}
# An opaque RTL name is NOT evidence of a cell function. Some NPI versions
# expose a generic class and store an explicit operator in a generated SigOp
# descriptor. Only accept the complete delimiter grammar for RTL objects, not
# substrings or arbitrary instance names. An explicit native class wins.
_SIGOP = re.compile(r"(?:[^\r\n#]*:)?(?:Always[0-9]+#)?SigOp[0-9]+(?::[0-9]+){1,3}:([A-Za-z]+)(?::npi?NIL)?")
_LOGICAL={"npiNlLogAndCell":("AND","&&","Logical AND"),"npiNlLogOrCell":("OR","||","Logical OR"),
          "npiNlLogNotCell":("NOT","!","Logical NOT")}
_SIGOP_OPS={"LogAnd":"npiNlLogAndCell","LogOr":"npiNlLogOrCell","LogNot":"npiNlLogNotCell"}
def sigop_class(obj):
 cat=obj.get("cell","")
 if cat not in ("", "unknown","npNIL","npiNIL","npiNlUnknownCell","npiNlOtherCell","npiNlSigOpCell"):return cat
 matches=set()
 for field in ("definition","name"):
  m=_SIGOP.fullmatch(obj.get(field,"") or "")
  if m:matches.add(m.group(1))
 return _SIGOP_OPS.get(next(iter(matches)),cat) if len(matches)==1 else cat

def classify(model,r,pinmap):
 if r["inst"]!="npiNlRTLInst":return None
 pins=model["ports"]
 by={pinmap.get(p["name"],p["name"]):p for p in r["pins"]}
 if len(by)!=len(r["pins"]) or by.keys()!=pins.keys() or any(
    by[k]["direction"]!="npiNl"+p["direction"].title() or by[k]["width"]!=len(p["bits"])
    for k,p in pins.items()):return None
 ins=[k for k,p in pins.items() if p["direction"]=="input"]
 outs=[k for k,p in pins.items() if p["direction"]=="output"]
 if len(ins)+len(outs)!=len(by) or not ins or not outs:return None
 ws=lambda pp:[by[k]["width"] for k in pp]
 category=sigop_class(r)
 def obj(kind,label,group,inputs=ins,**kwargs):
  return {"kind":kind,"native":True,"label":label,"group":group,"inputs":inputs,**kwargs}
 scalar={"npiNlAndCell":"AND","npiNlOrCell":"OR","npiNlXorCell":"XOR","npiNlXnorCell":"XNOR","npiNlNandCell":"NAND","npiNlNorCell":"NOR"}
 if category in _LOGICAL:
  kind,glyph,label=_LOGICAL[category]
  arity=1 if kind=="NOT" else 2
  if len(ins)==arity and len(outs)==1 and ws(ins+outs)==[1]*(arity+1):
   return obj(kind,label,"logic")
  return obj("NPI_OP",label,"logic",mark=glyph)
 if category in scalar:
  kind=scalar[category]
  if len(ins) in (3,4) and len(outs)==1 and ws(ins+outs)==[1]*(len(ins)+1) and (kind+str(len(ins)) in ("AND3","AND4","OR3","OR4","NAND3","NAND4","NOR3","NOR4","XOR3","XNOR3")):
   return obj(kind+str(len(ins)),kind+" "+str(len(ins))+"-input","logic")
  if len(ins)==2 and ws(ins+outs)==[1,1,1]:
   return obj(kind,kind,"logic")
  # The function was reported by NPI, but wider/asymmetric operands are
  # not a scalar library gate. Keep native pin names, ranges and directions.
  return obj("NPI_OP","RTL "+kind,"logic",mark=kind)
 if category in ("npiNlNotCell","npiNlInvCell"):
  if len(ins)==len(outs)==1 and ws(ins+outs)==[1,1]:
   return obj("NOT","NOT","logic")
  return obj("NPI_OP","RTL NOT","logic",mark="NOT")
 if category in cmp:
  relation=cmp[category].split("_")[1]
  if len(ins)==2 and ws(outs)==[1]:
   return obj(cmp[category],"Comparator","cmp",signed="unknown",relation=relation)
  return obj("NPI_OP","RTL comparator","cmp",mark=relation,signed="unknown",relation=relation)
 if category=="npiNlMuxCell":
  ctl=[k for k in ins if by[k]["kind"]=="npiNlControlPort"]
  data=[k for k in ins if by[k]["kind"]=="npiNlDataPort"]
  if len(ctl)==1 and ws(ctl)==[1] and len(data)==2 and len(ins)==3 and len(outs)==1 and len(set(ws(data+outs)))==1:
   return obj("MUX","Mux 2:1","logic",data+ctl,roles={ctl[0]:"SELECT"})
  return obj("NPI_OP","Mux","logic",mark="MUX")
 if category=="npiNlFlipFlopCell":
  def pins_of(kind):return [k for k,p in by.items() if p["kind"]==kind]
  clk=pins_of("npiNlClockPort");rst=pins_of("npiNlAsyncResetPort");data=pins_of("npiNlDataPort");output=pins_of("npiNlRegisteredPort")
  if len(clk)==len(data)==len(output)==1 and len(rst)<=1 and set(clk+data+rst)==set(ins) and output==outs and ws(clk)==[1] and len(set(ws(data+output)))==1 and by[clk[0]]["state"] in ("npiNlRisingActive","npiNlFallingActive") and (not rst or (ws(rst)==[1] and by[rst[0]]["state"] in ("npiNlLowActive","npiNlHighActive"))):
   extras=dict(roles={data[0]:"D",clk[0]:"CLK",output[0]:"Q"},clock=clk[0],clock_falling=by[clk[0]]["state"]=="npiNlFallingActive",mark=f"FF {ws(data)[0]}b")
   if rst:
    extras.update(reset=rst[0],reset_low=by[rst[0]]["state"]=="npiNlLowActive")
    extras["roles"][rst[0]]="ARST"
   return obj("NPI_FF","RTL flip-flop","seq",data+clk+rst,**extras)
  return obj("NPI_OP","RTL flip-flop","seq",mark="FF")
 if category in native_display:
  mark,label,group=native_display[category]
  return obj("NPI_OP",label,group,mark=mark)
 return None


def sane(shape):
    return isinstance(shape, list) and len(shape) == 3 and all(type(x) is int for x in shape) and (
        1 <= shape[0] <= MAX_WIDTH and abs(shape[1] - shape[2]) + 1 == shape[0])


def pack(direction, bits, shape):
    out = {"direction": direction, "bits": bits}
    w, left, right = shape
    if min(left, right):
        out["offset"] = min(left, right)
    if left < right:
        out["upto"] = 1
    return out


def layout(p):
    """Small deterministic layer layout, intentionally needs no dot/Yosys."""
    top = p["top"]
    mod = p["design"]["modules"][top]
    sizes = {k: engine.layout_cell_size(p, top, k, c) for k,c in mod["cells"].items()}
    edges,_ = engine.links(p, mod)
    pending = dict.fromkeys(sizes, 0)
    nxt = defaultdict(set)
    rank = dict.fromkeys(sizes, 0)
    semantics = p["verdi_connectivity_pilot"]["native_symbols"]
    for a,b,_ in edges:
        ka,la,_ = a
        kb,lb,_ = b
        if ka != "c" or kb != "c" or la == lb or lb in nxt[la]:
            continue
        # Do not let verified registers pull an entire feedback loop into
        # one layer. Drawing still shows the actual feedback.
        if semantics.get(mod["cells"][lb]["type"],{}).get("group") == "seq":
            continue
        nxt[la].add(lb)
        pending[lb] += 1
    ready = deque(k for k in sizes if pending[k] == 0)
    seen = set()
    while ready:
        a = ready.popleft()
        seen.add(a)
        for b in sorted(nxt[a]):
            rank[b] = max(rank[b], min(9, rank[a] + 1))
            pending[b] -= 1
            if not pending[b]:
                ready.append(b)
    for a in pending.keys() - seen:
        rank[a] = min(9, 1 + rank[a])
    rows = defaultdict(list)
    for n in sizes:
        rows[rank[n]].append(n)
    coords = {}
    x = 240
    for _,col in sorted(rows.items()):
        # Use a wide spacing margin for pin labels; do not fake route alignment.
        y = 50
        for n in col:
            coords[n] = [x,y]
            y += sizes[n][1] + 47
        x += max(sizes[n][0] for n in col) + 155
    p["positions"] = {top:coords}
    points = defaultdict(list)
    for a,b,_ in edges:
        for v,u in ((a,b),(b,a)):
            if v[0] == "p" and u[0] == "c":
                x0,y0 = coords[u[1]]
                offset = engine.layout_pin_y(p,mod["cells"][u[1]],u[2],sizes[u[1]][1])
                points[v[1]].append((x0,y0 + offset))
    right = max((xy[0] + sizes[k][0] + 112 for k,xy in coords.items()), default=440)
    placed = {}
    for direction in (False,True):
        ps = [k for k,v in mod["ports"].items() if (v["direction"] == "output") == direction]
        def preferred(k):
            pairs = points[k]
            if not pairs:
                return 10**7
            # Align the exact solo neighbor or the nearest end of a fanout.
            return min(pairs,key=lambda pair: -pair[0] if direction else pair[0])[1]
        last = 18
        for k in sorted(ps, key=lambda q:(preferred(q),q)):
            at = preferred(k)
            y = last + 28 if at >= 10**7 else max(last + 28, at)
            placed[k] = [right if direction else 145, y]
            last = y
    p["port_positions"] = {top:placed}


def hierarchy_only(raw, requested, reason=None):
    """Keep navigation independent of electrical drawing budgets."""
    root = raw["root"]
    if raw["format"] != 1 or root["scope"] != requested or root["instance_kind"] != HIER:
        raise ValueError("Invalid native scope result")
    summary = raw["scope_summary"]
    paths = set()
    entries = []
    for row in raw["hierarchy"]:
        scope = row["scope"]
        if row["instance_kind"] != HIER or not scope.startswith(requested+".") or scope in paths:
            raise ValueError("Invalid or duplicate native hierarchy")
        paths.add(scope)
        entries.append({k:row[k] for k in ("scope","name","definition")})
    top_seen = set()
    top = unique(root["definition"] or root["name"],top_seen,"module")
    mv = {"attributes":{},"ports":{},"netnames":{},"cells":{}}
    modules = {top:mv}
    positions = {}
    cellnames = set()
    own = {}
    # A bounded set of unconnected navigation cards; the tree is authoritative
    # for all reported children, including any that are not shown on canvas.
    for i,entry in enumerate(entries[:80]):
        typename = unique(entry["definition"] or entry["name"],top_seen,"instance")
        cname = unique(entry["name"],cellnames,"u")
        modules[typename] = {"attributes":{"blackbox":"1"},"ports":{},"netnames":{},"cells":{}}
        mv["cells"][cname] = {"hide_name":0,"type":typename,"attributes":{},"parameters":{},
                             "port_directions":{},"connections":{}}
        own[cname] = entry
        positions[cname] = [90 + i%4*240,60+i//4*135]
    project = {"design":{"modules":modules},"top":top,"positions":{top:positions},"revision":0,
               "verdi_connectivity_pilot":{"read_only_intent":True,"backend":"verdi-npi",
                                          "paths":{requested:top},"omissions":0}}
    view = engine.view(project,top)
    for c in view["cells"]:
        entry = own[c["name"]]
        c.update(child=True,live_scope=entry["scope"],display_name=entry["name"],
                 verdi_definition=entry["definition"],verdi_kind=HIER)
    report = {"mode":"live_npi","read_only":True,"hierarchy_only":True,
              "fallback_reason":reason or raw["hierarchy_only"],"scope_summary":summary,
              "cells":summary["objects"],"hierarchical_children":summary["hierarchical_children"],
              "drawn_cells":len(view["cells"]),"recognized_rtl_symbols":0,
              "unknown_rtl_symbols":0,"edges":0,"terminals":0,"omissions":[]}
    return {"scope":requested,"definition":root["definition"],"entries":entries,
            "report":report,"view":view}

def convert(raw, requested):
    if raw.get("hierarchy_only"):
        return hierarchy_only(raw,requested)
    root = raw["root"]
    children = raw["children"]
    if raw["format"] != 1 or root["scope"] != requested or root["instance_kind"] != HIER:
        raise ValueError("Invalid native scope result")
    top_seen = set()
    top = unique(root["definition"] or root["name"],top_seen,"module")
    modules = {top:{"attributes":{},"ports":{},"netnames":{},"cells":{}}}
    mv = modules[top]
    designs = {"modules":modules}
    skipped = Counter()
    native = {}
    entries = []
    native_by_cell = {}
    by_net = defaultdict(list)
    hits = []
    native_nets = {}
    for i, obj in enumerate([root,*children]):
        boundary = i == 0
        name = obj["name"]
        scope = obj["scope"]
        true_hier = obj["instance_kind"] == HIER
        if not boundary and (not scope.startswith(requested+".") or scope == requested):
            raise ValueError("Invalid native instance owner")
        alias = top if boundary else unique(obj["definition"] or name,top_seen,"instance")
        if not boundary:
            cname = unique(name,cellnames,"u")
            # Everything is electrically a boundary in this one-scope schema;
            # exact NPI hierarchy expansion is indicated on the immutable view.
            blank = {"attributes":{"blackbox":"1"},"ports":{},"netnames":{},"cells":{}}
            modules[alias] = blank
            cell = {"hide_name":0,"type":alias,"attributes":{},"parameters":{},
                    "port_directions":{},"connections":{}}
            mv["cells"][cname] = cell
            native_by_cell[cname] = obj
            if true_hier:
                entries.append({"scope":scope,"name":name,"definition":obj["definition"]})
        else:
            cellnames = set()
            blank = mv
        seen = set()
        raw_names = Counter(q["name"] for q in obj["pins"])
        pin_map = {}
        signature = []
        for q in obj["pins"]:
            raw_name, direction, shape = q["name"], DIR.get(q["direction"]), q["shape"]
            if not direction or not sane(shape):
                skipped["unsupported_port_metadata"] += 1
                continue
            key = unique(raw_name,seen,"pin")
            pin_map.setdefault(raw_name,key)
            signature.append({**q,"width":shape[0]})
            if not boundary:
                cell["port_directions"][key] = direction
                # Leaf pin declaration, used for width/range even if not wired.
                blank["ports"][key] = pack(direction, [0] * shape[0], shape)
            record = dict(boundary=boundary,key=key,owner=None if boundary else cname,direction=direction,shape=shape,
                          cell=cell if not boundary else None)
            hits.append(record)
            net = q["net"]
            if raw_names[raw_name] > 1:
                skipped["ambiguous_duplicate_pin"] += 1
            elif not net:
                skipped["no_npi_net"] += 1
            elif net["type"] != "npiNlDeclNet":
                skipped["slice_concat_constant_or_other"] += 1
            elif not net["local"]:
                skipped["outside_exact_scope"] += 1
            elif not sane(net["shape"]) or net["shape"][0] != shape[0]:
                skipped["unmatched_range_or_width"] += 1
            else:
                by_net[net["name"]].append((record,net["shape"]))

        if not boundary and len(signature) == len(obj["pins"]):
            mapped = classify(blank,{**obj,"inst":obj["instance_kind"],"pins":signature},pin_map)
            if mapped:
                native[alias] = mapped

    cursor = 2
    def bits(w):
        nonlocal cursor
        b = list(range(cursor,cursor+w))
        cursor += w
        return b
    netnames = {r["key"] for r in hits if r["boundary"]}
    planned_edges = 0
    if len(by_net) > 5000:
        raise ValueError("Too many nets to render")
    for name,members in by_net.items():
        n = len(members)
        old = members[0][1]
        def role(d, output):
            return d["direction"] == ("input" if output == d["boundary"] else "output")
        outputs = sum(role(r,True) for r,_ in members)
        loads = sum(role(r,False) for r,_ in members)
        if any(shape != old for _,shape in members):
            skipped["inconsistent_net_bounds"] += n
            continue
        if any(r["direction"]=="inout" for r,_ in members):
            # The generic schematic represents directed driver→load edges.
            skipped["unresolved_bidirectional"] += n
            continue
        if outputs * loads > MAX_EDGES_PER_NET or planned_edges + outputs*loads > MAX_CONNECTIONS:
            skipped["drawing_fanout_bound"] += n
            continue
        if not outputs and loads:
            skipped["no_supported_driver"] += loads
        planned_edges += outputs * loads
        b = bits(old[0])
        canonical = unique(name[len(requested)+1:],netnames,"net")
        attr = pack("input", b, old)
        attr.pop("direction")
        mv["netnames"][canonical] = {"hide_name":0,"attributes":{},**attr}
        for r,_ in members:
            r["bits"] = b
            # Keep exact NPI names for the UI; net aliases used by engine.view
            # are sanitized and sometimes collide with ports. No hint for
            # omitted/sliced/ambiguous endpoints.
            if name.startswith(requested+"."):
                native_nets[(r["owner"],r["key"])]=name[len(requested)+1:]

    for r in hits:
        b = r.get("bits")
        if r["boundary"]:
            b = b or bits(r["shape"][0])
            k = r["key"]
            mv["ports"][k] = pack(r["direction"],b,r["shape"])
            mv["netnames"][k] = {x:v for x,v in mv["ports"][k].items() if x != "direction"}
        elif b is not None:
            r["cell"]["connections"][r["key"]] = b
    project = {"top":top,"design":designs,"revision":0,"positions":{},
               "verdi_connectivity_pilot":{"read_only_intent":True,"backend":"verdi-npi",
                                          "paths":{requested:top},"native_symbols":native,
                                          "omissions":sum(skipped.values())},
               "_live_view_symbols":native}
    layout(project)
    view = engine.view(project, top)
    for pin in view["ports"]:
        pin["native_net"]=native_nets.get((None,pin["name"]),"")
    for c in view["cells"]:
        for pin in c["pins"]:
            pin["native_net"]=native_nets.get((c["name"],pin["name"]),"")
        raw_meta = native_by_cell[c["name"]]
        c["display_name"] = raw_meta["name"]
        c["verdi_kind"] = raw_meta["instance_kind"]
        c["verdi_cell_class"] = raw_meta["cell"]
        c["verdi_definition"] = raw_meta["definition"]
        if raw_meta["instance_kind"] == HIER:
            c["live_scope"] = raw_meta["scope"]
            c["child"] = True
    report = {"mode":"live_npi","read_only":True,"cells":len(children),
              "hierarchical_children":len(entries),"recognized_rtl_symbols":len(native),
              "unknown_rtl_symbols":sum(c["instance_kind"]==RTL for c in children)-len(native),
              "edges":len(view["edges"]),"terminals":len(hits),
              "omissions":[{"reason":k,"count":v} for k,v in sorted(skipped.items())]}
    return {"scope":requested,"definition":root["definition"],"entries":entries,"report":report,"view":view}
