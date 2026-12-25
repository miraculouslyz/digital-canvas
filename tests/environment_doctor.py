"""Run with python3 -B tests/environment_doctor.py (no real designs or EDA needed)."""
import io,json,os,shutil,subprocess,sys,tempfile,threading,time,unittest
from contextlib import redirect_stderr
from pathlib import Path
from urllib.request import urlopen
from urllib.error import HTTPError
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import canvas_doctor as d
import server

class DoctorTest(unittest.TestCase):
    def test_uninstalled_vs_invalid_and_precedence(self):
        with patch.dict(os.environ,{"PATH":""},clear=True):
            self.assertEqual(d.command("yosys")[1],"missing")
            with patch.dict(os.environ,{"DIGITAL_CANVAS_YOSYS":str(ROOT/"never-installed")}):
                for tool in ("yosys","dot"):
                    self.assertEqual(d.command(tool)[1],"invalid" if tool=="yosys" else "missing")
            with patch.dict(os.environ,{"DIGITAL_CANVAS_YOSYS":"./bin/yosys"}):
                self.assertEqual(d.command("yosys")[1],"invalid")
            with patch.dict(os.environ,{"DIGITAL_CANVAS_DOT":""}):
                self.assertEqual(d.command("dot")[1],"invalid")
            with patch("shutil.which",side_effect=lambda name: name if name in ("yosys","yowasp-yosys") else None):
                self.assertEqual(d.command("yosys"),("yosys","found","PATH"))
                with patch.dict(os.environ,{"DIGITAL_CANVAS_YOSYS":"not-on-path"}):
                    self.assertEqual(d.command("yosys")[1],"invalid")
            with patch("shutil.which",side_effect=lambda name:"/test/yowasp-yosys" if name=="yowasp-yosys" else None):
                self.assertEqual(d.command("yosys")[0],"/test/yowasp-yosys")

    def test_passive_no_launch_no_sensitive_paths(self):
        with patch.dict(os.environ,{"DIGITAL_CANVAS_KDB_ROOT":"/private/chip-xyz","VERDI_HOME":"/private/vendor","DIGITAL_CANVAS_YOSYS":sys.executable}),patch("canvas_doctor.probe",side_effect=AssertionError("no probe expected")):
            report=d.report()
        raw=json.dumps(report)
        self.assertEqual(report["mode"],"discovery")
        self.assertNotIn("chip-xyz",raw);self.assertNotIn("/private/vendor",raw);self.assertNotIn(sys.executable,raw)
        self.assertEqual(report["tools"][0]["state"],"found")
        self.assertEqual(report["tools"][2]["state"],"configured" if sys.platform.startswith("linux") else "inactive")
        self.assertEqual(report["tools"][3]["state"],"offline")

    def test_verify_waits_for_actual_output(self):
        # A zero return code alone (or a fixed version string) must not pass verification.
        with patch("subprocess.run",return_value=subprocess.CompletedProcess([],0)):
            self.assertEqual(d.probe("dot","ignored")[0],"failed")
            self.assertEqual(d.probe("yosys","ignored")[0],"failed")
        with patch("subprocess.run",side_effect=subprocess.TimeoutExpired("test",50)):
            self.assertEqual(d.probe("yosys","ignored")[0],"timeout")
        with patch("subprocess.run",side_effect=PermissionError()):
            self.assertEqual(d.probe("dot","ignored")[0],"failed")
        def fake_success(argv,**kwargs):
            tiny=Path(kwargs["cwd"])/"tiny.json"
            m={"ports":{"a":{"bits":[2]},"b":{"bits":[3]},"y":{"bits":[4]}},
               "cells":{"bad":{"type":"$and","connections":{"A":[2],"B":[2],"Y":[4]}}}}
            tiny.write_text(json.dumps({"modules":{"tiny":m}}))
            return subprocess.CompletedProcess(argv,0)
        with patch("subprocess.run",side_effect=fake_success):
            self.assertEqual(d.probe("yosys","ignored")[0],"failed")

    def test_cli_script_entry_point(self):
        with tempfile.TemporaryDirectory() as tmp:
            env={**os.environ,"PATH":tmp,"DIGITAL_CANVAS_YOSYS":"absent-command","DIGITAL_CANVAS_DOT":"absent-command"}
            p=subprocess.run([sys.executable,"-B",str(ROOT/"canvas_doctor.py"),"--verify","--json"],env=env,capture_output=True)
            self.assertEqual(p.returncode,1)
            self.assertEqual([r["state"] for r in json.loads(p.stdout)["tools"][:2]],["invalid","invalid"])
            self.assertNotIn(tmp,p.stdout.decode())

    def test_real_settings_http_and_unchanged_project(self):
        with tempfile.TemporaryDirectory() as tmp,redirect_stderr(io.StringIO()):
            project=Path(tmp)/"unshared-project-name.canvas.json"
            project.write_text(json.dumps(server.e.blank()),encoding="utf-8")
            before=project.read_bytes()
            with server.app(project,0) as http:
                thr=threading.Thread(target=http.serve_forever,daemon=True);thr.start()
                try:
                    base=f"http://127.0.0.1:{http.server_port}"
                    def get(path):
                        with urlopen(base+path,timeout=3) as resp:return resp.read()
                    settings=get("/").decode();script=get("/app.js").decode()
                    self.assertIn('id="doctorCheck"',settings);self.assertIn("mountEnvironmentDoctor(document",script)
                    self.assertIn("export function mountEnvironmentDoctor",get("/ui/environment-doctor.js").decode())
                    summary=json.loads(get("/api/meta"))
                    with patch("canvas_doctor.probe",side_effect=AssertionError("HTTP must remain passive")):
                        env=json.loads(get("/api/environment?verify=1"))
                    self.assertEqual(env["mode"],"discovery")
                    self.assertEqual(env["version"],summary["version"])
                    self.assertNotIn(project.name,json.dumps(env))
                    self.assertEqual(summary,json.loads(get("/api/meta")))
                    self.assertEqual(before,project.read_bytes())
                finally:http.shutdown();thr.join(timeout=3)
if __name__=="__main__":unittest.main(verbosity=2)
