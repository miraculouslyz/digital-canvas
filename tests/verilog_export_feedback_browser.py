"""Actual Chromium UI; held responses are deterministic. REAL_YOSYS=1 also runs real export."""
import json
import os
import socket
import sys
import tempfile
import threading
import time
from pathlib import Path
from unittest.mock import patch

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import engine
import server


def run():
    with socket.socket() as reserve:
        reserve.bind(("127.0.0.1", 0))
        port = reserve.getsockname()[1]
    with tempfile.TemporaryDirectory() as td, sync_playwright() as pw:
        app = server.app(Path(td) / "unused.json", port)
        handler = app.handle_error
        # A canceled browser fetch can close the socket while its synthetic job runs.
        app.handle_error = lambda req, addr: None if isinstance(sys.exc_info()[1], (BrokenPipeError, ConnectionResetError)) else handler(req, addr)
        thread = threading.Thread(target=app.serve_forever, daemon=True)
        thread.start()
        try:
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            page = browser.new_page(viewport={"width":1360,"height":840}, accept_downloads=True)
            downloads, errors = [], []
            page.on("download", lambda d: downloads.append(d))
            page.on("pageerror", lambda e: errors.append(str(e)))
            url = f"http://127.0.0.1:{port}"
            page.goto(url)
            expect(page.locator("#status")).not_to_have_text("载入工程…")
            export, cancel = page.locator("#exportV"), page.locator("#cancelVerilogExport")
            notice, status = page.locator("#verilogExportProgress"), page.locator("#status")
            before = page.request.get(url + "/api/project").json()

            counts = {}
            for case in ["success", "failure", "cancel", "retry"]:
                arrived, release, finished = threading.Event(), threading.Event(), threading.Event()
                counts[case] = 0
                def delayed(project):
                    counts[case] += 1
                    arrived.set()
                    assert release.wait(15), "test did not release export"
                    finished.set()
                    if case == "failure":
                        raise ValueError("test diagnostic")
                    return dict(verilog="module top; endmodule", unresolved=[], external_cells=[])
                with patch.object(engine, "create_export", delayed):
                    try:
                        export.focus()
                        page.keyboard.press("Enter")
                        assert arrived.wait(5)
                        expect(notice).to_be_visible()
                        expect(cancel).to_be_focused()
                        expect(export).to_be_disabled()
                        # Native disabled and JS handler guard also cover palette/programmatic invocation.
                        page.evaluate("() => { exportV.click(); exportV.onclick(); }")
                        if case == "success":
                            theme = page.locator("#theme")
                            theme.click()
                            expect(theme).to_be_focused()
                        if case == "cancel":
                            page.keyboard.press("Enter")
                            expect(status).to_contain_text("已取消等待")
                            expect(export).to_be_enabled()
                            expect(notice).to_be_hidden()
                            expect(export).to_be_focused()
                            assert not finished.is_set()
                    finally:
                        release.set()
                    assert finished.wait(3)
                    expect(export).to_be_enabled()
                    expect(notice).to_be_hidden()
                    if case in ("success", "retry"):
                        expect(status).to_have_text("已导出 Verilog")
                    if case == "failure":
                        expect(status).to_contain_text("test diagnostic")
                    if case == "success":
                        expect(page.locator("#theme")).to_be_focused()
                    else:
                        expect(export).to_be_focused()
            assert counts == dict(success=1, failure=1, cancel=1, retry=1), counts
            assert [(d.suggested_filename, d.path().read_text()) for d in downloads] == [
                ("top.v", "module top; endmodule")] * 2
            stats = dict(synthetic_requests=counts, synthetic_downloads=len(downloads))
            if os.getenv("REAL_YOSYS") == "1":
                t = time.monotonic()
                with page.expect_download(timeout=120000) as dl:
                    export.click()
                d = dl.value
                assert d.suggested_filename == "top.v" and "module top" in d.path().read_text()
                stats["real_yosys_elapsed_s"] = round(time.monotonic()-t, 3)
            assert before == page.request.get(url + "/api/project").json()
            assert not errors, errors
            print(json.dumps(dict(**stats, browser=browser.version, js_errors=len(errors), project_unchanged=True)))
            browser.close()
        finally:
            app.shutdown()
            app.server_close()
            thread.join(5)


if __name__ == "__main__":
    run()
