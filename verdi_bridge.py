"""Bounded, read-only Verdi KDB ingestion; no waveform loading."""
from pathlib import Path
import os, re, subprocess, sys, tempfile
from verdi.snapshot import convert

HDL=re.compile(r"[A-Za-z_$][A-Za-z0-9_$]*(?:\[-?\d+\])?(?:\.[A-Za-z_$][A-Za-z0-9_$]*(?:\[-?\d+\])?)*")
MAX_SNAPSHOT=8 * 1024 * 1024

def configured():
    return sys.platform.startswith("linux") and all(os.environ.get(k) for k in ("DIGITAL_CANVAS_KDB_ROOT","VERDI_HOME"))

def unpack(path):
    project, report=convert(path)
    if report["backend"]!="verdi-npi":
        raise ValueError("This import requires a Verdi NPI snapshot, not a mock")
    q=project["verdi_connectivity_pilot"]
    q["report"]=report
    return project

def from_snapshot(snapshot):
    if not isinstance(snapshot,str) or len(snapshot)>MAX_SNAPSHOT:
        raise ValueError("Verdi snapshot limit: 8 MiB")
    with tempfile.TemporaryDirectory(prefix="dc-snapshot-") as tmp:
        p=Path(tmp)/"snapshot.tsv"
        p.write_text(snapshot,encoding="ascii")
        return unpack(p)

def import_kdb(dbdir,root,net,depth=2):
    if not configured():
        raise ValueError("Direct KDB needs Linux/WSL, VERDI_HOME and DIGITAL_CANVAS_KDB_ROOT. On Windows, import an exported .npi.tsv instead.")
    if type(depth) is not int or depth not in (1,2) or not all(isinstance(s,str) and len(s)<=300 and HDL.fullmatch(s) for s in (root,net)):
        raise ValueError("Use a full instance path, a full net path and depth 1 or 2")
    if not net.startswith(root+".") or "." in net[len(root)+1:]:
        raise ValueError("Query net must be local to the selected root")
    if not isinstance(dbdir,str) or not dbdir or len(dbdir)>512:
        raise ValueError("Provide the VCS .daidir path relative to the allowed directory")
    try:
        base=Path(os.environ["DIGITAL_CANVAS_KDB_ROOT"]).resolve(strict=True)
        req=Path(dbdir)
        if req.is_absolute() or ".." in req.parts or base==Path(base.anchor):
            raise ValueError("KDB path must be relative to a non-root, allowed directory")
        src=(base/req).resolve(strict=True)
    except OSError as ex:
        raise ValueError("The configured directory or requested KDB does not exist") from ex
    if not src.is_relative_to(base) or not src.name.endswith(".daidir") or not src.is_dir() or not (src/"simv.kdb").exists():
        raise ValueError("Select a VCS .daidir directory with simv.kdb under the configured root")
    wrapper=Path(__file__).resolve().parent/"verdi"/"run_npi.sh"
    with tempfile.TemporaryDirectory(prefix="dc-kdb-") as tmp:
        out=Path(tmp)/"x.npi.tsv"
        argv=["bash",str(wrapper),"--dbdir",str(src),"--root",root,"--net",net,"--depth",str(depth),"--out",str(out)]
        env={**os.environ,"PYTHONNOUSERSITE":"1"}
        # Some vendor builds resolve ./synopsys_sim.setup. Do not run in the project's own workdir.
        try:
            with (Path(tmp)/"npi.log").open("wb") as log:
                cp=subprocess.run(argv,cwd=tmp,env=env,stdin=subprocess.DEVNULL,stdout=log,stderr=subprocess.STDOUT,timeout=65)
        except subprocess.TimeoutExpired as ex:
            raise ValueError("Verdi NPI timed out after 65 seconds") from ex
        if cp.returncode or not out.is_file():
            with (Path(tmp)/"npi.log").open("rb") as log:
                log.seek(max(0,log.seek(0,2)-2800))
                detail=log.read().decode("utf-8","replace").replace(str(base),"<KDB root>")
            raise ValueError("Verdi could not export the selected KDB:\n"+detail)
        if out.stat().st_size>MAX_SNAPSHOT:raise ValueError("Verdi snapshot is larger than 8 MiB")
        return unpack(out)
