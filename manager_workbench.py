"""Local-scope connection workbench. Electrical identity is an ordered bit vector, never a label."""
from collections import defaultdict
import json
import engine as e


def key(ep):
    k, c, pin = ep.get('kind'), ep.get('cell') or '', ep.get('pin')
    if k not in ('port','pin') or not isinstance(c,str) or not isinstance(pin,str) or not pin or (k=='port') != (not c):
        raise ValueError('无效的本层端点')
    return k,c,pin


def ref(k):
    return dict(zip(('kind','cell','pin'),k))


class Graph:
    def __init__(self,p,mod):
        self.m = m = e.module(p,mod)
        self.bits, self.width, self.roles = {}, {}, {}
        self.wrapper = m.get('attributes', {}).get('digital_canvas_wrapper') == '1'
        self.declared = {}
        self.touch = defaultdict(set)
        self.names = dict(m.get('netnames',{}))
        self.names.update(m['ports'])
        self.byname = defaultdict(list)
        for pin,rec in m['ports'].items():
            k = ('port','',pin)
            self.add(k,rec['direction'],rec['bits'],len(rec['bits']))
            if self.wrapper:
                self.declared[k] = _declared_range(rec,self.width[k])
        for cell,c in m['cells'].items():
            ds = e.dirs(p,c)
            for pin in dict.fromkeys([*ds,*c['connections']]):
                k = ('pin',cell,pin)
                self.add(k, ds.get(pin),c['connections'].get(pin,[]),e.width(p,m,c,pin))
                if self.wrapper:
                    typ = c['type']
                    moddef = p['design']['modules'].get(typ)
                    rec = (moddef.get('ports',{}).get(pin)
                        if moddef is not None and not e.mi.missing(moddef)
                        else {} if typ in e.GATES else None)
                    self.declared[k] = _declared_range(rec,self.width[k])

    def add(self,k,d,b,w):
        self.bits[k],self.width[k] = tuple(b),w
        self.roles[k] = ('both' if d=='inout' else 'unknown' if d not in ('input','output') else
                         'drive' if (d=='input') == (k[0]=='port') else 'load')
        self.byname[(k[2],w)].append(k)
        for bit in b:
            if type(bit) is int:
                self.touch[bit].add(k)

    def peers(self,b):
        out=set()
        for bit in b:
            if type(bit) is int:
                out.update(self.touch.get(bit,()))
        return out

    def free(self,k):
        b=self.bits[k]
        if k[0]=='pin':
            return not b
        # A boundary port retains a declared width even when unconnected.
        return bool(b) and all(type(x) is int for x in b) and self.peers(b)=={k}

    def possible(self):
        for (name,w),eps in self.byname.items():
            if not w or w>4096: continue
            src = [k for k in eps if self.roles[k]=='drive']
            if len(src)!=1 or not self.free(src[0]) or any(self.roles[k] in ('both','unknown') for k in eps):continue
            loads=[k for k in eps if self.roles[k]=='load' and self.free(k) and
                   not (k[0]=='pin' and k[1]==src[0][1])]
            if self.wrapper:
                declared = self.declared[src[0]]
                if declared is None:continue
                loads = [k for k in loads if self.declared[k] == declared]
            if not loads:continue
            net=self.names.get(name)
            if net is not None:
                b=net['bits']
                if len(b)!=w or len(set(b))!=w or any(type(x) is not int for x in b) or self.peers(b)-set([src[0],*loads]):continue
                if self.wrapper and _declared_range(net,w)!=declared:continue
            elif not _valid_new(self.m,name):
                continue
            yield name,w,src[0],sorted(loads)


def _declared_range(rec,w):
    # Yosys bit vectors are least-significant-first, while the HDL range
    # describes the visible indices. Defaults are [w-1:0]. Missing definition
    # or invalid metadata is not evidence of an exact match.
    if rec is None or type(w) is not int or w<=0:return None
    lo=rec.get('offset',0)
    upto=rec.get('upto',0)
    if type(lo) is not int or type(upto) not in (int,bool) or upto not in (0,1):return None
    hi=lo+w-1
    return (lo,hi) if upto else (hi,lo)


def _valid_new(m,s):
    return (isinstance(s,str) and len(s)<=200 and bool(e.NAME.fullmatch(s)) and s not in e._HDL_RESERVED and
            s not in {'__proto__','constructor','prototype'} and s not in m['cells'] and s not in m.get('memories',{}))


def _allocate(m,w):
    start=max(e.index_bits(m),1+max((b for v in m['ports'].values() for b in v['bits'] if type(b) is int),default=1))
    return list(range(start,start+w))


def view(p,mod):
    g=Graph(p,mod)
    nets=[]
    seen=set()
    def record(name,rec,named):
        b=tuple(rec['bits'])
        seen.update(x for x in b if type(x) is int)
        ds,ls,amb=[],[],[]
        for k in sorted(g.peers(b)):
            r=ref(k); role=g.roles[k]
            r['width']=g.width[k]
            r['partial']=g.bits[k]!=b
            if role in ('both','drive'):ds.append(r)
            if role in ('both','load'):ls.append(r)
            if role in ('both','unknown'):amb.append(r)
        nets.append(dict(name=name,width=len(b),drivers=ds,loads=ls,uncertain=amb,named=named,
                         assignable=named and all(type(bit) is int for bit in b) and len(set(b))==len(b),
                         safe_driver=all(type(bit) is int and _safe_driver(g,bit) for bit in b)))
    for n,v in sorted(g.names.items()):
        if v.get('bits') and not v.get('hide_name'): record(n,v,True)
    # Unnamed, imported internal conductors remain inspectable, not user-assignable names.
    for k,b in g.bits.items():
        unknowns=[x for x in b if type(x) is int and x not in seen]
        if unknowns:
            record('{'+','.join('#'+str(i) for i in reversed(unknowns))+'}',dict(bits=unknowns),False)
    matches=[dict(name=n,width=w,source=ref(s),targets=list(map(ref,ts))) for n,w,s,ts in g.possible()]
    labels=defaultdict(list)
    for n,v in g.names.items():
        if not v.get('hide_name'):labels[tuple(v.get('bits',()))].append(n)
    port_nets={}
    for n in g.m['ports']:
        k=('port','',n); b=g.bits[k]
        alt=next((x for x in labels[b] if x!=n),None)
        if not alt and b and all(x in ('0','1','x','z') for x in b):
            alt=f"{len(b)}'b"+''.join(reversed(b))
        port_nets[n]=alt or (n if not g.free(k) else '')
    widths={json.dumps(k,separators=(',',':'),ensure_ascii=False):v for k,v in g.width.items()}
    return dict(module=mod,revision=p['revision'],nets=nets,matches=matches,widths=widths,portNets=port_nets)


def _safe_driver(g,b):
    roles=[g.roles[peer] for peer in g.touch[b]]
    return roles.count('drive')==1 and 'both' not in roles and 'unknown' not in roles


def _put(g,k,b):
    m=g.m
    if k[0]=='pin':
        con=m['cells'][k[1]]['connections']
        if b:
            con[k[2]]=list(b)
        else:
            con.pop(k[2],None)
    else:
        # Never remove a boundary declaration or change its width or parent instances.
        b=list(b) if b else _allocate(m,g.width[k])
        name=k[2]; port=m['ports'][name]
        port['bits']=list(b)
        own=m['netnames'].get(name)
        if own is not None:
            own['bits']=list(b)


def set_net(p,mod,o):
    g=Graph(p,mod); k=key(o)
    if k not in g.bits:raise ValueError('端点已不存在')
    d=g.roles[k]; w=g.width[k]
    if d not in ('drive','load') or not w or not 1<=w<=4096:
        raise ValueError('双向、方向或位宽不明的端点请在画布明确处理')
    if o.get('only_if_floating') and not g.free(k):
        raise ValueError('端点已连接，不使用悬空修复覆盖')
    tie=o.get('tie')
    net=o.get('net','')
    if not isinstance(net,str):raise ValueError('网络名称应为文本')
    net=net.strip()
    if tie is not None or net in ('0','1'):
        v=tie if tie is not None else net
        if v not in ('0','1') or d!='load':raise ValueError('只能将接收端接逻辑常量')
        _put(g,k,[v]*w);return
    if not net:
        if not g.free(k) or (k[0]=='port' and any(n!=k[2] and tuple(a['bits'])==g.bits[k] for n,a in g.names.items())):
            _put(g,k,[])
        return
    desc=g.names.get(net)
    if desc is None:
        if o.get('require_driver') or not _valid_new(g.m,net):raise ValueError('无有效的目标网络，或新网络名冲突')
        b=_allocate(g.m,w)
        g.m['netnames'][net]=dict(bits=list(b),hide_name=0,attributes={})
    else:
        b=desc['bits']
        if len(b)!=w:raise ValueError('网络和端点位宽不同，未连接')
        if any(type(bit) is not int for bit in b) or len(set(b))!=w:raise ValueError('需选择完整且无常量、重复位的网络')
    if d=='drive' and any(g.roles[peer]!='load' for peer in g.peers(b)-{k}):
        raise ValueError('目标网络已有或可能有驱动，禁止并接')
    if o.get('require_driver') and (net!=k[2] or any(
            not _safe_driver(g,bit) for bit in b)):
        raise ValueError('同名网络须逐位具有唯一明确驱动')
    if tuple(b)!=g.bits[k]:_put(g,k,b)


def match(p,mod,ops):
    """Validate every chosen pair against one immutable preview before touching any conductor."""
    g=Graph(p,mod)
    allowed={(s,t) for _,_,s,ts in g.possible() for t in ts}
    groups=defaultdict(list); seen=set()
    for o in ops:
        s,t=key(o['source']),key(o['target'])
        if (s,t) not in allowed or t in seen:raise ValueError('端点非悬空、存在歧义、不同名/位宽或已选过，请重新预览')
        groups[s].append(t);seen.add(t)
    for s,ts in groups.items():
        n=s[2]; rec=g.names.get(n); w=g.width[s]
        # A same-name boundary output is itself on its named conductor. If
        # the user unchecked it in the preview, do not wire it implicitly.
        if rec and g.peers(rec['bits']) - {s,*ts}:
            i=1
            while True:
                alt=f"{n}_link_{i}"
                if _valid_new(g.m,alt) and alt not in g.m['netnames'] and alt not in g.m['ports']:break
                if len(alt)>200:raise ValueError('无法为未勾选的端口保留独立线网')
                i+=1
            n=alt;rec=None
        b=rec['bits'] if rec else _allocate(g.m,w)
        if rec is None:
            g.m['netnames'][n]=dict(bits=list(b),hide_name=0,attributes={})
            if g.wrapper:
                left,right=g.declared[s]
                if min(left,right)!=0 or left<right:
                    g.m['netnames'][n].update(offset=min(left,right),upto=int(left<right))
        _put(g,s,b)
        for t in ts:_put(g,t,b)
