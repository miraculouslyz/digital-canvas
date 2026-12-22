#!/usr/bin/env bash
set -euo pipefail
: "${VERDI_HOME:?Set VERDI_HOME before starting the local service}"
export NOVAS_HOME="${NOVAS_HOME:-$VERDI_HOME}"
export PYTHONNOUSERSITE=1
export PYTHONPATH="$VERDI_HOME/share/NPI/python"
runtime="$VERDI_HOME/platform/linux64/python-3.11"
export LD_LIBRARY_PATH="$VERDI_HOME/share/NPI/lib/linux64:$runtime/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
exec "${NPI_PYTHON:-$runtime/bin/python3}" "$(dirname "$0")/live_export.py" "$@"
