"""Opt-in single-thread Slang elaboration via the packaged YoWASP frontend.

Only the selected uploaded files are staged; there is no plugin/path/flag from HTTP.
The stable read_verilog path is unchanged. This is for complete, self-contained RTL.
"""
import bisect
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile


def _yowasp():
    override = os.environ.get("DIGITAL_CANVAS_SLANG_YOWASP")
    current = os.environ.get("DIGITAL_CANVAS_YOSYS", "")
    chosen = override or (current if Path(current).stem.lower() == "yowasp-yosys" else None)
    return shutil.which(chosen or "yowasp-yosys")


def source_views(e, p, sources, names):
    """Attach original declaration only when Slang's exact source token matches."""
    index = {}
    for i, src in enumerate(sources):
        masked = e.HDL_MASK.sub(lambda m: re.sub(r"[^\r\n]", " ", m[0]), src)
        starts = [0] + [m.end() for m in re.finditer("\n", src)]
        for m in e.HDL_BLOCK.finditer(masked):
            row = bisect.bisect_right(starts, m.start(1))
            col = len(src[starts[row-1]:m.start(1)].encode("utf-8")) + 1
            index[(i, row, col)] = (m.start(), m.end(), bisect.bisect_right(starts, m.start()))
    total = 0
    for n, mod in p["design"]["modules"].items():
        info = re.fullmatch(r"(?:/?work/)?design(\d+)\.sv:(\d+)\.(\d+)",mod.get("attributes",{}).get("src",""))
        if not info or e.blackbox(mod):
            continue
        i,row,col = map(int,info.groups())
        hit = index.get((i,row,col))
        if hit is None:
            continue
        a,b,module_line = hit
        src = sources[i][a:b]
        size = len(src.encode("utf-8"))
        if size > e.SOURCE_VIEW_LIMIT or total + size > e.SOURCE_TOTAL_LIMIT:
            continue
        p.setdefault("source_views",{})[n] = e.validate_source(p,n,{
            "origin":"rtl", "text":src, "line":module_line,
            "file":e.source_name(names[i] if i < len(names) else "", f"source{i+1}.sv")})
        total += size


class TopChoice(ValueError):
    def __init__(self, candidates):
        super().__init__("检测到多个候选顶层，请选择后继续导入。")
        self.candidates=candidates


def read(e, sources, libs, top, names):
    if top:
        e.name(top)
    if libs:
        raise ValueError("Slang 实验读取不支持同时导入 Liberty；请用经典读取器。")
    if not isinstance(sources,list) or not 1 <= len(sources) <= 60 or not all(isinstance(s,str) for s in sources):
        raise ValueError("Slang 需要 1–60 个自包含 RTL 源文件。")
    if names is None:
        names = []
    if not isinstance(names,list):
        raise ValueError("Invalid source names")
    cmd = _yowasp()
    if not cmd:
        raise ValueError("缺少带 read_slang 的 yowasp-yosys；请使用经典读取器，或由管理员离线配置实验运行包。")
    table=e.diagnostic_files("hdl","design","sv",names,len(sources))
    with tempfile.TemporaryDirectory(prefix="dc-sv-") as td:
        w=Path(td)
        filenames=[]
        for i,src in enumerate(sources):
            fname=f"design{i}.sv"
            e.located_guard(src,table,fname)
            (w/fname).write_text(src,encoding="utf-8")
            filenames.append("/work/"+fname)
        # Explicit WASI mount uses a relative host path (portable also on Windows).
        # YoWASP supplies its bundled /share and private /tmp; no other host mounts.
        env={**os.environ, "YOWASP_MOUNT":"/work=."}
        # With no explicit top, Slang itself elaborates all actual root units.
        # Inspect authoritative top attributes, never infer hierarchy by regex.
        script=("read_slang -j 1 --keep-hierarchy"+(" --top "+top if top else "")+" "+" ".join(filenames)
                +("; hierarchy -top "+top if top else "")+"; proc; write_json /work/graph.json")
        try:
            done=subprocess.run([cmd,"-Q","-T","-p",script],cwd=w,env=env,
                    stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                    timeout=90,check=False,encoding="utf-8",errors="replace")
        except (OSError,subprocess.TimeoutExpired) as exc:
            raise ValueError("Slang 无法启动或在 90 秒内完成；工程未变。") from exc
        if done.returncode:
            log=re.sub(r"\x1b\[[0-9;]*m","",done.stdout or "")
            log=log.replace("/work/design","design").replace("work/design","design")
            if 'No such command: read_slang' in log:
                raise ValueError("所选 YoWASP 不包含 read_slang；请显式选择经典读取器。")
            loc=e.tool_diagnostic(log[-20000:],table)
            raise loc
        out=w/"graph.json"
        if not out.is_file() or out.stat().st_size>e.MAX:
            raise ValueError("Slang 结果不存在或超过 64 MiB；工程未变。")
        graph=json.loads(out.read_text(encoding="utf-8"))
    if not top:
        candidates=sorted(n for n,m in graph.get("modules",{}).items()
                          if not e.blackbox(m) and int(m.get("attributes",{}).get("top","0"),2))
        if not candidates:
            raise ValueError("Slang 未识别到可导入的顶层，请检查源码或手动填写顶层模块名。")
        if len(candidates)>1:
            raise TopChoice(candidates)
        top=candidates[0]
        e.name(top)
    p=e.import_json(graph,top)
    source_views(e,p,sources,names)
    return p


def select(e, frontend, sources, libs, top, source_names, lib_info, **options):
    if frontend == "classic":
        return e.import_hdl(sources,libs,top,source_names,lib_info,**options)
    if frontend != "slang":
        raise ValueError("未知 RTL 读取器。")
    return read(e,sources,libs,top,source_names)
