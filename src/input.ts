// Keyboard + gamepad + touch, merged into a few actions. The game reads `held` and `pressed` once per fixed step.
export type Action = "left" | "right" | "up" | "down" | "jump" | "grab" | "pause" | "mute" | "confirm";

const KEYS: Record<string, Action> = {
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
  KeyW: "up",
  ArrowUp: "up",
  KeyS: "down",
  ArrowDown: "down",
  Space: "jump",
  ShiftLeft: "grab",
  ShiftRight: "grab",
  KeyE: "grab",
  KeyJ: "jump",
  KeyK: "grab",
  Escape: "pause",
  KeyP: "pause",
  KeyM: "mute",
  Enter: "confirm",
};

export class Input {
  private keys = new Set<Action>();
  private pad = new Set<Action>();
  private touch = new Set<Action>();
  private edges = new Set<Action>();
  private uiEdges = new Set<Action>();
  bot: Set<Action> | null = null;
  touchX = 0;
  enabled = true;
  usingTouch = false;
  usingPad = false;
  onAny: (() => void) | null = null;

  constructor() {
    addEventListener("keydown", (e) => {
      if (e.target instanceof HTMLInputElement) return;
      const a = KEYS[e.code];
      if (!a) return;
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
      if (!e.repeat) {
        this.edges.add(a);
        this.uiEdges.add(a);
      }
      this.keys.add(a);
      this.onAny?.();
    });
    addEventListener("keyup", (e) => {
      const a = KEYS[e.code];
      if (!a) return;
      // another key may still hold the same action (A and ArrowLeft)
      this.keys.delete(a);
    });
    addEventListener("blur", () => this.keys.clear());
  }

  private src() {
    if (this.bot) return [this.bot];
    return [this.keys, this.pad, this.touch];
  }
  held(a: Action) {
    return this.src().some((s) => s.has(a));
  }
  pressed(a: Action) {
    return this.edges.has(a);
  }
  /** Edge for menus (independent of the game's per-step consumption). */
  ui(a: Action) {
    const h = this.uiEdges.has(a);
    this.uiEdges.delete(a);
    return h;
  }
  axisX() {
    if (this.bot) return (this.bot.has("right") ? 1 : 0) - (this.bot.has("left") ? 1 : 0);
    let x = (this.held("right") ? 1 : 0) - (this.held("left") ? 1 : 0);
    if (this.touchX) x = this.touchX;
    if (this.padX) x = this.padX;
    return Math.max(-1, Math.min(1, x));
  }
  press(a: Action) {
    this.edges.add(a);
    this.uiEdges.add(a);
  }
  consume() {
    this.edges.clear();
  }
  clearUi() {
    this.uiEdges.clear();
  }

  // ---------- gamepad ----------
  private padX = 0;
  private padPrev = new Set<Action>();
  pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = Array.from(pads).find((p) => p && p.connected);
    this.pad.clear();
    this.padX = 0;
    if (!gp) return;
    const b = (i: number) => !!gp.buttons[i]?.pressed;
    const ax = gp.axes[0] ?? 0,
      ay = gp.axes[1] ?? 0;
    if (Math.abs(ax) > 0.25) this.padX = ax;
    if (b(14)) this.padX = -1;
    if (b(15)) this.padX = 1;
    if (this.padX < -0.3) this.pad.add("left");
    if (this.padX > 0.3) this.pad.add("right");
    if (ay < -0.7 || b(12)) this.pad.add("up");
    if (ay > 0.7 || b(13)) this.pad.add("down");
    if (b(0)) this.pad.add("jump");
    if (b(0)) this.pad.add("confirm");
    if (b(2) || b(5) || b(7) || b(1)) this.pad.add("grab");
    if (b(9)) this.pad.add("pause");
    if (b(8)) this.pad.add("mute");
    for (const a of this.pad)
      if (!this.padPrev.has(a)) {
        this.edges.add(a);
        this.uiEdges.add(a);
        this.usingPad = true;
        this.onAny?.();
      }
    this.padPrev = new Set(this.pad);
  }

  // ---------- touch ----------
  mountTouch(root: HTMLElement) {
    const el = document.createElement("div");
    el.id = "touch";
    el.innerHTML = `
      <div class="stick" id="t-stick"><div class="knob" id="t-knob"></div></div>
      <button class="tb" id="t-grab" aria-label="Afferra">afferra</button>
      <button class="tb big" id="t-jump" aria-label="Salta">salta</button>
      <button class="tb small" id="t-pause" aria-label="Pausa">II</button>`;
    root.appendChild(el);
    const stick = el.querySelector("#t-stick") as HTMLElement;
    const knob = el.querySelector("#t-knob") as HTMLElement;
    let sid: number | null = null,
      sx = 0,
      sy = 0,
      layerArmed = true;
    stick.addEventListener("pointerdown", (e) => {
      sid = e.pointerId;
      sx = e.clientX;
      sy = e.clientY;
      stick.setPointerCapture(e.pointerId);
      layerArmed = true;
    });
    stick.addEventListener("pointermove", (e) => {
      if (e.pointerId !== sid) return;
      const dx = e.clientX - sx,
        dy = e.clientY - sy;
      const R = 50;
      const l = Math.min(R, Math.hypot(dx, dy));
      const a = Math.atan2(dy, dx);
      knob.style.transform = `translate(${Math.cos(a) * l}px, ${Math.sin(a) * l}px)`;
      this.touchX = Math.abs(dx) > 10 ? Math.max(-1, Math.min(1, dx / 40)) : 0;
      // flick up/down to change plane
      if (layerArmed && Math.abs(dy) > 38 && Math.abs(dy) > Math.abs(dx) * 1.1) {
        this.press(dy < 0 ? "up" : "down");
        layerArmed = false;
      }
      if (Math.abs(dy) < 15) layerArmed = true;
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== sid) return;
      sid = null;
      this.touchX = 0;
      knob.style.transform = "";
    };
    stick.addEventListener("pointerup", end);
    stick.addEventListener("pointercancel", end);
    const hold = (id: string, a: Action) => {
      const b = el.querySelector(id) as HTMLElement;
      b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        this.touch.add(a);
        this.press(a);
        b.classList.add("on");
      });
      const up = () => {
        this.touch.delete(a);
        b.classList.remove("on");
      };
      b.addEventListener("pointerup", up);
      b.addEventListener("pointercancel", up);
      b.addEventListener("pointerleave", up);
    };
    hold("#t-jump", "jump");
    hold("#t-grab", "grab");
    (el.querySelector("#t-pause") as HTMLElement).addEventListener("pointerdown", (e) => {
      e.preventDefault();
      this.press("pause");
    });
    addEventListener(
      "touchstart",
      () => {
        this.usingTouch = true;
        document.body.classList.add("touch");
      },
      { passive: true },
    );
    if (matchMedia("(pointer: coarse)").matches) {
      this.usingTouch = true;
      document.body.classList.add("touch");
    }
  }
}
