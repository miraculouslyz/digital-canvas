import copy,json,sys,tempfile,threading,unittest
from pathlib import Path
from urllib import request,error
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e, manager_promote as mp, server

def design():
    p=e.blank();m=p['design']['modules'];m['wrap']=e.pad();m['leaf']=e.pad()
    m['leaf']['ports']={'D':{'direction':'input','bits':[2,3],'upto':1,'offset':4,'signed':1},'Y':{'direction':'output','bits':[7]},'IO':{'direction':'inout','bits':[8]}}
    for mn in ('leaf',):
        for k,a in m[mn]['ports'].items():m[mn]['netnames'][k]={**{x:y for x,y in a.items() if x!='direction'},'attributes':{},'hide_name':0}
    def cell(t,con):return dict(type=t,connections=con,port_directions={},parameters={},attributes={},hide_name=0)
    m['wrap']['cells']['u']=cell('leaf',{'D':[],'Y':[7],'IO':[]})
    m['wrap']['cells']['sink']=cell('DCV_BUF',{'A':[7],'Y':[8]})
    m['wrap']['netnames']['data']={'bits':[7],'hide_name':0,'attributes':{'my_marker':'keep'}}
    m['top']['cells']['w0']=cell('wrap',{});m['top']['cells']['w1']=cell('wrap',{})
    return p

class Promotion(unittest.TestCase):
    def setUp(self):self.p=design();self.m=self.p['design']['modules']['wrap']
    def preview(self,k,n=None):return mp.preview(e,self.p,'wrap','u',k,n)
    def apply(self,k,n=None):return mp.promote(e,self.p,'wrap','u',k,n)
    def test_bus(self):
        base=copy.deepcopy(self.p);r=self.preview('D');self.assertEqual(self.p,base)
        self.assertEqual((r['parents'],r['range'],r['width'],r['direction']),(2,[4,5],2,'input'))
        self.apply('D');self.assertEqual(self.m['ports']['u_D'],dict(direction='input',bits=[9,10],upto=1,offset=4,signed=1))
        self.assertEqual(self.p['design']['modules']['top'],base['design']['modules']['top'])
    def test_output_reuse_and_idempotence(self):
        old=copy.deepcopy(self.m);r=self.apply('Y');self.assertEqual(r['name'],'data')
        self.assertEqual(self.m['cells'],old['cells']);self.assertEqual(self.m['netnames'],old['netnames'])
        expected=copy.deepcopy(self.p);self.assertEqual(self.apply('Y')['action'],'existing');self.assertEqual(self.p,expected)
    def test_inout(self):self.assertEqual(self.apply('IO')['direction'],'inout')
    def test_collision_and_driver(self):
        for n in ('data','wire','u','bad name','__proto__'):
            with self.assertRaises(ValueError):self.apply('D',n)
        self.m['cells']['u']['connections']['D']=[7,8]
        self.m['netnames']['word']={'bits':[7,8]}
        with self.assertRaisesRegex(ValueError,'驱动'):self.apply('D')
    def test_mapping(self):
        for v in ([7],[8,8],['1',8],[7,8]):
            self.m['cells']['u']['connections']['D']=v;copy0=copy.deepcopy(self.p)
            with self.assertRaises(ValueError):self.apply('D')
            self.assertEqual(self.p,copy0)
    def test_read_only(self):
        self.p['verdi_connectivity_pilot']=True
        with self.assertRaises(ValueError):self.preview('D')
    def test_http_commit_rollback(self):
        with tempfile.TemporaryDirectory() as tmp:
            f=Path(tmp)/'project.json';f.write_text(json.dumps(self.p));h=server.app(f,0);thread=threading.Thread(target=h.serve_forever,daemon=True);thread.start()
            try:
                def api(path,data=None):
                    req=request.Request('http://127.0.0.1:'+str(h.server_port)+path,data=None if data is None else json.dumps(data).encode(),headers={'Content-Type':'application/json'})
                    with request.urlopen(req) as response:return json.load(response)
                q=api('/api/manager-promote?module=wrap&cell=u&pin=D')
                op={'op':'promote_pin','cell':'u','pin':'D','name':q['name']};body={'revision':0,'module':'wrap','ops':[op]}
                self.assertEqual(api('/api/ops',body)['revision'],1)
                with self.assertRaises(error.HTTPError):api('/api/ops',body)
                state=json.loads(f.read_text());self.assertEqual(state['design']['modules']['wrap']['ports'][q['name']]['bits'],[9,10])
                api('/api/undo',{'revision':1});self.assertEqual(json.loads(f.read_text())['design'],self.p['design'])
                api('/api/redo',{'revision':2});self.assertEqual(json.loads(f.read_text())['design'],state['design'])
            finally:h.shutdown();h.server_close();thread.join()
if __name__=='__main__':unittest.main()
