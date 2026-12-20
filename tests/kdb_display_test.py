"""Synthetic NPI display evidence only; no real KDB or design identifiers."""
import unittest
from verdi_live_test import fixture, pin, convert

def data():
    d=fixture()
    extra={"scope":"root.op","name":"op","definition":"sample:Always2#SigOp17:9:LogAnd:npNIL",
           "instance_kind":"npiNlRTLInst","cell":"npNIL","pins":[pin("a","input","clk"),pin("b","input","rstn"),pin("y","output","n")]}
    d["children"].append(extra)
    return d,extra

class KdbDisplay(unittest.TestCase):
    def test_evidence_only(self):
        d,x=data()
        def check():
            result=convert(d,"root")["view"]
            return result["cells"][-1],result["edges"]
        c,original=check()
        self.assertEqual(c["rtl_symbol"]["kind"],"AND")
        self.assertEqual(c["pins"][0]["native_net"],"clk")
        x.update(definition="npiNIL",name="sample:Always2#SigOp0:17:9:LogAnd",cell="npiNIL")
        c,edges=check();self.assertEqual(c["rtl_symbol"]["kind"],"AND")
        x["name"]="op"
        x["instance_kind"]="npiNlHierInst"
        c,edges=check();self.assertTrue(c["child"]);self.assertIsNone(c["rtl_symbol"])
        self.assertEqual(edges,original)
        x["instance_kind"]="npiNlRTLInst";x["definition"]="MyLogAndWrapper"
        c,edges=check();self.assertIsNone(c["rtl_symbol"]);self.assertEqual(edges,original)
        x["cell"]="npiNlLogOrCell";c,_=check();self.assertEqual(c["rtl_symbol"]["kind"],"OR")
        x["pins"][0]=pin("a","input","input_bus",8)
        c,_=check();self.assertEqual((c["rtl_symbol"]["kind"],c["rtl_symbol"]["mark"]),("NPI_OP","||"))
        x["cell"]="npiNlLogAndCell";x["definition"]=""
        c,_=check();self.assertEqual(c["rtl_symbol"]["mark"],"&&")

    def test_unmapped_native_net(self):
        v=convert(fixture(),"root")["view"];b=v["cells"][0]
        self.assertEqual({p["name"]:p["native_net"] for p in b["pins"]},{"data":"input_bus","tap":"","bad":""})
        self.assertEqual(v["ports"][0]["native_net"],"clk")

if __name__=="__main__":unittest.main()
