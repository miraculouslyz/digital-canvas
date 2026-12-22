"""Read-only boundary and pin table from the current electrical graph."""
import engine as e
from collections import defaultdict

def connections(p,n):
    m=e.module(p,n)
    rows=[]; exact={}; bitlabels={}; sources=defaultdict(list); sinks=defaultdict(list)
    for name,v in list(m.get('netnames',{}).items())+list(m['ports'].items()):
        bs=v.get('bits',[])
        if v.get('hide_name') or not bs or not all(type(b) is int for b in bs): continue
        exact[tuple(bs)]=name
        for i,b in enumerate(bs):
            j=v.get('offset',0)+(len(bs)-i-1 if v.get('upto') else i)
            bitlabels.setdefault(b,name if len(bs)==1 else f'{name}[{j}]')
    def add(kind,cell,pin,d,bs,w,r,ctype='',display=''):
        bs=list(bs); label=exact.get(tuple(bs))
        if label is None:
            terms=[bitlabels.get(b,'#'+str(b)) if type(b) is int else "1'b"+str(b) for b in reversed(bs)]
            label=terms[0] if len(terms)==1 else '{'+', '.join(terms)+'}' if terms else ''
        ident=f'{cell}.{pin}' if cell else pin
        for b in set(bs):
            if type(b) is not int: continue
            if d=='inout' or d==('input' if kind=='port' else 'output'): sources[b].append(ident)
            if d=='inout' or d==('output' if kind=='port' else 'input'): sinks[b].append(ident)
        rows.append(dict(kind=kind,cell=cell,pin=pin,direction=d,width=w,range=r,net=label,bits=bs,type=ctype,display=display,constant=bool(bs) and all(type(b) is str for b in bs)))
    for k,v in m['ports'].items():
        add('port','',k,v['direction'],v['bits'],len(v['bits']),e.port_range(v,True))
    defs=p['design']['modules']
    for k,c in m.get('cells',{}).items():
        ds=e.dirs(p,c); con=c.get('connections',{})
        definition=defs.get(c['type'],{}).get('ports',{})
        for a in dict.fromkeys([*ds,*con]):
            bs=con.get(a,[]); decl=definition.get(a)
            add('pin',k,a,ds.get(a,'unknown'),bs,len(decl['bits']) if decl is not None else e.width(p,m,c,a),e.port_range(decl,True) if decl else None,c['type'],p.get('cell_display_names',{}).get(n,{}).get(k,k))
    cache={}
    for row in rows:
        bits=tuple(row.pop('bits'))
        if bits not in cache:
            def ends(index):
                vals=dict.fromkeys(x for b in dict.fromkeys(bits) for x in index.get(b,()))
                return list(vals)[:16],len(vals)
            src,sc=ends(sources); dst,dc=ends(sinks)
            cache[bits]=dict(drivers=src,loads=dst,driver_count=sc,load_count=dc)
        row.update(cache[bits])
    return dict(module=n,revision=p['revision'],rows=rows)
