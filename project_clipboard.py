"""Single in-memory clipboard per local server; no connection to OS clipboard."""
import copy
import json
from threading import Lock
from uuid import uuid4

import engine as e

_MAX_BYTES=10*1024*1024
_MAX_DEFS=128
_MAX_CELLS=24000
_NON_SEMANTIC={"src","top"}


def strip_provenance(m):
    # Origin and top-level marker are not part of a reusable module definition.
    return {**m,"attributes":{k:v for k,v in m.get("attributes",{}).items() if k not in _NON_SEMANTIC}}


def electrical_signature(rec):
    def clean(r):
        rec={**r}
        if "attributes" in rec:
            rec["attributes"]={k:v for k,v in rec["attributes"].items() if k not in _NON_SEMANTIC}
        return rec
    out=clean(rec)
    for bucket in ("cells","ports","netnames","memories"):
        if bucket in out:out[bucket]={k:clean(v) for k,v in out[bucket].items()}
    return out


class Clipboard:
    def __init__(self):
        self.lock=Lock()
        self.current=None

    def capture(self,p,mod,request):
        e.module(p,mod)
        if p.get("verdi_connectivity_pilot"):raise ValueError("只读快照不能复制到工程剪贴板。")
        if "figure" in request:
            fig=p.get("figures",{}).get(mod,{}).get(request["figure"])
            if fig is None:raise ValueError("标注已不存在，请重新选择。")
            item=dict(kind="figure",data=e.annotation(fig),origin=mod)
        else:
            rows=e.clip_cells(p,mod,request["cells"])
            mods=p["design"]["modules"]
            defs={}; tables={}; active=set(); total=0
            def collect(typ):
                nonlocal total
                if typ in active:raise ValueError("子模块形成循环引用，不能复制。")
                if typ in defs:return
                m=mods.get(typ)
                if m is None:
                    if typ in e.GATES or typ.startswith("$"):return
                    raise ValueError(f"缺少 {typ} 的模块定义或标准单元，请导入后重新复制。")
                total+=len(m.get("cells",{}))
                if len(defs)>=_MAX_DEFS or total>_MAX_CELLS:
                    raise ValueError("所选实例包含太多子模块或单元，请分批复制。")
                active.add(typ)
                clean=strip_provenance(m)
                defs[typ]=clean
                tables[typ]={k:p[k][typ] for k in e._MODULE_TABLES if typ in p.get(k,{})}
                for c in m.get("cells",{}).values():collect(c["type"])
                active.remove(typ)
            for _,c,_ in rows:collect(c["type"])
            xy=p.get("positions",{}).get(mod,{})
            shown=request.get("positions")
            if shown is not None:
                if not isinstance(shown,list) or len(shown)!=len(rows):
                    raise ValueError("复制位置与实例数量不符。")
                xy={n:e.visual_xy(pair) for (n,_,_),pair in zip(rows,shown)}
            item=dict(kind="group",rows=rows,defs=defs,tables=tables,origin=mod,
                      symbol_overrides={n:p["cell_symbol_overrides"][mod][n] for n,_,_ in rows if n in p.get("cell_symbol_overrides",{}).get(mod,{})},
                      cells=[dict(name=n,x=xy.get(n,[0,0])[0],y=xy.get(n,[0,0])[1]) for n,_,_ in rows])
        if len(json.dumps(item,ensure_ascii=False,separators=(",",":")).encode())>_MAX_BYTES:
            raise ValueError("复制内容超过 10 MiB，请分批复制。")
        item=copy.deepcopy(item)
        item["token"]=uuid4().hex
        with self.lock:self.current=item
        return self.meta(item)

    @staticmethod
    def meta(item):
        if item is None:return {"kind":None}
        coords=({"cells":item["cells"]} if item["kind"]=="group" else
                {"xy":[item["data"]["x"],item["data"]["y"]]})
        return {"kind":item["kind"],"token":item["token"],"module":item["origin"],**coords}

    def status(self):
        with self.lock:return self.meta(self.current)

    def resolve(self,token):
        with self.lock:row=self.current
        if row is None or token!=row["token"]:
            raise ValueError("剪贴板内容已变，请重新粘贴。")
        return row


def apply(p,mod,clip,op):
    if p.get("verdi_connectivity_pilot"):raise ValueError("只读快照不能粘贴工程内容。")
    e.module(p,mod)
    if clip["kind"]=="figure":
        if op["op"]!="paste_figure":raise ValueError("剪贴板内是标注，不是电路实例。")
        data={**clip["data"],"x":op["x"],"y":op["y"]}
        return e.apply(p,mod,[{"op":"annotation","id":op["id"],"value":data}])
    if op["op"]!="paste_cells":raise ValueError("剪贴板内是实例，不是标注。")
    mods=p["design"]["modules"]
    defs,tables=clip["defs"],clip["tables"]
    if mod in defs:raise ValueError(f"不能把 {mod} 或引用它的实例粘贴进 {mod}，这会形成循环层级。")
    # Check every definition before writing. Never substitute a difference just
    # because a target library happens to use the same name.
    for n,definition in defs.items():
        existing=mods.get(n)
        if existing is not None and electrical_signature(existing)!=electrical_signature(definition):
            raise ValueError(f"目标工程已有不同的「{n}」定义，未粘贴。请先重命名其中一个模块或使用匹配的库。")
        if existing is not None:
            old=p.get("source_views",{}).get(n)
            new=tables[n].get("source_views")
            if old and new and old["text"]!=new["text"]:
                raise ValueError(f"目标工程的「{n}」已关联不同的 Verilog 模型，未粘贴。")
    # A missing primitive in the source must not get rebound to a shadowing
    # module in the target (including in a nested imported definition).
    foreign_types={c["type"] for _,c,_ in clip["rows"]}
    foreign_types.update(c["type"] for m in defs.values() for c in m.get("cells",{}).values())
    ambiguous=(foreign_types-set(defs)) & set(mods)
    if ambiguous:
        t=sorted(ambiguous)[0]
        raise ValueError(f"目标工程的「{t}」覆盖了原工程的内置单元，未粘贴。")
    for n,definition in defs.items():
        if n in mods:continue
        mods[n]=copy.deepcopy(definition)
        for k,v in tables[n].items():
            if k!="source_views":p.setdefault(k,{})[n]=copy.deepcopy(v)
    for n in defs:
        src=tables[n].get("source_views")
        if src and n not in p.get("source_views",{}):
            e.set_source(p,n,src)
    out=e.paste_cells(p,mod,clip["rows"],op["targets"])
    for (old,_,_),dest in zip(clip["rows"],op["targets"]):
        visual=clip.get("symbol_overrides",{}).get(old)
        if visual:
            p.setdefault("cell_symbol_overrides",{}).setdefault(mod,{})[dest["name"]]=copy.deepcopy(visual)
    return out
