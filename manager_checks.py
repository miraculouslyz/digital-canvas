"""Read-only, current-module structural checks. Bit IDs, not net labels, identify conductors.

These checks describe the *current elaborated graph*, not source-language lint.
Transparent conversions already applied by a frontend cannot be reconstructed.
Unknown-direction pins and bidirectional/tri-state sources never prove a conflict.
"""
from collections import defaultdict
import engine as e

REPORT_LIMIT = 1000
BIT_PREVIEW = 64

def check_scope(p, module_name):
    m = e.module(p, module_name)
    module_defs = p['design']['modules']
    counts = dict(error=0, warning=0, info=0)
    findings = []
    # Each value is a list of drivers (or possible drivers) at this conductor.
    # Distinct bit positions on a single output are independent drivers.
    drivers = defaultdict(list)
    possible = set()
    sinks = []
    display = {}
    for bucket in (m.get('ports', {}), m.get('netnames', {})):
        for name, rec in bucket.items():
            if not rec.get('hide_name'):
                for b in rec.get('bits', []):
                    if type(b) is int:
                        display.setdefault(b, name)

    def add(code, severity, msg, loc, bits=(), **extra):
        counts[severity] += 1
        if len(findings) >= REPORT_LIMIT:
            return
        unique = list(dict.fromkeys(x for x in bits if type(x) is int))
        net = next((display[x] for x in unique if x in display), None)
        cell, pin, port = loc
        findings.append(dict(code=code, severity=severity, message=msg, module=module_name,
            cell=cell, pin=pin, port=port, net=net, bits=unique[:BIT_PREVIEW],
            bit_count=len(unique), **extra))

    def numbers(seq):
        return (b for b in seq if type(b) is int)

    def drive(seq, loc, strong):
        for i,b in enumerate(seq):
            if type(b) is int:
                drivers[b].append((loc, i, strong))

    for port,rec in m.get('ports', {}).items():
        bits = rec.get('bits', [])
        direction = rec.get('direction')
        loc = (None, None, port)
        if direction == 'input':
            drive(bits, loc, True)
        elif direction == 'output':
            sinks.append((loc, bits))
        else:
            possible.update(numbers(bits))

    for cell,c in m.get('cells', {}).items():
        typ = c['type']
        directions = e.dirs(p,c)
        connections = c.get('connections', {})
        for pin in dict.fromkeys((*directions, *connections)):
            loc = (cell, pin, None)
            direction = directions.get(pin)
            bits = connections.get(pin, [])
            if not bits:
                if direction == 'input':
                    add('UNCONNECTED_INPUT','warning','实例输入没有连接。',loc)
                continue
            # e.width for inferred operators may return the actual mapping width,
            # which is not independent evidence. Use only declared widths.
            declared = None
            if typ in module_defs or typ in e.GATES:
                declared = e.width(p,m,c,pin)
            elif typ.startswith('$'):
                param = c.get('parameters',{}).get(pin+'_WIDTH')
                if isinstance(param,str) and 0 < len(param) <= 63 and not set(param)-{'0','1'}:
                    declared = int(param,2)
                elif type(param) is int:
                    declared = param
            if declared and len(bits) != declared:
                add('WIDTH_MISMATCH','warning',f'引脚宽 {declared} 位，实际连接表达式宽 {len(bits)} 位。',loc,bits,
                    expected_width=declared, actual_width=len(bits))
            if direction == 'input':
                sinks.append((loc,bits))
            elif direction == 'output':
                # A child/unknown library output might be a high-impedance output.
                # Report possible conflicts separately from known active logic.
                tri = typ.lower() in {'$tribuf','$_tbuf_','bufif0','bufif1','notif0','notif1'}
                z_inputs = any(any(b == 'z' for b in v) for k,v in connections.items() if directions.get(k) == 'input') if typ in ('$mux','$pmux','$_MUX_','DCV_MUX','DCV_BUF') else False
                strong = (typ in e.GATES and typ not in module_defs or
                          typ in _ACTIVE_OPS) and not tri and not z_inputs
                drive(bits,loc,strong)
            else:
                # Direction or enable unknown: don't manufacture a driver error.
                possible.update(numbers(bits))

    for loc,bits in sinks:
        missing = [b for b in numbers(bits) if b not in drivers and b not in possible]
        if missing:
            add('NO_DRIVER','error','连接中的部分位没有本层驱动。' if len(missing)<len(bits) else '已连接，但本层找不到驱动。',
                loc,missing)

    # Group bus-wide conflicts by electrical endpoints rather than making one
    # finding per bit. Keep allocation proportional to the graph representation.
    collisions = defaultdict(list)
    for b,srcs in drivers.items():
        if len(srcs)<2:
            continue
        fixed = sum(1 for loc,i,strong in srcs if strong)
        # Counts distinguish a pin wired to itself twice from an alias.
        owners = tuple(sorted((loc for loc,i,strong in srcs), key=lambda loc: (loc[0] or '',loc[1] or '',loc[2] or '')))
        collisions[(owners, fixed >= 2)].append(b)
    for (owners, certain),bs in collisions.items():
        label = lambda loc: (loc[0]+'.'+loc[1]) if loc[0] is not None else loc[2]
        names = '、'.join(label(loc) for loc in owners[:3])
        if len(owners)>3: names += ' 等'
        add('MULTIPLE_DRIVERS' if certain else 'POSSIBLE_CONTENTION','error' if certain else 'info',
            f'重叠位由多个驱动端连接：{names}。' if certain else f'重叠输出：{names}；可能包含三态，仅提示核查。',
            owners[0],bs)
    return dict(module=module_name, revision=p.get('revision',0), findings=findings, counts=counts,
                truncated=max(0,sum(counts.values())-len(findings)))

_ACTIVE_OPS = {
    '$not','$and','$or','$xor','$xnor','$logic_not','$logic_and','$logic_or',
    '$reduce_and','$reduce_or','$reduce_xor','$reduce_xnor','$reduce_bool',
    '$eq','$ne','$eqx','$nex','$lt','$le','$gt','$ge','$add','$sub','$mul',
    '$neg','$pos','$dff','$adff','$dffe','$adffe','$sdff','$sdffe','$sdffce',
    '$_NOT_','$_AND_','$_NAND_','$_OR_','$_NOR_','$_XOR_','$_XNOR_',
}
