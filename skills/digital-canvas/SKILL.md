---
name: digital-canvas
description: Inspect and edit local digital logic schematics through Digital Canvas MCP, export Verilog, and map named nets to candidate waveform paths.
---

Use Digital Canvas when requested to draw, inspect, or change a local digital schematic. It runs on localhost and the MCP server uses the same open project as the browser.

1. Call digital_canvas_modules, then digital_canvas_inspect for the relevant module. Look at actual pin names, directions, widths and the revision. Prefer named nets and preserve existing hierarchy.
2. Plan small atomic edits with digital_canvas_edit. Add ports and nets, place cells, connect pins, then optionally lay out. A width mismatch or stale revision fails the batch. Re-read on conflict; never replay a destructive batch against a changed revision without checking.
3. Re-inspect and verify expected connectivity. Export with digital_canvas_export_verilog; report unresolved or external models, and run the user's chosen HDL testbench if requested. A rendered schematic does not prove functional equivalence.
4. For Wave-MCP, get the actual instance scope from the testbench or waveform hierarchy. digital_canvas_wave_signals returns candidate paths only. Verify them in the real trace before drawing or stating values.
