"""Single-net NPI endpoint validation. No HDL parsing or connectivity inference."""
from collections import Counter
from itertools import islice
import re


MAX_PER_ROLE = 192
MAX_NET_LEN = 1024
MAX_WIDTH = 4096
HIER = "npiNlHierInst"
DECL = "npiNlDeclNet"
_ATOM = re.compile(r"[A-Za-z_$][A-Za-z0-9_$]*(?:\[-?\d+\])?")
_NET = re.compile(r"[A-Za-z_$][A-Za-z0-9_$]*(?:\[-?\d{1,9}:-?\d{1,9}\])?")
_RANGE = re.compile(r"\[-?\d{1,9}:-?\d{1,9}\]$")
_KIND = {
    "outside_scope", "unsupported_endpoint", "wrong_direction", "range_mismatch",
    "unverified_net", "duplicate", "endpoint_limit", "conflicting_roles",
}


class FocusError(ValueError):
    pass


def local_path(scope, net):
    if not isinstance(scope,str) or not isinstance(net,str) or not 1 <= len(net) <= MAX_NET_LEN:
        return False
    if not scope or any(ord(c) < 32 for c in scope):
        return False
    return net.startswith(scope+".") and bool(_NET.fullmatch(net[len(scope)+1:]))


def clean(s,limit=MAX_NET_LEN):
    return isinstance(s,str) and 0 < len(s) <= limit and not any(ord(c)<32 for c in s)


def sensible_range(width,left,right):
    return all(type(x) is int for x in (width,left,right)) and 1 <= width <= MAX_WIDTH and (
        abs(left) <= 2**31 and abs(right) <= 2**31 and abs(left-right)+1 == width)


def shape(h):
    w=h.size()
    l,r=(0,0) if w == 1 and "[" not in h.name() else (h.left(),h.right())
    if not sensible_range(w,l,r):
        raise FocusError("focus_range")
    return w,l,r


def declared_here(h, scope, name):
    return (h and h.type()==DECL and h.full_name()==name and
            h.full_name()==scope+"."+h.name())


def expected_direction(role, boundary):
    # Module boundary input drives on its inside; a child input is a load.
    return "npiNlInput" if (role == "driver") == boundary else "npiNlOutput"


def classify_endpoint(h, nl, scope, name, bounds, role):
    # Some NPI versions return different object types from driver_list()/
    # load_list(). Trust only self-consistent terminal metadata, never names alone.
    try:
        path=h.full_name()
        if not clean(path) or not path.startswith(scope+"."):
            return None,"outside_scope"
        owner,sep,pin=path.rpartition(".")
        boundary=owner==scope
        if not sep or (not boundary and (
                not owner.startswith(scope+".") or not _ATOM.fullmatch(owner[len(scope)+1:]))):
            return None,"outside_scope"
        if h.type()!=("npiNlPort" if boundary else "npiNlInstPort"):
            return None,"unsupported_endpoint"
        native_pin=h.name()
        if not clean(native_pin,192) or not (
                native_pin==pin or _RANGE.sub("",native_pin)==pin):
            return None,"unsupported_endpoint"
        if not boundary:
            inst=nl.get_inst(owner)
            if not inst or inst.full_name()!=owner or inst.type()!="npiNlInst":
                return None,"unsupported_endpoint"
        direction = h.direction()
        if direction != expected_direction(role,boundary):
            return None,"wrong_direction"
        try:
            if shape(h)!=bounds:
                return None,"range_mismatch"
        except FocusError:
            return None,"range_mismatch"
        conn = h.connected_net()
        if boundary and not declared_here(conn,scope,name):
            # Some wrappers return the parent wire at a boundary. Resolve the
            # boundary line by exact inside name but never via alias or substring.
            conn=nl.get_net(path)
        if not declared_here(conn,scope,name):
            return None,"unverified_net"
        if shape(conn)!=bounds:
            return None,"range_mismatch"
        w,l,r=bounds
        return dict(path=path,owner=owner,pin=pin,direction="input" if direction=="npiNlInput" else "output",
                    range=[l,r],width=w),None
    except (AttributeError,TypeError,ValueError,RuntimeError):
        return None,"unsupported_endpoint"


def collect(nl, scope, name):
    if not local_path(scope,name):
        raise FocusError("bad_focus_net")
    h=nl.get_net(name)
    if not declared_here(h,scope,name):
        raise FocusError("focus_net_missing")
    w,l,r=shape(h)
    net={"path":name,"range":[l,r],"width":w}
    observed={}
    rows={}
    missing=Counter()
    for role,get in (("driver",h.driver_list),("load",h.load_list)):
        handles=get()  # Vendor collection remains bounded by worker wall time and memory limits.
        total=len(handles)
        observed[role]=total
        missing["endpoint_limit"]+=max(0,total-MAX_PER_ROLE)
        out={}
        for term in islice(handles,MAX_PER_ROLE):
            row, why=classify_endpoint(term,nl,scope,name,(w,l,r),role)
            if not row:
                missing[why]+=1
            elif row["path"] in out:
                missing["duplicate"]+=1
            else:
                out[row["path"]]=row
        rows[role]=out
    conflicts=rows["driver"].keys() & rows["load"].keys()
    for path in conflicts:
        for side in ("driver","load"):
            del rows[side][path]
            missing["conflicting_roles"]+=1
    return {"scope":scope,"read_only":True,"net":net,
            "drivers":sorted(rows["driver"].values(),key=lambda e:e["path"]),
            "loads":sorted(rows["load"].values(),key=lambda e:e["path"]),
            "observed":observed,"omissions":[{"reason":k,"count":v}
                                             for k,v in sorted(missing.items()) if v]}


def verify_result(raw,scope,name):
    """Strict wire-format guard. Expose only checked structural data to the UI."""
    if not isinstance(raw,dict) or raw.get("scope")!=scope or raw.get("read_only") is not True:
        raise FocusError("invalid_focus_report")
    net=raw["net"]
    width=net["width"]
    left,right=net["range"]
    if net["path"]!=name or not sensible_range(width,left,right):
        raise FocusError("invalid_focus_report")
    seen=set()
    total=0
    result={"scope":scope,"read_only":True,"net":{"path":name,"width":width,"range":[left,right]},
            "observed":{},"omissions":[]}
    for role,key in (("driver","drivers"),("load","loads")):
        values=raw[key]
        observed=raw["observed"][role]
        if not isinstance(values,list) or type(observed) is not int or not 0<=len(values)<=min(MAX_PER_ROLE,observed) or observed>2**31:
            raise FocusError("invalid_focus_report")
        result["observed"][role]=observed
        result[key]=[]
        total+=observed-len(values)
        for row in values:
            path,owner,pin,direction=(row[k] for k in ("path","owner","pin","direction"))
            boundary=owner==scope
            wanted="input" if expected_direction(role,boundary)=="npiNlInput" else "output"
            if not all(clean(x) for x in (path,owner,pin)) or path!=owner+"."+pin or "." in pin or (
                  not boundary and (not owner.startswith(scope+".") or not _ATOM.fullmatch(owner[len(scope)+1:]))) or (
                  row["range"]!=[left,right] or not sensible_range(row["width"],*row["range"]) or
                  row["width"]!=width or direction!=wanted or path in seen):
                raise FocusError("invalid_focus_report")
            seen.add(path)
            result[key].append({"path":path,"owner":owner,"pin":pin,"direction":direction,
                                "range":[left,right],"width":width})
    seen_reasons=set()
    for o in raw["omissions"]:
        reason,count=o["reason"],o["count"]
        if reason not in _KIND or reason in seen_reasons or type(count) is not int or not 0<count<=total:
            raise FocusError("invalid_focus_report")
        seen_reasons.add(reason)
        result["omissions"].append({"reason":reason,"count":count})
        total-=count
    if total:
        raise FocusError("invalid_focus_report")
    return result
