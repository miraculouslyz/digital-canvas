"""Test double installed ONLY in a temporary, synthetic VERDI_HOME by a test."""
from pathlib import Path

class System:
    @staticmethod
    def init(args): return True
    @staticmethod
    def load_design(args):
        marker = Path(args[args.index('-dbdir') + 1]) / 'simv.kdb'
        if marker.read_bytes() not in (b'SYNTHETIC', b'SYNTHETIC_CACHE'): return False
        marker.write_bytes(b'SYNTHETIC_CACHE')  # Only the worker's private copy.
        return True
    @staticmethod
    def end(): pass

class Terminal:
    def __init__(self, label, output): self.label, self.output = label, output
    def name(self): return self.label
    def full_name(self): return 'demo.stage.' + self.label
    def direction(self): return 'npiNlOutput' if self.output else 'npiNlInput'
    def port_type(self): return 'npiNlDataPort'
    def port_state(self): return ''
    def size(self): return 1
    def type(self): return 'npiNlDeclNet'
    def connected_net(self): return self

def pins():
    return [Terminal('a',False),Terminal('b',False),Terminal('result',True)]

class Inst:
    def __init__(self, name): self.path = name
    def name(self): return self.path.rsplit('.', 1)[-1]
    def full_name(self): return self.path
    def def_name(self): return 'wrapper' if self.path == 'demo' else self.name()
    def cell_type(self): return 'npiNlAndCell' if self.path.endswith('.gate') else 'npiNlCellModule'
    def inst_type(self): return 'npiNlRTLInst' if self.path.endswith('.gate') else 'npiNlHierInst'
    def inst_list(self): return [Inst('demo.stage')] if self.path == 'demo' else [Inst('demo.stage.gate')]
    def instport_list(self): return pins() if self.path.endswith(".gate") else []
    def port_list(self): return pins() if self.path == "demo.stage" else []

class Netlist:
    @staticmethod
    def get_inst(name): return Inst(name) if name in ('demo', 'demo.stage') else None
    @staticmethod
    def get_net(name): return None

npisys, netlist = System(), Netlist()
