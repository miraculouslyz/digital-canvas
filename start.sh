#!/bin/sh
set -eu
cd "$(dirname "$0")"
PYTHON=${PYTHON:-python3}
"$PYTHON" -c 'import sys; assert sys.version_info >= (3,11), "Python 3.11+ required"'
if [ "${1:-}" = "--doctor" ]; then
    shift
    exec "$PYTHON" canvas_doctor.py "$@"
fi
exec "$PYTHON" server.py "$@"
