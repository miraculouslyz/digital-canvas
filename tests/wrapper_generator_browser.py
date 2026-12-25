"""Real Chromium workflow against a synthetic local project, no commercial tool required."""
import copy,json,os,pathlib,sys,tempfile,threading,unittest
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import server
class WrapperGenerator(unittest.TestCase):
 def test_generator(self):
  original=json.loads((ROOT/'examples/manager_demo.canvas.json').read_text())
  modules=original['design']['modules']
  modules['source']={'ports':{'channel':{'direction':'output','bits':[2,3,4,5]},'ready_o':{'direction':'output','bits':[6]}},'cells':{},'netnames':{},'attributes':{}}
  modules['sink']={'ports':{'channel':{'direction':'input','bits':[2,3,4,5]},'ctrl':{'direction':'input','bits':[6]},'ready_i':{'direction':'input','bits':[7]}},'cells':{},'netnames':{},'attributes':{}}
  with tempfile.TemporaryDirectory() as tmp:
   path=pathlib.Path(tmp)/'synthetic.canvas.json';path.write_text(json.dumps(original));http=server.app(path,0);th=threading.Thread(target=http.serve_forever,daemon=True);th.start()
   try:
    with sync_playwright() as pw:
     b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
     page=b.new_page(viewport={'width':1600,'height':950});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
     page.goto('http://127.0.0.1:'+str(http.server_port))
     def db():return json.loads(path.read_text())
     def wrapper():return db()['design']['modules']['my_wrap']
     def wait(fn):
      for _ in range(250):
       if fn():return
       page.wait_for_timeout(30)
      self.fail('timed out')
     page.locator('[data-scope-cell="u_clock"]').wait_for();page.locator('#createWrapper').click()
     dlg=page.locator('dialog.wrapper-dialog[open]')
     dlg.get_by_label('Wrapper 模块名',exact=True).fill('my_wrap')
     for t in ['source','sink']:dlg.get_by_role('checkbox',name='选择模块 '+t,exact=True).check()
     before=db()['revision'];dlg.get_by_role('button',name='创建并打开',exact=True).click()
     wait(lambda:db()['revision']==before+1 and page.locator('#title').inner_text()=='my_wrap')
     self.assertEqual(db()['top'],original['top']);self.assertEqual(set(wrapper()['cells']),{'u_source','u_sink'})
     self.assertTrue(all(not any(c['connections'].values()) for c in wrapper()['cells'].values()))
     box=page.locator('#portManager')
     def settled():wait(lambda:box.get_attribute('data-pm-revision')==str(db()['revision']) and box.get_attribute('data-pm-pending') is None)
     settled()
     # Make one connection directly on the schematic using real pointer events.
     page.locator('#managerBar').click()
     page.locator('#fit').click()
     page.locator('#wire').click()
     def terminal(ref):
      return page.locator('[data-pin="'+ref+'"] [data-role=terminal-mark]').evaluate("e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}")
     start=db()['revision']
     page.mouse.click(*terminal('u_source.ready_o'))
     page.mouse.click(*terminal('u_sink.ready_i'))
     wait(lambda:db()['revision']==start+1)
     self.assertEqual(wrapper()['cells']['u_source']['connections']['ready_o'],wrapper()['cells']['u_sink']['connections']['ready_i'])
     page.locator('#managerBar').click();settled()
     # User-initiated smart match preview is nonmutating; cancellation leaves zero connections.
     box.get_by_role('button',name='按同名自动互联',exact=True).click()
     md=page.locator('dialog.pm-batch-dialog[open]')
     md.get_by_text('u_source.channel → u_sink.channel',exact=False).wait_for()
     rev=db()['revision'];md.get_by_role('button',name='取消',exact=True).click();self.assertEqual(db()['revision'],rev)
     box.get_by_role('button',name='按同名自动互联',exact=True).click()
     md.get_by_role('button',name='确认连接',exact=True).click()
     wait(lambda:db()['revision']==rev+1);settled()
     old=copy.deepcopy(wrapper());self.assertEqual(old['cells']['u_source']['connections']['channel'],old['cells']['u_sink']['connections']['channel'])
     # Promote the connected sink as an output, and disconnected control as input.
     box.get_by_role('button',name='引出 Wrapper 端口',exact=True).click()
     dlg.get_by_role('checkbox',name='引出 u_sink.channel',exact=True).check()
     dlg.get_by_label('位段 u_sink.channel',exact=True).fill('3:2')
     dlg.get_by_label('端口名 u_sink.channel',exact=True).fill('tap')
     dlg.get_by_role('checkbox',name='引出 u_sink.ctrl',exact=True).check()
     dlg.get_by_label('端口名 u_sink.ctrl',exact=True).fill('control')
     dlg.get_by_role('button',name='预览引出',exact=True).click()
     dlg.get_by_text('tap · output',exact=False).wait_for()
     dlg.get_by_text('control · input',exact=False).wait_for()
     rev=db()['revision'];dlg.get_by_role('button',name='确认引出',exact=True).click();wait(lambda:db()['revision']==rev+1)
     current=wrapper();self.assertEqual(current['ports']['tap']['direction'],'output');self.assertEqual(current['ports']['control']['direction'],'input')
     self.assertEqual(current['cells']['u_source']['connections']['channel'],old['cells']['u_source']['connections']['channel'])
     self.assertEqual(current['cells']['u_sink']['connections']['channel'],old['cells']['u_sink']['connections']['channel'])
     rev=db()['revision'];page.locator('#undoCanvas').click();wait(lambda:db()['revision']==rev+1);self.assertEqual(wrapper(),old)
     rev=db()['revision'];page.locator('#redoCanvas').click();wait(lambda:db()['revision']==rev+1);self.assertEqual(wrapper(),current)
     self.assertEqual(db()['top'],original['top']);self.assertFalse(errors,errors);b.close()
   finally:http.shutdown();http.server_close();th.join()
if __name__=='__main__':unittest.main()
