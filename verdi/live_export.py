"""Read only the exact requested hierarchical instance and its immediate children.

Use the documented Verdi NPI binding. No source, FSDB, inferred gate function,
or arbitrary net is necessary to browse a scope.
"""
import argparse
from itertools import islice
from collections import Counter
import json
from pathlib import Path
import re
import resource
from pynpi import npisys as sysnpi, netlist as nl

MAX_CHILDREN = 600
MAX_SCOPE_SCAN = 12000
MAX_HIERARCHY = 1200
MAX_PINS = 5000
MAX_TEXT = 1024
MAX_BYTES = 3 * 1024 * 1024
MAX_WIDTH = 4096
SUFFIX = re.compile(r"\[-?\d+:-?\d+\]$")
HIER = "npiNlHierInst"


class ScopeError(ValueError):
    pass


def string(v):
    if v is None:
        return ""
    v = str(v)
    if len(v) > MAX_TEXT or any(ord(c) < 32 for c in v):
        raise ScopeError("metadata_limit")
    return v


def shape(h):
    w = h.size()
    if w == 1 and "[" not in h.name():
        return [1, 0, 0]
    return [w, h.left(), h.right()]


def pin(h, scope, boundary=False):
    w, l, r = shape(h)
    raw = string(h.name())
    name = SUFFIX.sub("", raw) if w > 1 else raw
    net = h.connected_net()
    # For a scope boundary read the NPI net INSIDE that module only. On
    # some versions connected_net ports can instead point outside.
    if boundary and (not net or not in_scope(net, scope)):
        net = nl.get_net(h.full_name())
    attrs = None if not net else {
        "name": string(net.full_name()), "shape": shape(net),
        "type": string(net.type()), "local": bool(in_scope(net, scope)),
    }
    return {"name": name, "direction": string(h.direction()),
            "shape": [w, l, r], "kind": string(h.port_type()),
            "state": string(h.port_state()), "net": attrs}


def in_scope(net, scope):
    return net.full_name() == scope + "." + net.name()


def collect(args):
    if not sysnpi.init([__file__]):
        raise ScopeError("runtime_init")
    try:
        if not sysnpi.load_design([__file__, "-simflow", "-dbdir", str(args.dbdir)]):
            raise ScopeError("cannot_open_db")
        root = nl.get_inst(args.scope)
        if not root or root.full_name() != args.scope:
            raise ScopeError("scope_missing")
        if string(root.inst_type()) != HIER:
            raise ScopeError("not_hierarchy")
        if getattr(args,"net",None) is not None:
            # Import only for single-net mode; the ordinary layer reader stays unchanged.
            from focus import FocusError, collect as collect_focus
            try:
                return collect_focus(nl,args.scope,args.net)
            except FocusError as exc:
                raise ScopeError(str(exc)) from exc
        handles = root.inst_list()
        actual_count = len(handles)
        items = list(islice(handles, MAX_SCOPE_SCAN))
        ports = root.port_list()
        types = Counter()
        by_handle = []
        hierarchy = []
        source_count = 0
        rtl_count = 0

        def meta(h, instance_kind):
            return {"scope": string(h.full_name()), "name": string(h.name()),
                    "definition": string(h.def_name()), "instance_kind": instance_kind}

        for h in items:
            ik = string(h.inst_type())
            if ik == HIER:
                source_count += 1
                hierarchy.append(meta(h,ik))
            else:
                typ = string(h.cell_type()) or "unknown"
                types[typ] += 1
                if ik == "npiNlRTLInst":
                    rtl_count += 1
            if actual_count <= MAX_CHILDREN:
                by_handle.append((h,ik))

        hierarchy.sort(key=lambda q:q["scope"])
        type_items = sorted(types.items(),key=lambda q:(-q[1],q[0]))
        summary = dict(objects=actual_count, objects_exact=True,
            rtl_objects=rtl_count,port_count=len(ports),
            cell_types=[{"kind":k,"count":n} for k,n in type_items[:16]],
            cell_types_more=sum(n for _,n in type_items[16:]),
            hierarchical_children=source_count,hierarchy_exact=actual_count==len(items),
            shown_hierarchy=min(MAX_HIERARCHY,len(hierarchy)),scanned_objects=len(items))
        neutral = {"format":1,"root":meta(root,HIER),
                   "hierarchy":hierarchy[:MAX_HIERARCHY],"scope_summary":summary}
        if actual_count > MAX_CHILDREN:
            return {**neutral,"hierarchy_only":"child_limit"}

        pin_count = 0
        bits = 0
        def pins(seq, boundary=False):
            nonlocal pin_count, bits
            out = []
            for p in seq:
                pin_count += 1
                if pin_count > MAX_PINS:
                    raise ScopeError("pin_limit")
                q = pin(p, args.scope, boundary)
                bits += max(0, min(q["shape"][0], MAX_WIDTH + 1))
                if bits > 180000:
                    raise ScopeError("bit_limit")
                out.append(q)
            return out

        try:
            children = []
            for h,kind in sorted(by_handle,key=lambda q:q[0].full_name()):
                child = meta(h,kind)
                child.update(cell=string(h.cell_type()), pins=pins(h.instport_list()))
                children.append(child)
            return {**neutral,"root":{**neutral["root"],"pins":pins(ports,True)},"children":children}
        except ScopeError as exc:
            if str(exc) in {"bit_limit","pin_limit","metadata_limit"}:
                return {**neutral,"hierarchy_only":str(exc)}
            raise
    finally:
        sysnpi.end()


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--dbdir", type=Path, required=True)
    ap.add_argument("--scope", required=True)
    ap.add_argument("--net", help="Exact full local declaration path; read endpoints only")
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args()
    try:
        # Bound the vendor child, not the browser/service; both fitting and
        # subsequent child reads still have independent time and size caps.
        cap = 5 * 1024 ** 3
        _, hard = resource.getrlimit(resource.RLIMIT_AS)
        resource.setrlimit(resource.RLIMIT_AS, (cap if hard == resource.RLIM_INFINITY else min(cap, hard), hard))
        payload = collect(args)
        raw = json.dumps(payload, ensure_ascii=True, separators=(",", ":")).encode()
        if len(raw) > MAX_BYTES:
            if args.net is None and not payload.get("hierarchy_only"):
                payload.pop("children",None)
                payload["root"].pop("pins",None)
                payload["hierarchy_only"] = "byte_limit"
                raw = json.dumps(payload,ensure_ascii=True,separators=(",",":")).encode()
            if len(raw) > MAX_BYTES:
                raise ScopeError("byte_limit")
    except ScopeError as exc:
        raw = json.dumps({"error": str(exc)}).encode()
    except (TypeError, AttributeError, RuntimeError, MemoryError):
        # Do not expose vendor logs, host paths or environment to a browser.
        raw = b'{"error":"runtime_api"}'
    with args.out.open("xb") as f:
        f.write(raw)
