"""Integrated shell + offline settings smoke. Starts an isolated, temporary project."""
import json,os,socket,subprocess,tempfile,time,sys
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]

def main():
    with tempfile.TemporaryDirectory() as t:
        project=Path(t)/'blank.json'
        with socket.socket() as s:
            s.bind(('127.0.0.1',0));port=s.getsockname()[1]
        version=(ROOT/'VERSION').read_text().strip();base='http://127.0.0.1:'+str(port)
        with subprocess.Popen(['./start.sh','--port',str(port),'--project',str(project)],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL) as proc:
            try:
                for _ in range(180):
                    try:
                        with urlopen(base+'/api/meta',timeout=1) as r: meta=json.load(r)
                        break
                    except OSError: time.sleep(.1)
                else: raise RuntimeError('local service did not start')
                assert meta['version']==version
                with sync_playwright() as pw:
                    br=pw.chromium.launch(executable_path=os.environ['CHROMIUM'])
                    try:
                        pg=br.new_page(viewport={'width':1440,'height':900});errs=[]
                        pg.on('pageerror',lambda e:errs.append(str(e)))
                        pg.goto(base,wait_until='domcontentloaded')
                        pg.locator('#settings').click(); pg.locator('#doctorCheck').click()
                        pg.locator('#doctorResult').get_by_text('Graphviz dot',exact=False).first.wait_for()
                        with pg.expect_download() as event: pg.locator('#doctorDownload').click()
                        dest=Path(t)/'report.json';event.value.save_as(dest)
                        report=json.loads(dest.read_text())
                        assert report['mode']=='discovery' and report['version']==version and pg.locator('.ver-pill').first.text_content()==version
                        assert {'yosys','dot','live-kdb','snapshot'}=={r['id'] for r in report['tools']}
                        assert 'blank.json' not in dest.read_text() and t not in dest.read_text()
                        assert all(r.get('elapsed_ms') is None for r in report['tools']) and not errs,errs
                    finally: br.close()
                with urlopen(base+'/api/meta') as r: assert json.load(r)==meta
                assert not project.exists()
                print('PASS',version,'Linux start.sh /api/meta; Chromium Settings → inspect → download; passive/private and revision unchanged')
            finally:proc.terminate()
if __name__=='__main__':main()
