"""Offline dependency report. HTTP uses passive mode; only the CLI runs probes."""
import argparse
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

VERSION_FILE = Path(__file__).with_name("VERSION")
LABELS = {"found": "已发现，未试运行", "missing": "未找到", "invalid": "配置无效",
          "ok": "实测通过", "failed": "实测失败", "timeout": "检查超时",
          "configured": "已配置，未验证授权", "inactive": "未配置", "offline": "无需在线工具"}

def command(tool):
    # Same precedence as engine.yosys / engine.auto, never select a fallback
    # behind an invalid explicit configuration.
    key = {"yosys": "DIGITAL_CANVAS_YOSYS", "dot": "DIGITAL_CANVAS_DOT"}[tool]
    configured = os.environ.get(key)
    override = configured is not None if tool == "dot" else bool(configured)
    names = [configured] if override else (["yosys", "yowasp-yosys"] if tool == "yosys" else ["dot"])
    for name in names:
        # Both engine subprocess calls use a temporary cwd, so relative paths
        # containing a separator are unreliable. Bare command names use PATH.
        if not name or (os.path.dirname(name) and not os.path.isabs(name)):
            continue
        path = shutil.which(name)
        if path:
            return path, "found", key if override else "PATH"
    return None, "invalid" if override else "missing", key if override else "PATH"

def row(key, name, status, use, hint, **extra):
    return {"id": key, "name": name, "state": status, "label": LABELS[status],
            "purpose": use, "guidance": hint, **extra}

def probe(tool, path, timeout=50):
    """Run fixed synthetic input with no user files or parameters, no raw logs."""
    started = time.monotonic()
    outcome = "failed"
    try:
        with tempfile.TemporaryDirectory(prefix="dc-doctor-") as tmp:
            here = Path(tmp)
            if tool == "yosys":
                (here / "tiny.sv").write_text("module tiny(input logic a,b,output logic y); assign y=a&b; endmodule\n", encoding="ascii")
                argv = [path, "-Q", "-T", "-p", "read_verilog -sv -noautowire tiny.sv; hierarchy -top tiny; proc; write_json tiny.json"]
            else:
                (here / "tiny.dot").write_text("digraph G { a -> b; }\n", encoding="ascii")
                argv = [path, "-Tplain", "-o", "tiny.plain", "tiny.dot"]
            result = subprocess.run(argv, cwd=tmp, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                    stderr=subprocess.DEVNULL, timeout=timeout, check=False)
            if result.returncode == 0:
                if tool == "yosys":
                    m = json.loads((here / "tiny.json").read_text(encoding="utf-8"))["modules"]["tiny"]
                    bits = {k: m["ports"][k]["bits"] for k in ("a","b","y")}
                    valid = any(c["type"] == "$and" and
                                sorted([c["connections"]["A"],c["connections"]["B"]]) == sorted([bits["a"],bits["b"]]) and
                                c["connections"]["Y"] == bits["y"] for c in m["cells"].values())
                else:
                    rows = [s.split() for s in (here / "tiny.plain").read_text(encoding="utf-8").splitlines()]
                    valid = any(r[:2] == ["node","a"] for r in rows) and any(r[:2] == ["node","b"] for r in rows) and any(r[:3] == ["edge","a","b"] for r in rows)
                outcome = "ok" if valid else "failed"
    except subprocess.TimeoutExpired:
        outcome = "timeout"
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return outcome, round((time.monotonic() - started) * 1000)

def report(verify=False):
    rows = []
    for tool, title, use, config in (("yosys","Yosys","RTL / 标准单元 .v 解析与综合相关导出","DIGITAL_CANVAS_YOSYS"),
                                     ("dot","Graphviz dot","自动布局中的节点排布","DIGITAL_CANVAS_DOT")):
        path, state, source = command(tool)
        basename = os.path.splitext(os.path.basename(path))[0].lower() if path else ""
        kind = ({"yowasp-yosys":"YoWASP", "yosys":"yosys", "pyosys-classic":"原生 pyosys 适配器"}.get(basename, "自定义命令")
                if tool=="yosys" else ("dot" if basename=="dot" else "自定义命令"))
        elapsed = None
        if path and verify:
            state, elapsed = probe(tool, path)
        hint = {"found":"已定位可执行文件；如需检查实际运行，请在同一环境运行命令行自检。",
                "ok":"已用内置合成用例验证，不代表所有设计均兼容。",
                "timeout":"测试在限定时间内未结束；可先检查本机工具的启动和缓存。",
                "failed":"微型测试未生成预期结果；检查工具版本、运行库和执行权限。",
                "invalid":f"{config} 已设置但不可用，请设为本机可执行文件的绝对路径后重启。",
                "missing":f"在服务机安装工具或设置 {config} 后重启。"}[state]
        suffix = "仍可打开已有 Canvas 工程或离线快照。" if tool=="yosys" else "仍可手动摆放或使用内置快速分层；默认在找不到 dot 时回退，不掩盖已安装 dot 的运行错误。"
        rows.append(row(tool,title,state,use,hint+(" "+suffix if state not in ("found","ok") else ""), source=source, implementation=kind if path else None, elapsed_ms=elapsed))
    linux = sys.platform.startswith("linux")
    config = linux and all(os.environ.get(k) for k in ("VERDI_HOME","DIGITAL_CANVAS_KDB_ROOT"))
    rows.append(row("live-kdb","Verdi 实时 KDB","configured" if config else "inactive","读取服务机上的 KDB",
                    ("环境变量已设置；未访问 KDB 或检查许可证。" if config else
                    ("在有 Verdi 的 Linux/WSL 服务机设置 VERDI_HOME 和 DIGITAL_CANVAS_KDB_ROOT。" if linux else
                     "Windows 原生服务不读取实时 KDB；请在 Linux/WSL 服务机运行，或打开离线快照。"))))
    rows.append(row("snapshot","离线 KDB 快照","offline","浏览已导出的快照 ZIP","不需要本机安装 Yosys、Graphviz 或 Verdi；此项不验证具体快照。"))
    # No hostname, account, project path, tool paths, design names, or environment values.
    libc = ""
    if hasattr(os,"confstr"):
        try: libc = os.confstr("CS_GNU_LIBC_VERSION") or ""
        except (OSError, ValueError): pass
    return {"version":VERSION_FILE.read_text(encoding="utf-8").strip(),
            "host":{"system":platform.system(),"arch":platform.machine(),"python":platform.python_version(),"libc":libc},
            "mode":"microtest" if verify else "discovery", "tools":rows}

def format_report(data):
    h=data["host"]
    lines=[f"Digital Canvas {data['version']} · 服务端环境",
           " / ".join(v for v in (h["system"],h["arch"],"Python "+h["python"],h["libc"]) if v)]
    for r in data["tools"]:
        display=f" ({r['implementation']}, {r['source']})" if r.get("implementation") else ""
        ms=f" · {r['elapsed_ms']} ms" if r.get("elapsed_ms") is not None else ""
        lines.append(f"{r['name']}{display}：{r['label']}{ms}。{r['guidance']}")
    return "\n".join(lines)

if __name__ == "__main__":
    cli=argparse.ArgumentParser(description="Digital Canvas 本机离线工具体检；不读取工程。")
    cli.add_argument("--verify",action="store_true",help="在临时目录运行内置 Yosys / dot 微型用例，不启动 Verdi。")
    cli.add_argument("--json",action="store_true",help="输出不含路径的 JSON。")
    args=cli.parse_args(); data=report(args.verify)
    print(json.dumps(data,ensure_ascii=False,indent=2) if args.json else format_report(data))
    # Passive discovery is informational. Verification must not silently pass
    # if a requested external tool is missing or unusable.
    sys.exit(int(args.verify and any(r["state"]!="ok" for r in data["tools"] if r["id"] in ("yosys","dot"))))
