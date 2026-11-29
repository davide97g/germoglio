import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { Level, LZ, ropePoint, type LevelDef, type Prop, type Rope, type Tints } from "./level";
import { makeGermoglio, type Doll } from "./germoglio";
import type { Input } from "./input";
import type { Outfit } from "./costumes";
import { felt, soft } from "./materials";

// One play session of a level: the doll's controller (run, variable jump with coyote time and buffering, plane
// switching, grab/drag/hang/swing), checkpoints with lives, hazards, bubbles with a combo multiplier, the camera.

export const HALF = 0.2,
  RAD = 0.24; // capsule: 0.88 tall
const FOOT = HALF + RAD;
const MAXV = 3.9;
const JUMP = 7.1;

export interface GameEvents {
  score(score: number, add: number, mult: number, at: THREE.Vector3): void;
  lives(n: number, max: number): void;
  prize(id: string): void;
  checkpoint(): void;
  finish(r: Result): void;
  gameover(): void;
  sfx(name: string, opt?: number): void;
  combo(mult: number): void;
}
export interface Result {
  score: number;
  bubbles: number;
  timeBonus: number;
  time: number;
  deaths: number;
  prizes: string[];
  prizeTotal: number;
  bubblesGot: number;
  bubbleTotal: number;
}

type Grab = { k: "prop"; prop: Prop; off: number } | { k: "sponge"; handle: number; off: THREE.Vector3 } | { k: "rope"; rope: Rope } | null;

export class Game {
  level: Level;
  doll: Doll;
  body: RAPIER.RigidBody;
  probe = new RAPIER.Capsule(HALF, RAD - 0.03);
  private squish = new RAPIER.Capsule(HALF * 0.5, RAD * 0.45);
  layer = 1;
  grounded = false;
  private wasGrounded = false;
  private lastVy = 0;
  private coyote = 0;
  private jumpBuf = 0;
  private jumpHeld = false;
  grab: Grab = null;
  private regrab = 0;
  private regrabWhat: unknown = null;
  private groundHandle: number | null = null;
  private platVel = new THREE.Vector3();
  state: "play" | "dead" | "finished" | "over" = "play";
  private deadT = 0;
  lives = 4;
  maxLives = 4;
  check: { x: number; y: number; layer: number };
  score = 0;
  bubbleScore = 0;
  bubblesGot = 0;
  chain = 0;
  private chainT = 0;
  time = 0;
  deaths = 0;
  prizes: string[] = [];
  landed = 0;
  par: number;
  camPos = new THREE.Vector3();
  camLook = new THREE.Vector3();
  private fluff: { m: THREE.Mesh; v: THREE.Vector3; life: number }[] = [];
  private puffs: { s: THREE.Sprite; life: number }[] = [];
  private fxGroup = new THREE.Group();
  private tmp = new THREE.Vector3();
  private finishT = 0;
  private stepPhase = 0;
  private waveT = 1.2;

  constructor(
    def: LevelDef,
    tints: Tints,
    outfit: Outfit,
    hq: boolean,
    private input: Input,
    private ev: GameEvents,
    par = 90,
  ) {
    this.par = par;
    this.level = new Level(def, tints);
    this.maxLives = this.lives = def.lives ?? 4;
    this.doll = makeGermoglio(outfit, hq);
    this.level.group.add(this.doll.root, this.fxGroup);
    const s = this.level.start;
    this.layer = this.level.startLayer;
    this.check = { x: s.x, y: s.y, layer: this.layer };
    this.body = this.level.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(s.x, s.y + 0.2, LZ[this.layer]).lockRotations().setLinearDamping(0));
    this.level.world.createCollider(RAPIER.ColliderDesc.capsule(HALF, RAD).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setDensity(1.2), this.body);
    this.camPos.set(s.x, s.y + 1.6, 7.6);
    this.camLook.set(s.x, s.y + 0.6, 0);
    // death fluff pool (felt bits)
    const cols = [0x9cb386, 0xefe4c8, 0x6f9a45];
    for (let i = 0; i < 26; i++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.04 + Math.random() * 0.04, 0), felt(cols[i % 3]));
      m.visible = false;
      m.castShadow = true;
      this.fxGroup.add(m);
      this.fluff.push({ m, v: new THREE.Vector3(), life: 0 });
    }
    const pm = new THREE.SpriteMaterial({ map: soft(), color: 0xf3ead8, transparent: true, opacity: 0.6, depthWrite: false });
    for (let i = 0; i < 12; i++) {
      const s2 = new THREE.Sprite(pm.clone());
      s2.visible = false;
      this.fxGroup.add(s2);
      this.puffs.push({ s: s2, life: 0 });
    }
  }

  get pos() {
    const t = this.body.translation();
    return this.tmp.set(t.x, t.y, t.z);
  }

  private groundCheck(): boolean {
    const p = this.body.translation();
    const w = this.level.world;
    this.groundHandle = null;
    let best = 99;
    for (const ox of [-0.16, 0, 0.16]) {
      const h = w.castRay(new RAPIER.Ray({ x: p.x + ox, y: p.y, z: p.z }, { x: 0, y: -1, z: 0 }), FOOT + 0.08, true, undefined, undefined, undefined, this.body);
      if (h && h.timeOfImpact < best) {
        best = h.timeOfImpact;
        this.groundHandle = h.collider.handle;
      }
    }
    return best < 99;
  }

  private blockedAt(z: number, dy = 0.1) {
    const p = this.body.translation();
    return !!this.level.world.intersectionWithShape({ x: p.x, y: p.y + dy, z }, { x: 0, y: 0, z: 0, w: 1 }, this.probe, undefined, undefined, undefined, this.body);
  }

  private tryLayer(to: number) {
    if (to < 0 || to > 2) return;
    if (this.grab && this.grab.k !== "prop") return;
    if (this.blockedAt(LZ[to])) {
      this.ev.sfx("nope");
      return;
    }
    if (this.grab) this.release();
    this.layer = to;
    this.ev.sfx("layer");
    if (this.grounded) {
      const v = this.body.linvel();
      this.body.setLinvel({ x: v.x, y: 3.4, z: v.z }, true);
    }
  }

  private release(jump = false) {
    const g = this.grab;
    if (!g) return;
    if (g.k === "rope") {
      const r = g.rope;
      r.held = false;
      const tv = r.omega * r.grip;
      const vx = Math.cos(r.angle) * tv,
        vy = Math.sin(r.angle) * tv;
      this.body.setLinvel({ x: vx + this.input.axisX() * 1.2, y: vy + (jump ? 5.2 : 0.5), z: 0 }, true);
      this.regrabWhat = r;
    } else if (g.k === "sponge") {
      this.body.setLinvel({ x: this.input.axisX() * 3, y: jump ? JUMP * 0.95 : 0, z: 0 }, true);
      this.regrabWhat = g.handle;
    } else this.regrabWhat = g.prop;
    this.body.setGravityScale(1, true);
    this.regrab = 0.35;
    this.grab = null;
    this.ev.sfx("release");
  }

  private tryGrab(edge: boolean) {
    const p = this.body.translation();
    const hand = new THREE.Vector3(p.x, p.y + 0.3, p.z);
    const L = this.level;
    // rope
    for (const r of L.ropes) {
      if (r.layer !== this.layer || (this.regrab > 0 && this.regrabWhat === r)) continue;
      const a = r.anchor,
        b = ropePoint(r, r.len);
      const ab = b.clone().sub(a);
      const t = THREE.MathUtils.clamp(hand.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
      const c = a.clone().addScaledVector(ab, t);
      if (Math.hypot(c.x - hand.x, c.y - hand.y) < 0.5) {
        r.held = true;
        r.grip = THREE.MathUtils.clamp(t * r.len, Math.min(0.7, r.len), r.len);
        const v = this.body.linvel();
        r.omega = THREE.MathUtils.clamp((v.x * Math.cos(r.angle) + v.y * Math.sin(r.angle)) / r.grip, -3, 3);
        this.grab = { k: "rope", rope: r };
        this.body.setGravityScale(0, true);
        this.ev.sfx("grab");
        return;
      }
    }
    // sponge: anything spongy touching the hands
    let sponge: RAPIER.Collider | null = null;
    L.world.intersectionsWithShape(
      { x: p.x, y: p.y + 0.15, z: p.z },
      { x: 0, y: 0, z: 0, w: 1 },
      new RAPIER.Capsule(HALF + 0.08, RAD + 0.12),
      (c) => {
        if (L.sponges.has(c.handle) && !(this.regrab > 0 && this.regrabWhat === c.handle)) {
          sponge = c;
          return false;
        }
        return true;
      },
      undefined,
      undefined,
      undefined,
      this.body,
    );
    if (sponge) {
      const c = sponge as RAPIER.Collider;
      const ct = c.translation();
      this.grab = { k: "sponge", handle: c.handle, off: new THREE.Vector3(p.x - ct.x, p.y - ct.y, 0) };
      // hang under or beside it: the hands are at +0.74 above the feet
      this.body.setGravityScale(0, true);
      this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      this.ev.sfx("grab");
      return;
    }
    // lever (edge only)
    if (edge)
      for (const l of L.levers) {
        if (l.layer !== this.layer) continue;
        if (Math.abs(l.pos.x - p.x) < 0.85 && Math.abs(l.pos.y + 0.4 - p.y) < 0.9) {
          l.on = !l.on;
          L.signals.set(l.sig, l.on);
          this.ev.sfx("lever");
          return;
        }
      }
    // props
    if (!this.grounded) return;
    let best: Prop | null = null,
      bd = 9;
    for (const pr of L.props) {
      if (pr.kind === "seesaw" || (this.regrab > 0 && this.regrabWhat === pr)) continue;
      const t = pr.body.translation();
      if (Math.abs(t.z - p.z) > 0.45) continue;
      const dx = Math.abs(t.x - p.x) - pr.hx;
      if (dx < 0.42 && Math.abs(t.y - (p.y - FOOT + pr.hy)) < pr.hy + 0.5 && dx < bd) {
        bd = dx;
        best = pr;
      }
    }
    if (best) {
      const t = best.body.translation();
      this.grab = { k: "prop", prop: best, off: Math.sign(t.x - p.x || 1) * (best.hx + RAD + 0.06) };
      this.ev.sfx("grab");
    }
  }

  lastDeath = "";
  die(kind: string) {
    if (this.state !== "play") return;
    this.lastDeath = kind;
    if (this.grab) this.release();
    this.state = "dead";
    this.deadT = 0;
    this.deaths++;
    this.chain = 0;
    this.lives--;
    this.ev.lives(Math.max(0, this.lives), this.maxLives);
    this.ev.sfx(kind === "foil" ? "zap" : "death");
    if (kind === "foil") this.ev.sfx("death");
    const p = this.pos.clone().add(new THREE.Vector3(0, 0.45, 0));
    for (const f of this.fluff) {
      f.m.visible = true;
      f.m.position.copy(p);
      f.v.set((Math.random() - 0.5) * 6, 2 + Math.random() * 5, (Math.random() - 0.5) * 3);
      f.life = 1.2;
    }
    this.doll.root.visible = false;
    this.body.setEnabled(false);
  }

  private respawn() {
    const c = this.check;
    this.layer = c.layer;
    this.body.setEnabled(true);
    this.body.setTranslation({ x: c.x, y: c.y + 0.6, z: LZ[c.layer] }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setGravityScale(1, true);
    this.doll.root.visible = true;
    this.state = "play";
    this.landed = 0;
  }

  /** Fixed step (1/60 s). */
  step(dt: number) {
    const L = this.level;
    const inp = this.input;
    const tick = { t: L.time, dt, player: this.pos.clone(), playerLayer: this.layer, sfx: (n: string) => this.ev.sfx(n) };
    L.step(dt, tick);

    if (this.state === "dead") {
      this.deadT += dt;
      if (this.deadT > 1.1) {
        if (this.lives <= 0) {
          this.state = "over";
          this.ev.gameover();
        } else this.respawn();
      }
      L.world.step();
      inp.consume();
      return;
    }
    if (this.state === "finished" || this.state === "over") {
      const v = this.body.linvel();
      this.body.setLinvel({ x: v.x * 0.8, y: v.y, z: v.z }, true);
      this.finishT += dt;
      L.world.step();
      inp.consume();
      return;
    }

    this.time += dt;
    this.regrab = Math.max(0, this.regrab - dt);
    this.chainT += dt;
    if (this.chainT > 1.4 && this.chain) {
      this.chain = 0;
      this.ev.combo(1);
    }

    this.grounded = this.grab?.k === "rope" || this.grab?.k === "sponge" ? false : this.groundCheck();
    const v = this.body.linvel();
    const p = this.body.translation();
    const ax = inp.axisX();

    // platform under the feet
    this.platVel.set(0, 0, 0);
    if (this.grounded && this.groundHandle !== null) L.surfaceVel(this.groundHandle, new THREE.Vector3(p.x, p.y - FOOT, p.z), dt, this.platVel);

    if (this.grounded) this.coyote = 0.1;
    else this.coyote -= dt;
    if (inp.pressed("jump")) this.jumpBuf = 0.13;
    else this.jumpBuf -= dt;

    // grab
    const gHeld = inp.held("grab");
    if (!gHeld && this.grab) this.release();
    if (gHeld && !this.grab) this.tryGrab(inp.pressed("grab"));

    if (inp.pressed("up")) this.tryLayer(this.layer + 1);
    if (inp.pressed("down")) this.tryLayer(this.layer - 1);

    const g = this.grab;
    if (g?.k === "rope") {
      const r = g.rope;
      const climb = (inp.held("up") ? 1 : 0) - (inp.held("down") ? 1 : 0);
      r.grip = THREE.MathUtils.clamp(r.grip - climb * 1.6 * dt, Math.min(0.7, r.len), r.len);
      r.omega += (-(18 / r.grip) * Math.sin(r.angle) + (ax * 5.5 * Math.cos(r.angle)) / r.grip - r.omega * 0.12) * dt;
      r.omega = THREE.MathUtils.clamp(r.omega, -4.5, 4.5);
      r.angle = THREE.MathUtils.clamp(r.angle + r.omega * dt, -1.35, 1.35);
      const hp = ropePoint(r, r.grip);
      const target = { x: hp.x, y: hp.y - 0.74 + FOOT, z: hp.z };
      this.body.setTranslation(target, true);
      this.body.setLinvel({ x: Math.cos(r.angle) * r.omega * r.grip, y: Math.sin(r.angle) * r.omega * r.grip, z: 0 }, true);
      if (inp.pressed("jump")) {
        this.release(true);
        this.ev.sfx("jump");
      }
    } else if (g?.k === "sponge") {
      const c = L.world.getCollider(g.handle);
      const ct = c.translation();
      const he = (c.shape as RAPIER.Cuboid).halfExtents;
      g.off.x = THREE.MathUtils.clamp(g.off.x + ax * 1.6 * dt, -he.x - 0.15, he.x + 0.15);
      this.body.setTranslation({ x: ct.x + g.off.x, y: ct.y + g.off.y, z: LZ[this.layer] }, true);
      const sv = new THREE.Vector3();
      L.surfaceVel(g.handle, new THREE.Vector3(ct.x, ct.y, ct.z), dt, sv);
      this.body.setLinvel({ x: sv.x, y: sv.y, z: 0 }, true);
      if (inp.pressed("jump")) {
        this.release(true);
        this.ev.sfx("jump");
      }
    } else {
      const dragging = g?.k === "prop";
      const heavy = dragging ? Math.min(1, 0.55 / Math.max(0.2, g.prop.body.mass())) : 1;
      const maxV = dragging ? 2.3 * Math.max(0.55, heavy) : MAXV;
      const accel = this.grounded ? 16 : 7;
      const base = this.platVel.x;
      let vx = v.x + (ax * maxV + base - v.x) * Math.min(1, accel * dt);
      let vy = v.y;
      if (this.jumpBuf > 0 && this.coyote > 0 && !dragging) {
        vy = JUMP + Math.min(2, Math.max(0, this.platVel.y) * 0.4);
        this.jumpBuf = 0;
        this.coyote = 0;
        this.jumpHeld = true;
        this.ev.sfx("jump");
      }
      if (this.jumpHeld && !inp.held("jump") && vy > 0) {
        vy *= 0.45; // short hop on early release
        this.jumpHeld = false;
      }
      if (vy <= 0) this.jumpHeld = false;
      if (this.grounded && this.platVel.y < 0 && vy <= 0.1) vy = Math.min(vy, this.platVel.y);
      vy = Math.max(vy, -16);
      const vz = THREE.MathUtils.clamp((LZ[this.layer] - p.z) * 10, -6, 6);
      // don't glue to walls in the air
      if (!this.grounded && Math.abs(vx) > 0.1 && this.blockedAt(p.z + 0, 0) === false) {
        /* free */
      }
      // step assist: hop up small ledges (seesaw ends, thin felt) instead of stalling against them
      if (this.grounded && ax !== 0 && vy < 1 && !dragging) {
        const w = L.world;
        const dir = { x: Math.sign(ax), y: 0, z: 0 };
        const low = w.castRay(new RAPIER.Ray({ x: p.x, y: p.y - FOOT + 0.15, z: p.z }, dir), RAD + 0.12, true, undefined, undefined, undefined, this.body);
        const high = w.castRay(new RAPIER.Ray({ x: p.x, y: p.y - FOOT + 0.45, z: p.z }, dir), RAD + 0.2, true, undefined, undefined, undefined, this.body);
        if (low && !high) vy = 3.6;
      }
      this.body.setLinvel({ x: vx, y: vy, z: vz }, true);
      if (dragging) {
        const pr = g.prop;
        const t = pr.body.translation();
        const pv = pr.body.linvel();
        const dx = p.x + g.off - t.x;
        if (Math.abs(t.z - p.z) > 0.6 || Math.abs(dx) > 1.0 || Math.abs(t.y - (p.y - FOOT + pr.hy)) > pr.hy + 0.9) this.release();
        else pr.body.setLinvel({ x: THREE.MathUtils.clamp(dx * 12 + vx * 0.6, -4, 4), y: pv.y, z: 0 }, true);
        vx = 0;
      }
      if (this.grounded && Math.abs(vx) > 1 && !dragging) {
        this.stepPhase += Math.abs(vx) * dt;
        if (this.stepPhase > 0.45) {
          this.stepPhase = 0;
          this.ev.sfx("step");
        }
      }
    }

    // landing
    this.landed = 0;
    if (this.grounded && !this.wasGrounded && this.lastVy < -2.5) {
      this.landed = -this.lastVy;
      this.ev.sfx("land", this.landed);
      this.puff(this.pos.clone(), Math.min(1, this.landed / 10));
    }
    this.wasGrounded = this.grounded;
    this.lastVy = v.y;

    L.world.step();
    inp.consume();

    // after physics: hazards, falls, pickups, checkpoints, finish
    const q = this.pos;
    const killY = L.def.killY ?? -2.5;
    if (q.y < killY) return this.die("fall");
    // squashed by a piston / platform: a moving solid ends up deep inside the doll
    const deep = L.world.intersectionWithShape({ x: q.x, y: q.y, z: q.z }, { x: 0, y: 0, z: 0, w: 1 }, this.squish, undefined, undefined, undefined, this.body, (c) => L.kinByCollider.has(c.handle));
    if (deep) return this.die("squish");
    for (const h of L.hazards) {
      if (!h.on()) continue;
      const b = h.box;
      if (q.x + 0.2 > b.min.x && q.x - 0.2 < b.max.x && q.y + FOOT > b.min.y && q.y - FOOT < b.max.y && q.z + 0.2 > b.min.z && q.z - 0.2 < b.max.z) return this.die(h.kind);
    }
    const c = this.tmp.set(q.x, q.y + 0.1, q.z);
    for (const b of L.bubbles) {
      if (b.taken) continue;
      if (b.mesh.position.distanceTo(c) < (b.prize ? 0.8 : 0.6)) {
        b.taken = true;
        if (b.prize) {
          this.prizes.push(b.prize);
          this.ev.prize(b.prize);
          this.ev.sfx("prize");
        } else {
          this.chain = this.chainT < 1.4 ? this.chain + 1 : 1;
          this.chainT = 0;
          const mult = Math.min(5, 1 + Math.floor((this.chain - 1) / 2));
          const add = b.value * mult;
          this.score += add;
          this.bubbleScore += add;
          this.bubblesGot++;
          this.ev.score(this.score, add, mult, b.mesh.position.clone());
          this.ev.combo(mult);
          this.ev.sfx("bubble", Math.min(9, this.chain - 1));
        }
      }
    }
    for (const ch of L.checks) {
      if (!ch.active && ch.x > this.check.x + 0.5 && q.x > ch.x - 0.3 && Math.abs(q.y - ch.y) < 3) {
        for (const o of L.checks) o.active = false;
        ch.active = true;
        (ch.flag as THREE.Mesh).material = felt(0x6f9a45);
        this.check = { x: ch.x, y: ch.y, layer: this.layer };
        this.lives = this.maxLives;
        this.ev.lives(this.lives, this.maxLives);
        this.ev.checkpoint();
        this.ev.sfx("checkpoint");
      }
    }
    const f = L.finish;
    if (Math.abs(q.x - f.x) < 0.7 && q.y > f.y - 0.5 && q.y < f.y + 2.4) {
      this.state = "finished";
      this.finishT = 0;
      if (this.grab) this.release();
      this.doll.wave();
      this.ev.sfx("finish");
      const timeBonus = Math.max(0, Math.round((this.par - this.time) * 10));
      const res: Result = {
        score: this.score + timeBonus,
        bubbles: this.bubbleScore,
        timeBonus,
        time: this.time,
        deaths: this.deaths,
        prizes: this.prizes.slice(),
        prizeTotal: L.prizeIds.length,
        bubblesGot: this.bubblesGot,
        bubbleTotal: L.totalBubbles,
      };
      this.score = res.score;
      this.ev.finish(res);
    }
  }

  private puff(at: THREE.Vector3, k: number) {
    let n = Math.round(3 + k * 5);
    for (const p of this.puffs) {
      if (p.life > 0) continue;
      p.life = 0.5;
      p.s.visible = true;
      p.s.position.set(at.x + (Math.random() - 0.5) * 0.5, at.y - FOOT + 0.05, at.z + (Math.random() - 0.5) * 0.3);
      p.s.userData.vx = (Math.random() - 0.5) * 1.5;
      p.s.scale.setScalar(0.15);
      if (--n <= 0) break;
    }
  }

  /** Per-frame visuals + camera. */
  frame(dt: number, t: number, camera: THREE.PerspectiveCamera, focus: THREE.Vector3) {
    const L = this.level;
    L.sync(t, dt);
    const p = this.body.translation();
    const v = this.body.linvel();
    this.doll.root.position.set(p.x, p.y - FOOT, p.z);
    this.doll.update(dt, {
      vx: this.state === "finished" ? 0 : v.x - this.platVel.x,
      vy: v.y,
      grounded: this.grounded || this.state === "finished",
      grab: this.grab?.k === "prop" ? Math.sign(this.grab.off) : 0,
      hang: this.grab?.k === "rope" || this.grab?.k === "sponge",
      climb: 0,
      landed: this.landed,
      pushing: false,
    });
    if (this.state === "finished") {
      this.waveT -= dt;
      if (this.waveT < 0) {
        this.waveT = 2.4;
        this.doll.wave();
      }
    }
    if (this.grab?.k === "rope") this.doll.root.rotation.z = -this.grab.rope.angle * 0.8;
    else this.doll.root.rotation.z *= 0.8;

    for (const f of this.fluff) {
      if (f.life <= 0) continue;
      f.life -= dt;
      f.v.y -= 12 * dt;
      f.m.position.addScaledVector(f.v, dt);
      f.m.rotation.x += dt * 8;
      f.m.rotation.y += dt * 6;
      if (f.m.position.y < 0.03) {
        f.m.position.y = 0.03;
        f.v.multiplyScalar(0.5);
        f.v.y = Math.abs(f.v.y) * 0.4;
      }
      if (f.life <= 0) f.m.visible = false;
    }
    for (const pf of this.puffs) {
      if (pf.life <= 0) continue;
      pf.life -= dt;
      pf.s.position.x += (pf.s.userData.vx as number) * dt;
      pf.s.position.y += dt * 0.4;
      pf.s.scale.setScalar(0.15 + (0.5 - pf.life) * 0.9);
      (pf.s.material as THREE.SpriteMaterial).opacity = Math.max(0, pf.life) * 1.1;
      if (pf.life <= 0) pf.s.visible = false;
    }

    // camera: side-on, a little above, leading where the doll runs
    const D = L.def;
    const lead = THREE.MathUtils.clamp(v.x * 0.28, -0.9, 0.9);
    const cx = THREE.MathUtils.clamp(p.x + lead, D.x0 + 3.2, D.x1 - 3.2) + (this.state === "finished" ? 1.3 : 0);
    const fin = this.state === "finished";
    const tz = (fin ? 5.0 : 6.7) + LZ[this.layer] * 0.4;
    const target = this.tmp.set(cx, Math.max(1.4, p.y + (fin ? 0.8 : 1.2)), tz);
    const kx = Math.min(1, dt * 4.5),
      ky = Math.min(1, dt * 3);
    this.camPos.x += (target.x - this.camPos.x) * kx;
    this.camPos.y += (target.y - this.camPos.y) * ky;
    this.camPos.z += (target.z - this.camPos.z) * ky;
    this.camLook.x += (cx - this.camLook.x) * kx;
    this.camLook.y += (Math.max(0.6, p.y + 0.4) - this.camLook.y) * ky;
    this.camLook.z += (LZ[this.layer] * 0.6 - this.camLook.z) * ky;
    const wob = (a: number, b: number, c: number) => Math.sin(t * a) * 0.6 + Math.sin(t * b + 1.3) * 0.3 + Math.sin(t * c + 2.1) * 0.1;
    camera.position.set(this.camPos.x + wob(0.7, 1.9, 4.3) * 0.03, this.camPos.y + wob(0.9, 2.3, 5.1) * 0.025, this.camPos.z);
    camera.lookAt(this.camLook.x + wob(0.5, 1.4, 3.7) * 0.015, this.camLook.y, this.camLook.z);
    camera.rotateZ(wob(0.4, 1.1, 2.9) * 0.003);
    focus.set(p.x, p.y + 0.15, p.z);
  }

  /** For the scripted bot and debugging. */
  place(x: number, y: number, layer: number) {
    this.layer = layer;
    this.body.setTranslation({ x, y, z: LZ[layer] }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.camPos.set(x, y + 1.2, 6.7 + LZ[layer] * 0.4);
    this.camLook.set(x, y + 0.4, LZ[layer] * 0.6);
  }

  dispose() {
    this.doll.dispose();
    this.level.dispose();
  }
}
