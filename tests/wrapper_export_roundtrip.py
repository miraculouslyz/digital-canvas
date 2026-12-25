"""Real Yosys -> bound Canvas project -> wrapper ops -> Verilog -> re-elaboration."""
import base64, copy, io, json, sys, tempfile, threading, unittest, zipfile
from pathlib import Path
from urllib import request
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e, server

RTL = """
module Producer(input [0:3] feed, output [0:3] data);
  assign data = ~feed;
endmodule
module Consumer(input [0:3] data, output [0:3] result);
  assign result = data;
endmodule
module Original(input [0:3] x, output [0:3] y);
  wire [0:3] w;
  Producer a(.feed(x),.data(w));
  Consumer b(.data(w),.result(y));
endmodule
"""

class Export(unittest.TestCase):
 def test_bound_and_reelaborated(self):
  with tempfile.TemporaryDirectory() as tmp:
   d=Path(tmp); file=d/'original.canvas.json'; work=d/'working.json'
   orig=e.import_hdl([RTL],[],'Original',['anonymous.v'])
   file.write_text(json.dumps(e.project_download(orig,True)))
   http=server.app(work,0);t=threading.Thread(target=http.serve_forever,daemon=True);t.start()
   base='http://127.0.0.1:'+str(http.server_port)
   def api(path,obj=None):
    req=request.Request(base+path,data=None if obj is None else json.dumps(obj).encode(),headers={'Origin':base,'Content-Type':'application/json'})
    with request.urlopen(req) as r:return json.load(r)
   def ops(mod,*operations):
    return api('/api/ops',dict(revision=api('/api/meta')['revision'],module=mod,ops=list(operations)))
   try:
    bound=api('/api/project',dict(revision=0,local_path=str(file)))['project_id']
    mod='Generated'; label=lambda c,p:dict(kind='pin',cell=c,pin=p)
    ops('Original',dict(op='wrapper_create',name=mod,instances=[dict(type='Producer',name='u_src'),dict(type='Consumer',name='u_sink')]))
    w=api('/api/manager/workbench?module='+mod)
    self.assertEqual([v['name'] for v in w['matches']],['data'])
    ops(mod,dict(op='manager_match',source=label('u_src','data'),target=label('u_sink','data')))
    middle=copy.deepcopy(api('/api/project')['design']['modules'][mod]['cells'])
    items=[dict(**label('u_src','feed'),name='stim'),dict(**label('u_sink','result'),name='value'),
           dict(**label('u_sink','data'),selection=[1,2],name='tap'),dict(kind='net',net='data',selection=[1,2])]
    prev=api('/api/wrapper/preview',dict(revision=api('/api/meta')['revision'],module=mod,items=items))
    self.assertEqual(prev['deduplicated'],1)
    ops(mod,dict(op='wrapper_promote',items=items))
    data=api('/api/project');m=data['design']['modules'][mod]
    self.assertEqual(set(m['ports']),{'stim','value','tap'})
    for n in ('u_src','u_sink'):self.assertEqual(m['cells'][n]['connections']['data'],middle[n]['connections']['data'])
    self.assertEqual(data['top'],'Original')
    self.assertEqual(api('/api/meta')['project_id'],bound)
    self.assertNotIn(mod,json.loads(file.read_text())['design']['modules'])
    api('/api/project-save-original',dict(revision=data['revision'],project_id=bound))
    saved=json.loads(file.read_text());self.assertEqual(saved['design']['modules'][mod],m)
    self.assertEqual(saved['design']['modules']['Original'],data['design']['modules']['Original'])
    top=api('/api/verilog?mode=rtl&parts=top&root='+mod);self.assertIn('module Generated',top['verilog']);self.assertNotIn('module Original',top['verilog'])
    archive=api('/api/verilog?mode=rtl&parts=top,children&root='+mod)
    with zipfile.ZipFile(io.BytesIO(base64.b64decode(archive['zip_b64']))) as z:
     (d/'export.v').write_text('\n'.join(z.read(n).decode() for n in z.namelist() if n.endswith('.v')))
    e.yosys('read_verilog -noautowire export.v; hierarchy -check -top Generated; proc; check -assert; write_json reread.json',d)
    rebuilt=json.loads((d/'reread.json').read_text())['modules'][mod]
    self.assertEqual(rebuilt['cells']['u_src']['type'],'Producer')
    self.assertEqual(rebuilt['cells']['u_sink']['type'],'Consumer')
    self.assertEqual(middle['u_sink']['connections']['data'],m['cells']['u_sink']['connections']['data'])
    conn=lambda c,p:rebuilt['cells'][c]['connections'][p]
    ports=rebuilt['ports']
    self.assertEqual(conn('u_src','feed'),ports['stim']['bits']);self.assertEqual(conn('u_sink','result'),ports['value']['bits'])
    self.assertEqual(conn('u_src','data'),conn('u_sink','data'))
    self.assertEqual(ports['tap']['bits'],conn('u_src','data')[1:3]);self.assertEqual(ports['tap']['direction'],'output')
    self.assertEqual(e.port_range(ports['tap']),[1,2]);self.assertEqual(e.port_range(ports['stim']),[0,3])
   finally:http.shutdown();http.server_close();t.join()
if __name__=='__main__': unittest.main()
