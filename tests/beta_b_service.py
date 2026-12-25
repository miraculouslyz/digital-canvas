"""Synthetic offline fallback and saved geometry / undo checks at the real service API."""
import copy,json,os,sys,tempfile,threading,unittest
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e, server
from fast_layer_layout import layer_boxes

class LayoutBeta(unittest.TestCase):
    def test_deep_feedback_and_geometry(self):
        keys=[f'c{i:05d}' for i in range(1500)]
        edges=[(k,keys[(i+1)%len(keys)]) for i,k in enumerate(keys)]
        sizes={k:(80+(i%3)*20,40+(i%5)*10) for i,k in enumerate(keys)}
        a=layer_boxes(keys,sizes,edges)
        self.assertEqual(a,layer_boxes(reversed(keys),sizes,reversed(edges)))
        self.assertEqual(set(a),set(keys))
        self.assertTrue(all(a[k][0]+sizes[k][0]<a[keys[i+1]][0] for i,k in enumerate(keys[:-1])))
    def test_sparse_geometry_index_matches_exhaustive(self):
        import random
        from beta_b_bench import fixture
        for n in [16,100,500]:
            p,sz,edges,w=fixture(n,"crossbar");keys=sorted(sz);rng=random.Random(n)
            for i,k in enumerate(keys):
                if i%11==0:sz[k]=(sz[k][0]*2,sz[k][1]+81)
            m=e.module(p,"top");pairs,_=e.links(p,m,show_unknown=True)
            pos=layer_boxes(keys,sz,edges)
            for k in keys:pos[k][1]+=rng.randrange(-38,39)
            alt=copy.deepcopy(pos)
            e.align_forward_pins(p,"top",m,pairs,pos,sz)
            e.align_forward_pins(p,"top",m,pairs,alt,sz,indexed=True)
            self.assertEqual(pos,alt)
        from fast_layer_layout import BoxRows
        s={"giant":(55,50000),"short":(80,40)}
        pos={"giant":[1,-100],"short":[150,60]}
        index=BoxRows(pos,s)
        self.assertIn("giant",dict(index.hits(1400,1410)))
        self.assertIn("short",dict(index.hits(-18000,32000)))
        pos["short"][1]=5600;index.update("short",5600)
        self.assertNotIn("short",dict(index.hits(60,61)))
        self.assertIn("short",dict(index.hits(5588,5589)))

    def test_http_actual(self):
        with tempfile.TemporaryDirectory() as d, patch.dict(os.environ,DIGITAL_CANVAS_DOT='dot-definitely-unavailable-dcv'):
            path=Path(d)/'initial.canvas.json';path.write_text(json.dumps(e.blank()))
            svc=server.app(path,0);th=threading.Thread(target=svc.serve_forever,kwargs={'poll_interval':.03});th.start()
            url=f'http://127.0.0.1:{svc.server_port}'
            def req(action,payload=None):
                request=Request(url+'/api/'+action,data=json.dumps(payload).encode() if payload is not None else None,headers={'Content-Type':'application/json','Origin':url})
                with urlopen(request,timeout=90) as res:return json.load(res)
            try:
                # Yosys synthesis and normal /api/import; no Graphviz executable.
                r=req('import',{'sources':['module qa(input a,b,c,output y); wire w; assign w=a&b;assign y=w^c;endmodule'],'top':'qa','revision':0})
                p=req('project');self.assertEqual(len(p['positions']['qa']),2)
                m=p['design']['modules']['qa'];edges=e.links(p,m)[0];edge=next([a,b] for a,b,w in edges if a[0]==b[0]=='c')
                def ops(rev,*ops):return req('ops',dict(module='qa',revision=rev,ops=ops))
                q=ops(r['revision'],{'op':'move','cell':edge[0][1],'x':521,'y':429},{'op':'route_wire','edge':edge,'bend':{'first':'h','tracks':[500,210,540]}})
                before=req('project')
                r=ops(q['revision'],dict(op='layout',engine='fast'));after=req('project')
                self.assertNotEqual(after['positions'],before['positions'])
                self.assertEqual(after['design'],before['design']);self.assertEqual(after['wire_tracks'],before['wire_tracks'])
                rr=req('undo',dict(revision=r['revision']));back=req('project')
                self.assertEqual(back['positions'],before['positions']);self.assertEqual(back['wire_tracks'],before['wire_tracks'])
                self.assertEqual(back['design'],before['design']);self.assertTrue(rr['undone'])
                for bad in ('nonsense','graphviz'):
                    with self.assertRaises(HTTPError) as cm:ops(rr['revision'],dict(op='layout',engine=bad))
                    self.assertEqual(cm.exception.code,400)
                self.assertEqual(req('project')['revision'],rr['revision'])
            finally:
                svc.shutdown();th.join(1);svc.server_close()
if __name__=='__main__':unittest.main()
