import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { cardboard, cardEdge, felt, pbr, plastic, sponge, foil, yarn, matte, metal, soft } from "./materials";
import { button, spool, yarnBall, sh, BTN, tube } from "./kit";
import { stickerMesh } from "./stickers";

// ---------- level data format (shared by the 5 levels and by Crea) ----------
export const LZ = [1.3, 0, -1.3]; // front, middle, back plane
export const HALF_D = 0.65;
export type Mat = "card" | "felt" | "wood" | "sponge";
export interface Block {
  x: number; // left
  y: number; // bottom
  w: number;
  h: number;
  l0: number; // nearest layer (0 = front)
  l1: number; // farthest layer
  m: Mat;
  c?: number; // tint
}
type L = { l: number };
export type Ent =
  | ({ k: "start"; x: number; y: number } & L)
  | ({ k: "finish"; x: number; y: number } & L)
  | ({ k: "checkpoint"; x: number; y: number } & L)
  | ({ k: "bubble"; x: number; y: number; v?: number } & L)
  | ({ k: "prize"; x: number; y: number; id: string } & L)
  | ({ k: "crate"; x: number; y: number; s?: number } & L)
  | ({ k: "ball"; x: number; y: number; r?: number } & L)
  | ({ k: "spool"; x: number; y: number } & L)
  | ({ k: "seesaw"; x: number; y: number; w?: number } & L)
  | ({ k: "rope"; x: number; y: number; len: number } & L)
  | ({ k: "lever"; x: number; y: number; sig: string } & L)
  | ({ k: "button"; x: number; y: number; sig: string; latch?: boolean } & L)
  | { k: "fire"; x: number; y: number; w: number; l0: number; l1: number; period?: number; phase?: number }
  | { k: "foil"; x: number; y: number; w: number; h: number; l0: number; l1: number; period?: number; phase?: number; off?: string }
  | { k: "mover"; x: number; y: number; w: number; h: number; l0: number; l1: number; m: Mat; path: [number, number][]; speed: number; sig?: string }
  | { k: "piston"; x: number; y: number; w: number; h: number; l0: number; l1: number; m: Mat; dx: number; dy: number; period?: number; phase?: number; sig?: string }
  | { k: "wheel"; x: number; y: number; r: number; n: number; speed: number; l0: number; l1: number; cars?: boolean }
  | { k: "gate"; x: number; y: number; w: number; h: number; l0: number; l1: number; sig: string; m?: Mat }
  | { k: "sticker"; x: number; y: number; z: number; id: string; s: number; rot?: number }
  | { k: "deco"; n: string; x: number; y: number; z: number; s?: number; ry?: number; c?: number };

export interface LevelDef {
  id: string;
  name: string;
  theme: string;
  blocks: Block[];
  ents: Ent[];
  x0: number;
  x1: number;
  lives?: number;
  killY?: number;
  par?: number;
  floor?: [number, number][]; // table segments; gaps between them are pits
}

export function floorSegs(D: LevelDef): [number, number][] {
  const f = D.floor ?? [[D.x0, D.x1]];
  return f.map(([a, b], i) => [i === 0 ? a - 20 : a, i === f.length - 1 ? b + 20 : b]);
}
export const zMin = (l1: number) => LZ[l1] - HALF_D;
export const zMax = (l0: number) => LZ[l0] + HALF_D;

// ---------- runtime ----------
export interface Box {
  min: THREE.Vector3;
  max: THREE.Vector3;
}
export interface Hazard {
  box: Box;
  kind: "fire" | "foil";
  on(): boolean;
}
export interface Bubble {
  mesh: THREE.Group;
  inner: THREE.Object3D;
  base: THREE.Vector3;
  value: number;
  prize: string | null;
  taken: boolean;
  t: number;
}
export interface Prop {
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
  hx: number;
  hy: number;
  kind: string;
}
export interface Rope {
  anchor: THREE.Vector3;
  len: number;
  angle: number;
  omega: number;
  held: boolean;
  grip: number; // distance from anchor where the doll holds
  mesh: THREE.Mesh;
  tassel: THREE.Object3D;
  layer: number;
}
export interface Lever {
  pos: THREE.Vector3;
  layer: number;
  sig: string;
  on: boolean;
  stick: THREE.Object3D;
  angle: number;
}
export interface Check {
  x: number;
  y: number;
  layer: number;
  flag: THREE.Object3D;
  lamp: THREE.Mesh;
  active: boolean;
  t: number;
}
interface Kin {
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  angle: number;
  prevAngle: number;
  center: THREE.Vector3;
  update(t: number, dt: number, sig: (s: string) => boolean): void;
}

function boxUV(geo: THREE.BufferGeometry, w: number, h: number, d: number) {
  // scale each face's 0..1 UVs to world units so one material tiles the same on every block size.
  // Face picked from the dominant normal axis (works for indexed boxes and non-indexed rounded boxes).
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const n = geo.attributes.normal as THREE.BufferAttribute;
  for (let v = 0; v < uv.count; v++) {
    const ax = Math.abs(n.getX(v)),
      ay = Math.abs(n.getY(v)),
      az = Math.abs(n.getZ(v));
    let a = w,
      b = h;
    if (ax >= ay && ax >= az) {
      a = d;
      b = h;
    } else if (ay >= az) {
      a = w;
      b = d;
    }
    uv.setXY(v, uv.getX(v) * a, uv.getY(v) * b);
  }
  uv.needsUpdate = true;
  return geo;
}

// shared, world-unit-tiled block materials (built lazily per theme tint)
const matStore = new Map<string, THREE.Material>();
function m1<T extends THREE.Material>(k: string, f: () => T): T {
  let m = matStore.get(k) as T | undefined;
  if (!m) {
    m = f();
    matStore.set(k, m);
  }
  return m;
}
const kraft = (tint: number) => m1(`kraft${tint}`, () => cardboard(tint, 1, 1));
const flutes = () =>
  m1("flutes", () => {
    const m = cardEdge(0.4, 0.1).clone();
    // 1 tile = 4 flutes on a 0.1-tall sheet = 0.4 wide: repeat per world unit
    for (const t of [m.map!, m.normalMap!]) {
      t.repeat.set(2.5, 10);
      t.needsUpdate = true;
    }
    return m;
  });
const feltBlock = (c: number) => felt(c, [0.8, 0.8]);
const wood = (c: number) => m1(`wood${c}`, () => pbr("plywood", { repeat: [0.5, 0.5], color: c, roughness: 0.75 }));
const plyEdge = () =>
  m1("plyedge", () => {
    const m = pbr("plywood", { repeat: [0.5, 0.5], color: 0xe2c79c, roughness: 0.8 });
    return m;
  });

export interface Tints {
  card: number;
  felt: number;
  wood: number;
  sponge: number;
}

/** Visual for one block: card = kraft with stacked corrugated sheets on the front cut (thin) or a box with flaps (tall). */
export function blockMesh(b: { w: number; h: number; d: number; m: Mat; c?: number }, tints: Tints): THREE.Group {
  const g = new THREE.Group();
  const { w, h, d } = b;
  if (b.m === "card") {
    const tint = b.c ?? tints.card;
    const geo = boxUV(new THREE.BoxGeometry(w, h, d), w, h, d);
    const k = kraft(tint);
    const thin = h <= 0.61;
    const front = thin ? flutes() : k;
    const mesh = new THREE.Mesh(geo, [thin ? flutes() : k, thin ? flutes() : k, k, k, front, front]);
    g.add(mesh);
    if (!thin) {
      // cut top edge (corrugation band) + creased flaps lifting a little at the top
      const band = new THREE.Mesh(boxUV(new THREE.BoxGeometry(w + 0.01, 0.1, 0.02), w + 0.01, 0.1, 0.02), [k, k, k, k, flutes(), flutes()]);
      band.position.set(0, h / 2 - 0.05, d / 2 + 0.006);
      g.add(band);
      const crease = matte(new THREE.Color(tint).multiplyScalar(0.42).getHex(), 1);
      const cl = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.012, 0.012), crease);
      cl.position.set(0, h / 2 - 0.12, d / 2 + 0.004);
      g.add(cl);
      if (w > 1.2) {
        const flapG = boxUV(new THREE.BoxGeometry(w * 0.5 - 0.02, 0.02, d * 0.5), w * 0.5, 0.02, d * 0.5);
        for (const sx of [-1, 1]) {
          const f = new THREE.Mesh(flapG, k);
          f.position.set(sx * (w * 0.25), h / 2 + 0.012 + 0.02, d * 0.25 - 0.02);
          f.rotation.z = sx * -0.025;
          f.rotation.x = -0.03;
          g.add(f);
        }
      }
    } else {
      // pencil line along the top cut
      const cl = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, 0.006, 0.006), matte(0x5b4630, 1));
      cl.position.set(0, h / 2 - 0.004, d / 2 + 0.002);
      g.add(cl);
    }
  } else if (b.m === "felt") {
    const geo = boxUV(new RoundedBoxGeometry(w, h, d, 2, Math.min(0.06, h / 3)), w, h, d);
    g.add(new THREE.Mesh(geo, feltBlock(b.c ?? tints.felt)));
    // running stitch around the front face
    const st = yarn(0xf3ead8);
    const sg = new THREE.CapsuleGeometry(0.008, 0.05, 2, 4);
    const inset = 0.07;
    const per = 2 * (w + h - 4 * inset);
    const n = Math.max(4, Math.floor(per / 0.13));
    const inst = new THREE.InstancedMesh(sg, st, n);
    const mtx = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      let s = (i / n) * per;
      let x = 0,
        y = 0,
        rot = 0;
      const W = w - 2 * inset,
        H = h - 2 * inset;
      if (s < W) {
        x = -W / 2 + s;
        y = H / 2;
        rot = Math.PI / 2;
      } else if ((s -= W) < H) {
        x = W / 2;
        y = H / 2 - s;
      } else if ((s -= H) < W) {
        x = W / 2 - s;
        y = -H / 2;
        rot = Math.PI / 2;
      } else {
        s -= W;
        x = -W / 2;
        y = -H / 2 + s;
      }
      mtx.compose(new THREE.Vector3(x, y, d / 2 + 0.004), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rot), new THREE.Vector3(1, 1, 1));
      inst.setMatrixAt(i, mtx);
    }
    if (h > 0.25 && w > 0.25) g.add(inst);
  } else if (b.m === "wood") {
    const geo = boxUV(new RoundedBoxGeometry(w, h, d, 2, 0.025), w, h, d);
    g.add(new THREE.Mesh(geo, wood(b.c ?? tints.wood)));
    void plyEdge;
  } else {
    // kitchen sponge: yellow foam + green scourer on top. Grab it to hang.
    const top = Math.min(0.09, h * 0.25);
    const geo = boxUV(new RoundedBoxGeometry(w, h - top, d, 2, 0.04), w, h - top, d);
    const sm = sponge(b.c ?? tints.sponge, 1, 1);
    const mesh = new THREE.Mesh(geo, sm);
    mesh.position.y = -top / 2;
    g.add(mesh);
    const sc = new THREE.Mesh(boxUV(new RoundedBoxGeometry(w, top, d, 1, top / 3), w, top, d), m1("scourer", () => felt(0x3f7a3a, [2, 2])));
    sc.position.y = h / 2 - top / 2;
    g.add(sc);
  }
  return sh(g);
}

// ---------- the Level ----------
export interface Tick {
  t: number;
  dt: number;
  player: THREE.Vector3;
  playerLayer: number;
  sfx(name: string, x?: number): void;
}

export class Level {
  group = new THREE.Group();
  world: RAPIER.World;
  props: Prop[] = [];
  ropes: Rope[] = [];
  levers: Lever[] = [];
  checks: Check[] = [];
  bubbles: Bubble[] = [];
  hazards: Hazard[] = [];
  sponges = new Set<number>();
  kin: Kin[] = [];
  kinByCollider = new Map<number, Kin>();
  start = new THREE.Vector3(0, 0.6, 0);
  startLayer = 1;
  finish = new THREE.Vector3(10, 0, 0);
  finishLayer = 1;
  finishMesh = new THREE.Group();
  signals = new Map<string, boolean>();
  private buttons: { pos: THREE.Vector3; layer: number; sig: string; latch: boolean; cap: THREE.Object3D; down: number }[] = [];
  private animated: ((t: number, dt: number) => void)[] = [];
  private seesaws: { plank: RAPIER.RigidBody }[] = [];
  totalBubbles = 0;
  prizeIds: string[] = [];

  constructor(
    public def: LevelDef,
    public tints: Tints,
  ) {
    this.world = new RAPIER.World({ x: 0, y: -18, z: 0 });
    this.build();
  }

  private fixed(x: number, y: number, z: number, hx: number, hy: number, hz: number, friction = 0.8) {
    return this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(friction));
  }

  private build() {
    const D = this.def;
    // table top (floor) + side walls
    for (const [a, b] of floorSegs(D)) this.fixed((a + b) / 2, -0.5, 0, (b - a) / 2, 0.5, 4);
    this.fixed(D.x0 - 0.3, 6, 0, 0.3, 12, 4);
    this.fixed(D.x1 + 0.3, 6, 0, 0.3, 12, 4);

    for (const b of D.blocks) this.addBlock(b);
    for (const e of D.ents) this.addEnt(e);
    this.totalBubbles = this.bubbles.filter((b) => !b.prize).length;
    this.prizeIds = this.bubbles.filter((b) => b.prize).map((b) => b.prize!);
  }

  addBlock(b: Block) {
    const z0 = zMin(b.l1),
      z1 = zMax(b.l0);
    const d = z1 - z0;
    const g = blockMesh({ w: b.w, h: b.h, d, m: b.m, c: b.c }, this.tints);
    g.position.set(b.x + b.w / 2, b.y + b.h / 2, (z0 + z1) / 2);
    this.group.add(g);
    const col = this.fixed(b.x + b.w / 2, b.y + b.h / 2, (z0 + z1) / 2, b.w / 2, b.h / 2, d / 2, b.m === "felt" ? 0.9 : 0.8);
    if (b.m === "sponge") this.sponges.add(col.handle);
  }

  private dynBody(x: number, y: number, z: number, damp = 0.2) {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinearDamping(damp).setAngularDamping(0.4));
    body.setEnabledTranslations(true, true, false, true);
    body.setEnabledRotations(false, false, true, true);
    return body;
  }

  private kinematic(mesh: THREE.Object3D, pos: THREE.Vector3, shape: RAPIER.ColliderDesc[], update: Kin["update"], center = pos.clone()) {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y, pos.z));
    const k: Kin = { body, mesh, pos: pos.clone(), prev: pos.clone(), angle: 0, prevAngle: 0, center, update };
    for (const s of shape) {
      const c = this.world.createCollider(s.setFriction(1), body);
      this.kinByCollider.set(c.handle, k);
    }
    this.kin.push(k);
    this.group.add(mesh);
    mesh.position.copy(pos);
    return k;
  }

  /** Velocity of a kinematic surface at world point p (for riding platforms and wheels). */
  surfaceVel(handle: number, p: THREE.Vector3, dt: number, out: THREE.Vector3) {
    const k = this.kinByCollider.get(handle);
    if (!k) return null;
    out.copy(k.pos).sub(k.prev).divideScalar(dt);
    const w = (k.angle - k.prevAngle) / dt;
    if (w) {
      const rx = p.x - k.pos.x,
        ry = p.y - k.pos.y;
      out.x += -w * ry;
      out.y += w * rx;
    }
    return out;
  }

  addEnt(e: Ent) {
    const G = this.group;
    switch (e.k) {
      case "start": {
        this.start.set(e.x, e.y + 0.5, LZ[e.l]);
        this.startLayer = e.l;
        // little cardboard doorway with a felt leaf sign
        const g = new THREE.Group();
        for (const sx of [-0.75, 0.75]) {
          const t = tube(0.16, 1.7);
          t.position.set(sx, 0.85, 0);
          g.add(t);
        }
        const c = document.createElement("canvas");
        c.width = 256;
        c.height = 48;
        const cg = c.getContext("2d")!;
        cg.fillStyle = "#6f9a45";
        cg.fillRect(0, 0, 256, 48);
        cg.font = "bold 34px 'Patrick Hand', 'Comic Sans MS', sans-serif";
        cg.textAlign = "center";
        cg.textBaseline = "middle";
        cg.fillStyle = "#f3ead8";
        cg.fillText("VIA", 128, 26);
        cg.setLineDash([6, 5]);
        cg.strokeStyle = "rgba(243,234,216,0.7)";
        cg.lineWidth = 2;
        cg.strokeRect(6, 6, 244, 36);
        const tx = new THREE.CanvasTexture(c);
        tx.colorSpace = THREE.SRGBColorSpace;
        const fm = new THREE.MeshPhysicalMaterial({ map: tx, roughness: 1, sheen: 0.6, sheenColor: new THREE.Color(0xd8f0c0) });
        const top = new THREE.Mesh(new RoundedBoxGeometry(1.9, 0.36, 0.25, 2, 0.06), [felt(0x6f9a45), felt(0x6f9a45), felt(0x6f9a45), felt(0x6f9a45), fm, felt(0x6f9a45)]);
        top.position.y = 1.8;
        g.add(sh(top));
        g.position.set(e.x, e.y, LZ[e.l] - 0.55);
        G.add(g);
        break;
      }
      case "finish": {
        this.finish.set(e.x, e.y, LZ[e.l]);
        this.finishLayer = e.l;
        const g = this.finishMesh;
        for (const sx of [-0.9, 0.9]) {
          const t = tube(0.17, 2.3);
          t.position.set(sx, 1.15, 0);
          g.add(t);
          const knob = button(0.22, BTN[1]);
          knob.rotation.x = Math.PI / 2;
          knob.position.set(sx, 2.35, 0);
          g.add(knob);
        }
        // checkered felt banner
        const c = document.createElement("canvas");
        c.width = 256;
        c.height = 64;
        const cg = c.getContext("2d")!;
        for (let i = 0; i < 16; i++)
          for (let j = 0; j < 4; j++) {
            cg.fillStyle = (i + j) % 2 ? "#2b2420" : "#f3ead8";
            cg.fillRect(i * 16, j * 16, 16, 16);
          }
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        const ban = new THREE.Mesh(new RoundedBoxGeometry(2.0, 0.5, 0.08, 2, 0.03), new THREE.MeshPhysicalMaterial({ map: t, roughness: 1, sheen: 0.6, sheenColor: new THREE.Color(0xffffff) }));
        ban.position.y = 2.05;
        g.add(ban);
        const st = new THREE.Shape();
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + Math.PI / 2,
            r = i % 2 ? 0.17 : 0.4;
          if (i) st.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          else st.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        const star = new THREE.Mesh(new THREE.ExtrudeGeometry(st, { depth: 0.08, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }), felt(0xf2c14e));
        star.position.set(0, 2.75, 0);
        star.name = "star";
        g.add(star);
        sh(g);
        g.position.set(e.x, e.y, LZ[e.l] - 0.5);
        G.add(g);
        this.animated.push((tt) => {
          star.rotation.y = Math.sin(tt * 1.5) * 0.5;
        });
        break;
      }
      case "checkpoint": {
        const g = new THREE.Group();
        const t = tube(0.12, 1.5);
        t.position.set(0, 0.75, 0);
        g.add(t);
        const flag = new THREE.Group();
        const shp = new THREE.Shape();
        shp.moveTo(0, 0);
        shp.lineTo(0.62, -0.18);
        shp.lineTo(0, -0.42);
        shp.closePath();
        const f = new THREE.Mesh(new THREE.ExtrudeGeometry(shp, { depth: 0.03, bevelEnabled: false }), felt(0xb8a48a));
        flag.add(f);
        flag.position.set(0.1, 1.45, 0);
        g.add(flag);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffb04a, emissiveIntensity: 0, roughness: 0.4 }));
        lamp.position.set(0, 1.58, 0);
        g.add(lamp);
        const base = button(0.32, BTN[2]);
        base.position.y = 0.02;
        g.add(base);
        sh(g);
        g.position.set(e.x, e.y, LZ[e.l] - 0.5);
        G.add(g);
        this.checks.push({ x: e.x, y: e.y, layer: e.l, flag: f, lamp, active: false, t: 0 });
        break;
      }
      case "bubble":
      case "prize": {
        const prize = e.k === "prize" ? e.id : null;
        const grp = new THREE.Group();
        const r = prize ? 0.42 : 0.24;
        const s = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), bubbleMat());
        s.renderOrder = 2;
        grp.add(s);
        let inner: THREE.Object3D;
        if (prize) {
          if (prize.startsWith("st-")) {
            inner = stickerMesh(prize, 0.5);
          } else {
            // felt gift with a yarn ribbon
            const box = new THREE.Group();
            box.add(new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.3, 0.34, 2, 0.04), felt(0xd9483b)));
            const rib = yarn(0xf2c14e);
            const r1 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.31, 0.06), rib);
            const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.31, 0.36), rib);
            box.add(r1, r2);
            for (const sx of [-1, 1]) {
              const bow = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.022, 6, 12), rib);
              bow.position.set(sx * 0.06, 0.2, 0);
              bow.rotation.y = Math.PI / 2;
              bow.rotation.x = sx * 0.6;
              box.add(bow);
            }
            inner = box;
          }
        } else {
          inner = button(0.11, BTN[this.bubbles.length % BTN.length]);
          inner.rotation.x = Math.PI / 2;
        }
        sh(inner, true, false);
        grp.add(inner);
        grp.position.set(e.x, e.y, LZ[e.l]);
        G.add(grp);
        this.bubbles.push({ mesh: grp, inner, base: grp.position.clone(), value: e.k === "bubble" ? (e.v ?? 10) : 0, prize, taken: false, t: 0 });
        break;
      }
      case "crate": {
        const s = e.s ?? 0.8;
        const g = new THREE.Group();
        g.add(new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, 0.02), m1("crate", () => pbr("cardboard001", { repeat: [0.45, 0.45], color: 0xb8a68c }))));
        const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.045 * s * 1.25, 0.18 * s * 1.25, 3, 8), matte(0x2a1d12, 1));
        handle.rotation.z = Math.PI / 2;
        handle.position.set(0, s * 0.25, s / 2 + 0.002);
        handle.scale.z = 0.3;
        g.add(handle);
        const label = new THREE.Mesh(new THREE.PlaneGeometry(s * 0.42, s * 0.25), felt(0xc8443a));
        label.position.set(0, -s * 0.1, s / 2 + 0.004);
        g.add(label);
        sh(g);
        G.add(g);
        const body = this.dynBody(e.x, e.y + s / 2, LZ[e.l], 0.3);
        this.world.createCollider(RAPIER.ColliderDesc.cuboid(s / 2, s / 2, s / 2).setDensity(0.6).setFriction(0.7), body);
        this.props.push({ body, mesh: g, hx: s / 2, hy: s / 2, kind: "crate" });
        break;
      }
      case "ball": {
        const r = e.r ?? 0.4;
        const g = yarnBall(r, BTN[4], false);
        G.add(g);
        const body = this.dynBody(e.x, e.y + r, LZ[e.l], 0.1);
        this.world.createCollider(RAPIER.ColliderDesc.ball(r).setDensity(0.4).setFriction(0.9).setRestitution(0.35), body);
        this.props.push({ body, mesh: g, hx: r, hy: r, kind: "ball" });
        break;
      }
      case "spool": {
        const g = new THREE.Group();
        const sp = spool(0.42, 0.9, BTN[this.props.length % BTN.length]);
        sp.rotation.x = Math.PI / 2;
        sp.position.z = 0.45;
        g.add(sp);
        G.add(g);
        const body = this.dynBody(e.x, e.y + 0.42, LZ[e.l], 0.1);
        this.world.createCollider(
          RAPIER.ColliderDesc.cylinder(0.45, 0.42)
            .setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2))
            .setDensity(0.5)
            .setFriction(1),
          body,
        );
        this.props.push({ body, mesh: g, hx: 0.42, hy: 0.42, kind: "spool" });
        break;
      }
      case "seesaw": {
        const w = e.w ?? 4;
        const z = LZ[e.l];
        const py = e.y + 0.62;
        // readable fulcrum: a wooden wedge with a brass bolt through the ruler
        const wedgeShape = new THREE.Shape();
        wedgeShape.moveTo(-0.45, 0);
        wedgeShape.lineTo(0.45, 0);
        wedgeShape.lineTo(0.06, 0.6);
        wedgeShape.lineTo(-0.06, 0.6);
        wedgeShape.closePath();
        const wg = new THREE.ExtrudeGeometry(wedgeShape, { depth: 0.5, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 });
        wg.translate(0, 0, -0.25);
        const wedge = sh(new THREE.Mesh(wg, wood(0xb98a5a)));
        wedge.position.set(e.x, e.y, z);
        G.add(wedge);
        this.fixed(e.x, e.y + 0.25, z, 0.25, 0.25, 0.25);
        const plankG = new THREE.Group();
        plankG.add(new THREE.Mesh(new RoundedBoxGeometry(w, 0.1, 0.75, 2, 0.02), m1("ruler", () => pbr("plywood", { repeat: [3, 0.3], color: 0xf2d9a8, roughness: 0.7 }))));
        const tick = matte(0x2b2117, 0.8);
        const n = Math.floor(w / 0.105);
        const tg = new THREE.BoxGeometry(0.012, 0.003, 1);
        const inst = new THREE.InstancedMesh(tg, tick, n + 1);
        const mtx = new THREE.Matrix4();
        for (let i = 0; i <= n; i++) {
          const L = i % 10 === 0 ? 0.2 : i % 5 === 0 ? 0.14 : 0.08;
          mtx.compose(new THREE.Vector3(-w / 2 + 0.05 + i * 0.105, 0.051, 0.375 - L / 2), new THREE.Quaternion(), new THREE.Vector3(1, 1, L));
          inst.setMatrixAt(i, mtx);
        }
        plankG.add(inst);
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.86, 16), metal(0xc9a24a, 0.3));
        bolt.rotation.x = Math.PI / 2;
        plankG.add(bolt);
        for (const sz of [-1, 1]) {
          const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 6), metal(0xb08d3e, 0.35));
          nut.rotation.x = Math.PI / 2;
          nut.position.z = sz * 0.44;
          plankG.add(nut);
        }
        sh(plankG);
        G.add(plankG);
        const pivot = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(e.x, py, z));
        const plank = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(e.x, py, z).setAngularDamping(0.5));
        plank.setEnabledTranslations(true, true, false, true);
        plank.setEnabledRotations(false, false, true, true);
        this.world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, 0.05, 0.37).setDensity(0.5).setFriction(0.9), plank);
        this.world.createImpulseJoint(RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), pivot, plank, true);
        plank.setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.18), true);
        this.props.push({ body: plank, mesh: plankG, hx: w / 2, hy: 0.05, kind: "seesaw" });
        this.seesaws.push({ plank });
        break;
      }
      case "rope": {
        const anchor = new THREE.Vector3(e.x, e.y, LZ[e.l]);
        const pin = button(0.16, BTN[0]);
        pin.rotation.x = Math.PI / 2;
        pin.position.copy(anchor).add(new THREE.Vector3(0, 0, -0.3));
        G.add(pin);
        const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.32, 6), metal(0xbfc4c8));
        hook.rotation.x = Math.PI / 2;
        hook.position.copy(anchor).add(new THREE.Vector3(0, 0, -0.15));
        G.add(hook);
        const geo = new THREE.CylinderGeometry(0.035, 0.035, 1, 6, 1);
        geo.translate(0, -0.5, 0);
        const mat = yarn(0xc8443a).clone();
        const bump = (mat.bumpMap = (function () {
          const c = document.createElement("canvas");
          c.width = 8;
          c.height = 64;
          const g = c.getContext("2d")!;
          for (let y = 0; y < 64; y++) {
            const v = 128 + 127 * Math.sin((y / 64) * Math.PI * 2 * 4 + 0);
            g.fillStyle = `rgb(${v},${v},${v})`;
            g.fillRect(0, y, 8, 1);
          }
          const t = new THREE.CanvasTexture(c);
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.repeat.set(1, e.len * 6);
          return t;
        })());
        void bump;
        mat.bumpScale = 3;
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.position.copy(anchor);
        G.add(mesh);
        const tassel = sh(new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 2), m1("tassel", () => pbr("wool_boucle", { color: 0xd9483b, repeat: [1, 1], sheen: 1, normal: 2 }))));
        G.add(tassel);
        this.ropes.push({ anchor, len: e.len, angle: 0, omega: 0, held: false, grip: e.len, mesh, tassel, layer: e.l });
        break;
      }
      case "lever": {
        const pos = new THREE.Vector3(e.x, e.y, LZ[e.l]);
        const base = sh(new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.2, 0.4, 2, 0.04), wood(0x9a6a3a)));
        base.position.copy(pos).add(new THREE.Vector3(0, 0.1, -0.2));
        G.add(base);
        const stick = new THREE.Group();
        const dowel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 8), wood(0xe2c79c));
        dowel.position.y = 0.3;
        stick.add(dowel);
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), plastic(0xd94b3f, 0.2));
        knob.position.y = 0.62;
        stick.add(knob);
        sh(stick);
        stick.position.copy(pos).add(new THREE.Vector3(0, 0.18, -0.2));
        G.add(stick);
        this.levers.push({ pos, layer: e.l, sig: e.sig, on: false, stick, angle: -0.6 });
        this.signals.set(e.sig, false);
        break;
      }
      case "button": {
        const pos = new THREE.Vector3(e.x, e.y, LZ[e.l]);
        const cap = button(0.42, BTN[0], 4);
        cap.position.copy(pos).add(new THREE.Vector3(0, 0.07, 0));
        G.add(cap);
        const ring = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.52, 0.06, 32), wood(0x7a5534)));
        ring.position.copy(pos).add(new THREE.Vector3(0, 0.03, 0));
        G.add(ring);
        this.buttons.push({ pos, layer: e.l, sig: e.sig, latch: !!e.latch, cap, down: 0 });
        this.signals.set(e.sig, false);
        break;
      }
      case "fire": {
        const z0 = zMin(e.l1),
          z1 = zMax(e.l0);
        const g = new THREE.Group();
        const flames: THREE.Mesh[] = [];
        const cols = [0xd9381e, 0xf27b22, 0xf6c445];
        const fg = (s: number) => {
          const sp = new THREE.Shape();
          sp.moveTo(0, 0);
          sp.bezierCurveTo(-0.22 * s, 0.1 * s, -0.2 * s, 0.4 * s, 0, 0.7 * s);
          sp.bezierCurveTo(0.05 * s, 0.45 * s, 0.22 * s, 0.35 * s, 0.18 * s, 0.12 * s);
          sp.quadraticCurveTo(0.12 * s, 0, 0, 0);
          return new THREE.ExtrudeGeometry(sp, { depth: 0.03, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 });
        };
        const geos = [fg(1), fg(0.75), fg(0.5)];
        const fmats = cols.map((c, k) => m1(`flame${k}`, () => new THREE.MeshPhysicalMaterial({ color: c, emissive: c, emissiveIntensity: 0.55 + k * 0.25, roughness: 1, sheen: 0.6 })));
        const n = Math.max(2, Math.round(e.w / 0.32));
        for (let i = 0; i < n; i++)
          for (let lz = 0; lz < Math.max(1, Math.round((z1 - z0) / 0.7)); lz++)
            for (let k = 0; k < 3; k++) {
              const fm = new THREE.Mesh(geos[k], fmats[k]);
              fm.position.set(e.x + (i + 0.5) * (e.w / n) + (k - 1) * 0.03, e.y, z0 + 0.35 + lz * 0.7 + k * 0.05);
              fm.userData.ph = Math.random() * 6;
              g.add(fm);
              flames.push(fm);
            }
        // felt log base
        const base = sh(new THREE.Mesh(new RoundedBoxGeometry(e.w, 0.14, z1 - z0 - 0.1, 2, 0.05), felt(0x5a3a22)));
        base.position.set(e.x + e.w / 2, e.y + 0.07, (z0 + z1) / 2);
        g.add(base);
        // fake light: additive glow + a warm pool on the floor (real point lights per hazard cost too much)
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft(), color: 0xff8a3a, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.5, depthWrite: false }));
        glow.scale.set(e.w + 1.4, 1.6, 1);
        glow.position.set(e.x + e.w / 2, e.y + 0.45, z1 + 0.1);
        g.add(glow);
        const pool = new THREE.Mesh(new THREE.PlaneGeometry(e.w + 2.4, z1 - z0 + 2.2), new THREE.MeshBasicMaterial({ map: soft(), color: 0xff7a2a, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.35, depthWrite: false }));
        pool.rotation.x = -Math.PI / 2;
        pool.position.set(e.x + e.w / 2, e.y + 0.012, (z0 + z1) / 2);
        g.add(pool);
        const light = { set intensity(v: number) { glow.material.opacity = v * 0.18; (pool.material as THREE.MeshBasicMaterial).opacity = v * 0.12; } };
        G.add(g);
        const period = e.period,
          phase = e.phase ?? 0;
        const on = () => (period ? ((this.time + phase) % period) / period < 0.55 : true);
        this.hazards.push({ box: { min: new THREE.Vector3(e.x + 0.1, e.y, z0), max: new THREE.Vector3(e.x + e.w - 0.1, e.y + 0.6, z1) }, kind: "fire", on });
        this.animated.push((t) => {
          const o = on();
          const k = o ? 1 : Math.max(0.15, 0);
          for (const f of flames) {
            const ph = f.userData.ph as number;
            const target = o ? 1 + Math.sin(t * 9 + ph) * 0.12 : 0.15;
            f.scale.y += (target - f.scale.y) * 0.25;
            f.scale.x = 0.9 + Math.sin(t * 7 + ph * 2) * 0.1;
            f.rotation.z = Math.sin(t * 6 + ph) * 0.08;
          }
          light.intensity = o ? 2.5 + Math.sin(t * 17) * 0.5 + Math.sin(t * 7.3) * 0.4 : 0.3 * k;
        });
        break;
      }
      case "foil": {
        const z0 = zMin(e.l1),
          z1 = zMax(e.l0);
        const d = z1 - z0;
        const mat = foil(e.w, e.h);
        const geo = boxUV(new RoundedBoxGeometry(e.w, e.h, d, 2, 0.03), e.w, e.h, d);
        const mesh = sh(new THREE.Mesh(geo, mat));
        mesh.position.set(e.x + e.w / 2, e.y + e.h / 2, (z0 + z1) / 2);
        G.add(mesh);
        this.fixed(e.x + e.w / 2, e.y + e.h / 2, (z0 + z1) / 2, e.w / 2, e.h / 2, d / 2);
        // sparks
        const sparks: THREE.Sprite[] = [];
        const smat = new THREE.SpriteMaterial({ map: soft(), color: 0x9fd0ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
        for (let i = 0; i < 8; i++) {
          const s = new THREE.Sprite(smat);
          s.scale.setScalar(0.2);
          G.add(s);
          sparks.push(s);
        }
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft(), color: 0x6aa8ff, blending: THREE.AdditiveBlending, transparent: true, opacity: 0, depthWrite: false }));
        glow.scale.set(e.w + 1.2, e.h + 1.0, 1);
        glow.position.set(e.x + e.w / 2, e.y + e.h / 2 + 0.1, z1 + 0.15);
        G.add(glow);
        const light = { set intensity(v: number) { glow.material.opacity = Math.min(0.9, v * 0.2); } };
        const period = e.period,
          phase = e.phase ?? 0,
          off = e.off;
        const on = () => {
          if (off && this.signals.get(off)) return false;
          return period ? ((this.time + phase) % period) / period < 0.5 : true;
        };
        this.hazards.push({ box: { min: new THREE.Vector3(e.x - 0.06, e.y - 0.06, z0), max: new THREE.Vector3(e.x + e.w + 0.06, e.y + e.h + 0.08, z1) }, kind: "foil", on });
        let warn = 0;
        this.animated.push((t) => {
          const o = on();
          const soon = !o && period ? ((this.time + phase) % period) / period > 0.85 : false;
          warn = o ? 1 : soon ? 0.25 + 0.25 * Math.sin(t * 40) : 0;
          mat.emissiveIntensity = o ? 0.5 + Math.random() * 0.6 : warn * 0.5;
          light.intensity = o ? 2 + Math.random() * 2 : 0;
          for (const s of sparks) {
            s.visible = o && Math.random() < 0.6;
            if (s.visible) {
              s.position.set(e.x + Math.random() * e.w, e.y + e.h * (0.4 + Math.random() * 0.7), z1 + 0.02 - Math.random() * 0.2);
              s.scale.setScalar(0.08 + Math.random() * 0.22);
            }
          }
        });
        break;
      }
      case "mover": {
        const z0 = zMin(e.l1),
          z1 = zMax(e.l0);
        const d = z1 - z0;
        const mesh = blockMesh({ w: e.w, h: e.h, d, m: e.m }, this.tints);
        const start = new THREE.Vector3(e.x + e.w / 2, e.y + e.h / 2, (z0 + z1) / 2);
        const pts = [[0, 0] as [number, number], ...e.path];
        const segs: number[] = [];
        let total = 0;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i],
            b = pts[(i + 1) % pts.length];
          const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          segs.push(L);
          total += L;
        }
        let s = 0;
        const k = this.kinematic(mesh, start, [RAPIER.ColliderDesc.cuboid(e.w / 2, e.h / 2, d / 2)], (_t, dt, sig) => {
          if (!e.sig || sig(e.sig)) s = (s + e.speed * dt) % total;
          let r = s,
            i = 0;
          while (r > segs[i]) {
            r -= segs[i];
            i++;
          }
          const a = pts[i],
            b = pts[(i + 1) % pts.length];
          const u = segs[i] ? r / segs[i] : 0;
          const eu = u * u * (3 - 2 * u); // ease in/out at each waypoint
          k.pos.set(start.x + a[0] + (b[0] - a[0]) * eu, start.y + a[1] + (b[1] - a[1]) * eu, start.z);
        });
        break;
      }
      case "piston": {
        const z0 = zMin(e.l1),
          z1 = zMax(e.l0);
        const d = z1 - z0;
        const head = blockMesh({ w: e.w, h: e.h, d, m: e.m }, this.tints);
        const start = new THREE.Vector3(e.x + e.w / 2, e.y + e.h / 2, (z0 + z1) / 2);
        // wooden dowel shaft from the base to the head
        const shaft = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1, 10), wood(0xe2c79c)));
        const dir = new THREE.Vector3(e.dx, e.dy, 0);
        const len = dir.length();
        shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
        this.group.add(shaft);
        const baseCap = button(0.26, BTN[2]);
        baseCap.quaternion.copy(shaft.quaternion);
        baseCap.position.copy(start).addScaledVector(dir.clone().normalize(), -Math.abs(e.dy ? e.h / 2 : e.w / 2) - 0.02);
        this.group.add(baseCap);
        let ext = 0;
        const k = this.kinematic(head, start, [RAPIER.ColliderDesc.cuboid(e.w / 2, e.h / 2, d / 2)], (t, dt, sig) => {
          let target: number;
          if (e.sig) target = sig(e.sig) ? 1 : 0;
          else {
            const u = ((t + (e.phase ?? 0)) % (e.period ?? 3)) / (e.period ?? 3);
            target = u < 0.45 ? 0 : 1;
          }
          // rise at ~3 units/s whatever the stroke, come down a bit faster
          ext += Math.max((-dt * 3.6) / len, Math.min((dt * 3) / len, target - ext));
          k.pos.copy(start).addScaledVector(dir, ext);
          const back = start.clone().addScaledVector(dir.clone().normalize(), -0.1);
          const extLen = ext * len + 0.2;
          shaft.position.copy(back).addScaledVector(dir.clone().normalize(), extLen / 2 - 0.1);
          shaft.scale.set(1, extLen, 1);
          shaft.visible = extLen > 0.25;
        });
        break;
      }
      case "wheel": {
        const z0 = zMin(e.l1),
          z1 = zMax(e.l0);
        const center = new THREE.Vector3(e.x, e.y, (z0 + z1) / 2);
        // visual: spokes + hub on the back, rotating
        const spin = new THREE.Group();
        spin.position.set(e.x, e.y, z0 - 0.05);
        const sm = wood(0xd9b98a);
        for (let i = 0; i < e.n; i++) {
          const a = (i / e.n) * Math.PI * 2;
          const sp = new THREE.Mesh(new THREE.BoxGeometry(e.r * 2, 0.08, 0.06), sm);
          sp.rotation.z = a;
          spin.add(sp);
        }
        const rim = new THREE.Mesh(new THREE.TorusGeometry(e.r, 0.06, 8, 48), m1("wheelRim", () => felt(0xd94b3f)));
        spin.add(rim);
        const hub = button(0.3, BTN[1]);
        hub.rotation.x = Math.PI / 2;
        hub.position.z = 0.06;
        spin.add(hub);
        sh(spin);
        this.group.add(spin);
        const d = z1 - z0;
        if (e.cars !== false) {
          // ferris cars: small felt-and-card platforms that stay level
          for (let i = 0; i < e.n; i++) {
            const a0 = (i / e.n) * Math.PI * 2;
            const car = blockMesh({ w: 1.0, h: 0.18, d, m: "felt", c: [0xd94b3f, 0x3d7ea6, 0xf2c14e, 0x6fae5a][i % 4] }, this.tints);
            const pos = center.clone().add(new THREE.Vector3(Math.cos(a0) * e.r, Math.sin(a0) * e.r, 0));
            const k = this.kinematic(car, pos, [RAPIER.ColliderDesc.cuboid(0.5, 0.09, d / 2)], (t) => {
              const a = a0 + t * e.speed;
              k.pos.set(center.x + Math.cos(a) * e.r, center.y + Math.sin(a) * e.r, center.z);
            });
          }
          this.animated.push((t) => {
            spin.rotation.z = t * e.speed;
          });
        } else {
          // paddle wheel: arms you ride round (rotating kinematic body)
          const arms: RAPIER.ColliderDesc[] = [];
          const vis = new THREE.Group();
          for (let i = 0; i < e.n; i++) {
            const a = (i / e.n) * Math.PI * 2;
            const c = Math.cos(a) * e.r,
              s = Math.sin(a) * e.r;
            const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a + Math.PI / 2);
            arms.push(RAPIER.ColliderDesc.cuboid(0.55, 0.08, d / 2).setTranslation(c, s, 0).setRotation(q));
            const pm = blockMesh({ w: 1.1, h: 0.16, d, m: "wood" }, this.tints);
            pm.position.set(c, s, 0);
            pm.quaternion.copy(q);
            vis.add(pm);
          }
          const k = this.kinematic(vis, center, arms, (t) => {
            k.angle = t * e.speed;
          });
          this.animated.push(() => {
            spin.rotation.z = k.angle;
          });
        }
        break;
      }
      case "gate": {
        const z0 = zMin(e.l1),
          z1 = zMax(e.l0);
        const d = z1 - z0;
        const mesh = blockMesh({ w: e.w, h: e.h, d, m: e.m ?? "wood" }, this.tints);
        const start = new THREE.Vector3(e.x + e.w / 2, e.y + e.h / 2, (z0 + z1) / 2);
        let open = 0;
        const k = this.kinematic(mesh, start, [RAPIER.ColliderDesc.cuboid(e.w / 2, e.h / 2, d / 2)], (_t, dt, sig) => {
          const target = sig(e.sig) ? 1 : 0;
          open += Math.max(-dt * 1.5, Math.min(dt * 1.5, target - open));
          k.pos.set(start.x, start.y + open * (e.h + 0.05), start.z);
        });
        break;
      }
      case "sticker": {
        const m = stickerMesh(e.id, e.s, e.rot ?? 0);
        m.position.set(e.x, e.y, e.z);
        G.add(m);
        break;
      }
      case "deco":
        // handled by the theme decorator (decor.ts) — it reads def.ents
        break;
    }
  }

  time = 0;

  /** Fixed-step logic: kinematics, signals, buttons, levers' visuals. */
  step(dt: number, tick: Tick) {
    this.time += dt;
    // buttons: pressed by the doll or by any prop resting on them
    for (const b of this.buttons) {
      let pressed = false;
      const near = (x: number, y: number, z: number, hw: number) => Math.abs(x - b.pos.x) < 0.42 + hw && y - b.pos.y < 0.9 && y - b.pos.y > -0.2 && Math.abs(z - b.pos.z) < 0.6;
      if (near(tick.player.x, tick.player.y - 0.44, tick.player.z, 0.05)) pressed = true;
      for (const p of this.props) {
        const t = p.body.translation();
        if (near(t.x, t.y - p.hy, t.z, p.hx * 0.5)) pressed = true;
      }
      const was = this.signals.get(b.sig);
      if (b.latch) {
        if (pressed && !was) {
          this.signals.set(b.sig, true);
          tick.sfx("button", b.pos.x);
        }
      } else {
        if (pressed !== was) tick.sfx(pressed ? "button" : "buttonUp", b.pos.x);
        this.signals.set(b.sig, pressed);
      }
      const target = this.signals.get(b.sig) ? -0.05 : 0;
      b.down += (target - b.down) * 0.3;
      b.cap.position.y = b.pos.y + 0.07 + b.down;
    }
    const sig = (s: string) => !!this.signals.get(s);
    for (const k of this.kin) {
      k.prev.copy(k.pos);
      k.prevAngle = k.angle;
      k.update(this.time, dt, sig);
      k.body.setNextKinematicTranslation(k.pos);
      if (k.angle || k.prevAngle) k.body.setNextKinematicRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), k.angle));
    }
    // rope free swing (held ropes are integrated by the game)
    for (const r of this.ropes) {
      if (r.held) continue;
      r.omega += (-(18 / r.len) * Math.sin(r.angle) - r.omega * 0.6) * dt;
      r.omega += Math.sin(this.time * 0.9 + r.anchor.x) * 0.15 * dt;
      r.angle += r.omega * dt;
      r.grip = r.len;
    }
    for (const l of this.levers) {
      const target = l.on ? 0.6 : -0.6;
      l.angle += (target - l.angle) * 0.25;
    }
    void this.seesaws;
  }

  /** Per-frame visuals. */
  sync(t: number, dt: number) {
    for (const p of this.props) {
      const tr = p.body.translation(),
        r = p.body.rotation();
      p.mesh.position.set(tr.x, tr.y, tr.z);
      p.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
    for (const k of this.kin) {
      k.mesh.position.copy(k.pos);
      k.mesh.rotation.z = k.angle;
    }
    for (const r of this.ropes) {
      const end = ropePoint(r, r.held ? r.grip : r.len);
      const dir = end.clone().sub(r.anchor);
      const L = dir.length();
      r.mesh.position.copy(r.anchor);
      r.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize());
      r.mesh.scale.set(1, L, 1);
      const tip = ropePoint(r, r.len);
      r.tassel.position.copy(tip).add(new THREE.Vector3(0, -0.06, 0));
      r.tassel.visible = true;
      if (r.held && r.grip < r.len - 0.05) {
        // the rest of the rope hangs below the hands
        r.mesh.scale.y = r.len;
        r.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), tip.clone().sub(r.anchor).normalize());
      }
    }
    for (const l of this.levers) l.stick.rotation.z = -l.angle;
    for (const c of this.checks) {
      c.t += dt;
      const m = c.lamp.material as THREE.MeshStandardMaterial;
      m.emissiveIntensity += ((c.active ? 2.2 + Math.sin(t * 4) * 0.3 : 0) - m.emissiveIntensity) * 0.1;
      (c.flag as THREE.Mesh).rotation.y = Math.sin(t * 2.5 + c.x) * 0.25;
    }
    for (const b of this.bubbles) {
      if (b.taken) {
        if (b.mesh.visible) {
          b.t += dt;
          b.mesh.scale.setScalar(1 + b.t * 5);
          b.mesh.position.y += dt * 1.5;
          if (b.t > 0.2) b.mesh.visible = false;
        }
        continue;
      }
      b.mesh.position.y = b.base.y + Math.sin(t * 1.6 + b.base.x) * 0.06;
      b.inner.rotation.y = t * (b.prize ? 0.9 : 1.4);
    }
    for (const a of this.animated) a(t, dt);
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    this.world.free();
  }
}

export function ropePoint(r: Rope, d: number) {
  return new THREE.Vector3(r.anchor.x + Math.sin(r.angle) * d, r.anchor.y - Math.cos(r.angle) * d, r.anchor.z);
}

let _bubble: THREE.Material | null = null;
function bubbleMat() {
  if (_bubble) return _bubble;
  _bubble = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.03,
    metalness: 0,
    opacity: 0.16,
    depthWrite: false,
    iridescence: 1,
    iridescenceIOR: 1.35,
    iridescenceThicknessRange: [180, 520],
    clearcoat: 1,
    transparent: true,
    envMapIntensity: 3,
    specularIntensity: 1,
  });
  return _bubble;
}
void plastic;
