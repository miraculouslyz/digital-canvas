"""Conservative indexed wiring: graph vectors are LSB first regardless of declaration."""
def connect_slice(e,p,mod,o):
    m=e.module(p,mod)
    def endpoint(a,drive):
        port=a['kind']=='port'; pin=a['pin']
        if port:
            owner=m['ports'][pin]; bits=owner['bits']; w=len(bits); decl=owner; d=owner['direction']
        else:
            c=m['cells'][a['cell']]; owner=c['connections']; bits=owner.get(pin,[])
            w=e.width(p,m,c,pin); d=e.dirs(p,c).get(pin)
            decl=p['design']['modules'].get(c['type'],{}).get('ports',{}).get(pin,{})
        if d!=(('input' if drive else 'output') if port else ('output' if drive else 'input')):
            raise ValueError('位选方向不匹配')
        if not w or bits and len(bits)!=w:raise ValueError('端点没有确定的位宽')
        off=decl.get('offset',0); up=bool(decl.get('upto')); rng=a.get('indices')
        if rng is None:ids=list(range(w))
        else:
            if not isinstance(rng,list) or len(rng)!=2 or any(type(x)!=int or not off<=x<off+w for x in rng):
                raise ValueError('位选超出端口声明')
            x,y=rng
            if (up and x>y) or (not up and x<y):raise ValueError('位选顺序须与声明一致')
            ids=[off+w-1-i if up else i-off for i in range(y,x+(1 if x>=y else -1),1 if x>=y else -1)]
        return port,owner,pin,w,bits[:],ids
    a=endpoint(o['source'],True); b=endpoint(o['target'],False)
    if len(a[-1])!=len(b[-1]):raise ValueError('所选位宽不同，未连接')
    all_rows=[v['bits'] for v in m['ports'].values()]+[v for c in m['cells'].values() for v in c['connections'].values()]
    next_bit=max(e.index_bits(m),1+max((v for row in all_rows for v in row if type(v)==int),default=1))
    # Hidden one-bit records distinguish holes made by this editor from named or intentional un-driven nets.
    holes={v['bits'][0] for k,v in m['netnames'].items() if k.startswith('_dc_slice_gap_') and v.get('hide_name') and len(v['bits'])==1 and v.get('attributes',{}).get('dc_slice_gap')=='1'}
    counts={}
    for row in all_rows:
        for x in row:counts[x]=counts.get(x,0)+1
    def openbit(x):return x in holes and counts.get(x,0)==1
    def newvec(w):
        nonlocal next_bit
        bits=[]
        for _ in range(w):
            x=next_bit;next_bit+=1;bits.append(x)
            key='_dc_slice_gap_'+str(x)
            while key in m['netnames'] or key in m['ports']:key+='_'
            m['netnames'][key]={'hide_name':1,'bits':[x],'attributes':{'dc_slice_gap':'1'}}
        return bits
    ap,ao,ak,aw,av,ai=a; bp,bo,bk,bw,bv,bi=b
    av=av or newvec(aw)
    if bp:
        if ap:raise ValueError('位选不能直接改写模块端口的网络；请通过实例引脚连接')
        drivers=set(x for v in m['ports'].values() if v['direction'] in ('input','inout') for x in v['bits'])
        for c in m['cells'].values():
            ds=e.dirs(p,c)
            drivers.update(x for pin,xs in c['connections'].items() if ds.get(pin) in ('output','inout') for x in xs)
        for i,j in zip(ai,bi):
            if bv[j] in drivers or (av[i] in counts and not openbit(av[i])):raise ValueError('目标已有驱动或源位已有连接，未改动')
            av[i]=bv[j]
    else:
        if bv and any(not openbit(bv[j]) for j in bi):raise ValueError('目标位已有连接，请先断开；没有覆盖')
        bv=bv or newvec(bw)
        if any(type(av[i])!=int for i in ai):raise ValueError('该源位没有可确认的电气驱动')
        for i,j in zip(ai,bi):bv[j]=av[i]
        bo[bk]=bv
    if not ap:ao[ak]=av
