"""Versioned Manager operations exercised on a real local server, without needing vendor tools."""
import copy, json, sys, tempfile, threading, unittest
from pathlib import Path
from urllib import request,error
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e, manager_workbench as wb, server


def cell(t,**pins):return dict(type=t,connections=pins,parameters={},attributes={},port_directions={},hide_name=0)
def port(d,*b):return dict(direction=d,bits=list(b))
def net(*b):return dict(bits=list(b),attributes={},hide_name=0)
def pin(c,p='data'):return dict(kind='pin',cell=c,pin=p)
def top(p):return dict(kind='port',cell='',pin=p)
def set_(ep,n=None,**kw):return dict(op='manager_set_net',**ep,**({'net':n} if n is not None else {}),**kw)
def pair(s,t):return dict(op='manager_match',source=s,target=t)
def build():
    p=e.blank(); d=p['design']['modules']; m=d['top']
    for typ,direction in [('Drv','output'),('Rx','input')]:
        d[typ]=e.pad();d[typ]['ports']={'data':port(direction,2,3)}
    m['ports']={'bus':port('input',101,102),'spare':port('output',200,201)}
    m['netnames']={'bus':net(101,102),'spare':net(200,201),'alone':net(202,203),'sl':net(101)}
    m['cells']={'a':cell('Drv'),'b':cell('Rx'),'c':cell('Rx'),'z':cell('DCV_BUF',A=[101],Y=[110])}
    return p


class Workbench(unittest.TestCase):
    def setUp(self):
        self.p=build();self.m=self.p['design']['modules']['top']
    def apply(self,*ops):e.apply(self.p,'top',list(ops))
    def rows(self):return wb.view(self.p,'top')
    def test_view_aliases_slices_constants(self):
        m=self.m;m['cells']['mixed']=cell('Rx',data=['1',102]); m['netnames']['ali']=net(101,102)
        m['cells']['k']=cell('DCV_BUF',A=['1'])
        allnets={n['name']:n for n in self.rows()['nets']};bus=allnets['bus']
        self.assertEqual({x['cell'] for x in bus['loads']},{'mixed','z'})
        self.assertTrue(all(x['partial'] for x in bus['loads']))
        self.assertEqual(bus['drivers'],allnets['ali']['drivers'])
        self.assertEqual(self.rows()['portNets']['spare'],'')
        self.assertTrue(bus['safe_driver'])
        self.assertFalse(allnets['alone']['safe_driver'])
    def test_one_inline_and_quickfix(self):
        self.apply(set_(pin('b'),'data'));b=self.m['netnames']['data']['bits'];self.assertEqual(len(b),2)
        self.assertGreater(min(b),203)
        self.apply(set_(pin('a'),'data'))
        self.apply(set_(pin('c'),'data',require_driver=True,only_if_floating=True))
        self.assertEqual(self.m['cells']['c']['connections']['data'],b)
        with self.assertRaises(ValueError):self.apply(set_(pin('c'),tie='0',only_if_floating=True))
        self.apply(set_(pin('b'),''),set_(pin('b'),tie='1',only_if_floating=True))
        self.assertEqual(self.m['cells']['b']['connections']['data'],['1','1'])
        with self.assertRaises(ValueError):self.apply(set_(pin('a'),'bus'))
        with self.assertRaises(ValueError):self.apply(set_(pin('a'),tie='1'))
        with self.assertRaises(ValueError):self.apply(set_(pin('b'),'sl'))
    def test_port_assignment_preserves_width_alias_and_other_users(self):
        self.apply(set_(top('spare'),'bus'));self.assertEqual(self.rows()['portNets']['spare'],'bus')
        self.apply(set_(top('spare'),''))
        self.assertEqual(self.rows()['portNets']['spare'],'')
        self.assertNotEqual(self.m['ports']['spare']['bits'],[101,102]);self.assertEqual(len(self.m['ports']['spare']['bits']),2)
        self.assertEqual(self.m['ports']['bus']['bits'],[101,102])
        self.assertEqual(self.m['cells']['z']['connections']['A'],[101])
        self.apply(set_(top('spare'),tie='0'))
        self.assertEqual(self.m['ports']['spare']['bits'],['0']*2)
    def test_preview_multi_match(self):
        orig=copy.deepcopy(self.p); ms=self.rows()['matches'];self.assertEqual(self.p,orig)
        self.assertEqual(len(ms),1);self.assertEqual(ms[0]['targets'],[pin('b'),pin('c')])
        self.apply(pair(pin('a'),pin('b')),pair(pin('a'),pin('c')))
        self.assertEqual(self.m['cells']['a']['connections'],self.m['cells']['b']['connections'])
        self.assertEqual(self.m['cells']['a']['connections'],self.m['cells']['c']['connections'])
        self.assertEqual(self.rows()['matches'],[])
        with self.assertRaises(ValueError):self.apply(pair(pin('a'),pin('b')))
    def test_unchecked_output_port_stays_isolated(self):
        self.m['ports']['data']=port('output',501,502)
        self.m['netnames']['data']=net(501,502)
        self.apply(pair(pin('a'),pin('c')))
        drv=self.m['cells']['a']['connections']['data']
        self.assertNotEqual(drv,[501,502]);self.assertEqual(self.m['ports']['data']['bits'],[501,502])
        self.assertEqual(self.m['cells']['c']['connections']['data'],drv)
        self.assertNotIn('data',self.m['cells']['b']['connections'])

    def test_ambiguity(self):
        self.m['cells']['another']=cell('Drv'); self.assertEqual(self.rows()['matches'],[])
        self.m['cells'].pop('another'); self.m['netnames']['data']=net(101,102)
        self.assertEqual(self.rows()['matches'],[])
        self.m['netnames']['data']=net(101,101)
        with self.assertRaises(ValueError):self.apply(set_(pin('a'),'data'))
        self.m['netnames']['data']=net(301,302)
        self.m['cells']['bidir']=cell('external',z=[301]);self.m['cells']['bidir']['port_directions']={'z':'inout'}
        with self.assertRaises(ValueError):self.apply(set_(pin('a'),'data'))
    def test_preserve_unrelated_manual_paths(self):
        k=e.route_key([['p','bus','bus'],['c','z','A']]);self.p['wire_tracks']={'top':{k:[[4,7],[4,9]]}}
        self.p['wire_layout']={'top':{k:{'path':[[1,1],[2,1]]}}}
        self.apply(set_(pin('c'),'alone'))
        self.assertIn(k,self.p['wire_tracks']['top']);self.assertIn(k,self.p['wire_layout']['top'])
    def test_readonly(self):
        self.p['verdi_connectivity_pilot']=True
        for op in (set_(pin('a'),'alone'),pair(pin('a'),pin('b'))):
            with self.assertRaises(ValueError):self.apply(op)
    def test_http_atomic_conflict_undo_redo(self):
        with tempfile.TemporaryDirectory() as tmp:
            f=Path(tmp)/'project.json';f.write_text(json.dumps(self.p));h=server.app(f,0);t=threading.Thread(target=h.serve_forever,daemon=True);t.start()
            def api(path,data=None):
                req=request.Request('http://127.0.0.1:'+str(h.server_port)+path,data=json.dumps(data).encode() if data else None,headers={'Content-Type':'application/json'})
                with request.urlopen(req) as ans:return json.load(ans)
            def ops(rev,*ops):return api('/api/ops',dict(module='top',revision=rev,ops=ops))
            try:
                original=json.loads(f.read_text())['design'];self.assertEqual(api('/api/manager/workbench')['revision'],0)
                with self.assertRaises(error.HTTPError):ops(0,set_(pin('b'),'newbus'),set_(pin('c'),'sl'))
                self.assertEqual(api('/api/project')['design'],original)
                ops(0,pair(pin('a'),pin('b')),pair(pin('a'),pin('c')));new=api('/api/project')['design']
                with self.assertRaises(error.HTTPError) as ex:ops(0,set_(pin('a'),'another'))
                self.assertEqual(ex.exception.code,409)
                api('/api/undo',{'revision':1});self.assertEqual(api('/api/project')['design'],original)
                api('/api/redo',{'revision':2});self.assertEqual(api('/api/project')['design'],new)
                api('/api/undo',{'revision':3});ops(4,*[dict(op='promote_pin',cell=c,pin='data',name='ext_'+c+'_data') for c in ('b','c')])
                self.assertTrue({'ext_b_data','ext_c_data'}<=set(api('/api/project')['design']['modules']['top']['ports']))
                api('/api/undo',{'revision':5});self.assertEqual(api('/api/project')['design'],original)
            finally:h.shutdown();h.server_close();t.join()


if __name__=='__main__':unittest.main()
