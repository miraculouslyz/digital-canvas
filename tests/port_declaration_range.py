import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e
p=e.blank()
e.apply(p,"top",[dict(op="port",name="a",direction="input",width=8,range="[0:7]"),dict(op="port",name="b",direction="output",width=8,range="[15:8]")])
m=e.module(p,"top")
assert e.port_range(m["ports"]["a"])==[0,7]
assert e.port_range(m["ports"]["b"])==[15,8]
assert e.expression(m,"a[0]")==[m["ports"]["a"]["bits"][-1]]
assert e.expression(m,"b[8]")==[m["ports"]["b"]["bits"][0]]
for w,r in [(1,"[3:0]"),(2,"[P:0]"),(8,"[2147483654:2147483647]")]:
 try:e.apply(p,"top",[dict(op="port",name="bad",direction="input",width=w,range=r)])
 except ValueError:pass
 else:raise AssertionError("Invalid range accepted")
assert "bad" not in m["ports"]
print("PASS exact declared range, ascending/offset selection, invalid range guards")
