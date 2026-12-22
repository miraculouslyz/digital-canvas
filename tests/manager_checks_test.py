"""Synthetic structural-checker regression. Run: python3 tests/manager_checks_test.py."""
import copy
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import engine as e
from manager_checks import check_scope

def port(d, bits):
    return {'direction':d,'bits':list(bits)}

def cell(typ, **conns):
    return {'type':typ, 'connections':conns, 'parameters':{}, 'attributes':{}}

def base():
    p=e.blank()
    m=p['design']['modules']['top']
    m['ports']={'a':port('input',[2,3,4,5]), 'y':port('output',[10])}
    m['netnames']={'src':{'hide_name':0,'bits':[2,3,4,5]}, 'bus':{'hide_name':0,'bits':[10,11,12,13]}}
    m['cells']['u']=cell('DCV_NOT', A=[3],Y=[10])
    return p,m

def bycode(r,code):
    return [v for v in r['findings'] if v['code']==code]

class Checks(unittest.TestCase):
    def test_clean_sources_constants_and_aliases(self):
        p,m=base()
        m['cells'].update(k=cell('DCV_NOT',A=['0'],Y=[22]),t=cell('DCV_NOT',A=['1'],Y=[23]))
        m['netnames']['alias']=dict(bits=[2,3,4,5])
        orig=copy.deepcopy(p)
        r=check_scope(p,'top')
        self.assertEqual(r['findings'],[])
        self.assertEqual(p,orig)

    def test_partial_bit_overlap(self):
        p,m=base()
        m['cells']['v']=cell('DCV_NOT', A=[4],Y=[10])
        r=check_scope(p,'top'); f=bycode(r,'MULTIPLE_DRIVERS')[0]
        self.assertEqual(f['bits'],[10]); self.assertEqual(f['net'],'y')
        self.assertEqual(f['cell'],'u'); self.assertEqual(f['pin'],'Y')
        self.assertEqual(r['counts']['error'],1)
        m['cells']['v']['connections']['Y']=[11]
        self.assertEqual(check_scope(p,'top')['findings'],[])

    def test_multibit_drivers_disjoint_and_partial(self):
        p,m=base()
        for n,bs in [('d0',[21,22]),('d1',[23,24])]:
            c=cell('$and',A=['1','1'],B=['1','1'],Y=bs)
            c['port_directions']=dict(A='input',B='input',Y='output')
            m['cells'][n]=c
        self.assertFalse(check_scope(p,'top')['findings'])
        m['cells']['d1']['connections']['Y']=[22,30]
        f=bycode(check_scope(p,'top'),'MULTIPLE_DRIVERS')
        self.assertEqual(len(f),1);self.assertEqual(f[0]['bits'],[22])

    def test_rogue_output_to_input(self):
        p,m=base();m['cells']['u']['connections']['Y']=[2]
        r=check_scope(p,'top')
        self.assertEqual(bycode(r,'MULTIPLE_DRIVERS')[0]['bits'],[2])
        self.assertEqual(bycode(r,'NO_DRIVER')[0]['port'],'y')

    def test_missing_drivers_and_absent_pins(self):
        p,m=base()
        m['cells']['missing']=cell('DCV_MUX')
        m['cells']['lost']=cell('DCV_NOT',A=[71],Y=[72])
        r=check_scope(p,'top')
        self.assertEqual(set(f['pin'] for f in bycode(r,'UNCONNECTED_INPUT')),{'A','B','S'})
        self.assertEqual([(f['cell'],f['bits']) for f in bycode(r,'NO_DRIVER')],[('lost',[71])])

    def test_child_pin_width_uses_mapping_length_not_whole_net(self):
        p,m=base(); child=e.pad();p['design']['modules']['C']=child
        child['ports']['z']=port('input',[101,102])
        m['cells']['inst']=cell('C',z=[4,2]) # noncontiguous concat or slice
        self.assertFalse(check_scope(p,'top')['findings'])
        m['cells']['inst']['connections']['z']=[2,'0',3] # actual width=3
        r=check_scope(p,'top')
        f=bycode(r,'WIDTH_MISMATCH')[0]
        self.assertEqual((f['expected_width'],f['actual_width'],f['cell'],f['pin']),(2,3,'inst','z'))
        m['cells']['inst']['connections']['z']=[2,99]
        self.assertEqual(bycode(check_scope(p,'top'),'NO_DRIVER')[0]['bits'],[99])
        self.assertEqual(check_scope(p,'C')['findings'],[])
        with self.assertRaises(ValueError): check_scope(p,'undefined')

    def test_yosys_parameter_width(self):
        p,m=base(); c=cell('$not',A=[3],Y=[27]); c['parameters']={'A_WIDTH':'0010','Y_WIDTH':'0001'}
        c['port_directions']={'A':'input','Y':'output'};m['cells']['prim']=c
        self.assertEqual(bycode(check_scope(p,'top'),'WIDTH_MISMATCH')[0]['expected_width'],2)

    def test_bidirectional_tristate_and_unknown_not_hard_errors(self):
        p,m=base();m['ports']['io']=port('inout',[90])
        for k,t,bs in [('r','$tribuf',[41]),('s','$tribuf',[41]),('x','UNRESOLVED',[90])]:
            c=cell(t,Y=bs)
            if t=='$tribuf':c['port_directions']={'Y':'output'}
            m['cells'][k]=c
        m['cells']['sense']=cell('DCV_MUX',A=[90],B=[41],S=['0'],Y=[91])
        r=check_scope(p,'top')
        self.assertEqual(r['counts']['error'],0)
        self.assertEqual(bycode(r,'POSSIBLE_CONTENTION')[0]['bits'],[41])

    def test_dangling_visual_events_do_not_drive(self):
        p,m=base();m['cells']['u']['connections']['A']=[90]
        p['wire_routes']={'top':{'foo':[[1,2],[3,4]]}}
        p['net_markers']={'top':{'@marker_1':dict(kind='tag',label='foo',width=1)}}
        self.assertEqual(bycode(check_scope(p,'top'),'NO_DRIVER')[0]['bits'],[90])
        m['cells']['u']['connections']['A']=['0']
        self.assertFalse(check_scope(p,'top')['findings'])

    def test_limit_and_purity(self):
        p,m=base()
        m['cells'].update({f'i{k}':cell('DCV_NOT',A=[],Y=[k+100]) for k in range(1050)})
        r=check_scope(p,'top')
        self.assertEqual(r['counts'],dict(error=0,warning=1050,info=0))
        self.assertEqual(len(r['findings']),1000);self.assertEqual(r['truncated'],50)
        self.assertEqual(r,check_scope(p,'top'))
if __name__=='__main__': unittest.main()
