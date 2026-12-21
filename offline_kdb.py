"""Portable read-only Digital Canvas KDB scope snapshots; never extract ZIP files."""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import secrets
import struct
import threading
import sys
import tempfile
from collections import deque
from time import monotonic
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile

from verdi_live import LiveError, LiveService, MAX_BYTES, WORKER_TIMEOUT, clean_path

FORMAT = "digital-canvas.kdb-snapshot/1"
MAX_TOTAL = 128 * 1024**2
MAX_SCOPES = 512
MAX_MANIFEST = 2 * 1024**2
MAX_EXPANDED = 4096
ENTRY = re.compile(r"^scopes/[0-9]{4}\.json$")
REASONS = {"scope_limit", "time_limit", "byte_limit", "npi_scope_error"}


def packed(data):
    return json.dumps(data, ensure_ascii=True, separators=(",", ":"), allow_nan=False).encode()


def reject_constant(raw):
    raise ValueError("Non-finite value in KDB snapshot")


def shape(data, scope):
    if not isinstance(data, dict) or set(data) != {"scope","entries","definition","view","report"} or data["scope"] != scope:
        raise ValueError("Invalid KDB snapshot scope")
    if not isinstance(data["definition"], str) or not isinstance(data["entries"], list) or len(data["entries"]) > 1200:
        raise ValueError("Invalid KDB snapshot hierarchy")
    seen = set()
    for child in data["entries"]:
        if (not isinstance(child, dict) or not clean_path(child.get("scope"),1024)
            or not all(isinstance(child.get(key), str) for key in ("name", "definition"))
            or not child["scope"].startswith(scope+".") or child["scope"] in seen):
            raise ValueError("Invalid KDB snapshot child path")
        seen.add(child["scope"])
    if (not isinstance(data["view"], dict) or not isinstance(data["report"], dict)
        or not isinstance(data["view"].get("module"), str)
        or not all(isinstance(data["view"].get(k),list) for k in ("cells", "ports", "edges"))
        or data["report"].get("read_only") is not True):
        raise ValueError("Invalid KDB snapshot circuit view")
    return seen


def export_snapshot(dbdir, root, out, max_scopes=128, seconds=180):
    if not (1 <= max_scopes <= MAX_SCOPES and 45 <= seconds <= 600):
        raise ValueError("Expected 1–512 scopes and 45–600 seconds")
    deadline = monotonic() + seconds
    live = LiveService(deadline=deadline)
    # LiveService validates the allowlist and makes a bounded isolated copy before NPI opens it.
    first = live.open({"dbdir":dbdir, "root":root})
    token, rev = first["session"], first["revision"]
    queue, queued = deque([root]), {root}
    index, omissions, summaries = {}, {}, {}
    uncatalogued, known_chars = 0, len(root)
    total = 0
    budget_reason = None
    try:
        with tempfile.NamedTemporaryFile(dir=out.parent,prefix=".canvas-kdb-",suffix=".tmp") as temp:
            with ZipFile(temp, "w", ZIP_DEFLATED, compresslevel=4) as z:
                while queue:
                    scope = queue.popleft()
                    if scope != root:
                        if len(index) >= max_scopes:
                            budget_reason = "scope_limit"
                        if monotonic() >= deadline:
                            budget_reason = "time_limit"
                        if budget_reason:
                            omissions[scope] = budget_reason
                            continue
                    live.worker_timeout = max(0.1, min(WORKER_TIMEOUT, deadline - monotonic()))
                    try:
                        f = first if scope == root else live.scope({"session":token, "revision":rev, "scope":scope})
                    except LiveError as exc:
                        if exc.status == 409 or scope == root:
                            raise
                        omissions[scope] = "time_limit" if monotonic() >= deadline else "npi_scope_error"
                        continue
                    data = {key:f[key] for key in ("scope","entries","definition","view","report")}
                    shape(data,scope)
                    undiscovered = []
                    for c in data["entries"]:
                        name = c["scope"]
                        if name in queued:
                            continue
                        if len(queued)+len(undiscovered) >= MAX_EXPANDED or known_chars+len(name) > MAX_MANIFEST // 8:
                            undiscovered.append(name)
                        else:
                            queued.add(name)
                            queue.append(name)
                            known_chars += len(name)
                    if undiscovered:
                        # Keep the authentic names on the tree but note they are not indexed.
                        uncatalogued += len(undiscovered)
                        data["report"]["offline_uncatalogued"] = len(undiscovered)
                    raw = packed(data)
                    if total + len(raw) > MAX_TOTAL - MAX_MANIFEST:
                        budget_reason = omissions[scope] = "byte_limit"
                        continue
                    name = f"scopes/{len(index):04}.json"
                    z.writestr(name,raw)
                    index[scope] = name
                    total += len(raw)
                    if data["report"].get("hierarchy_only"):
                        summaries[scope] = data["report"].get("fallback_reason","summary")
                manifest = dict(format=FORMAT, root=root, scopes=index, omitted=omissions,
                                summaries=summaries, neighbors=False, uncatalogued=uncatalogued)
                raw = packed(manifest)
                if root not in index or len(raw) > MAX_MANIFEST or total+len(raw)>MAX_TOTAL:
                    raise ValueError("Snapshot manifest or root exceeds size limits; try a smaller hierarchy")
                z.writestr("manifest.json",raw)
            temp.flush()
            # Publish whole ZIP atomically; refuse to overwrite an existing snapshot.
            os.link(temp.name,out)
        return {"scopes":len(index),"omitted":len(omissions),"summaries":len(summaries),"file":str(out)}
    finally:
        live.discard(token)


class OfflineKdb:
    """Read only the operator-selected ZIP. The request cannot choose a host path."""
    offline = True
    def __init__(self, file):
        from contextlib import nullcontext
        if isinstance(file,(str,Path)):
            file=Path(file)
            if not file.is_file() or file.stat().st_size > MAX_TOTAL:
                raise ValueError("Missing or oversized KDB snapshot")
            input_file=file.open("rb")
        else:
            input_file=nullcontext(file)
        with input_file as f:
            if not 22 <= f.seek(0,2) <= MAX_TOTAL:
                raise ValueError("Invalid KDB snapshot ZIP")
            end=f.tell()
            f.seek(0)
            identity = sha256()
            for chunk in iter(lambda: f.read(1024 * 1024), b""):
                identity.update(chunk)
            self.fingerprint = identity.hexdigest()
            f.seek(-22,2)
            sig,disk,central_disk,count,total_count,central_size,central_off,comment=struct.unpack("<4s4H2LH",f.read(22))
            if (sig!=b"PK\x05\x06" or disk or central_disk or comment or count!=total_count
                or not 2<=count<=MAX_SCOPES+1 or central_size>256*1024 or central_off+central_size!=end-22):
                raise ValueError("Unsafe KDB snapshot ZIP directory")
        self.z = ZipFile(file)
        try:
            files = self.z.infolist()
            names = {f.filename for f in files}
            if (len(names) != len(files) or not 2 <= len(files) <= MAX_SCOPES+1
                or sum(f.file_size for f in files)>MAX_TOTAL
                or any((f.filename != "manifest.json" and not ENTRY.fullmatch(f.filename))
                       or f.file_size > (MAX_MANIFEST if f.filename == "manifest.json" else MAX_BYTES)
                       or f.flag_bits & 1 or f.compress_type not in (ZIP_DEFLATED, ZIP_STORED)
                       for f in files)):
                raise ValueError("Unsafe or oversized KDB snapshot ZIP")
            m = self.manifest = self.read("manifest.json")
            if not isinstance(m,dict) or type(m.get("uncatalogued",0)) is not int or not 0 <= m.get("uncatalogued",0) <= 614400:
                raise ValueError("Invalid KDB snapshot manifest")
            root, scopes, omitted, summaries = (m.get(k) for k in ("root", "scopes","omitted","summaries"))
            if (m.get("format") != FORMAT or not clean_path(root, 1024)
                or not all(isinstance(d,dict) for d in (scopes,omitted,summaries))
                or root not in scopes or len(scopes)+len(omitted)>MAX_EXPANDED
                or set(scopes).intersection(omitted) or set(summaries)-set(scopes)
                or not all(clean_path(x,1024) and (x == root or x.startswith(root+".")) for x in {*scopes,*omitted})
                or not all(isinstance(n,str) and ENTRY.fullmatch(n) for n in scopes.values())
                or not all(isinstance(n,str) and n in REASONS for n in omitted.values())
                or len(set(scopes.values())) != len(scopes) or {*scopes.values(), "manifest.json"}!=names):
                raise ValueError("Invalid KDB snapshot manifest")
            self.root, self.scopes = root, scopes
            self.token, self.rev = secrets.token_urlsafe(24), secrets.token_hex(16)
            self.load(root)
        except BaseException:
            self.z.close()
            raise

    def read(self, name):
        return json.loads(self.z.read(name),parse_constant=reject_constant)

    def load(self, scope):
        try:
            data = self.read(self.scopes[scope])
            children = shape(data,scope)
            missing = len(children - self.scopes.keys() - self.manifest["omitted"].keys())
            if missing > data["report"].get("offline_uncatalogued",0):
                raise ValueError("Missing snapshot scope index")
        except (BadZipFile, ValueError, KeyError, TypeError, OSError, RecursionError) as exc:
            raise LiveError("离线快照作用域损坏或不完整。",422) from exc
        return {"session":self.token,"revision":self.rev,"root":self.root,
                "offline":True,"snapshot_omissions":len(self.manifest["omitted"])+self.manifest.get("uncatalogued",0),**data}

    @staticmethod
    def available():
        return True

    def open(self, query):
        return {**self.load(self.root), "snapshot_fingerprint": self.fingerprint,
                "snapshot_scopes": list(self.scopes)}

    def scope(self, query):
        if query.get("session") != self.token or query.get("revision") != self.rev:
            raise LiveError("离线快照会话已变化，请重新打开。",409)
        key = query.get("scope")
        if not clean_path(key,1024):
            raise LiveError("离线快照的实例路径无效。")
        if key not in self.scopes:
            reason = {"scope_limit":"导出层级数上限","time_limit":"导出时间上限","byte_limit":"导出大小上限","npi_scope_error":"Verdi 未能读取该层"}
            detail = reason.get(self.manifest["omitted"].get(key),"不在已导出范围")
            raise LiveError("此实例未包含在离线快照中："+detail+"。可从服务器选择更小范围重新导出。",404)
        return self.load(key)

    @staticmethod
    def focus(query):
        raise LiveError("离线快照没有动态网络邻域。请在服务器上使用实时 KDB 浏览。",405)

class OfflineUploads:
    """Two bounded local-only snapshot slots independent of live Verdi sessions."""
    def __init__(self):
        self.lock=threading.RLock()
        self.uploading=threading.BoundedSemaphore(1)
        self.sessions={}

    def prune(self):
        cutoff=monotonic()-20*60
        for token, (provider,temp,touched) in list(self.sessions.items()):
            if touched < cutoff:
                self.drop(token)

    def drop(self,token):
        p,temp,_=self.sessions.pop(token)
        p.z.close()
        temp.close()

    def close(self):
        with self.lock:
            for token in list(self.sessions):
                self.drop(token)

    def upload(self, body, length):
        if not 0 < length <= MAX_TOTAL:
            raise LiveError("快照 ZIP 文件超过 128 MiB 或为空。",413)
        if not self.uploading.acquire(blocking=False):
            raise LiveError("另一个快照正在打开，请稍后重试。",429)
        temp=None
        p=None
        try:
            # Process-owned, delete-on-close temporary data on Windows and Linux.
            temp=tempfile.TemporaryFile(mode="w+b",prefix="canvas-offline-upload-")
            deadline=monotonic()+90
            while length:
                if monotonic()>deadline:
                    raise LiveError("本地快照读取超时。",408)
                block=body.read(min(65536,length))
                if not block:
                    raise LiveError("本地快照读取未完成。")
                length-=len(block)
                temp.write(block)
            temp.flush()
            p=OfflineKdb(temp)
            result=p.open({})
            with self.lock:
                self.prune()
                while len(self.sessions)>=2:
                    self.drop(min(self.sessions,key=lambda key:self.sessions[key][2]))
                self.sessions[p.token]=(p,temp,monotonic())
                p=temp=None
            return result
        except TimeoutError as exc:
            raise LiveError("本地快照读取超时。",408) from exc
        except (BadZipFile,RecursionError,ValueError,TypeError,KeyError,OSError) as exc:
            if isinstance(exc,LiveError):raise
            raise LiveError("无法打开本地离线快照 ZIP，请检查文件完整性。",422) from exc
        finally:
            if p is not None:p.z.close()
            if temp is not None:temp.close()
            self.uploading.release()

    def open_scope(self,query,focus=False):
        token=query.get("session")
        if not clean_path(token,64):return None
        with self.lock:
            self.prune()
            if token not in self.sessions:return None
            p,temp,_=self.sessions[token]
            self.sessions[token]=(p,temp,monotonic())
            return p.focus(query) if focus else p.scope(query)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description="Export a portable, bounded Digital Canvas KDB snapshot")
    p.add_argument("--dbdir",required=True,help=".daidir path relative to DIGITAL_CANVAS_KDB_ROOT")
    p.add_argument("--root",required=True,help="exact top or instance path")
    p.add_argument("--out",required=True,type=Path,help="new .zip; will not overwrite")
    p.add_argument("--max-scopes",type=int,default=128)
    p.add_argument("--seconds",type=int,default=180)
    a=p.parse_args()
    try:
        print(json.dumps(export_snapshot(a.dbdir,a.root,a.out,a.max_scopes,a.seconds),ensure_ascii=False))
    except (LiveError, ValueError, OSError) as exc:
        print(str(exc),file=sys.stderr)
        sys.exit(1)
