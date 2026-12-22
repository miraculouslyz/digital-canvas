#!/usr/bin/env bash
# Read-only preflight for the current user's offline KDB service.
set -u
case "${1:-}" in
 --help|-h) echo 'bash verdi/check_live_env.sh [--probe-npi]  默认仅检查环境；--probe-npi 只导入供应商 NPI，不打开设计，不验证许可证。'; exit 0 ;;
 --probe-npi) probe=1 ;;
 '') probe=0 ;;
 *) echo '未知参数，见 --help。' >&2; exit 2 ;;
esac
[ "$#" -le 1 ] || { echo '只接受一个选项。' >&2; exit 2; }
errors=0
ok() { printf '[OK] %s\n' "$*"; }
note() { printf '[提示] %s\n' "$*"; }
bad() { printf '[缺项] %s\n' "$*"; errors=$((errors+1)); }
os=$(uname -s); arch=$(uname -m)
printf '主机：%s %s；C 库：%s\n' "$os" "$arch" "$(getconf GNU_LIBC_VERSION 2>/dev/null || echo 未识别)"
[ "$os/$arch" = Linux/x86_64 ] && ok '目标平台 Linux x86_64' || bad '此部署路径仅面向 Linux x86_64'
if python3 -B -c 'import sys; assert sys.version_info >= (3,11)' >/dev/null 2>&1; then ok "Canvas: $(python3 -V 2>&1)"; else bad 'Canvas 需要 python3 >= 3.11；使用本机兼容解释器，不要替换系统 Python'; fi
kroot=${DIGITAL_CANVAS_KDB_ROOT:-}
resolved=$(realpath -e -- "$kroot" 2>/dev/null || true)
if [ -n "$resolved" ] && [ "$resolved" != / ] && [ -d "$resolved" ] && [ -r "$resolved" ] && [ -x "$resolved" ]; then ok '专用 KDB 根目录存在且可访问（未扫描设计）'; else bad '设置 DIGITAL_CANVAS_KDB_ROOT 为可访问的专用目录，不能为 /'; fi
port=${DIGITAL_CANVAS_PORT:-8769}
if [[ "$port" =~ ^[1-9][0-9]{0,4}$ ]] && (( 10#$port <= 65535 )); then ok "服务端口 $port（未占用检测，请以实际启动为准）"; else bad 'DIGITAL_CANVAS_PORT 应是十进制 1–65535'; fi
mib=${DIGITAL_CANVAS_KDB_CACHE_MIB:-1024}
if [[ "$mib" =~ ^[1-9][0-9]{0,3}$ ]] && (( 10#$mib <= 8192 )); then ok "每个 KDB 副本上限 $mib MiB"; else bad 'DIGITAL_CANVAS_KDB_CACHE_MIB 应为 1–8192'; fi
home=${VERDI_HOME:-}
if [ -z "$home" ] || [ ! -d "$home" ]; then bad '先加载已有的 Verdi 环境并设置 VERDI_HOME'; else
  runtime="$home/platform/linux64/python-3.11"; py=${NPI_PYTHON:-$runtime/bin/python3}
  [ -x "$py" ] && [ ! -d "$py" ] && ok 'NPI 解释器存在' || bad '默认 NPI 解释器不存在；请按供应商说明设 NPI_PYTHON'
  if ((probe)); then
    # Match the service wrapper. Do not print environment variables, load a design,
    # or initialize/claim that we have tested a commercial license.
    if [ -x "$py" ] && ( cd / && NOVAS_HOME="${NOVAS_HOME:-$home}" PYTHONNOUSERSITE=1 PYTHONPATH="$home/share/NPI/python" LD_LIBRARY_PATH="$home/share/NPI/lib/linux64:$runtime/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" "$py" -B -s -c 'from pynpi import npisys,netlist; assert all(callable(getattr(m,n,None)) for m,ns in ((npisys,("init","load_design","end")),(netlist,("get_inst","get_net"))) for n in ns)' ) >/dev/null 2>&1; then
      ok 'NPI 导入与必要接口名称通过；未检验许可证或具体设计'
    else bad 'NPI 导入或接口名检查失败；核对供应商 Python、ABI、匹配的库路径；勿拷贝其他发行版的 pynpi'; fi
  fi
fi
if ((!probe)); then note '若允许加载已安装的本机供应商库，可加 --probe-npi；默认不加载。'; fi
note '未读 KDB、未启动服务、未访问网络；本检查不能证明已安装的运行时能打开目标 KDB。'
((errors == 0))
