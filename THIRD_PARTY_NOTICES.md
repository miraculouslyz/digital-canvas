# Third-party tools and references

Digital Canvas source is distributed under [MIT](LICENSE). This snapshot does
not bundle the following separately installed tools. Their own licenses apply:

- [Yosys](https://github.com/YosysHQ/yosys) and
  [YoWASP Yosys](https://github.com/YoWASP/yosys) for HDL operations.
- [Graphviz](https://graphviz.org/) for automatic layout.
- [MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk) for the
  optional local agent interface.
- Synopsys VCS and Verdi are separate commercial products. Live KDB browsing
  requires a compatible, licensed installation; the optional bridge is
  included here, not the vendor software or any real KDB files.

See the README for visual and interaction references. The included circuits
and test fixtures are examples, not foundry libraries or production designs.
 
## Included simulation models
 
`third_party/yosys/simcells.v` contains the Yosys internal generic simulation
cell models. The file retains its original copyright and permission notice.
It is not covered by the Digital Canvas MIT license.
