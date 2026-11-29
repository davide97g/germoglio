#!/usr/bin/env bash
# Usage: test/sim.sh <level> [steps]  — runs the scripted route synchronously in the open agent-browser page.
set -euo pipefail
cd "$(dirname "$0")/.."
R=$(python3 test/routes.py "$1" "${2:-999}")
agent-browser eval "window.freeze=true; G.start($1); window.__r=JSON.stringify(G.sim($R)); window.freeze=false; window.__r"
