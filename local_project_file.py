"""Explicit-path fallback for a local Canvas server and older browsers.
Never enumerate directories, infer paths, or write files not opened as Canvas
projects. Save is conditional on the bytes last read/written by this session.
"""
import hashlib,json,os,stat,tempfile
from pathlib import Path

LIMIT=64*1024*1024

def digest(data):return hashlib.sha256(data).hexdigest()

def read_file(path):
    if not isinstance(path,Path):path=Path(path)
    if not path.is_absolute() or not path.name.lower().endswith(".canvas.json"):
        raise ValueError("请输入本机 .canvas.json 工程文件的绝对路径")
    if path.is_symlink():raise ValueError("请选择真实工程文件，而不是符号链接")
    resolved=path.resolve(strict=True)
    if not resolved.is_file() or resolved.stat().st_size>LIMIT:raise ValueError("工程文件不可读或超过 64 MiB")
    with resolved.open("rb") as f:data=f.read(LIMIT+1)
    if len(data)>LIMIT:raise ValueError("工程文件超过 64 MiB")
    return resolved,data

def open_file(raw_path,working):
    if not isinstance(raw_path,str) or not raw_path.strip() or len(raw_path)>4096:raise ValueError("请输入工程文件绝对路径")
    path,data=read_file(Path(raw_path.strip()))
    if path==working.resolve():raise ValueError("该文件已是当前服务的工作工程文件，编辑操作会自动保存至该文件。")
    raw=json.loads(data.decode("utf-8-sig"))
    if not isinstance(raw,dict) or raw.get("version")!=1 or not isinstance(raw.get("design"),dict):
        raise ValueError("此文件不是 Canvas 工程，不允许直接写回。")
    return raw,{"path":path,"stamp":digest(data),"include_source":bool(raw.get("source_views"))}

def save(binding,project):
    path,data=read_file(binding["path"])
    if path!=binding["path"] or digest(data)!=binding["stamp"]:
        raise ValueError("原工程已被其他窗口或程序修改；未覆盖，请重新打开或另存为。")
    payload=(json.dumps(project,ensure_ascii=False,indent=2)+"\n").encode()
    # Keep the old file until the new bytes are completely written; preserve
    # its permissions, and perform a second external-change check.
    fd,tmp=tempfile.mkstemp(prefix=".canvas-save-",dir=path.parent)
    try:
        with os.fdopen(fd,"wb") as f:
            f.write(payload);f.flush();os.fsync(f.fileno())
        os.chmod(tmp,stat.S_IMODE(path.stat().st_mode))
        again,old=read_file(path)
        if again!=path or digest(old)!=binding["stamp"]:raise ValueError("保存过程中原工程发生外部修改；未覆盖。")
        os.replace(tmp,path)
    finally:
        if os.path.exists(tmp):os.unlink(tmp)
    new=path.read_bytes()
    if new!=payload:raise ValueError("写入后的文件校验失败，请检查原文件。")
    binding["stamp"]=digest(new)
    return {"name":path.name,"include_source":binding["include_source"]}
