"""Offline smoke test of HTTP + actual live worker, with an invented pynpi API.
No real design or vendor software. Does not grant access to a remote service.
Run with Python 3.11+ on Linux.
"""
import errno
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import unittest
from contextlib import contextmanager
from http.client import HTTPConnection
from pathlib import Path
from unittest.mock import patch

BASE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASE))
import server

@contextmanager
def configured():
    with tempfile.TemporaryDirectory() as d:
        work = Path(d)
        allowed = work/'allowed'
        marker = allowed/'simv.daidir'/'simv.kdb'
        marker.parent.mkdir(parents=True)
        marker.write_bytes(b'SYNTHETIC')
        home = work/'vendor_STUB'
        pkg = home/'share'/'NPI'/'python'
        pkg.mkdir(parents=True)
        shutil.copyfile(BASE/'tests'/'fixtures'/'offline_demo_pynpi.py', pkg/'pynpi.py')
        # No commercial environment, tokens, libraries, or credentials inherited.
        env = dict(PATH=os.defpath, VERDI_HOME=str(home), DIGITAL_CANVAS_KDB_ROOT=str(allowed),
                   NPI_PYTHON=sys.executable, PYTHONDONTWRITEBYTECODE='1', TMPDIR=str(work))
        # server's python3 on PATH must match supported host Python; do not override libc.
        env['PATH'] = str(Path(sys.executable).parent) + os.pathsep + os.defpath
        with patch.dict(os.environ, env, clear=True): yield work, marker

@contextmanager
def serving(work):
    # Server guards Host using its supplied port. Reserve/probe localhost and
    # retry if another local process claimed that port before the bind.
    live = server.LiveService()  # Same real service; retain for explicit fixture cleanup.
    for _ in range(10):
        with socket.socket() as probe:
            probe.bind(('127.0.0.1',0))
            port = probe.getsockname()[1]
        try:
            with patch.object(server,'LiveService',return_value=live):
                srv = server.app(work/'unused.canvas.json',port)
            break
        except OSError as err:
            if err.errno != errno.EADDRINUSE: raise
    else: raise RuntimeError('未找到临时回环端口')
    thread = threading.Thread(target=srv.serve_forever,daemon=True)
    thread.start()
    def call(endpoint, data=None):
        conn=HTTPConnection('127.0.0.1',port,timeout=15)
        try:
            conn.request('GET' if data is None else 'POST','/api/verdi-live/'+endpoint,
                         None if data is None else json.dumps(data),
                         {} if data is None else {'Content-Type':'application/json'})
            response=conn.getresponse()
            return response.status,json.loads(response.read())
        finally: conn.close()
    try: yield call
    finally:
        srv.shutdown(); thread.join(timeout=3); srv.server_close()
        for token in list(live.sessions): live.discard(token)

@unittest.skipUnless(sys.platform.startswith('linux'),'Linux live service only')
class Offline(unittest.TestCase):
    def check_env(self,*args):
        return subprocess.run(['bash',str(BASE/'verdi'/'check_live_env.sh'),*args],
                              capture_output=True,text=True,timeout=10)
    def test_preflight(self):
        with configured():
            self.assertEqual(self.check_env('--probe-npi').returncode,0)
            with patch.dict(os.environ,{'NPI_PYTHON':'/missing/npi'}):
                self.assertNotEqual(self.check_env('--probe-npi').returncode,0)
            with patch.dict(os.environ,{'DIGITAL_CANVAS_KDB_ROOT':'/'}):
                self.assertNotEqual(self.check_env().returncode,0)
            with patch.dict(os.environ,{'DIGITAL_CANVAS_PORT':'65536'}):
                self.assertNotEqual(self.check_env().returncode,0)
            with patch.dict(os.environ,{'DIGITAL_CANVAS_KDB_CACHE_MIB':'0'}):
                self.assertNotEqual(self.check_env().returncode,0)
            with patch.dict(os.environ,{'VERDI_HOME':''}):
                self.assertNotEqual(self.check_env().returncode,0)
    def test_linux_wrapper_bytes(self):
        for p in (BASE/'verdi').glob('*.sh'):
            self.assertNotIn(b'\r\n',p.read_bytes(),str(p))
    def test_real_http_and_private_worker(self):
        with configured() as (work,marker), serving(work) as call:
            self.assertEqual(call('status'),(200,{'available':True,'can_mutate':False}))
            body={'dbdir':'simv.daidir','root':'demo'}
            self.assertEqual(call('open',{**body,'root':'missing'})[0],404)
            status,root=call('open',body)
            self.assertEqual(status,200,root)
            self.assertEqual([x['scope'] for x in root['entries']],['demo.stage'])
            req={'session':root['session'],'revision':root['revision'],'scope':'demo.stage'}
            status,stage=call('scope',req)
            self.assertEqual(status,200,stage)
            self.assertEqual(stage['view']['cells'][0]['rtl_symbol']['kind'],'AND')
            self.assertEqual(stage['report']['edges'],3)
            self.assertEqual(call('scope',req)[1]['cached'],True)
            self.assertEqual(call('scope',{**req,'scope':'demo.fake'})[0],404)
            self.assertEqual(call('scope',{**req,'revision':'0000'})[0],409)
            self.assertEqual(call('write',req)[0],405)
            self.assertEqual(marker.read_bytes(),b'SYNTHETIC')
            marker.write_bytes(b'SYNTHETIC_RECOMPILE')
            self.assertEqual(call('scope',req)[0],409)
            self.assertFalse((work/'unused.canvas.json').exists())

if __name__=='__main__': unittest.main(verbosity=2)
