#!/usr/bin/env bash
# Three 1280x720 screenshots of the mock via agent-browser (Chromium) on the local build.
# Output: shots/01-room.png, shots/02-grab.png, shots/03-back-layer.png
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="$PWD/shots"
mkdir -p "$OUT"
bun run build >/dev/null
bunx serve dist -l 5191 >/dev/null 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null; agent-browser close >/dev/null 2>&1 || true' EXIT
until curl -s -o /dev/null localhost:5191/; do sleep 0.5; done

ab() { agent-browser "$@" >/dev/null; }
js() { ab eval "$1; 1"; }
waitready() { for _ in $(seq 60); do [ "$(agent-browser eval 'window.mock && window.mock.ready' 2>/dev/null)" = "true" ] && return; sleep 0.5; done; }

ab set viewport 1280 720
ab open http://localhost:5191/
waitready
sleep 1

# 1. wide view of the room
js 'mock.shot(); mock.place(-0.4, 1, 2.2); mock.wide(true)'
sleep 3
ab screenshot "$OUT/01-room.png"

# 2. doll grabbing the crate, dragging it right
js 'mock.wide(false); mock.crate(-3.2); mock.place(-4.05, 1)'
sleep 1.5
js 'mock.key("ShiftLeft", true)'
sleep 0.3
js 'mock.key("KeyD", true)'
sleep 0.55
ab screenshot "$OUT/02-grab.png"
js 'mock.key("KeyD", false); mock.key("ShiftLeft", false)'

# 3. doll on the back layer near the button stairs, front props blurred
js 'mock.place(7.7, 2, 0.6)'
sleep 2.5
ab screenshot "$OUT/03-back-layer.png"
ls -la "$OUT"
