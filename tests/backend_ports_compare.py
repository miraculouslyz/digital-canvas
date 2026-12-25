"""Compare two local Digital Canvas release trees on synthetic interconnects.
python tests/backend_ports_compare.py /path/to/0.5.6 [--repeats 5]
Timings cover localhost HTTP including response transfer, not DOM paint.
"""
import argparse
import contextlib
import hashlib
import json
from pathlib import Path
import socket
import statistics
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.request import urlopen, Request


def design(size, high_io):
    # Pinned outputs/inputs: total top ports = 2*size (wide package boundary)
    # or 2 (ordinary chain). Chain wire aliases share the same bit IDs.
    m = {"attributes": {}, "cells": {}, "ports": {}, "netnames": {}}
    for j in range(size):
        a, y = (2*j+2, 2*j+3) if high_io else (j+2, j+3)
        for label, bit, d, external in (
            (f"a{j}", a, "input", high_io or j == 0),
            (f"z{j}", y, "output", high_io or j+1 == size),
        ):
            m["netnames"][label] = {"bits": [bit], "hide_name": 0, "attributes": {}}
            if external:
                m["ports"][label] = {"direction": d, "bits": [bit]}
        m["cells"][f"u{j}"] = {"type": "DCV_NOT", "connections": {"A": [a], "Y": [y]}}
    return {"version": 1, "revision": 0, "top": "top", "positions": {},
            "design": {"modules": {"top": m}}}


def api(base, path, payload=None):
    req = Request(base + "/api/" + path,
                  data=json.dumps(payload).encode() if payload is not None else None,
                  headers={"Content-Type": "application/json"})
    t0 = time.perf_counter()
    with urlopen(req, timeout=50) as response:
        data = response.read()
    return (time.perf_counter()-t0)*1e3, data


def object_get(base, path):
    return json.loads(api(base, path)[1])


@contextlib.contextmanager
def launch(root, project):
    # Create a separate loopback-only server; never use a current project.
    with tempfile.TemporaryDirectory() as td:
        file = Path(td) / "generated.canvas.json"
        file.write_text(json.dumps(project))
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        base = f"http://127.0.0.1:{port}"
        proc = subprocess.Popen([sys.executable, "-B", "server.py", "--port", str(port),
                                 "--project", str(file)], cwd=root,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(100):
                if proc.poll() is not None: raise RuntimeError("server startup failed")
                try:
                    object_get(base, "meta")
                    break
                except URLError:
                    time.sleep(.05)
            else: raise RuntimeError("server startup timed out")
            yield base
        finally:
            proc.terminate()
            proc.wait(timeout=10)


def edit(base, path, **kwargs):
    revision = object_get(base, "meta")["revision"]
    elapsed, raw = api(base, path, {"revision": revision, **kwargs})
    result = json.loads(raw)
    assert result["revision"] == revision+1
    return elapsed


def without_rev(p):
    return {k:v for k,v in p.items() if k != "revision"}


def compare(baseline, candidate, n, high_io, repeats):
    p = design(n, high_io)
    path = "view?module=top&full=1"
    operation = []
    # Exact pattern issued by the frontend batch port form (64 port/move pairs).
    for i in range(64):
        operation += [{"op": "port", "name": f"new_{i}", "direction": "input", "width": 8, "range": "[15:8]"},
                      {"op": "move_port", "port": f"new_{i}", "x": 100, "y": 45+i*48}]
    with launch(baseline,p) as a, launch(candidate,p) as b:
        bases = [a,b]
        starts = [object_get(s,"project") for s in bases]
        assert starts[0] == starts[1]
        view_time, edit_time = [[],[]], [[],[]]
        for iteration in range(repeats + 1):
            bodies = []
            edited = []
            for i in ([0,1] if iteration % 2 == 0 else [1,0]):
                t, data = api(bases[i], path)
                bodies.append(hashlib.sha256(data).hexdigest())
                if iteration: view_time[i].append(t)
                t = edit(bases[i], "ops", module="top", ops=operation)
                if iteration: edit_time[i].append(t)
                current = object_get(bases[i], "project")
                edited.append(current)
                edit(bases[i], "undo")
                assert without_rev(object_get(bases[i], "project")) == without_rev(starts[i])
            assert bodies[0] == bodies[1], "view JSON differs"
            assert edited[0] == edited[1], "saved electrical or display data differs"
        # Redo, mixed mutation and failed transaction must behave identically.
        for s in bases:
            edit(s,"redo")
            edit(s,"ops",module="top",ops=[
                {"op":"port","name":"scratch","direction":"input","width":64},
                {"op":"remove_port","port":"scratch"},
                {"op":"port","name":"last","direction":"input","width":1},
                {"op":"move_port","port":"last","x":-100,"y":20},
                {"op":"net","name":"lastnet","width":2}])
            before=object_get(s,"project")
            try:
                api(s,"ops",{"revision":before["revision"], "module":"top", "ops":[
                    {"op":"net","name":"aborted","width":8},
                    {"op":"port","name":"last","width":1,"direction":"input"}]})
            except HTTPError as exc: assert exc.code==400
            else: raise AssertionError("duplicate reached commit")
            assert object_get(s,"project")==before
        assert object_get(a,"project")==object_get(b,"project")
        assert api(a,"view?module=top&focus=u1")[1] == api(b,"view?module=top&focus=u1")[1]
        if n>600:
            for s in bases:
                try:api(s,"view?module=top")
                except HTTPError as exc:assert exc.code==413
                else:raise AssertionError("scope limit changed")
        def summary(xs):
            return {"baseline_ms":round(statistics.median(xs[0]),3),"candidate_ms":round(statistics.median(xs[1]),3),
                    "speedup":round(statistics.median(xs[0])/statistics.median(xs[1]),2),
                    "samples_ms":[[round(z,3) for z in x] for x in xs]}
        return {"cells":n,"ports":n*2 if high_io else 2,"view":summary(view_time),"ops64":summary(edit_time),
                "checks":"identical view bytes; equal project/undo/redo/mixed ops; failure atomic; focused view identical"}


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("baseline",type=Path)
    parser.add_argument("--candidate",type=Path,default=Path(__file__).resolve().parents[1])
    parser.add_argument("--sizes",type=int,nargs="+",default=[100,500,1500])
    parser.add_argument("--repeats",type=int,default=5)
    args=parser.parse_args()
    for n in args.sizes:
        for high_io in (False, True):
            print(json.dumps(compare(args.baseline.resolve(),args.candidate.resolve(),n,high_io,args.repeats)),flush=True)
