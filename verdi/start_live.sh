#!/usr/bin/env bash
# Start a localhost-only 0.3.5-A test, without using your usual editor project.
set -euo pipefail
: "${VERDI_HOME:?First load your existing Verdi environment}"
: "${DIGITAL_CANVAS_KDB_ROOT:?Set a private directory containing the permitted .daidir folders}"
test -d "$VERDI_HOME" || { printf '%s\n' "VERDI_HOME is not an existing directory." >&2; exit 2; }
test -d "$DIGITAL_CANVAS_KDB_ROOT" || { printf '%s\n' "The KDB root directory does not exist." >&2; exit 2; }
test "$(realpath -- "$DIGITAL_CANVAS_KDB_ROOT")" != "/" ||
  { printf '%s\n' "Choose a specific KDB directory, not the filesystem root." >&2; exit 2; }
runtime="$VERDI_HOME/platform/linux64/python-3.11"
test -x "${NPI_PYTHON:-$runtime/bin/python3}" ||
  { printf '%s\n' "No compatible Verdi NPI Python found. Load the matching vendor environment." >&2; exit 2; }
base="$(cd -- "$(dirname -- "$0")/.." && pwd -P)"
port="${DIGITAL_CANVAS_PORT:-8769}"
work="$(mktemp -d -t digital-canvas-preview-XXXXXXXX)"
trap 'rm -f -- "$work/unused-editor.canvas.json"; rmdir -- "$work"' EXIT
export PYTHONDONTWRITEBYTECODE=1
printf 'Open the isolated preview at http://127.0.0.1:%s/?verdi-live=1\n' "$port"
python3 "$base/server.py" --port "$port" --project "$work/unused-editor.canvas.json"
