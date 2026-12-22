"""Plan table connections against the current electrical graph, not display names."""
def plan(e,p,mod,src,dst):
    m=e.module(p,mod)
    def endpoint(ref,drive):
        k=ref['kind']; pin=ref['pin']; cell=ref.get('cell','')
        if k=='port':
            v=m['ports'][pin]; d=v['direction']; bits=v['bits']; w=len(bits)
        elif k=='pin':
            c=m['cells'][cell]; d=e.dirs(p,c).get(pin); bits=c['connections'].get(pin,[]); w=e.width(p,m,c,pin)
        else:raise ValueError('请选择已有端口或实例引脚')
        needed=('input' if drive else 'output') if k=='port' else ('output' if drive else 'input')
        if d!=needed:raise ValueError('方向不匹配；双向端口请在画布上明确处理')
        return k,cell,pin,w,bits
    sk,sc,sp,sw,s=endpoint(src,True); tk,tc,tp,tw,t=endpoint(dst,False)
    if not sw or not tw or sw!=tw:raise ValueError('端点位宽不一致或未知，未连接')
    if s and t:
        if s==t:raise ValueError('两个端点已经在同一网络')
        raise ValueError('目标已有其他连接，请先断开；不会覆盖现有网络')
    if t and tk!='port':raise ValueError('目标已连接，请先断开')
    bits=s or t; rows=[]
    if bits:
        if any(type(b)!=int for b in bits):raise ValueError('常量或混合常量不能作为新的驱动连接')
        wanted=set(bits); drivers=set()
        for pin,v in m['ports'].items():
            if v['direction'] in ('input','inout') and wanted.intersection(v['bits']):drivers.add(('port','',pin))
        for cell,c in m['cells'].items():
            ds=e.dirs(p,c)
            for pin,bs in c['connections'].items():
                if ds.get(pin) in ('output','inout') and wanted.intersection(bs):drivers.add(('pin',cell,pin))
        if drivers-{(sk,sc,sp)}:raise ValueError('目标网络已有其他驱动；不会并接驱动')
        refs={**m['ports'],**m['netnames']}
        n=next((key for key,v in refs.items() if v['bits']==bits and e.expression(m,key)==bits),None)
        if not n:raise ValueError('该端点为分片或无名组合，请在画布中明确选择总线位段')
    else:
        i=1
        while 'net_'+str(i) in m['ports'] or 'net_'+str(i) in m['netnames']:i+=1
        n='net_'+str(i);rows.append(dict(op='net',name=n,width=sw))
    if sk=='pin' and not s:rows.append(dict(op='connect',cell=sc,pin=sp,net=n,undriven=True))
    if tk=='pin' and not t:rows.append(dict(op='connect',cell=tc,pin=tp,net=n))
    if not rows:raise ValueError('无法安全连接这两个端点')
    return rows
