import json, sys
sys.path.insert(0, __file__.rsplit("/", 1)[0])
from route import *

R = {}
R[0] = [
  go(-7.4), *jump(),
  go(-3.7, ground=True), *jump(),
  go(6.5), layer(False, ["right"]),
  go(10.8), frames(4), layer(True), layer(True),
  go(11.4), *jump(),
  go(13.6, ground=True), *jump(),
  go(16.0), layer(False), wait("g.grounded"),
  wait("g.level.props[0].body.translation().x>22.4", ["right"], 400),
  frames(14, ["left"]), *jump(), frames(4), *jump(),
  go(34.3, mx=400), *jump(),
  go(39.2, mx=200),
  {"hold": ["right", "jump", "grab"], "press": ["jump"], "until": "g.grab", "max": 80, "log": True},
  wait("g.grab && g.grab.rope && g.grab.rope.angle>0.7", ["right", "grab"], 400),
  wait("g.grounded", ["right"], 120),
  go(50, mx=200),
  wait("g.level.props[2].body.translation().x>55.75", ["right"], 400),
  frames(10, ["left"]), *jump(), go(63.6, mx=600),
]
if __name__ == "__main__":
    i = int(sys.argv[1]); n = int(sys.argv[2]) if len(sys.argv) > 2 else 999
    print(json.dumps(R[i][:n]))
