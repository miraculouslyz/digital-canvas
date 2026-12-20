"""Single-branch endpoint changes with exact graph validation."""
import sys, unittest
from copy import deepcopy
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e

pa=["p","A","A"];pb=["p","B","B"];u0=["c","u0","A"];u1=["c","u1","A"];u2=["c","u2","A"];u3=["c","u3","A"]
def project():
    p=e.blank()
    p["top"]="top"
    rows=[{"op":"port","name":n,"direction":"input","width":w} for n,w in (("A",1),("B",1),("WIDE",2))]
    rows.extend({"op":"cell","name":n,"type":"DCV_AND"} for n in ("u0","u1","u2","u3"))
    rows.extend({"op":"connect","cell":n,"pin":"A","net":net} for n,net in (("u0","A"),("u1","A"),("u2","B")))
    p["design"]["modules"]={"top":e.pad()}
    return e.apply(p,"top",rows)
def op(p,kind,edge,replacement):
    return e.apply(p,"top",[{"op":kind,"edge":edge, "source" if kind.endswith("source") else "load":replacement}])
def wired(p,n):
    return p["design"]["modules"]["top"]["cells"][n]["connections"].get("A")
class Tests(unittest.TestCase):
    def test_one_source_then_one_load(self):
        p=project();old=deepcopy(p)
        op(p,"replace_wire_source",[pa,u1],pb)
        self.assertEqual(wired(p,"u0"),wired(old,"u0"))
        self.assertEqual(wired(p,"u1"),wired(old,"u2"))
        self.assertEqual(wired(p,"u2"),wired(old,"u2"))
        op(p,"replace_wire_load",[pb,u1],u3)
        self.assertIsNone(wired(p,"u1"));self.assertEqual(wired(p,"u3"),wired(old,"u2"))
        self.assertEqual(wired(p,"u2"),wired(old,"u2"))
    def test_refuse_ambiguous_occupied_wrong_width(self):
        p=project();old=deepcopy(p)
        for kind,edge,target in (("replace_wire_source",[pa,u1],["p","WIDE","WIDE"]),
                                 ("replace_wire_source",[pb,u1],pa),("replace_wire_source",[pa,u1],u0),
                                 ("replace_wire_load",[pa,u1],u2)):
            with self.assertRaises(ValueError):op(p,kind,edge,target)
            self.assertEqual(p,old)
        m=p["design"]["modules"]["top"];m["cells"]["u2"]["connections"]["Y"]=m["ports"]["B"]["bits"]
        before=deepcopy(p)
        with self.assertRaisesRegex(ValueError,"新网络存在其他驱动"):op(p,"replace_wire_source",[pa,u1],pb)
        self.assertEqual(p,before)
    def test_undriven_output_gets_fresh_net(self):
        p=project();old=deepcopy(p)
        op(p,"replace_wire_source",[pa,u1],["c","u3","Y"])
        m=p["design"]["modules"]["top"]
        self.assertEqual(wired(p,"u1"),m["cells"]["u3"]["connections"]["Y"])
        self.assertNotEqual(wired(p,"u1"),wired(old,"u1"))
        self.assertEqual(wired(p,"u0"),wired(old,"u0"))
        self.assertEqual(wired(p,"u2"),wired(old,"u2"))
if __name__=="__main__":unittest.main()
