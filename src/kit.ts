import * as THREE from "three";
import { felt, pbr, plastic, yarn, stripes, matte, metal, cardboard, soft } from "./materials";

// Craft props shared by levels, decor and the hub. All built from primitives + CC0/procedural materials.
export const sh = <T extends THREE.Object3D>(o: T, cast = true, recv = true): T => {
  o.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = cast;
      c.receiveShadow = recv;
    }
  });
  return o;
};
export const BTN = [0xd94b3f, 0xf2c14e, 0x3d7ea6, 0xf3ead8, 0x8e5bb5, 0xe07a5f, 0x6fae5a];

export function button(r: number, col: number, holes = 4) {
  const g = new THREE.Group();
  const m = plastic(col);
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.03, r * 0.28, 32), m));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.88, r * 0.09, 8, 32), m);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = r * 0.14;
  g.add(rim);
  const hm = matte(new THREE.Color(col).multiplyScalar(0.25).getHex(), 1);
  for (let i = 0; i < holes; i++) {
    const a = (i / holes) * Math.PI * 2 + Math.PI / 4;
    const h = new THREE.Mesh(new THREE.CircleGeometry(r * 0.1, 10), hm);
    h.rotation.x = -Math.PI / 2;
    h.position.set(Math.cos(a) * r * 0.25, r * 0.142, Math.sin(a) * r * 0.25);
    g.add(h);
  }
  return sh(g);
}

const woodLight = () => pbr("plywood", { repeat: [0.6, 0.6], color: 0xe8cfa6, roughness: 0.8 });
export function spool(r: number, h: number, col: number) {
  const g = new THREE.Group();
  const fl = new THREE.CylinderGeometry(r, r, h * 0.1, 32);
  const wm = woodLight();
  for (const y of [h * 0.05, h * 0.95]) {
    const f = new THREE.Mesh(fl, wm);
    f.position.y = y;
    g.add(f);
  }
  const tm = yarn(col).clone();
  tm.bumpMap = stripes(90, 0.6);
  tm.bumpScale = 1.5;
  const th = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r * 0.82, h * 0.8, 40, 1), tm);
  th.position.y = h / 2;
  g.add(th);
  return sh(g);
}

export function flower(h: number, col: number, center: number) {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.06, h * 0.5, 0), new THREE.Vector3(-0.03, h, 0)]), 10, 0.025, 6),
    yarn(0x4f7d2e),
  );
  g.add(stem);
  const head = new THREE.Group();
  const pm = felt(col, [0.3, 0.3]);
  const pg = new THREE.CylinderGeometry(0.13, 0.13, 0.025, 16);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p = new THREE.Mesh(pg, pm);
    p.scale.x = 1.5;
    p.rotation.set(Math.PI / 2, 0, a);
    p.position.set(Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0);
    head.add(p);
  }
  const c = button(0.09, center, 2);
  c.rotation.x = Math.PI / 2;
  c.position.z = 0.03;
  head.add(c);
  head.position.set(-0.03, h, 0);
  g.add(head);
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 6), felt(0x5e8f3e));
  leaf.scale.set(1.6, 0.5, 0.15);
  leaf.position.set(0.12, h * 0.4, 0);
  leaf.rotation.z = 0.5;
  g.add(leaf);
  return sh(g);
}

/** Felt cut-out silhouette (hills, trees, waves): extruded shape. */
export function feltCut(shape: THREE.Shape, col: number, depth = 0.06, rep = 0.25) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.035, bevelSegments: 2, curveSegments: 6 });
  return sh(new THREE.Mesh(g, felt(col, [rep, rep])));
}
export function hills(x0: number, x1: number, base: number, amp: number, seed: number, col: number) {
  const s = new THREE.Shape();
  s.moveTo(x0, -0.2);
  for (let x = x0; x <= x1; x += 0.3) {
    const y = base + Math.sin(x * 0.42 + seed * 2.1) * amp * 0.5 + Math.sin(x * 0.17 + seed) * amp * 0.6;
    s.lineTo(x, Math.max(0.3, y));
  }
  s.lineTo(x1, -0.2);
  return feltCut(s, col);
}

/** Hung felt cloud with a soft fake shadow pressed on the backdrop (no blue blobs from the key light). */
export function cloud(s: number, backdropGap = 0.25) {
  const g = new THREE.Group();
  const path = new THREE.Shape();
  const bumps = [
    [-0.9, 0, 0.5],
    [-0.3, 0.35, 0.65],
    [0.45, 0.3, 0.55],
    [1.0, 0, 0.45],
  ];
  path.moveTo(-1.4, -0.3);
  path.lineTo(1.45, -0.3);
  for (const [bx, by, r] of [...bumps].reverse()) path.absarc(bx, by, r, 0, Math.PI, false);
  path.lineTo(-1.4, -0.3);
  const geo = new THREE.ExtrudeGeometry(path, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.06, bevelSegments: 3, curveSegments: 10 });
  const m = new THREE.Mesh(geo, felt(0xf4f0e8, [0.4, 0.4]));
  m.castShadow = false;
  m.receiveShadow = true;
  g.add(m);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.9), new THREE.MeshBasicMaterial({ map: soft(), color: 0x000000, transparent: true, opacity: 0.16, depthWrite: false }));
  shadow.position.set(0.25, -0.18, -backdropGap);
  g.add(shadow);
  for (const tx of [-0.8, 0.8]) {
    const th = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 6, 4), yarn(0xeee6d6));
    th.position.set(tx, 3, 0.02);
    g.add(th);
  }
  g.scale.setScalar(s);
  return g;
}

export function sun(r = 0.9) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.08, 40), felt(0xf2b83b, [0.5, 0.5]));
  disc.rotation.x = Math.PI / 2;
  g.add(disc);
  const ray = felt(0xe9a32c);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const rr = new THREE.Mesh(new THREE.ConeGeometry(0.16 * r, 0.45 * r, 3), ray);
    rr.scale.z = 0.25;
    rr.position.set(Math.cos(a) * 1.28 * r, Math.sin(a) * 1.28 * r, -0.02);
    rr.rotation.z = a - Math.PI / 2;
    g.add(rr);
  }
  return sh(g, false, true);
}

export function yarnBall(r: number, col: number, tail = true) {
  const g = new THREE.Group();
  const m = yarn(col).clone();
  const b = stripes(70, 0.5);
  b.rotation = 0.5;
  m.bumpMap = b;
  m.bumpScale = 2;
  g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 36, 24), m));
  for (let i = 0; i < 5; i++) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(r * 1.01, r * 0.033, 6, 48), m);
    band.rotation.set(i * 0.7, i * 1.3, i * 0.4);
    g.add(band);
  }
  if (tail) {
    const loose = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([new THREE.Vector3(r * 0.5, -r * 0.82, r * 0.3), new THREE.Vector3(r * 1.6, -r * 0.97, r * 0.5), new THREE.Vector3(r * 2.9, -r * 0.98, -0.1), new THREE.Vector3(r * 4.3, -r * 0.98, r * 0.7)]),
        30,
        0.02,
        6,
      ),
      m,
    );
    g.add(loose);
  }
  return sh(g);
}

export function popsicleFence(n: number) {
  const g = new THREE.Group();
  const stick = pbr("plywood", { repeat: [0.3, 1], color: 0xf0dcbc });
  const pg = new THREE.CapsuleGeometry(0.09, 0.9, 3, 8);
  for (let i = 0; i < n; i++) {
    const p = new THREE.Mesh(pg, stick);
    p.scale.z = 0.25;
    p.position.set(i * 0.55, 0.55, 0);
    p.rotation.z = Math.sin(i * 7.3) * 0.05;
    g.add(p);
  }
  for (const y of [0.35, 0.8]) {
    const r = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, n * 0.55, 3, 8), stick);
    r.scale.z = 0.25;
    r.rotation.z = Math.PI / 2 + 0.01;
    r.position.set((n - 1) * 0.275, y, 0.07);
    g.add(r);
  }
  return sh(g);
}

export function pinCushion() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.7, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), felt(0xd94b3f)));
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    const pin = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 5), metal(0xcfd3d6, 0.25));
    shaft.position.y = 0.25;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), plastic(BTN[i % BTN.length], 0.2));
    ball.position.y = 0.5;
    pin.add(shaft, ball);
    pin.position.set(Math.cos(a) * 0.3, 0.45, Math.sin(a) * 0.3);
    pin.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
    g.add(pin);
  }
  return sh(g);
}

export function tapeRoll() {
  const g = new THREE.Group();
  const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.5, 40, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xd8c08a, roughness: 0.2, clearcoat: 1, side: THREE.DoubleSide }));
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 32, 1, true), cardboard(0xffffff, 1, 0.3));
  (core.material as THREE.Material).side = THREE.DoubleSide;
  const ringMat = new THREE.MeshPhysicalMaterial({ color: 0xc8a868, roughness: 0.35, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.62, 40), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.25;
  g.add(outer, core, ring);
  return sh(g);
}

export function pencil(len: number, col: number) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, len, 6), plastic(col, 0.5));
  body.rotation.z = Math.PI / 2;
  g.add(body);
  const wood = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 6), matte(0xe8c99a));
  wood.rotation.z = -Math.PI / 2;
  wood.position.x = len / 2 + 0.11;
  g.add(wood);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.07, 6), matte(0x333333));
  tip.rotation.z = -Math.PI / 2;
  tip.position.x = len / 2 + 0.19;
  g.add(tip);
  const ferr = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.1, 10), metal(0xc9b27a, 0.35));
  ferr.rotation.z = Math.PI / 2;
  ferr.position.x = -len / 2 - 0.05;
  const eraser = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 10), matte(0xe89a9a));
  eraser.rotation.z = Math.PI / 2;
  eraser.position.x = -len / 2 - 0.15;
  g.add(ferr, eraser);
  return sh(g);
}

/** Toilet-roll / kitchen-roll cardboard tube. */
export function tube(r: number, h: number) {
  const m = cardboard(0xe6d3b4, 1.5, h);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 28, 1, true), m.clone());
  (mesh.material as THREE.Material).side = THREE.DoubleSide;
  return sh(mesh);
}

/** Felt mushroom (forest, pin cushion style). */
export function mushroom(h: number, capR: number, col = 0xc8443a) {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(capR * 0.3, capR * 0.4, h, 16), felt(0xf1e6d0));
  stem.position.y = h / 2;
  g.add(stem);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(capR, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), felt(col));
  cap.scale.y = 0.6;
  cap.position.y = h * 0.95;
  g.add(cap);
  const dot = felt(0xf8f1e4);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.9,
      e = 0.5 + (i % 3) * 0.25;
    const d = new THREE.Mesh(new THREE.CircleGeometry(capR * 0.12, 10), dot);
    const p = new THREE.Vector3(Math.sin(e) * Math.cos(a) * capR, Math.cos(e) * capR * 0.6 + h * 0.95 + 0.004, Math.sin(e) * Math.sin(a) * capR);
    d.position.copy(p);
    d.lookAt(p.x * 2, p.y + 0.4, p.z * 2);
    g.add(d);
  }
  return sh(g);
}

/** Paper/felt layered tree for dioramas. */
export function feltTree(h: number, col: number) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.BoxGeometry(0.22, h * 0.45, 0.06), felt(0x7a5534));
  trunk.position.y = h * 0.22;
  g.add(trunk);
  const s = new THREE.Shape();
  const w = h * 0.36;
  s.moveTo(-w, 0);
  s.lineTo(-w * 0.45, h * 0.28);
  s.lineTo(-w * 0.75, h * 0.28);
  s.lineTo(-w * 0.3, h * 0.55);
  s.lineTo(-w * 0.55, h * 0.55);
  s.lineTo(0, h * 0.8);
  s.lineTo(w * 0.55, h * 0.55);
  s.lineTo(w * 0.3, h * 0.55);
  s.lineTo(w * 0.75, h * 0.28);
  s.lineTo(w * 0.45, h * 0.28);
  s.lineTo(w, 0);
  s.closePath();
  const crown = feltCut(s, col, 0.05, 0.4);
  crown.position.y = h * 0.2;
  g.add(crown);
  return sh(g);
}

export function bulbString(points: THREE.Vector3[], n: number) {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(points);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.012, 4), matte(0x2a2620)));
  const cols = [0xffd27a, 0xff9a6a, 0xfff0c0, 0x9fd0ff, 0xff8fb0];
  for (let i = 0; i < n; i++) {
    const p = curve.getPoint((i + 0.5) / n);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshStandardMaterial({ color: cols[i % cols.length], emissive: cols[i % cols.length], emissiveIntensity: 2.2, roughness: 0.4 }));
    b.position.copy(p).add(new THREE.Vector3(0, -0.07, 0));
    b.scale.y = 1.3;
    g.add(b);
  }
  return g;
}

export function bunting(points: THREE.Vector3[], n: number, cols = [0xd94b3f, 0xf2c14e, 0x3d7ea6, 0xf3ead8, 0x6fae5a]) {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(points);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.01, 4), yarn(0xeee6d6)));
  const tri = new THREE.Shape();
  tri.moveTo(-0.16, 0);
  tri.lineTo(0.16, 0);
  tri.lineTo(0, -0.34);
  tri.closePath();
  const tg = new THREE.ShapeGeometry(tri);
  for (let i = 0; i < n; i++) {
    const p = curve.getPoint((i + 0.5) / n);
    const f = new THREE.Mesh(tg, felt(cols[i % cols.length]));
    (f.material as THREE.Material).side = THREE.DoubleSide;
    f.position.copy(p);
    f.rotation.y = Math.sin(i) * 0.15;
    g.add(f);
  }
  return sh(g, false, true);
}
