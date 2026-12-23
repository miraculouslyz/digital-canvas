import copy,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e
import cell_replacement as cr
from cell_replacement_test import std
from project_clipboard import Clipboard, apply
p=e.blank()
def op(*rows):e.apply(p,"top",list(rows))
std(p,"TECH_DFFR",[("RN_B","input",1),("D_IN","input",1),("CLOCK_X","input",1),("Q_OUT","output",1)])
# An imported library cell need not have the dcv_standard_cell flag.
p["design"]["modules"]["TECH_DFFR"]["attributes"].pop("dcv_standard_cell",None)
op(dict(op="cell",name="ff",type="DCV_DFFR"))
row=dict(op="replace_generic_cell",cell="ff",target="TECH_DFFR",mapping={"D":"D_IN","CLK":"CLOCK_X","RST_N":"RN_B","Q":"Q_OUT"},confirmed=True)
op(row)
v=e.view(p,"top")["cells"][0];assert v["symbol"]["kind"]=="DFFR"
assert v["rtl_symbol"]["inputs"]==["D_IN","CLOCK_X","RN_B"]
assert v["rtl_symbol"]["pin_roles"]["RN_B"]=="RST_N"
assert v["rtl_symbol"]["pin_roles"]["CLOCK_X"]=="CLK"
data=e.project_download(p,False);q=e.import_json(copy.deepcopy(data["design"]),data["top"],False)
e.load_visuals(q,data)
assert q["cell_symbol_overrides"]==p["cell_symbol_overrides"]
op(dict(op="rename_cell",cell="ff",name="ff_renamed"))
assert "ff_renamed" in p["cell_symbol_overrides"]["top"]
clip=Clipboard(); captured=clip.capture(p,"top",{"cells":["ff_renamed"]})
q=e.blank();apply(q,"top",clip.resolve(captured["token"]),dict(op="paste_cells",targets=[dict(name="pasted",x=10,y=20)]))
assert e.view(q,"top")["cells"][0]["symbol"]["kind"]=="DFFR"
op(dict(op="remove_cell",cell="ff_renamed"))
assert not p["cell_symbol_overrides"]["top"]
std(p,"CUSTOM_A",[("IN","input",1),("OUT","output",1)])
std(p,"CUSTOM_B",[("P","input",1),("Q","output",1)])
shape={"kind":"custom","placement":"exact","paths":[[[10,20],[90,70]]],
       "anchors":{"IN":{"side":"top","offset":22,"x":22,"y":20},"OUT":{"side":"bottom","offset":77,"x":77,"y":80}}}
e.bind_symbol(p,"CUSTOM_A",shape)
op(dict(op="cell",name="c",type="CUSTOM_A"))
op(dict(op="replace_generic_cell",cell="c",target="CUSTOM_B",mapping={"IN":"P","OUT":"Q"},confirmed=True))
override=e.view(p,"top")["cells"][0]["symbol"]
assert override["anchors"]["P"]==shape["anchors"]["IN"]
assert override["anchors"]["Q"]==shape["anchors"]["OUT"]
raw=e.project_download(p,False);q=e.import_json(copy.deepcopy(raw["design"]),raw["top"],False)
e.load_visuals(q,raw)
assert p["cell_symbol_overrides"]==q["cell_symbol_overrides"]
print("PASS DFF reset/clock roles and custom pin anchors preserved; import before library groups, rename, delete and cross-project paste")
