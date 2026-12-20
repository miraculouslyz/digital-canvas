# Digital Canvas v0.3.7

# Offline KDB snapshots

The server needs Digital Canvas, an installed/licensed compatible Verdi with Python NPI, and read access to the already compiled KDB. The viewing computer only needs Digital Canvas and Python 3.11+; it does not need Verdi, VCS, a license, SSH or an MCP endpoint. The portable file is a ZIP containing a manifest and per-instance JSON, not a copy of the KDB, source tree, waveforms, or original Verdi schematic.

## Export on the Verdi host

From an environment in which the local Verdi is normally started, set the allowlisted parent directory (not a filesystem root) and run:

```bash
export DIGITAL_CANVAS_KDB_ROOT=/path/to/approved-runs
python3 offline_kdb.py --dbdir run/simv.daidir --root example_top \
  --out example.kdb.zip --max-scopes 128 --seconds 180
```

Select a new ZIP name; the CLI will not overwrite a file. For an existing Digital Canvas live Verdi session, open the scope you want and click **导出离线快照**. That downloads the same portable ZIP and does not close the live session. The server keeps the raw KDB at its original location and runs NPI on a bounded private copy. Transfer the result only to an authorized intranet machine: ports, hierarchy, internal net names and connectivity can be sensitive.

## View on Kylin or any supported host

```bash
python3 server.py --port 8769
```

Open `http://127.0.0.1:8769/?verdi-live=1`, choose the file under **本地离线 KDB 快照（.zip）**, then click **打开本地快照**. No instance name or server path is needed. The file goes only to the local loopback Canvas process. Alternatively preselect a ZIP with `python3 server.py --port 8769 --offline-kdb /path/to/example.kdb.zip` and press **打开快照**. Use the same hierarchy and read-only layout/routing tools as the live view. For manual organization, turn on **整理视图** in the offline canvas toolbar. Drag a module or port to adjust its position, drag an orthogonal wire segment to refine its route, or drag an existing T junction onto a wire belonging to the same verified net and driver. If several branches share a dot, select the branch first. The toolbar undo/redo buttons apply to the current scope only. **自动布局** rearranges positions and wires; **自动布线** keeps positions but clears manual bends and junction positions. Neither changes circuit topology. Geometry is held per scope for the current browser session (up to 64 recently arranged scopes); it is not saved into the original ZIP, KDB or design project. Export SVG to keep a copy of the current drawing. In 整理视图, the 画图线 tool clicks or drags between visible pins or lines and can add bend points. 删图线 removes a manual stroke or hides an imported drawing line. 还原图线 clears those picture-only changes in the current scope. Dashed strokes and the SVG legend distinguish manually edited drawings from verified KDB connectivity. The browser session stores the editable drawing only; export SVG before closing if you want to keep the image. Use **打开 KDB / 快照…** to pick another ZIP. At most two uploaded snapshots are retained in the local process (20 minutes of inactivity before reclaim); no design project, KDB, or library is changed.

The default export walks at most 128 known scopes, has a 180 s NPI deadline, ceilings of 3 MiB per view and 128 MiB total uncompressed, and does not guess omitted connections. Very large individual scopes may have a hierarchy-only summary; this does not prevent visiting their exported children. Limits and NPI failures distinguish missing branches from an actual leaf. No dynamic network-neighborhood queries are available while offline. RTL operator symbols are not proof of a physical standard-cell mapping. Validate the installed vendor runtime and KDB compatibility on the target server before production use.
