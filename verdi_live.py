"""Local-only, allowlisted, bounded live Verdi scope service."""
from collections import OrderedDict
import hashlib
import json
import os
from pathlib import Path
import secrets
import signal
import stat
import subprocess
import sys
import tempfile
import threading
from time import monotonic

from verdi.live_model import convert, hierarchy_only
from verdi.focus import local_path, verify_result

MAX_BYTES = 3 * 1024 * 1024
CACHE_BYTES = 10 * 1024 * 1024
DB_ENTRY_LIMIT = 16000
MAX_SCOPES = 4096
IDLE_TTL = 20 * 60
WORKER_TIMEOUT = 40
MAX_SESSIONS = 3
COPY_TIMEOUT = 35
CHECK_TIMEOUT = 8
ERR = {
    "scope_missing": "KDB 中没有这个准确的层级路径。",
    "bad_focus_net": "网络必须是当前作用域内的完整声明名，不支持子模块路径、位选或表达式。",
    "focus_net_missing": "没有确认到这个完整声明网络；未使用模糊匹配、位选或拼接。",
    "focus_range": "NPI 未返回可核对的完整网络位宽和有序边界。",
    "not_hierarchy": "此路径不是 NPI 确认的层级实例；RTL 原语不能作为子模块打开。",
    "runtime_init": "无法初始化 Verdi NPI。",
    "cannot_open_db": "Verdi NPI 无法打开这个 KDB。",
    "runtime_api": "Verdi NPI 未能读取此作用域；请检查运行时和 NPI 接口兼容。",
    "child_limit": "单作用域超过 600 个对象；可从更小且已知的层级路径打开。",
    "pin_limit": "当前作用域超过 5000 个端口或引脚；可从更小层级打开。",
    "bit_limit": "当前作用域宽度总预算超限；可从更小层级打开。",
    "metadata_limit": "当前作用域的名称或元数据过长。",
    "byte_limit": "当前作用域超出数据量上限；可从更小层级打开。",
}


class LiveError(ValueError):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def clean_path(value, limit):
    return isinstance(value, str) and 0 < len(value) <= limit and not any(ord(c) < 32 for c in value)


def limit_bytes():
    try:
        mib = int(os.environ.get("DIGITAL_CANVAS_KDB_CACHE_MIB","1024"))
        if not 1 <= mib <= 8192:
            raise ValueError()
        return mib * 1024 * 1024
    except ValueError as exc:
        raise LiveError("DIGITAL_CANVAS_KDB_CACHE_MIB 必须为 1 至 8192 的整数。",503) from exc


def tree_signature(path, shadow=None, deadline_at=None):
    """Stat the tree, optionally copying regular files into a private shadow.

    All reads use no-follow descriptor walks so that a path being replaced
    during copying cannot redirect reads to a symlink or special device.
    """
    flags = os.O_RDONLY | os.O_CLOEXEC | os.O_NOFOLLOW
    directory = flags | os.O_DIRECTORY
    deadline = min(deadline_at or float("inf"), monotonic() + (COPY_TIMEOUT if shadow is not None else CHECK_TIMEOUT))
    total = 0
    entries = 0
    sig = hashlib.sha256()
    cap = limit_bytes()
    def tick():
        if monotonic() > deadline:
            raise LiveError("KDB 安全检查／复制超时。请使用较小 KDB。",504)
    def ident(st):
        return (st.st_dev,st.st_ino,st.st_size,st.st_mode,st.st_mtime_ns,st.st_ctime_ns)
    def note(rel,current):
        sig.update(os.fsencode(rel))
        sig.update(repr(ident(current)).encode("ascii"))
    def walk(fd, rel, dest, depth):
        nonlocal entries,total
        tick()
        if depth > 12:
            raise LiveError("KDB 目录深度超过安全限制。",413)
        before = os.fstat(fd)
        note(rel,before)
        with os.scandir(fd) as items:
            names = []
            for item in items:
                entries += 1
                if entries > DB_ENTRY_LIMIT:
                    raise LiveError("KDB 目录项过多，超出安全检查上限。",413)
                names.append(item.name)
                tick()
        for name in sorted(names):
            tick()
            st = os.stat(name,dir_fd=fd,follow_symlinks=False)
            r = rel+"/"+name
            if stat.S_ISDIR(st.st_mode):
                child = os.open(name,directory,dir_fd=fd)
                try:
                    if ident(os.fstat(child)) != ident(st):
                        raise LiveError("KDB 正在改变，请稍后重试。",409)
                    target = dest/name if dest is not None else None
                    if target is not None:
                        target.mkdir(mode=0o700)
                    walk(child,r,target,depth+1)
                finally:
                    os.close(child)
            elif stat.S_ISREG(st.st_mode):
                total += st.st_size
                if total > cap:
                    raise LiveError(f"KDB 大小超过本地设置的 {cap//1048576} MiB 上限。",413)
                note(r,st)
                if dest is None:
                    continue
                inp = os.open(name,flags|os.O_NONBLOCK,dir_fd=fd)
                with os.fdopen(inp,"rb") as src:
                    if ident(os.fstat(inp)) != ident(st):
                        raise LiveError("KDB 正在改变，请稍后重试。",409)
                    left = st.st_size
                    with (dest/name).open("xb") as out:
                        while left:
                            tick()
                            data = src.read(min(1024**2,left))
                            if not data:
                                raise LiveError("KDB 正在改变，请稍后重试。",409)
                            out.write(data)
                            left -= len(data)
                    if ident(os.fstat(inp)) != ident(st):
                        raise LiveError("KDB 正在改变，请稍后重试。",409)
            else:
                raise LiveError("KDB 目录包含符号链接或不支持的文件项。")
        if ident(os.fstat(fd)) != ident(before):
            raise LiveError("KDB 正在改变，请稍后重试。",409)
    try:
        fd = os.open(path.anchor,directory)
        try:
            for part in path.parts[1:]:
                newfd = os.open(part,directory,dir_fd=fd)
                os.close(fd)
                fd = newfd
            walk(fd,"",shadow,0)
        finally:
            os.close(fd)
        return sig.hexdigest()
    except OSError as exc:
        raise LiveError("KDB 无法安全读取或复制；请检查路径、权限和临时磁盘空间。") from exc


class LiveService:
    def __init__(self, deadline=None):
        self.deadline = deadline
        self.lock = threading.RLock()
        self.worker_timeout = WORKER_TIMEOUT
        self.running = threading.BoundedSemaphore(2)
        self.copying = threading.BoundedSemaphore(1)
        self.sessions = OrderedDict()
        self.wrapper = Path(__file__).resolve().parent / "verdi" / "run_live_npi.sh"

    @staticmethod
    def available():
        return sys.platform.startswith("linux") and bool(os.environ.get("VERDI_HOME") and
                   os.environ.get("DIGITAL_CANVAS_KDB_ROOT"))

    @staticmethod
    def allowed(dbdir):
        if not LiveService.available():
            raise LiveError("KDB 实时浏览需要在 Linux／WSL 启动，并配置 VERDI_HOME 和 DIGITAL_CANVAS_KDB_ROOT。",503)
        if not clean_path(dbdir,512):
            raise LiveError("请输入白名单目录下的相对 .daidir 路径。")
        req = Path(dbdir)
        if req.is_absolute() or ".." in req.parts or "\\" in dbdir:
            raise LiveError("只接受白名单内的相对 .daidir 路径。")
        try:
            base = Path(os.environ["DIGITAL_CANVAS_KDB_ROOT"]).resolve(strict=True)
            requested = base/req
            path = requested.resolve(strict=True)
            if path != requested:
                raise LiveError("KDB 路径不允许经过符号链接。")
        except (OSError,RuntimeError) as exc:
            raise LiveError("指定的 KDB 目录不存在。") from exc
        if base == Path(base.anchor) or not path.is_relative_to(base) or path == base or (
                not path.name.endswith(".daidir") or not path.is_dir()):
            raise LiveError("只接受白名单内的 .daidir 目录。")
        kdb = path/"simv.kdb"
        if not kdb.exists() or kdb.is_symlink():
            raise LiveError("目录缺少可读取的 simv.kdb。")
        return path

    def read(self, path, private, scope, revision, net=None):
        if not self.running.acquire(blocking=False):
            raise LiveError("已有两个作用域正在读取；请稍后重试。",429)
        try:
            if tree_signature(path, deadline_at=self.deadline) != revision:
                raise LiveError("KDB 已更新，请从实时工作区重新打开。",409)
            with tempfile.TemporaryDirectory(prefix="canvas-live-npi-") as d:
                out = Path(d) / "scope.json"
                cmd = ["bash",str(self.wrapper),"--dbdir",str(private),"--scope",scope,"--out",str(out)]
                if net is not None:
                    cmd.extend(["--net",net])
                try:
                    with subprocess.Popen(cmd,cwd=d,start_new_session=True,stdin=subprocess.DEVNULL,
                                          stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL) as proc:
                        try:
                            code = proc.wait(timeout=min(self.worker_timeout, max(0, self.deadline-monotonic())) if self.deadline is not None else self.worker_timeout)
                        except subprocess.TimeoutExpired as exc:
                            try:
                                os.killpg(proc.pid,signal.SIGKILL)
                            except ProcessLookupError:
                                pass
                            proc.wait()
                            raise LiveError("Verdi NPI 读取超过 40 秒；请缩小作用域重试。",504) from exc
                except OSError as exc:
                    raise LiveError("无法启动已有的 Verdi NPI 环境。",503) from exc
                if code or not out.is_file():
                    raise LiveError("Verdi NPI 读取失败。请核对本机运行环境和 KDB；未回退到快照。",502)
                if out.stat().st_size > MAX_BYTES:
                    raise LiveError(ERR["byte_limit"],413)
                raw = json.loads(out.read_bytes())
            if tree_signature(path, deadline_at=self.deadline) != revision:
                raise LiveError("KDB 在读取中更新，请重新打开。",409)
            if raw.get("error"):
                tag = raw["error"]
                raise LiveError(ERR.get(tag,ERR["runtime_api"]),413 if tag.endswith("_limit") else
                                404 if tag in {"scope_missing","focus_net_missing"} else
                                400 if tag in {"not_hierarchy","bad_focus_net"} else
                                422 if tag=="focus_range" else 502)
            if net is not None:
                result = verify_result(raw,scope,net)
                return result,len(json.dumps(result,separators=(",",":"),ensure_ascii=True))
            result = convert(raw,scope)
            weight = len(json.dumps(result,separators=(",",":"),ensure_ascii=True))
            if weight > MAX_BYTES and not raw.get("hierarchy_only") and "scope_summary" in raw:
                result = hierarchy_only(raw,scope,"view_byte_limit")
                weight = len(json.dumps(result,separators=(",",":"),ensure_ascii=True))
            if weight > MAX_BYTES:
                raise LiveError(ERR["byte_limit"],413)
            return result,weight
        except LiveError:
            raise
        except (KeyError,TypeError,ValueError,AttributeError,OSError) as exc:
            if net is not None:
                raise LiveError("NPI 邻域数据无法核对；未推测端点或连线。",422) from exc
            raise LiveError("当前 NPI 作用域无法安全显示；未导入猜测的连接。",422) from exc
        finally:
            self.running.release()

    def discard(self,k):
        s = self.sessions.pop(k)
        s["scratch"].cleanup()

    def recycle(self):
        now = monotonic()
        for k,s in list(self.sessions.items()):
            if now - s["touched"] > IDLE_TTL and not s["pending"]:
                self.discard(k)

    @staticmethod
    def payload(token,s,result,cached):
        return {"session":token,"revision":s["revision"],"root":s["root"],
                "cached":cached,**result}

    def open(self,b):
        dbdir,root = b.get("dbdir"),b.get("root")
        if not clean_path(root,1024):
            raise LiveError("请输入准确的顶层或实例路径。")
        path = self.allowed(dbdir)
        if not self.copying.acquire(blocking=False):
            raise LiveError("另一个 KDB 会话正在准备数据库；请稍后重试。",429)
        scratch = None
        owned = False
        try:
            with self.lock:
                self.recycle()
                if len(self.sessions) >= MAX_SESSIONS:
                    victim = next((k for k,x in self.sessions.items() if not x["pending"]),None)
                    if victim is None:
                        raise LiveError("实时会话过多；请稍后重试。",429)
                    self.discard(victim)
            scratch = tempfile.TemporaryDirectory(prefix="canvas-live-kdb-")
            private = Path(scratch.name) / path.name
            private.mkdir(mode=0o700)
            revision = tree_signature(path,private,self.deadline)
            result,weight = self.read(path,private,root,revision)
            token = secrets.token_urlsafe(24)
            session={"root":root,"dbdir":dbdir,"revision":revision,"path":path,
               "cache":OrderedDict({root:(result,weight)}),"pending":set(),
               "scratch":scratch,"private":private,"vendor_lock":threading.Lock(),
               "known":{root,*[x["scope"] for x in result["entries"]]},"visited":{root},"touched":monotonic()}
            with self.lock:
                self.sessions[token] = session
                owned = True
            return self.payload(token,session,result,False)
        finally:
            if scratch is not None and not owned:
                scratch.cleanup()
            self.copying.release()

    def scope(self,b):
        token, revision, scope = (b.get(k) for k in ("session","revision","scope"))
        if not all(clean_path(v,n) for v,n in ((token,64),(revision,64),(scope,1024))):
            raise LiveError("实时会话参数无效。")
        with self.lock:
            self.recycle()
            s = self.sessions.get(token)
            if not s or s["revision"] != revision:
                raise LiveError("实时会话已失效，请重新打开 KDB。",409)
            if scope not in s["known"]:
                raise LiveError("此作用域不在已验证的层级树中，请先展开它的上一级。",404)
            if scope in s["pending"]:
                raise LiveError("此作用域正在读取。",429)
            if len(s["pending"])>=2:
                raise LiveError("此会话已有两个待完成的读取；请稍后重试。",429)
            s["pending"].add(scope)
            s["touched"] = monotonic()
            self.sessions.move_to_end(token)
        try:
            path = self.allowed(s["dbdir"])
            if path != s["path"] or tree_signature(path, deadline_at=self.deadline) != revision:
                raise LiveError("KDB 已更新，请从实时工作区重新打开。",409)
            with self.lock:
                if scope in s["cache"]:
                    result,_ = s["cache"][scope]
                    s["cache"].move_to_end(scope)
                    return self.payload(token,s,result,True)
            if not s["vendor_lock"].acquire(timeout=WORKER_TIMEOUT+2):
                raise LiveError("上一个作用域读取尚未结束；请重试。",504)
            try:
                result,weight = self.read(path,s["private"],scope,revision)
            finally:
                s["vendor_lock"].release()
            with self.lock:
                newly_known = {x["scope"] for x in result["entries"]} - s["known"]
                if len(newly_known)+len(s["known"]) > MAX_SCOPES:
                    raise LiveError("已浏览层级过多；请从较小的根层级开始。",413)
                s["known"].update(newly_known)
                s["visited"].add(scope)
                s["cache"][scope] = (result,weight)
                while len(s["cache"]) > 16 or sum(n for _,n in s["cache"].values()) > CACHE_BYTES:
                    s["cache"].popitem(last=False)
                return self.payload(token,s,result,False)
        finally:
            with self.lock:
                s["pending"].discard(scope)

    def export_source(self, query):
        """Only the operator-selected, already-opened allowlisted scope may be exported."""
        token, revision, scope = (query.get(k) for k in ("session","revision","scope"))
        if not all(clean_path(v,n) for v,n in ((token,64),(revision,64),(scope,1024))):
            raise LiveError("导出会话参数无效。")
        with self.lock:
            self.recycle()
            s = self.sessions.get(token)
            if not s or s["revision"] != revision:
                raise LiveError("实时会话已失效，请重新打开 KDB。",409)
            if scope not in s["visited"]:
                raise LiveError("请先打开要导出的真实实例。",404)
            return s["dbdir"], scope

    def focus(self,b):
        token,revision,scope,net = (b.get(k) for k in ("session","revision","scope","net"))
        if not all(clean_path(v,n) for v,n in ((token,64),(revision,64),(scope,1024))):
            raise LiveError("实时会话参数无效。")
        if not local_path(scope,net):
            raise LiveError(ERR["bad_focus_net"])
        with self.lock:
            self.recycle()
            s = self.sessions.get(token)
            if not s or s["revision"]!=revision:
                raise LiveError("实时会话已失效，请重新打开 KDB。",409)
            if scope not in s["visited"]:
                raise LiveError("请先进入此已验证层级再查询本地网络。",404)
            if scope in s["pending"] or len(s["pending"])>=2:
                raise LiveError("已有读取在进行，请稍后重试。",429)
            s["pending"].add(scope)
            s["touched"]=monotonic()
            self.sessions.move_to_end(token)
        try:
            path=self.allowed(s["dbdir"])
            if path!=s["path"] or tree_signature(path)!=revision:
                raise LiveError("KDB 已更新，请从实时工作区重新打开。",409)
            if not s["vendor_lock"].acquire(timeout=WORKER_TIMEOUT+2):
                raise LiveError("上一个作用域读取尚未结束；请重试。",504)
            try:
                result,_=self.read(path,s["private"],scope,revision,net=net)
            finally:
                s["vendor_lock"].release()
            return self.payload(token,s,result,False)
        finally:
            with self.lock:
                s["pending"].discard(scope)
