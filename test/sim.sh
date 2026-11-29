#!/usr/bin/env bash
# Usage: test/sim.sh <level index> <route.json>  — runs the route synchronously in the open agent-browser page.
set -euo pipefail
L=$1; R=$(cat "$2")
agent-browser eval "G.start($L); JSON.stringify(G.sim($R))"
