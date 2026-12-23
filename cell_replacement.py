"""Transactional mapping for the editor's single-cell library replacement."""
import json


def source(e, p, scope, instance):
    if p.get("verdi_connectivity_pilot"):
        raise ValueError("Cell replacement is only available in the editable project")
    m = e.module(p, scope)
    c = m["cells"].get(instance)
    if c is None:
        raise ValueError("Instance not found")
    if c.get("parameters"):
        raise ValueError("Parameterized instances are not supported by single-cell replacement")
    sig, _ = destination(e, p, c["type"])
    if any(n not in sig or (bits and len(bits) != sig[n][1]) for n, bits in c["connections"].items()):
        raise ValueError("Source has unknown or partial-width pin connections")
    return m, c, sig


def destination(e, p, typ):
    mod = p["design"]["modules"].get(typ)
    if mod is None and typ in e.GATES:
        return {n: (d, e.GENERIC_WIDTHS.get(typ, {}).get(n, 1))
                for n, d in e.gate_ports(typ).items()}, "内置通用库"
    group = p.get("cell_groups", {}).get(typ)
    custom = mod and mod.get("attributes", {}).get("dcv_standard_cell")
    if not mod or not (group or custom) or not e.is_standard_cell(p, mod):
        raise ValueError("Choose a built-in, custom or imported library cell")
    if mod.get("parameter_default_values"):
        raise ValueError("Parameterized standard cells are not supported")
    sig = {}
    for pin, v in mod["ports"].items():
        if v["direction"] not in ("input", "output") or v.get("offset") or v.get("upto") or not v["bits"]:
            raise ValueError("Only input/output pins with canonical [N:0] bit ordering are supported")
        sig[pin] = (v["direction"], len(v["bits"]))
    if not sig:
        raise ValueError("Target cell has no declared pins")
    return sig, group or "自建标准单元"


def compatible(before, after):
    from collections import Counter
    missing, extra = Counter(before.values()), Counter(after.values())
    return not (missing - extra) and all(direction == "output" for direction, _ in extra - missing)


def options(e, p, scope, instance):
    _, c, before = source(e, p, scope, instance)
    def rows(sig):
        return [{"name": pin, "direction": d, "width": w} for pin, (d, w) in sig.items()]
    cells = []
    for t in set(e.GATES) | set(p["design"]["modules"]):
        if t == c["type"]:
            continue
        try:
            sig, grp = destination(e, p, t)
        except ValueError:
            continue
        if compatible(before, sig):
            cells.append({"type": t, "group": grp, "pins": rows(sig), "pin_count": len(sig)})
    cells.sort(key=lambda c: (c["pin_count"], c["type"].casefold(), c["type"]))
    return {"instance": instance, "type": c["type"], "pins": rows(before),
            "targets": cells, "revision": p["revision"]}


def replace(e, p, scope, op):
    instance, target, mapping = op["cell"], op["target"], op["mapping"]
    if not isinstance(instance, str) or not isinstance(target, str) or not isinstance(mapping, dict):
        raise ValueError("Invalid cell replacement")
    if op.get("confirmed") is not True:
        raise ValueError("Confirm the pin mapping and functional equivalence first")
    m, c, before = source(e, p, scope, instance)
    after, _ = destination(e, p, target)
    if target == c["type"]:
        raise ValueError("Choose a different cell type")
    if not compatible(before, after):
        raise ValueError("Target does not have compatible input and output pins")
    if (set(mapping) != set(before) or any(not isinstance(v, str) for v in mapping.values()) or
            len(set(mapping.values())) != len(before) or not set(mapping.values()) <= set(after)):
        raise ValueError("Each source pin needs a distinct target pin")
    if any(d != "output" for n, (d, _) in after.items() if n not in mapping.values()):
        raise ValueError("A target input cannot be left unconnected by the mapping")
    if any(before[old] != after[new] for old, new in mapping.items()):
        raise ValueError("Mapped pins must have the same direction and width")

    def endpoint(row):
        if row[:2] != ["c", instance]:
            return row
        if row[2] not in mapping:
            raise ValueError("A drawing reference uses an unknown pin; replacement cancelled")
        return ["c", instance, mapping[row[2]]]

    def edge(row):
        return [endpoint(ep) for ep in row]

    updates = {}
    for field in ("wire_routes", "wire_tracks", "wire_junctions", "wire_layout"):
        old = p.get(field, {}).get(scope)
        if old is None:
            continue
        new = {}
        for k, row in old.items():
            key = e.route_key(edge(json.loads(k)))
            if key in new:
                raise ValueError("Replacement would create duplicate drawing routes")
            new[key] = {**row, "trunk": edge(row["trunk"])} if isinstance(row, dict) and "trunk" in row else row
        updates[field] = new
    for field in ("open_wires", "net_markers"):
        old = p.get(field, {}).get(scope)
        if old is None:
            continue
        if field == "open_wires":
            updates[field] = {k: {**row, "endpoint": edge(row["endpoint"]) if len(row["endpoint"]) == 2 else endpoint(row["endpoint"])}
                              for k, row in old.items()}
        else:
            updates[field] = {k: {**row, "ends": edge(row["ends"])} for k, row in old.items()}
    w, h = e.layout_cell_size(p, scope, instance, c)
    p.setdefault("cell_geometry", {}).setdefault(scope, {}).setdefault(instance, {"width": w, "height": h, "locked": False})
    m["cells"][instance] = {**c, "type": target, "connections": {mapping[k]: bits for k, bits in c["connections"].items()},
                             "port_directions": {n: d for n, (d, _) in after.items()}}
    for field, value in updates.items():
        p[field][scope] = value
    return p
