import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { felt, pbr, plastic, yarn, matte, metal, cardboard, beam, soft } from "./materials";
import * as K from "./kit";
import { floorSegs, type LevelDef, type Tints } from "./level";
import { stickerMesh } from "./stickers";

// Themes: lighting, block tints and the hand-made diorama around the playable strip (backdrop at z < -2,
// out-of-focus clutter in front at z > 2.2, light beams with dust).
export interface ThemeDef {
  id: string;
  name: string;
  tints: Tints;
  bg: number;
  key: [number, number];
  hemi: [number, number, number];
  rim: [number, number];
  lamp: [number, number]; // colour, intensity
  env: number;
  warm: number;
  build(def: LevelDef, g: THREE.Group): (t: number) => void;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, rep: [number, number] = [1, 1]) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep[0], rep[1]);
  t.anisotropy = 4;
  return t;
}

function table(def: LevelDef, g: THREE.Group, mat: THREE.Material) {
  // the room's floor far below the tables: what you see down a pit
  const under = new THREE.Mesh(new THREE.PlaneGeometry(def.x1 - def.x0 + 60, 40), new THREE.MeshBasicMaterial({ color: 0x120c08 }));
  under.rotation.x = -Math.PI / 2;
  under.position.set((def.x0 + def.x1) / 2, -2.2, 0);
  g.add(under);
  // one slab per floor segment: the gaps between them are pits (between two tables, the sink, a river)
  for (const [a, b] of floorSegs(def)) {
    const t = K.sh(new THREE.Mesh(new THREE.BoxGeometry(b - a, 1.2, 30), mat), false, true);
    t.position.set((a + b) / 2, -0.6, 4);
    g.add(t);
    // worn edge strip so the cut reads
    for (const x of [a, b]) {
      if (x < def.x0 - 5 || x > def.x1 + 5) continue;
      const e = K.sh(new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.2, 30), matte(0x3a2618, 1)), false, true);
      e.position.set(x, -0.6, 4);
      g.add(e);
    }
  }
}
function backdrop(def: LevelDef, g: THREE.Group, mat: THREE.Material, z = -6.2, h = 14, y = h / 2 - 0.05, shadows = false) {
  const w = def.x1 - def.x0 + 30;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set((def.x0 + def.x1) / 2, y, z);
  // painted skies don't take the key light's shadows (that made the blue blobs in the mock)
  m.receiveShadow = shadows;
  g.add(m);
  return m;
}
function beams(def: LevelDef, g: THREE.Group, every: number, color: number, op: number, tilt = 0.35, seed = 1) {
  const r = rng(seed);
  const mat = new THREE.MeshBasicMaterial({ map: beam(), color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  for (let x = def.x0 + 2; x < def.x1; x += every * (0.7 + r() * 0.6)) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(1.6 + r() * 1.4, 12), mat);
    b.position.set(x, 5, -1.8 - r() * 2.5);
    b.rotation.z = tilt;
    b.rotation.y = 0.2;
    g.add(b);
  }
}
/** Deco ents listed in the level (placed by the theme's prop factory). */
function decoEnts(def: LevelDef, g: THREE.Group, make: (n: string, c?: number) => THREE.Object3D | null) {
  for (const e of def.ents) {
    if (e.k !== "deco") continue;
    const o = make(e.n, e.c);
    if (!o) continue;
    o.position.set(e.x, e.y, e.z);
    if (e.s) o.scale.multiplyScalar(e.s);
    if (e.ry) o.rotation.y = e.ry;
    g.add(o);
  }
}

// ---------- common props ----------
function pot(h: number, plant: number) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.42, h * 0.3, h * 0.8, 24), matte(0xb8643c, 0.9));
  m.position.y = h * 0.4;
  g.add(m);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.47, h * 0.47, h * 0.16, 24), matte(0xc06e44, 0.9));
  rim.position.y = h * 0.8;
  g.add(rim);
  const soil = new THREE.Mesh(new THREE.CircleGeometry(h * 0.42, 20), felt(0x4a3322));
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = h * 0.87;
  g.add(soil);
  const lm = felt(plant);
  for (let i = 0; i < 5; i++) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(h * 0.22, 10, 6), lm);
    l.scale.set(0.5, 1.6, 0.12);
    const a = (i / 5) * Math.PI * 2;
    l.position.set(Math.cos(a) * h * 0.12, h * 1.15, Math.sin(a) * h * 0.12);
    l.rotation.set(Math.sin(a) * 0.5, a, Math.cos(a) * 0.5);
    g.add(l);
  }
  return K.sh(g);
}
function seedPacket(col: string, art: string) {
  const t = canvasTex(128, 180, (g) => {
    g.fillStyle = "#efe2c4";
    g.fillRect(0, 0, 128, 180);
    g.fillStyle = col;
    g.fillRect(8, 8, 112, 110);
    g.fillStyle = "#fff8e8";
    g.beginPath();
    g.arc(64, 62, 36, 0, 7);
    g.fill();
    g.fillStyle = art;
    g.beginPath();
    g.arc(64, 62, 24, 0, 7);
    g.fill();
    g.fillStyle = "#4a3a28";
    g.font = "bold 20px serif";
    g.textAlign = "center";
    g.fillText("SEMI", 64, 146);
    g.font = "12px serif";
    g.fillText("n. 7 · orto", 64, 166);
  });
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.0, 0.03), [matte(0xe0d2b4), matte(0xe0d2b4), matte(0xe0d2b4), matte(0xe0d2b4), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }), matte(0xe0d2b4)]);
  return K.sh(m);
}
function jar(h: number, fill: number) {
  const g = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.33, h * 0.33, h, 28, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xdfeee8, roughness: 0.08, transparent: true, opacity: 0.28, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide }));
  glass.position.y = h / 2;
  const content = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.3, h * 0.3, h * 0.6, 20), felt(fill));
  content.position.y = h * 0.3;
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.35, h * 0.35, h * 0.14, 24), metal(0xb9a46a, 0.4));
  lid.position.y = h + 0.03;
  const cloth = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.38, h * 0.42, h * 0.1, 8), felt(0xd94b3f));
  cloth.position.y = h + 0.1;
  g.add(content, glass, lid, cloth);
  K.sh(g);
  glass.castShadow = false;
  return g;
}
function spoon(len: number) {
  const g = new THREE.Group();
  const w = pbr("plywood", { repeat: [0.3, 1], color: 0xd9b07a, roughness: 0.7 });
  const h = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, len, 10), w);
  h.position.y = len / 2;
  g.add(h);
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 10), w);
  bowl.scale.set(1, 1.4, 0.4);
  bowl.position.y = len + 0.18;
  g.add(bowl);
  return K.sh(g);
}
function pinecone(s: number) {
  const g = new THREE.Group();
  const m = matte(0x6e4a2c, 0.9);
  for (let i = 0; i < 8; i++) {
    const r = Math.sin(((i + 1) / 9) * Math.PI) * 0.22 * s;
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2 + i * 0.4;
      const sc = new THREE.Mesh(new THREE.SphereGeometry(0.07 * s, 6, 4), m);
      sc.scale.set(1, 0.5, 1.3);
      sc.position.set(Math.cos(a) * r, i * 0.07 * s, Math.sin(a) * r);
      sc.rotation.y = -a;
      g.add(sc);
    }
  }
  return K.sh(g);
}
function fern(h: number, col: number) {
  const g = new THREE.Group();
  const m = felt(col);
  for (let f = 0; f < 4; f++) {
    const frond = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const y = (i / 9) * h;
      const s = (1 - i / 9) * 0.22 + 0.04;
      for (const sx of [-1, 1]) {
        const l = new THREE.Mesh(new THREE.SphereGeometry(s, 8, 4), m);
        l.scale.set(1, 0.3, 0.1);
        l.position.set(sx * s * 0.9, y, 0);
        l.rotation.z = sx * 0.4;
        frond.add(l);
      }
    }
    frond.rotation.z = (f - 1.5) * 0.35;
    frond.rotation.y = f * 0.8;
    g.add(frond);
  }
  return K.sh(g);
}
function bookStack(n: number, r: () => number) {
  const g = new THREE.Group();
  const cols = [0x7a2e2a, 0x2f4a6b, 0x4f6b3a, 0x8a6a2a, 0x5a3a5a, 0x2e2a28];
  let y = 0;
  for (let i = 0; i < n; i++) {
    const h = 0.16 + r() * 0.14,
      w = 1.2 + r() * 0.5,
      d = 0.9 + r() * 0.3;
    const b = new THREE.Group();
    const cover = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 1, 0.02), matte(cols[i % cols.length], 0.8));
    const pages = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, h - 0.04, d - 0.02), matte(0xe8dcc0, 1));
    pages.position.x = 0.03;
    b.add(cover, pages);
    b.position.set((r() - 0.5) * 0.15, y + h / 2, 0);
    b.rotation.y = (r() - 0.5) * 0.25;
    y += h;
    g.add(b);
  }
  return K.sh(g);
}
function candle(h: number) {
  const g = new THREE.Group();
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, h, 16), matte(0xf3ead8, 0.6));
  c.position.y = h / 2;
  g.add(c);
  const f = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffc46a }));
  f.scale.y = 2;
  f.position.y = h + 0.08;
  g.add(f);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft(), color: 0xffa24a, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.6, depthWrite: false }));
  glow.scale.setScalar(0.7);
  glow.position.y = h + 0.1;
  g.add(glow);
  K.sh(g);
  return g;
}
function cobweb(s: number) {
  const g = new THREE.Group();
  const m = new THREE.LineBasicMaterial({ color: 0xe8e2d4, transparent: true, opacity: 0.55 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 5) * (Math.PI / 2);
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(Math.cos(a) * s, -Math.sin(a) * s, 0)]), m));
  }
  for (let k = 1; k <= 4; k++) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 5; i++) {
      const a = (i / 5) * (Math.PI / 2);
      const r = (k / 4) * s * (0.92 + Math.sin(i * 3) * 0.04);
      pts.push(new THREE.Vector3(Math.cos(a) * r, -Math.sin(a) * r, 0));
    }
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), m));
  }
  return g;
}
function teacup() {
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ color: 0xf4f1ea, roughness: 0.2, clearcoat: 1 });
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 0.38, 24, 1, true), m);
  (cup.material as THREE.Material).side = THREE.DoubleSide;
  cup.position.y = 0.25;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 24), m);
  base.position.y = 0.06;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 6, 16), m);
  handle.position.set(0.34, 0.27, 0);
  const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.42, 0.04, 28), m);
  saucer.position.y = 0.02;
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.315, 0.012, 4, 32), plastic(0x3d7ea6));
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.4;
  g.add(cup, base, handle, saucer, band);
  return K.sh(g);
}
function tent(w: number, h: number, a: number, b: number) {
  const g = new THREE.Group();
  const n = 8;
  for (let i = 0; i < n; i++) {
    const seg = new THREE.Mesh(new THREE.ConeGeometry(w / 2, h, n, 1, true, (i / n) * Math.PI * 2, (Math.PI * 2) / n), felt(i % 2 ? a : b));
    (seg.material as THREE.Material).side = THREE.DoubleSide;
    seg.position.y = h / 2 + h * 0.6;
    g.add(seg);
  }
  const body = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, h * 0.6, 16, 1, true, -Math.PI / 2, Math.PI), felt(b));
  (body.material as THREE.Material).side = THREE.DoubleSide;
  body.position.y = h * 0.3;
  g.add(body);
  const flag = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.35, 3), felt(0xf2c14e));
  flag.rotation.z = -Math.PI / 2;
  flag.position.set(0.18, h * 1.6 + 0.2, 0);
  g.add(flag);
  return K.sh(g, false, true);
}

// ---------- themes ----------
export const THEME_DEFS: Record<string, ThemeDef> = {
  orto: {
    id: "orto",
    name: "L'orto sul tavolo",
    tints: { card: 0xeadcc6, felt: 0x7da352, wood: 0xd9b98a, sponge: 0xe8b84a },
    bg: 0x3a2c20,
    key: [0xffd6a0, 3.6],
    hemi: [0xb9d3f0, 0x7a5232, 0.45],
    rim: [0xffb27a, 1.0],
    lamp: [0xffc27a, 40],
    env: 0.42,
    warm: 1,
    build(def, g) {
      table(def, g, pbr("wood_table_worn", { repeat: [(def.x1 - def.x0 + 40) / 10, 3], roughness: 0.9 }));
      backdrop(def, g, pbr("cardboard003", { map: false, color: 0x9fc4d6, repeat: [8, 2], normal: 1.4 }));
      const r = rng(3);
      [-5.4, -4.4, -3.4].forEach((z, row) => {
        const h = K.hills(def.x0 - 12, def.x1 + 12, 2.4 - row * 0.55, 1.6, row * 1.7, [0x5e8f3e, 0x77a548, 0x93b85a][row]);
        h.position.z = z;
        g.add(h);
      });
      for (let x = def.x0; x < def.x1 + 6; x += 9 + r() * 5) {
        const c = K.cloud(0.8 + r() * 0.5);
        c.position.set(x, 5.4 + r() * 1.2, -5.7);
        g.add(c);
      }
      const s = K.sun();
      s.position.set(def.x0 + 14, 6.3, -5.9);
      g.add(s);
      // rainbow
      [0xd94b3f, 0xf2a43a, 0xf2d24e, 0x6fae5a, 0x3d7ea6].forEach((col, i) => {
        const arc = new THREE.Mesh(new THREE.TorusGeometry(4.2 - i * 0.26, 0.14, 8, 64, Math.PI), felt(col, [6, 0.3]));
        arc.scale.z = 0.35;
        arc.position.set(def.x0 + (def.x1 - def.x0) * 0.62, 1.8, -6.0 + i * 0.012);
        g.add(arc);
      });
      for (let x = def.x0 + 1; x < def.x1; x += 14 + r() * 8) {
        const f = K.popsicleFence(8 + Math.floor(r() * 5));
        f.position.set(x, 0, -2.3);
        g.add(f);
      }
      const fc = [0xe76f51, 0xf4a6c0, 0xf2c14e, 0xb8a1e3, 0xf3ead8];
      for (let x = def.x0; x < def.x1; x += 1.6 + r() * 2.5) {
        const f = K.flower(0.8 + r() * 0.9, fc[Math.floor(r() * 5)], fc[Math.floor(r() * 5)]);
        f.position.set(x, 0, -2.0 - r() * 0.6);
        f.rotation.y = (r() - 0.5) * 0.6;
        g.add(f);
      }
      for (let x = def.x0 + 6; x < def.x1; x += 16 + r() * 10) {
        const p = pot(0.9 + r() * 0.5, 0x6f9a45);
        p.position.set(x, 0, -3.0);
        g.add(p);
      }
      // foreground clutter (out of focus)
      foreground(def, g, r, [
        () => K.spool(0.55, 1.2, K.BTN[Math.floor(r() * 7)]),
        () => K.yarnBall(0.5, 0x8e5bb5),
        () => K.flower(1.0, 0xf4a6c0, 0xf3ead8),
        () => {
          const s2 = seedPacket("#6fae5a", "#e0473f");
          s2.rotation.x = -0.25;
          s2.position.y = 0.45;
          const h = new THREE.Group();
          h.add(s2);
          h.userData.face = true;
          return h;
        },
        () => K.pencil(2.2, 0x3d7ea6),
        () => K.tapeRoll(),
        () => pot(0.8, 0x86b04e),
      ]);
      beams(def, g, 14, 0xfff0d0, 0.06, 0.4, 5);
      decoEnts(def, g, (n, c) => commonDeco(n, c));
      return () => {};
    },
  },
  cucina: {
    id: "cucina",
    name: "La cucina",
    tints: { card: 0xe6d6bc, felt: 0xc8443a, wood: 0xd8b07c, sponge: 0xeac24e },
    bg: 0x2c2620,
    key: [0xfff0dc, 3.3],
    hemi: [0xd8e6f0, 0x8a6a4a, 0.5],
    rim: [0xffd0a0, 0.8],
    lamp: [0xffc890, 46],
    env: 0.5,
    warm: 0.7,
    build(def, g) {
      table(def, g, pbr("wood_table_worn", { repeat: [(def.x1 - def.x0 + 40) / 8, 3], color: 0xe8d0b0, roughness: 0.85 }));
      // tiled wall
      const tiles = canvasTex(256, 256, (c) => {
        c.fillStyle = "#c9c1ae";
        c.fillRect(0, 0, 256, 256);
        for (let y = 0; y < 4; y++)
          for (let x = 0; x < 4; x++) {
            c.fillStyle = (x + y) % 2 ? "#efe8d8" : "#e6decb";
            c.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
            if ((x + y * 3) % 5 === 0) {
              c.strokeStyle = "#5a86a8";
              c.lineWidth = 3;
              c.beginPath();
              c.arc(x * 64 + 32, y * 64 + 32, 14, 0, 7);
              c.moveTo(x * 64 + 18, y * 64 + 32);
              c.lineTo(x * 64 + 46, y * 64 + 32);
              c.stroke();
            }
          }
      });
      tiles.repeat.set((def.x1 - def.x0 + 30) / 2.4, 14 / 2.4);
      backdrop(def, g, new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.35 }), -5.2, 14, 6.95, true);
      const r = rng(7);
      // shelf with jars
      const shelf = K.sh(new THREE.Mesh(new THREE.BoxGeometry(def.x1 - def.x0 + 20, 0.15, 1.0), pbr("plywood", { repeat: [10, 0.5], color: 0xc9a070 })));
      shelf.position.set((def.x0 + def.x1) / 2, 4.6, -4.6);
      g.add(shelf);
      const fills = [0xf2c14e, 0xd94b3f, 0x9a6a3a, 0xf3ead8, 0x6fae5a];
      for (let x = def.x0; x < def.x1; x += 1.0 + r() * 1.4) {
        const j = jar(0.7 + r() * 0.5, fills[Math.floor(r() * 5)]);
        j.position.set(x, 4.68, -4.6);
        g.add(j);
      }
      for (let x = def.x0 + 3; x < def.x1; x += 7 + r() * 5) {
        const s = spoon(1.6 + r());
        s.position.set(x, 0, -3.6);
        s.rotation.z = (r() - 0.5) * 0.5;
        g.add(s);
        const tc = teacup();
        tc.position.set(x + 2.5, 0, -3.0);
        g.add(tc);
      }
      // window light
      beams(def, g, 10, 0xfff6e6, 0.07, -0.45, 9);
      foreground(def, g, r, [() => jar(0.9, 0xd94b3f), () => teacup(), () => spoon(1.4), () => K.yarnBall(0.4, 0xd94b3f), () => checkTowel()]);
      decoEnts(def, g, (n, c) => (n === "jar" ? jar(1, c ?? 0xf2c14e) : n === "cup" ? teacup() : n === "spoon" ? spoon(1.6) : commonDeco(n, c)));
      return () => {};
    },
  },
  bosco: {
    id: "bosco",
    name: "Il bosco in scatola",
    tints: { card: 0xd8c4a4, felt: 0x5c7d3a, wood: 0x9a7650, sponge: 0x8cae4a },
    bg: 0x1c2218,
    key: [0xffe2b0, 2.8],
    hemi: [0x9ec9b8, 0x3a3020, 0.45],
    rim: [0xc8ffb0, 0.7],
    lamp: [0xffb86a, 50],
    env: 0.35,
    warm: 0.9,
    build(def, g) {
      table(def, g, felt(0x4e6e30, [10, 4]));
      const sky = canvasTex(4, 256, (c) => {
        const gr = c.createLinearGradient(0, 0, 0, 256);
        gr.addColorStop(0, "#6c8fa0");
        gr.addColorStop(0.6, "#a8c4b8");
        gr.addColorStop(1, "#d8dcc0");
        c.fillStyle = gr;
        c.fillRect(0, 0, 4, 256);
      });
      backdrop(def, g, new THREE.MeshStandardMaterial({ map: sky, roughness: 1 }));
      const r = rng(11);
      const rows = [
        [-5.6, 0x2f5a3c, 4.2],
        [-4.6, 0x3d6e40, 3.4],
        [-3.6, 0x55803e, 2.8],
      ] as const;
      for (const [z, col, h] of rows)
        for (let x = def.x0 - 6; x < def.x1 + 6; x += 1.3 + r() * 1.6) {
          const t = K.feltTree(h * (0.7 + r() * 0.6), col);
          t.position.set(x, 0, z + r() * 0.3);
          g.add(t);
        }
      for (let x = def.x0; x < def.x1; x += 2 + r() * 3) {
        const m = K.mushroom(0.3 + r() * 0.4, 0.25 + r() * 0.2, r() < 0.7 ? 0xc8443a : 0xd9a23a);
        m.position.set(x, 0, -2.0 - r() * 0.8);
        g.add(m);
        if (r() < 0.5) {
          const f = fern(0.9 + r() * 0.6, r() < 0.5 ? 0x5e8f3e : 0x77a548);
          f.position.set(x + 0.8, 0, -2.6);
          g.add(f);
        }
      }
      for (let x = def.x0 + 4; x < def.x1; x += 9 + r() * 6) {
        const p = pinecone(1.6);
        p.position.set(x, 0, -2.4);
        g.add(p);
      }
      // fireflies
      const ff: THREE.Sprite[] = [];
      const fm = new THREE.SpriteMaterial({ map: soft(), color: 0xe8ff9a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
      for (let i = 0; i < 40; i++) {
        const s = new THREE.Sprite(fm);
        s.scale.setScalar(0.12);
        s.userData.base = new THREE.Vector3(def.x0 + r() * (def.x1 - def.x0), 0.6 + r() * 4, -3 + r() * 2.5);
        g.add(s);
        ff.push(s);
      }
      beams(def, g, 8, 0xfff2c0, 0.09, 0.3, 13);
      foreground(def, g, r, [() => fern(1.2, 0x4e7a34), () => pinecone(1.3), () => K.mushroom(0.6, 0.45), () => K.mushroom(0.4, 0.3, 0xd9a23a), () => twig()]);
      decoEnts(def, g, (n, c) => (n === "mushroom" ? K.mushroom(0.5, 0.4, c ?? 0xc8443a) : n === "fern" ? fern(1, c ?? 0x5e8f3e) : n === "pinecone" ? pinecone(1.5) : commonDeco(n, c)));
      return (t) => {
        for (let i = 0; i < ff.length; i++) {
          const b = ff[i].userData.base as THREE.Vector3;
          ff[i].position.set(b.x + Math.sin(t * 0.5 + i) * 0.5, b.y + Math.sin(t * 0.7 + i * 2) * 0.3, b.z);
          (ff[i].material as THREE.SpriteMaterial).opacity = 0.6;
          ff[i].scale.setScalar(0.08 + 0.06 * (0.5 + 0.5 * Math.sin(t * 3 + i * 1.3)));
        }
      };
    },
  },
  luna: {
    id: "luna",
    name: "Il luna park nella scatola",
    tints: { card: 0xe2cba8, felt: 0xd94b3f, wood: 0xd9b98a, sponge: 0xeab04a },
    bg: 0x14121c,
    key: [0xffc89a, 2.4],
    hemi: [0x6a6aa8, 0x4a3020, 0.4],
    rim: [0xff9ad0, 1.2],
    lamp: [0xffb070, 70],
    env: 0.32,
    warm: 0.8,
    build(def, g) {
      table(def, g, pbr("wood_table_worn", { repeat: [(def.x1 - def.x0 + 40) / 10, 3], color: 0xb89a7a, roughness: 0.9 }));
      // shoebox inside: dark blue lid as the night sky with paper stars
      const night = canvasTex(512, 256, (c) => {
        c.fillStyle = "#1f2a4a";
        c.fillRect(0, 0, 512, 256);
        for (let i = 0; i < 60; i++) {
          c.fillStyle = `rgba(255,240,200,${0.4 + Math.random() * 0.6})`;
          const x = Math.random() * 512,
            y = Math.random() * 256,
            s = 1 + Math.random() * 2.5;
          c.beginPath();
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * Math.PI * 2;
            const rr = k % 2 ? s * 0.45 : s * 1.4;
            c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
          }
          c.fill();
        }
      });
      night.repeat.set((def.x1 - def.x0 + 30) / 12, 1);
      backdrop(def, g, new THREE.MeshStandardMaterial({ map: night, roughness: 0.9 }));
      const r = rng(17);
      // shoebox walls (cardboard) at the far ends of the strip
      for (const x of [def.x0 - 1.2, def.x1 + 1.2]) {
        const w = K.sh(new THREE.Mesh(new THREE.BoxGeometry(0.15, 9, 9), cardboard(0xc9b393, 9, 9)));
        w.position.set(x, 4.5, -1.5);
        g.add(w);
      }
      const moon = stickerMesh("st-luna", 2.2);
      moon.position.set(def.x0 + 10, 6.2, -6.1);
      g.add(moon);
      for (let x = def.x0 + 2; x < def.x1; x += 8 + r() * 5) {
        const t = tent(2.4, 1.6, 0xd94b3f, 0xf3ead8);
        t.position.set(x, 0, -4.2);
        g.add(t);
      }
      for (let x = def.x0; x < def.x1; x += 6) {
        const b = K.bulbString([new THREE.Vector3(x, 4.2, -2.8), new THREE.Vector3(x + 3, 3.4, -2.6), new THREE.Vector3(x + 6, 4.2, -2.8)], 9);
        g.add(b);
        const bt = K.bunting([new THREE.Vector3(x + 1, 5.6, -3.6), new THREE.Vector3(x + 4, 4.9, -3.5), new THREE.Vector3(x + 7, 5.6, -3.6)], 8);
        g.add(bt);
      }
      foreground(def, g, r, [() => popcorn(), () => K.spool(0.5, 1.1, 0xd94b3f), () => K.yarnBall(0.45, 0xf2c14e), () => ticket()]);
      decoEnts(def, g, (n, c) => (n === "tent" ? tent(2.4, 1.6, c ?? 0x3d7ea6, 0xf3ead8) : n === "popcorn" ? popcorn() : commonDeco(n, c)));
      const lights: THREE.Sprite[] = [];
      for (let x = def.x0 + 3; x < def.x1; x += 6) {
        const l = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft(), color: 0xffb070, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.25, depthWrite: false }));
        l.scale.set(5, 2.4, 1);
        l.position.set(x, 3.6, -2.7);
        g.add(l);
        lights.push(l);
      }
      return (t) => {
        lights.forEach((l, i) => (l.material.opacity = 0.22 + Math.sin(t * 2 + i) * 0.05));
      };
    },
  },
  soffitta: {
    id: "soffitta",
    name: "La soffitta",
    tints: { card: 0xd6c0a0, felt: 0x8e5bb5, wood: 0xa8805a, sponge: 0xd9a84a },
    bg: 0x1a140f,
    key: [0xffc888, 3.0],
    hemi: [0x8a8070, 0x3a2a1a, 0.32],
    rim: [0xffd0a0, 0.6],
    lamp: [0xffb060, 55],
    env: 0.3,
    warm: 1.2,
    build(def, g) {
      table(def, g, pbr("wood_table_worn", { repeat: [(def.x1 - def.x0 + 40) / 6, 4], color: 0x9a7a5a, roughness: 0.95 }));
      backdrop(def, g, pbr("plywood", { repeat: [(def.x1 - def.x0 + 30) / 4, 3], color: 0x8a6a4c }), -5.5, 14, 6.95, true);
      const r = rng(23);
      // roof beams and a round window with a strong beam of light
      const beamMat = pbr("plywood", { repeat: [0.3, 3], color: 0x7a5a3c });
      for (let x = def.x0; x < def.x1 + 4; x += 4.5) {
        const b = K.sh(new THREE.Mesh(new THREE.BoxGeometry(0.4, 10, 0.5), beamMat));
        b.position.set(x, 4.6, -5.0);
        g.add(b);
      }
      const rafter = K.sh(new THREE.Mesh(new THREE.BoxGeometry(def.x1 - def.x0 + 20, 0.4, 0.5), beamMat));
      rafter.position.set((def.x0 + def.x1) / 2, 7.2, -4.8);
      g.add(rafter);
      for (let x = def.x0 + 6; x < def.x1; x += 18) {
        const win = new THREE.Mesh(new THREE.CircleGeometry(1.1, 32), new THREE.MeshBasicMaterial({ color: 0xfff2d8 }));
        win.position.set(x, 5.2, -5.45);
        g.add(win);
        const frame = K.sh(new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.1, 8, 32), beamMat));
        frame.position.copy(win.position);
        g.add(frame);
        for (const a of [0, Math.PI / 2]) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.06), beamMat);
          bar.rotation.z = a;
          bar.position.copy(win.position).add(new THREE.Vector3(0, 0, 0.03));
          g.add(bar);
        }
        const bm = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 12), new THREE.MeshBasicMaterial({ map: beam(), color: 0xffe0b0, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
        bm.position.set(x + 2.5, 1.6, -2.4);
        bm.rotation.set(0, 0.5, 0.55);
        g.add(bm);
      }
      for (let x = def.x0; x < def.x1; x += 3 + r() * 4) {
        const bs = bookStack(2 + Math.floor(r() * 4), r);
        bs.position.set(x, 0, -2.6 - r() * 1.2);
        g.add(bs);
      }
      for (let x = def.x0 + 3; x < def.x1; x += 10 + r() * 6) {
        const c = candle(0.5 + r() * 0.4);
        c.position.set(x, 0, -2.1);
        g.add(c);
        const w = cobweb(1.4);
        w.position.set(x - 1, 6.8, -4.7);
        g.add(w);
      }
      beams(def, g, 9, 0xffe6c0, 0.07, 0.5, 31);
      foreground(def, g, r, [() => bookStack(3, r), () => candle(0.7), () => K.yarnBall(0.5, 0x8e5bb5), () => K.spool(0.5, 1.2, 0x8e5bb5), () => K.pinCushion()]);
      decoEnts(def, g, (n, c) => (n === "books" ? bookStack(4, r) : n === "candle" ? candle(0.6) : commonDeco(n, c)));
      return () => {};
    },
  },
  crea: {
    id: "crea",
    name: "Crea",
    tints: { card: 0xeadcc6, felt: 0x7da352, wood: 0xd9b98a, sponge: 0xe8b84a },
    bg: 0x2a2018,
    key: [0xffd6a0, 3.4],
    hemi: [0xc9d8e8, 0x7a5232, 0.5],
    rim: [0xffb27a, 0.9],
    lamp: [0xffc27a, 40],
    env: 0.45,
    warm: 1,
    build(def, g) {
      table(def, g, pbr("wood_table_worn", { repeat: [(def.x1 - def.x0 + 40) / 10, 3], roughness: 0.9 }));
      // pegboard backdrop
      const peg = canvasTex(64, 64, (c) => {
        c.fillStyle = "#b8936a";
        c.fillRect(0, 0, 64, 64);
        c.fillStyle = "#5a4027";
        c.beginPath();
        c.arc(32, 32, 5, 0, 7);
        c.fill();
      });
      peg.repeat.set((def.x1 - def.x0 + 30) / 0.6, 14 / 0.6);
      backdrop(def, g, new THREE.MeshStandardMaterial({ map: peg, roughness: 0.85 }), -5, 14, 6.95, true);
      const r = rng(29);
      for (let x = def.x0; x < def.x1; x += 3 + r() * 3) {
        const s = K.spool(0.3 + r() * 0.2, 0.7, K.BTN[Math.floor(r() * 7)]);
        s.position.set(x, 0, -3.5);
        g.add(s);
      }
      foreground(def, g, r, [() => K.spool(0.55, 1.2, K.BTN[Math.floor(r() * 7)]), () => K.yarnBall(0.5, 0x3d7ea6), () => K.pencil(2.2, 0xd94b3f), () => K.pinCushion()]);
      return () => {};
    },
  },
};

function foreground(def: LevelDef, g: THREE.Group, r: () => number, makers: (() => THREE.Object3D)[]) {
  for (let x = def.x0 - 2; x < def.x1 + 2; x += 3.2 + r() * 3.5) {
    const o = makers[Math.floor(r() * makers.length)]();
    // keep the clutter low so it never hides the doll
    o.scale.multiplyScalar(0.55 + r() * 0.2);
    o.position.set(x, 0, 3.1 + r() * 1.1);
    o.rotation.y = o.userData.face ? (r() - 0.5) * 0.6 : r() * Math.PI * 2;
    g.add(o);
  }
  // scattered buttons on the table
  for (let x = def.x0; x < def.x1; x += 1.2 + r() * 2) {
    const rr = 0.09 + r() * 0.08;
    const b = K.button(rr, K.BTN[Math.floor(r() * K.BTN.length)]);
    b.position.set(x, rr * 0.14, 2.1 + r() * 1.8);
    b.rotation.y = r() * 6;
    g.add(b);
  }
}
function checkTowel() {
  const t = canvasTex(64, 64, (c) => {
    c.fillStyle = "#f3ead8";
    c.fillRect(0, 0, 64, 64);
    c.fillStyle = "rgba(200,60,50,0.75)";
    c.fillRect(0, 0, 64, 16);
    c.fillRect(0, 32, 64, 16);
    c.fillRect(0, 0, 16, 64);
    c.fillRect(32, 0, 16, 64);
  });
  t.repeat.set(3, 3);
  const m = new THREE.Mesh(new RoundedBoxGeometry(2, 0.12, 1.4, 2, 0.05), new THREE.MeshPhysicalMaterial({ map: t, roughness: 1, sheen: 0.7, sheenColor: new THREE.Color(0xffffff) }));
  m.position.y = 0.06;
  const g = new THREE.Group();
  g.add(m);
  return K.sh(g);
}
function twig() {
  const g = new THREE.Group();
  const m = matte(0x5a3e26, 0.95);
  const main = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.2, 6), m);
  main.rotation.z = Math.PI / 2 - 0.1;
  main.position.y = 0.07;
  g.add(main);
  const br = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.8, 5), m);
  br.position.set(0.4, 0.25, 0);
  br.rotation.z = -0.8;
  g.add(br);
  return K.sh(g);
}
function popcorn() {
  const g = new THREE.Group();
  const t = canvasTex(64, 64, (c) => {
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 ? "#f3ead8" : "#d94b3f";
      c.fillRect(i * 8, 0, 8, 64);
    }
  });
  const box = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.9, 4, 1, true), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, side: THREE.DoubleSide }));
  box.rotation.y = Math.PI / 4;
  box.position.y = 0.45;
  g.add(box);
  const pm = felt(0xfff4d6);
  for (let i = 0; i < 14; i++) {
    const p = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 2), pm);
    p.position.set((Math.random() - 0.5) * 0.45, 0.9 + Math.random() * 0.2, (Math.random() - 0.5) * 0.45);
    g.add(p);
  }
  return K.sh(g);
}
function ticket() {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.02, 0.45), felt(0xf2c14e));
  m.position.y = 0.01;
  const g = new THREE.Group();
  g.add(m);
  return K.sh(g);
}
function commonDeco(n: string, c?: number): THREE.Object3D | null {
  switch (n) {
    case "spool":
      return K.spool(0.45, 1.0, c ?? 0x3d7ea6);
    case "yarn":
      return K.yarnBall(0.5, c ?? 0x8e5bb5);
    case "flower":
      return K.flower(1.1, c ?? 0xf4a6c0, 0xf3ead8);
    case "pot":
      return pot(1, 0x6f9a45);
    case "pins":
      return K.pinCushion();
    case "tape":
      return K.tapeRoll();
    case "mushroom":
      return K.mushroom(0.5, 0.4, c ?? 0xc8443a);
    case "tree":
      return K.feltTree(2.5, c ?? 0x3d6e40);
    case "candle":
      return candle(0.6);
    case "packet":
      return seedPacket("#e07a5f", "#f2c14e");
  }
  void yarn;
  return null;
}
