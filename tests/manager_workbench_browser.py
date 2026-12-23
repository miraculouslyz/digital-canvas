"""Real DOM + local server + saved electrical graph. Run with CHROMIUM=/path/to/chrome."""
import copy, json, os, pathlib, sys, tempfile, threading, time, unittest
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import server

class Workbench(unittest.TestCase):
 def test_workbench(self):
  orig=json.loads((ROOT/'examples/manager_demo.canvas.json').read_text())
  mod=orig['design']['modules']['demo_top']
  for p in ('data_in','enable'):mod['cells']['u_clock']['connections'].pop(p)
  mod['cells']['u_other']=copy.deepcopy(mod['cells']['u_clock'])
  orig['positions']['demo_top']['u_other']=[440,190]
  with tempfile.TemporaryDirectory() as tmp:
   file=pathlib.Path(tmp)/'project.json';file.write_text(json.dumps(orig));http=server.app(file,0);th=threading.Thread(target=http.serve_forever,daemon=True);th.start()
   try:
    with sync_playwright() as pw:
     b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or None,headless=True,args=['--no-sandbox','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1360,'height':850});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
     page.goto('http://127.0.0.1:'+str(http.server_port));page.locator('#connectionManager').click();box=page.locator('#portManager')
     if not box.is_visible():
      frame=next(f for f in page.frames if f.url.endswith('/workspace/project'));box=frame.locator('#portManager')
     def db():return json.loads(file.read_text())
     def design():return db()['design']['modules']['demo_top']
     def val(k,p):return design()['cells'][k]['connections'].get(p,[])
     def wait(check):
      for _ in range(200):
       if check():return
       page.wait_for_timeout(25)
      self.fail("condition timed out")
     def settled():
      wait(lambda:box.get_attribute('data-pm-revision')==str(db()['revision']) and box.get_attribute('data-pm-pending') is None)
     def edit(k,v):
      settled()
      entry=box.get_by_label('网络 '+k,exact=True);entry.fill(v);entry.press('Enter')
     def undo():
      settled();before=db()['revision'];page.locator('#undoCanvas').click();wait(lambda:db()['revision']>before);settled()
     edit('u_clock.data_in','data_in');wait(lambda:val('u_clock','data_in')==[2,3,4,5])
     edit('u_clock.data_in','');wait(lambda:not val('u_clock','data_in'))
     edit('u_clock.enable','tmp_wire');wait(lambda:'tmp_wire' in design()['netnames']);undo()
     # Preview selected pair only; both its source and sink remain named as RTL.
     box.get_by_role('button',name='按同名自动互联').click();dlg=page.get_by_role('dialog');dlg.wait_for()
     picks=dlg.get_by_role('checkbox');self.assertGreaterEqual(picks.count(),2)
     for i in range(1,picks.count()):picks.nth(i).uncheck()
     before=copy.deepcopy(design());rev=db()['revision'];dlg.get_by_role('button',name='确认连接').click();wait(lambda:db()['revision']==rev+1);undo();self.assertEqual(design(),before)
     # Two selected pins, a prefix, a single revision and a single Undo.
     for k in ['u_clock.data_in','u_other.enable']:box.get_by_role('checkbox',name='选择 '+k,exact=True).check()
     box.get_by_role('textbox',name='批量端口名前缀').fill('ext_');rev=db()['revision'];box.get_by_role('button',name='批量引出为端口').click()
     wait(lambda:db()['revision']==rev+1);self.assertIn('ext_u_clock_data_in',design()['ports']);self.assertIn('ext_u_other_enable',design()['ports']);undo();self.assertEqual(design(),before)
     box.get_by_role('button',name='连接检查',exact=True).click();row=box.locator('.pm-check-row').filter(has_text='u_clock.data_in');row.get_by_role('button',name='接 1').click();wait(lambda:val('u_clock','data_in')==['1']*4);undo()
     row.get_by_role('button',name='接同名网').click();wait(lambda:val('u_clock','data_in')==[2,3,4,5]);box.get_by_role('button',name='按网络',exact=True).click()
     group=box.locator('.pm-net-group').filter(has=page.locator('summary',has_text='data_in ·'));group.locator('summary').click();group.get_by_role('button',name='u_clock.data_in',exact=True).click()
     self.assertEqual(page.locator('.pm-selected-pin[data-pin="u_clock.data_in"]').count(),1);self.assertFalse(errors,errors);b.close()
   finally:http.shutdown();http.server_close();th.join()
if __name__=='__main__':unittest.main()
