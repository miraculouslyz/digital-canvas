"""Scope-local request map and transaction-only conductor allocation contracts."""
from pathlib import Path
import sys
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import engine as e


def main():
    p=e.blank()
    m=e.module(p,"top")
    batch=[]
    for i in range(64):
        batch.extend([dict(op="port",name=f"a{i}",direction="input",width=2),
                      dict(op="move_port",port=f"a{i}",x=-10,y=i*48)])
    with patch.object(e,"index_bits",wraps=e.index_bits) as fn:
        e.apply(p,"top",batch)
        assert fn.call_count==1
        assert m["ports"]["a63"]["bits"]==[128,129]
        e.apply(p,"top",[dict(op="net",name="first"),dict(op="remove_port",port="a0"),dict(op="net",name="last")])
        assert fn.call_count==3, "new request and unknown electrical mutation must rescan"
        assert m["netnames"]["first"]["bits"]==[130] and m["netnames"]["last"]["bits"]==[131]
    def direction_rows():
        return {r['name']:r['direction'] for r in e.view(p,'top')['ports']}
    with patch.object(e.mi,"directions",wraps=e.mi.directions) as fn:
        assert direction_rows()=={f"a{i}":"input" for i in range(1,64)} and fn.call_count==1
        m["attributes"].update(dcv_missing_definition="1",dcv_unknown_pins='["a1"]')
        assert direction_rows()["a1"]=="unknown" and fn.call_count==2
        m["attributes"].clear()
        m["ports"]["a1"]["direction"]="output"
        assert direction_rows()["a1"]=="output" and fn.call_count==3
    print("PASS O(1) port-map rebuild count, 64 allocations/one scan, mixed transaction invalidation, direction changes and unknown override")
if __name__=="__main__":main()
