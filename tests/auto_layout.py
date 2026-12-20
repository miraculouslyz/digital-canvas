"""Regression for geometry-aware layout. Requires Graphviz dot."""
import copy
from pathlib import Path
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e

class AutoLayout(unittest.TestCase):
    def test_layout_preserves_design_and_manual_tracks(self):
        p=e.blank();mod="top"
        ports=[("a","input"),("ck","input"),("z","output"),("zz","output"),("b","inout")]
        rows=[{"op":"port","name":k,"direction":d} for k,d in ports]
        rows += [{"op":"move_port","port":k,"x":170*i+180,"y":70} for i,(k,_) in enumerate(ports)]
        rows += [{"op":"net","name":"n"}]
        kinds={"u_large":"DCV_AND","u_dff":"DCV_DFFR","u_idle1":"DCV_DFFSCAN","u_idle2":"DCV_DFF","u_idle3":"DCV_MUX16"}
        rows += [{"op":"cell","name":k,"type":v,"x":280,"y":270} for k,v in kinds.items()]
        rows += [{"op":"connect","cell":c,"pin":k,"net":n} for c,k,n in
                 (("u_large","A","a"),("u_large","B","b"),("u_large","Y","n"),("u_dff","D","n"),
                  ("u_dff","CLK","ck"),("u_dff","Q","z"))]
        rows += [{"op":"resize_cell","cell":"u_large","width":350,"height":270},
                 {"op":"resize_cell","cell":"u_idle2","width":520,"height":230}]
        e.apply(p,mod,rows)
        m=p["design"]["modules"][mod]
        edge=next([a,b] for a,b,_ in e.links(p,m)[0] if a[1]=="u_large")
        e.apply(p,mod,[{"op":"route_wire","edge":edge,"bend":{"first":"h","tracks":[375,282,498]}}])
        electrical=copy.deepcopy(p["design"]);manual=copy.deepcopy(p["wire_tracks"])
        e.apply(p,mod,[{"op":"layout"}])
        pos=p["positions"][mod];coords=p["port_positions"][mod]
        dims={k:e.layout_cell_size(p,mod,k,c) for k,c in m["cells"].items()}
        self.assertEqual(dims["u_dff"],(112,136))
        self.assertEqual(dims["u_idle1"],(112,164))
        self.assertEqual(dims["u_idle2"],(520,230))
        self.assertEqual(dims["u_large"],(350,270))
        self.assertEqual(len({coords[k][0] for k in ("a","ck","b")}),1)
        self.assertEqual(coords["z"][0],coords["zz"][0]);self.assertGreater(coords["z"][0],coords["a"][0])
        for first,(x,y) in pos.items():
            for second,(u,v) in pos.items():
                if first==second:continue
                w,h=dims[first];W,H=dims[second]
                self.assertFalse(x<u+W and u<x+w and y<v+H and v<y+h,(first,second))
        self.assertGreater(pos["u_dff"][0],pos["u_large"][0]+dims["u_large"][0])
        self.assertGreater(min(pos[k][1] for k in kinds if "idle" in k),
                           max(pos[k][1]+dims[k][1] for k in kinds if "idle" not in k))
        self.assertEqual(p["design"],electrical)
        self.assertEqual(p["wire_tracks"],manual)
        e.apply(p,mod,[{"op":"layout"}])
        self.assertEqual(p["positions"][mod],pos)
        self.assertEqual(p["port_positions"][mod],coords)

if __name__=="__main__":
    unittest.main()
