import argparse, copy, json, os, re, shutil, tempfile, threading
from contextlib import contextmanager
from time import monotonic
from uuid import uuid4
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs
import engine as e
import verdi_bridge as vb
from verdi_live import LiveService, LiveError

ROOT=Path(__file__).resolve().parent
def atomic(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    f=tempfile.NamedTemporaryFile(dir=path.parent,delete=False)
    try:
        with f:f.write(data)
        os.replace(f.name,path)
    finally:
        if os.path.exists(f.name):os.unlink(f.name)

def _project_handler(path, port, offline_kdb=None):
    lock=threading.RLock()
    p=json.loads(path.read_text(encoding="utf-8")) if path.exists() else e.blank()
    clipboard={}  # Single ephemeral fragment; never persist or include in exports.
    history=[]
    redo_history=[]
    kdb_exporting=threading.BoundedSemaphore(1)
    from offline_kdb import OfflineUploads
    uploaded_snapshots=OfflineUploads()
    if offline_kdb is None:
        live=LiveService()
    else:
        from offline_kdb import OfflineKdb
        live=OfflineKdb(offline_kdb)
    state_size=path.stat().st_size if path.exists() else len(json.dumps(p).encode())
    history_limit=32
    history_budget=32*1024*1024
    reversible={"/api/ops","/api/source-models"}
    class Handler(BaseHTTPRequestHandler):
        def send(self,data,code=200,kind="application/json",*,workspace_frame=False):
            if isinstance(data,(dict,list)):data=json.dumps(data,ensure_ascii=False).encode()
            self.send_response(code);self.send_header("Content-Type",kind);self.send_header("Content-Length",str(len(data)))
            self.send_header("Cache-Control","no-store");self.send_header("X-Content-Type-Options","nosniff");frame_policy="'self'" if workspace_frame else "'none'"
            self.send_header("Content-Security-Policy",f"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors {frame_policy}; object-src 'none'; base-uri 'none'")
            self.end_headers();self.wfile.write(data)
        def local(self):
            port = self.server.server_port
            host=self.headers.get("Host")
            if host not in (f"127.0.0.1:{port}",f"localhost:{port}"):
                self.send({"error":"Invalid host"},403);return False
            if self.headers.get("Origin") not in (None,f"http://127.0.0.1:{port}",f"http://localhost:{port}"):
                self.send({"error":"Invalid origin"},403);return False
            return True
        def do_GET(self):
            if not self.local():return
            u=urlparse(self.path); a=parse_qs(u.query)
            try:
                if u.path=="/api/verdi-live/status":
                    return self.send({"available":live.available(),"can_mutate":False,
                                      **({"offline":True} if getattr(live,"offline",False) else {})})
                if u.path in ("/","/workspace/verdi","/workspace/project","/workspace-tabs.js","/shortcuts.js","/app.js","/style.css"):
                    fn,typ={"/workspace/verdi":("index.html","text/html; charset=utf-8"),"/workspace/project":("index.html","text/html; charset=utf-8"),"/workspace-tabs.js":("workspace-tabs.js","text/javascript; charset=utf-8"),"/shortcuts.js":("shortcuts.js","text/javascript; charset=utf-8"),"/":("index.html","text/html; charset=utf-8"),"/app.js":("app.js","text/javascript; charset=utf-8"),"/style.css":("style.css","text/css; charset=utf-8")}[u.path]
                    return self.send((ROOT/fn).read_bytes(),kind=typ,workspace_frame=u.path in ("/workspace/verdi","/workspace/project"))
                if u.path.startswith("/ui/"):
                    ui_root=(ROOT/"ui").resolve()
                    rel=u.path[len("/ui/"):]
                    candidate=(ui_root/rel).resolve()
                    if candidate.is_relative_to(ui_root) and candidate.is_file() and candidate.suffix in (".js",".css"):
                        typ="text/javascript; charset=utf-8" if candidate.suffix==".js" else "text/css; charset=utf-8"
                        return self.send(candidate.read_bytes(),kind=typ)
                    return self.send({"error":"Not found"},404)
                with lock:
                    if u.path=="/api/project":return self.send(p)
                    if u.path=="/api/project-export":
                        return self.send(e.project_download(p,a.get("include_source")==["1"]))
                    if u.path=="/api/cell-replacement":
                        import cell_replacement
                        return self.send(cell_replacement.options(e,p,a.get("module",[p["top"]])[0],a.get("cell",[""])[0]))
                    if u.path=="/api/manager-promote":
                        import manager_promote
                        return self.send(manager_promote.preview(e,p,a.get("module",[p["top"]])[0],a.get("cell",[""])[0],a.get("pin",[""])[0],a.get("name",[None])[0]))
                    if u.path=="/api/source":return self.send(e.get_source(p,a.get("module",[p["top"]])[0]))
                    if u.path=="/api/manager/connections":
                        import manager_connections
                        return self.send(manager_connections.connections(p,a.get("module",[p["top"]])[0]))
                    if u.path=="/api/manager/workbench":
                        import manager_workbench
                        return self.send(manager_workbench.view(p,a.get("module",[p["top"]])[0]))
                    if u.path=="/api/manager/checks":
                        import manager_checks
                        return self.send(manager_checks.check_scope(p,a.get("module",[p["top"]])[0]))
                    if u.path=="/api/meta":return self.send({"top":p["top"],"revision":p["revision"],"modules":[k for k,v in p["design"]["modules"].items() if not e.blackbox(v)],"kdb_direct":bool(vb.configured()),"can_undo":bool(history),"can_redo":bool(redo_history),"version":"0.5.3"})
                    if u.path=="/api/view":
                        try:
                            return self.send(e.view(p,a.get("module",[p["top"]])[0],a.get("focus",[""])[0],full=a.get("full")==["1"]))
                        except e.EditorScopeLimit as ex:
                            return self.send(dict(error=str(ex),code="editor_scope_limit",total=ex.total,
                                                  limit=ex.limit,full_limit=e.EDITOR_FULL_LIMIT,can_expand=ex.can_expand),413)
                    if u.path=="/api/hierarchy":return self.send(e.hierarchy(p,a.get("instance",[]),int(a.get("offset",["0"])[0])))
                    if u.path=="/api/trace":return self.send(e.trace(p,a.get("module",[p["top"]])[0],a.get("net",[""])[0],int(a.get("limit",["24"])[0])))
                    if u.path=="/api/verdi-report":return self.send(p.get("verdi_connectivity_pilot",{}).get("report",{}))
                    if u.path=="/api/verilog":q=copy.deepcopy(p)
                    else:return self.send({"error":"Not found"},404)
                mode=a.get("mode",["rtl"])[0]
                if mode=="gates":
                    import structural_export
                    return self.send(structural_export.create(q, a["parts"][0].split(",") if "parts" in a else None, a.get("root",[None])[0]))
                if mode!="rtl":raise ValueError("Unknown Verilog export mode")
                if "parts" in a:
                    import structural_export
                    return self.send(structural_export.create_rtl_parts(q,a["parts"][0].split(","),a.get("root",[None])[0]))
                self.send(e.create_export(q))
            except (ValueError,TypeError,KeyError,OSError) as ex:self.send({"error":str(ex)},400)
        def do_POST(self):
            nonlocal p
            if not self.local():return
            try:
                if self.path=="/api/verdi-live/offline-upload":
                    if self.headers.get_content_type()!="application/zip":
                        return self.send({"error":"需要 Digital Canvas 快照 ZIP 文件。"},415)
                    if self.headers.get("Transfer-Encoding"):
                        return self.send({"error":"需要有效的文件大小。"},411)
                    self.connection.settimeout(15)
                    try:
                        return self.send(uploaded_snapshots.upload(self.rfile,int(self.headers.get("Content-Length","0"))))
                    except LiveError as ex:
                        return self.send({"error":str(ex)},ex.status)
                    finally:self.connection.settimeout(None)
                if self.headers.get_content_type()!="application/json":return self.send({"error":"Expected JSON"},415)
                size=int(self.headers.get("Content-Length","0"))
                if not 0<size<=e.MAX:return self.send({"error":"Payload limit: 64 MiB"},413)
                if self.path.startswith("/api/verdi-live/"):
                    if size > 8192:return self.send({"error":"实时请求超过 8 KiB。"},413)
                    if self.path=="/api/verdi-live/export":
                        if getattr(live,"offline",False):
                            return self.send({"error":"离线工作区不能访问 Verdi 或再次导出 KDB。"},405)
                        query=json.loads(self.rfile.read(size))
                        if not isinstance(query,dict):return self.send({"error":"Expected JSON object"},400)
                        if not kdb_exporting.acquire(blocking=False):
                            return self.send({"error":"另一个快照正在导出。"},429)
                        try:
                            from offline_kdb import export_snapshot
                            dbdir,scope=live.export_source(query)
                            with tempfile.TemporaryDirectory(prefix="canvas-offline-download-") as temp:
                                dest=Path(temp)/"snapshot.zip"
                                export_snapshot(dbdir,scope,dest)
                                self.send_response(200)
                                self.send_header("Content-Type","application/zip")
                                self.send_header("Content-Disposition",'attachment; filename="canvas-kdb-snapshot.zip"')
                                self.send_header("Content-Length",str(dest.stat().st_size))
                                self.send_header("Cache-Control","no-store")
                                self.send_header("X-Content-Type-Options","nosniff")
                                self.end_headers()
                                with dest.open("rb") as stream:
                                    try:shutil.copyfileobj(stream,self.wfile)
                                    except (BrokenPipeError, ConnectionResetError):pass
                            return
                        except LiveError as ex:
                            return self.send({"error":str(ex)},ex.status)
                        finally:
                            kdb_exporting.release()
                    method={"/api/verdi-live/open":live.open,"/api/verdi-live/scope":live.scope,
                            "/api/verdi-live/focus":live.focus}.get(self.path)
                    if not method:return self.send({"error":"实时工作区只支持读取。"},405)
                    query=json.loads(self.rfile.read(size))
                    if not isinstance(query,dict):return self.send({"error":"Expected JSON object"},400)
                    try:
                        if self.path in ("/api/verdi-live/scope","/api/verdi-live/focus"):
                            snap=uploaded_snapshots.open_scope(query,focus=self.path.endswith("/focus"))
                            if snap is not None:return self.send(snap)
                        return self.send(method(query))
                    except LiveError as ex:return self.send({"error":str(ex)},ex.status)
                b=json.loads(self.rfile.read(size))
                def commit(q):
                    nonlocal p,state_size
                    if b.get("revision")!=p["revision"]:raise ValueError("项目已更新，请刷新画布后重试")
                    q["revision"]=p["revision"]+1
                    encoded=json.dumps(q,ensure_ascii=False,separators=(",",":")).encode("utf-8")
                    atomic(path,encoded)
                    if self.path=="/api/undo":
                        history.pop()
                        if state_size<=history_budget:
                            redo_history.append((p,state_size))
                            while len(redo_history)>history_limit or sum(n for _,n in redo_history)>history_budget:
                                redo_history.pop(0)
                    elif self.path=="/api/redo":
                        redo_history.pop()
                        if state_size<=history_budget:
                            history.append((p,state_size))
                            while len(history)>history_limit or sum(n for _,n in history)>history_budget:
                                history.pop(0)
                    elif self.path in reversible and state_size<=history_budget:
                        redo_history.clear()
                        history.append((p,state_size))
                        while len(history)>history_limit or sum(n for _,n in history)>history_budget:
                            history.pop(0)
                    else:
                        # Importing or replacing the whole project starts a fresh history.
                        history.clear()
                        redo_history.clear()
                    if self.path in ("/api/undo","/api/redo") or (self.path=="/api/ops" and any(o.get("op")=="rename_module" for o in b["ops"])):
                        # Captured instance types cannot safely survive a definition rename or history reversal.
                        clipboard.clear()
                    p=q;state_size=len(encoded)
                with lock:
                    if b.get("revision")!=p["revision"]:return self.send({"error":"项目已更新，请刷新画布后重试"},409)
                    if self.path=="/api/undo":
                        if not history:return self.send({"revision":p["revision"],"top":p["top"],"undone":False,"can_undo":False,"can_redo":bool(redo_history)})
                        commit(copy.deepcopy(history[-1][0]))
                        return self.send({"revision":p["revision"],"top":p["top"],"undone":True,"can_undo":bool(history),"can_redo":bool(redo_history)})
                    if self.path=="/api/redo":
                        if not redo_history:return self.send({"revision":p["revision"],"top":p["top"],"redone":False,"can_undo":bool(history),"can_redo":False})
                        commit(copy.deepcopy(redo_history[-1][0]))
                        return self.send({"revision":p["revision"],"top":p["top"],"redone":True,"can_undo":bool(history),"can_redo":bool(redo_history)})
                    if self.path=="/api/copy-cells":
                        from uuid import uuid4
                        clip=e.clip_cells(p,b["module"],b["cells"])
                        key=uuid4().hex;clipboard.clear();clipboard[key]=(b["module"],clip)
                        return self.send({"token":key})
                    if self.path in ("/api/new","/api/project","/api/import","/api/example","/api/verdi-kdb","/api/verdi-snapshot"):
                        clipboard.clear()
                    captured=None
                    if self.path=="/api/ops" and len(b["ops"])==1 and b["ops"][0]["op"]=="paste_cells":
                        captured=clipboard.get(b["ops"][0].get("token"))
                        if not captured or captured[0]!=b["module"]:raise ValueError("剪贴板已失效，请在本模块重新复制")
                    snap=copy.deepcopy(p) if self.path in reversible else None
                result={}
                if self.path=="/api/import":q=e.import_hdl(b["sources"],b.get("libs",[]),b.get("top",""),b.get("source_names"),b.get("lib_info"))
                elif self.path=="/api/source-models":
                    q=snap; result=e.import_model_library(q,b["files"],b.get("group",""))
                    if not result["matched"]: return self.send({"revision":q["revision"],"top":q["top"],**result})
                elif self.path=="/api/verdi-kdb":q=vb.import_kdb(b["dbdir"],b["root"],b["net"],b.get("depth",2))
                elif self.path=="/api/verdi-snapshot":q=vb.from_snapshot(b["snapshot"])
                elif self.path=="/api/example":
                    q=e.import_hdl([(ROOT/"examples/demo.v").read_text()],[(ROOT/"examples/demo.lib").read_text()],"logic_select_demo",["demo.v"])
                    e.bind_model_files(q,[{"file":"demo_cells.v","text":(ROOT/"examples/demo_cells.v").read_text()}])
                    # These two bindings describe the bundled teaching library only.
                    e.bind_symbol(q,"MUX2_X1",{"kind":"MUX"})
                    e.bind_symbol(q,"DFF_X1",{"kind":"DFF"})
                elif self.path=="/api/new":q=e.blank()
                elif self.path=="/api/project":
                    raw=b["project"]
                    if raw.get("version")==1 and "design" in raw:
                        q=e.import_json(raw["design"],raw["top"],False)
                        pos=raw.get("positions",{})
                        if not isinstance(pos,dict):raise ValueError("Invalid positions")
                        for mn,cells in pos.items():
                            if mn not in q["design"]["modules"] or not isinstance(cells,dict):raise ValueError("Invalid module position")
                            for nn,xy in cells.items():
                                if nn not in q["design"]["modules"][mn]["cells"] or not isinstance(xy,list) or len(xy)!=2 or not all(type(a) in (int,float) and -100000<a<1000000 for a in xy):raise ValueError("Invalid cell position")
                        q["positions"]=pos
                        port_pos=raw.get("port_positions",{})
                        if not isinstance(port_pos,dict):raise ValueError("Invalid port positions")
                        for mn,ports in port_pos.items():
                            if mn not in q["design"]["modules"] or not isinstance(ports,dict):raise ValueError("Invalid module port positions")
                            for nn,xy in ports.items():
                                if nn not in q["design"]["modules"][mn]["ports"]:raise ValueError("Unknown port position")
                                e.port_xy(xy)
                        if port_pos:q["port_positions"]=port_pos
                        e.load_visuals(q,raw)
                        if not isinstance(raw.get("symbols",{}),dict) or len(raw.get("symbols",{}))>512:raise ValueError("Invalid symbol library")
                        for cell_type,symbol in raw.get("symbols",{}).items():
                            e.bind_symbol(q,cell_type,symbol)
                        if isinstance(raw.get("verdi_connectivity_pilot"),dict):
                            q["verdi_connectivity_pilot"]=raw["verdi_connectivity_pilot"]
                        annotations=raw.get("source_views",{})
                        groups=raw.get("cell_groups",{})
                        if not isinstance(annotations,dict) or not isinstance(groups,dict):raise ValueError("Invalid project view metadata")
                        for t,record in annotations.items():e.set_source(q,t,record)
                        for t,group in groups.items():
                            m=q["design"]["modules"].get(t)
                            if not m or not e.is_standard_cell(q,m) or not isinstance(group,str) or len(group)>100:raise ValueError("Invalid Liberty group")
                            q.setdefault("cell_groups",{})[t]=group
                    else:q=e.import_json(raw,b.get("top",""))
                elif self.path=="/api/ops":q=(e.paste_cells(snap,b["module"],captured[1],b["ops"][0]["targets"]) if captured else e.apply(snap,b["module"],b["ops"]))
                else:return self.send({"error":"Not found"},404)
                with lock:
                    # A second request may have committed while this one was
                    # validating routes or compiling. Never overwrite its edit.
                    if b.get("revision")!=p["revision"]:return self.send({"error":"项目已更新，请刷新画布后重试"},409)
                    if self.path in reversible and q==p:
                        return self.send({"revision":p["revision"],"top":p["top"],"can_undo":bool(history),"can_redo":bool(redo_history),**result})
                    commit(q);self.send({"revision":q["revision"],"top":q["top"],"can_undo":bool(history),"can_redo":bool(redo_history),**result})
            except e.ImportDiagnostic as ex:self.send({"error":str(ex),"details":ex.details,"locations":ex.locations},400)
            except (ValueError,TypeError,KeyError,OSError,AttributeError) as ex:self.send({"error":str(ex)},400)
    def close():
        uploaded_snapshots.close()
        if getattr(live,"offline",False):
            live.z.close()
    return Handler,close

def app(path, port, offline_kdb=None):
    # Each retained window owns a complete existing handler (model, revision,
    # history, clipboard and KDB state); share only static assets and preferences.
    primary,close_primary=_project_handler(path,port,offline_kdb)
    folder=path.parent/(path.name+".windows")
    slots={}
    gate=threading.RLock()
    class MissingWindow(ValueError): pass
    @contextmanager
    def session(key):
        if not re.fullmatch(r"[0-9a-f]{32}",key):
            raise MissingWindow("无效的工程窗口地址。")
        with gate:
            row=slots.get(key)
            if row is None:
                f=folder/(key+".canvas.json")
                if folder.is_symlink() or not f.is_file() or f.is_symlink():
                    raise MissingWindow("该窗口不存在。请新建工程窗口，再导入保存的工程。")
                if len(slots)>=12:
                    cold=[(v[3],k) for k,v in slots.items() if v[2]==0]
                    if not cold:raise ValueError("多个工程请求正在执行，请稍后重试。")
                    slots.pop(min(cold)[1])[1]()
                handler,close=_project_handler(f,port,offline_kdb)
                row=slots[key]=[handler,close,0,monotonic()]
            row[2]+=1
        try:yield row[0]
        finally:
            with gate:row[2]-=1;row[3]=monotonic()

    class Router(primary):
        def route(self,method):
            if not self.local():return
            if self.path=="/project-windows/new" and method=="do_POST":
                # Allocate a separate backing project for an in-page tab.
                # Keep the same-origin POST guard for both JSON and form callers.
                if self.headers.get("Origin")!="http://"+self.headers["Host"]:
                    return self.send({"error":"需要从当前 Digital Canvas 页面打开窗口。"},403)
                if self.headers.get("Transfer-Encoding") or self.headers.get("Content-Length","0")!="0":
                    return self.send({"error":"Unexpected form body"},400)
                try:
                    folder.mkdir(mode=0o700,parents=True,exist_ok=True)
                    if folder.is_symlink():raise OSError("窗口目录不能是符号链接")
                    key=uuid4().hex
                    atomic(folder/(key+".canvas.json"),json.dumps(e.blank()).encode())
                except OSError as ex:return self.send({"error":"无法建立窗口工程："+str(ex)},500)
                if self.headers.get("Accept")=="application/json":
                    return self.send({"project_window":key},201)
                self.send_response(303)
                self.send_header("Location","/?project-window="+key)
                self.send_header("Cache-Control","no-store")
                self.send_header("Content-Length","0");self.end_headers();return
            if method=="do_GET" and urlparse(self.path).path=="/workspace/project":
                keys=parse_qs(urlparse(self.path).query,keep_blank_values=True).get("project-window",[])
                if len(keys)!=1:return self.send({"error":"无效的工程窗口地址。"},400)
                try:
                    with session(keys[0]):
                        return primary.do_GET(self)
                except MissingWindow as ex:return self.send({"error":str(ex)},404)
                except (ValueError,OSError) as ex:return self.send({"error":str(ex)},400)
            if not self.path.startswith("/w/"):
                return getattr(primary,method)(self)
            match=re.fullmatch(r"/w/([0-9a-f]{32})(/api/[^#]*)",self.path)
            if not match:return self.send({"error":"无效的工程窗口地址。"},400)
            try:
                with session(match[1]) as handler:
                    self.path=match[2]
                    return getattr(handler,method)(self)
            except MissingWindow as ex:return self.send({"error":str(ex)},404)
            except (ValueError,OSError) as ex:return self.send({"error":str(ex)},400)
        def do_GET(self):return self.route("do_GET")
        def do_POST(self):return self.route("do_POST")

    class CanvasServer(ThreadingHTTPServer):
        def server_close(self):
            try:super().server_close()
            finally:
                close_primary()
                with gate:
                    for row in slots.values():row[1]()
    return CanvasServer(("127.0.0.1",port),Router)

if __name__=="__main__":
    ap=argparse.ArgumentParser()
    ap.add_argument("--port",type=int,default=8765)
    ap.add_argument("--project",type=Path,default=Path("projects/current.canvas.json"))
    ap.add_argument("--offline-kdb",type=Path,help="open this portable KDB snapshot in the Verdi tab")
    ns=ap.parse_args()
    print(f"Digital Canvas 0.5.3 · http://127.0.0.1:{ns.port}",flush=True)
    with app(ns.project.resolve(),ns.port,ns.offline_kdb) as httpd:
        httpd.serve_forever()
