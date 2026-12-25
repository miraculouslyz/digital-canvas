"""Create a detached wrapper module with an explicit list of unconnected instances."""
import math


def _identifier(e, text):
    name = e.name(text)
    if len(name) > 100 or name in e._HDL_RESERVED or name in {"__proto__", "prototype", "constructor"}:
        raise ValueError("请输入有效的 Verilog 标识符，长度不超过 100 且不是保留字")
    return name


def _check_subtrees(mods, roots, new):
    """Detect a cycle without recursive Python calls, even for deep imported RTL."""
    visiting = set()
    done = set()
    for root in roots:
        stack = [(root, False)]
        while stack:
            n, leave = stack.pop()
            if leave:
                visiting.remove(n)
                done.add(n)
                continue
            if n == new or n in visiting:
                raise ValueError("模块依赖包含循环例化：" + n)
            if n in done or n not in mods:
                continue
            visiting.add(n)
            stack.append((n, True))
            stack.extend((c["type"], False) for c in mods[n].get("cells", {}).values())


def perform(e, p, o):
    """Atomic even when invoked outside the HTTP versioned copy/commit path.

    API: wrapper_create {name, instances: [{type, name}], center?: [x,y]}.
    Current project top is deliberately unchanged; Set as Top is a separate edit.
    """
    if p.get("verdi_connectivity_pilot"):
        raise ValueError("只读 Verdi 快照不能创建 Wrapper")
    if o.get("set_top", False) is not False:
        raise ValueError("请在创建后使用 Set as Top 单独设置顶层")
    new = _identifier(e, o.get("name"))
    mods = p["design"]["modules"]
    if new in mods or new in e.GATES or any(
        c["type"] == new for m in mods.values() for c in m.get("cells", {}).values()
    ):
        raise ValueError("模块名称已被模块、单元或外部引用占用：" + new)
    items = o.get("instances")
    if not isinstance(items, list) or not 1 <= len(items) <= 250:
        raise ValueError("请选择 1–250 个子模块实例")
    instances = []
    seen = set()
    for row in items:
        if not isinstance(row, dict):
            raise ValueError("无效的 Wrapper 实例定义")
        inst = _identifier(e, row.get("name"))
        typ = row.get("type", row.get("module"))
        if not isinstance(typ, str) or typ not in mods:
            raise ValueError("所选子模块不存在：" + str(typ))
        if e.blackbox(mods[typ]) or e.mi.missing(mods[typ]) or typ in e.GATES:
            raise ValueError("请选择具有真实定义的子模块：" + typ)
        if inst in seen:
            raise ValueError("重复实例名：" + inst)
        seen.add(inst)
        instances.append({"op": "cell", "name": inst, "type": typ, "x": 0, "y": 0})
    _check_subtrees(mods, [row["type"] for row in instances], new)
    center = e.visual_xy(o.get("center", [500, 400]))
    # Use existing instance creation/validation. Stage only the new module and its
    # positions; source files, metadata, existing module objects and drawing data
    # are read-only throughout. No pin is attached until a separate user action.
    staged = {"top": p["top"], "design": {**p["design"], "modules": {**mods, new: e.pad()}},
              "positions": {}, "symbols": p.get("symbols", {})}
    e.apply(staged, new, instances)
    module = staged["design"]["modules"][new]
    module["attributes"]["digital_canvas_wrapper"] = "1"
    sizes = [e.layout_cell_size(staged, new, row["name"], module["cells"][row["name"]])
             for row in instances]
    cols = min(4, math.ceil(math.sqrt(len(items))))
    rows = math.ceil(len(items)/cols)
    widths = [max(w for i, (w, h) in enumerate(sizes) if i % cols == col)
              for col in range(cols)]
    heights = [max(h for i, (w, h) in enumerate(sizes) if i // cols == row)
               for row in range(rows)]
    gap_x, gap_y = 96, 72
    total_w = sum(widths) + gap_x * (cols-1)
    total_h = sum(heights) + gap_y * (rows-1)
    if total_w > 1099998 or total_h > 1099998:
        raise ValueError("子模块尺寸超出画布范围")
    start_x = min(max(-99999, center[0] - total_w/2), 999999-total_w)
    start_y = min(max(-99999, center[1] - total_h/2), 999999-total_h)
    positions = {}
    for i, (row, (width, height)) in enumerate(zip(instances, sizes)):
        r, c = divmod(i, cols)
        positions[row["name"]] = [
            start_x+sum(widths[:c])+gap_x*c+(widths[c]-width)/2,
            start_y+sum(heights[:r])+gap_y*r+(heights[r]-height)/2,
        ]
    # All validation and placement succeeded. Only two new entries are committed.
    mods[new] = module
    p.setdefault("positions", {})[new] = positions
    return p
