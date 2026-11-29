# Route helpers for the scripted bot (G.sim). Each level route is a list of steps; see routes.py.
def go(x, d="right", extra=None, mx=900, ground=False):
    c = f"p.x>{x}" if d == "right" else f"p.x<{x}"
    if ground: c += " && g.grounded"
    return {"hold": [d] + (extra or []), "until": c, "max": mx, "log": True}
def jump(d="right", extra=None):
    h = ([d] if d else []) + ["jump"] + (extra or [])
    return [{"hold": h, "press": ["jump"], "frames": 8}, {"hold": h, "until": "g.grounded", "max": 120}]
def wait(cond, hold=None, mx=600):
    return {"hold": hold or [], "until": cond, "max": mx, "log": True}
def frames(n, hold=None, press=None):
    s = {"hold": hold or [], "frames": n}
    if press: s["press"] = press
    return s
def layer(up=True, hold=None):
    return {"hold": hold or [], "press": ["up" if up else "down"], "frames": 14}
