#!/usr/bin/env bash
set -euo pipefail
: "${VERDI_HOME:?请先加载现有 Verdi 环境}"
export NOVAS_HOME="${NOVAS_HOME:-$VERDI_HOME}"
export PYTHONPATH="$VERDI_HOME/share/NPI/python${PYTHONPATH:+:$PYTHONPATH}"
runtime="$VERDI_HOME/platform/linux64/python-3.11"
export LD_LIBRARY_PATH="$VERDI_HOME/share/NPI/lib/linux64:$runtime/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
exec "${NPI_PYTHON:-$runtime/bin/python3}" "$(dirname "$0")/export_npi.py" "$@"
