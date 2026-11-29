import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { felt, pbr, plastic, yarn } from "./materials";

export const LZ = [1.3, 0, -1.3]; // front, middle, back plane

export interface Bubble { mesh: THREE.Group; prize: boolean; taken: boolean; t: number; base: THREE.Vector3 }
export interface Dyn { body: RAPIER.RigidBody; mesh: THREE.Object3D }
export interface World { crate: Dyn; plank: Dyn; bubbles: Bubble[]; dyn: Dyn[]; tick(t: number): void }

const sh = <T extends THREE.Object3D>(o: T, cast = true, recv = true): T => {
  o.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = cast; c.receiveShadow = recv; } });
  return o;
};

/** Fine horizontal stripes as a bump map (wound thread, corrugated edges, ruler grain). */
function stripes(n: number, soft = 0.5): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 8; c.height = 256;
  const g = c.getContext("2d")!;
  for (let y = 0; y < 256; y++) {
    const v = 0.5 + 0.5 * Math.sin((y / 256) * n * Math.PI * 2);
    const k = Math.round(255 * Math.pow(v, soft));
    g.fillStyle = `rgb(${k},${k},${k})`;
    g.fillRect(0, y, 8, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function buildWorld(scene: THREE.Scene, world: RAPIER.World): World {
  const fixed = (x: number, y: number, z: number, hx: number, hy: number, hz: number) =>
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(0.8));

  // ---------- craft table ----------
  const tableMat = pbr("wood_table_worn", { repeat: [7, 2.6], roughness: 0.9 });
  const table = sh(new THREE.Mesh(new THREE.BoxGeometry(70, 1, 26), tableMat), false, true);
  table.position.set(1, -0.5, 3.5);
  scene.add(table);
  fixed(1, -0.5, 0, 40, 0.5, 8);
  fixed(-12.6, 4, 0, 0.3, 6, 4); // room bounds
  fixed(14.8, 4, 0, 0.3, 6, 4);

  // painted-cardboard sky backdrop + plywood wall behind
  const sky = sh(new THREE.Mesh(new THREE.PlaneGeometry(44, 12), pbr("cardboard003", { map: false, color: 0x9fc4d6, repeat: [6, 2], normal: 1.4 })), false, true);
  sky.position.set(1, 5.6, -6.2);
  scene.add(sky);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(90, 40), pbr("plywood", { repeat: [8, 4], color: 0xb89a7a }));
  wall.position.set(1, 10, -9.5);
  wall.receiveShadow = true;
  scene.add(wall);

  // ---------- felt hills (extruded cut-outs, three rows) ----------
  const hillCols = [0x5e8f3e, 0x77a548, 0x93b85a];
  [-5.4, -4.2, -3.0].forEach((z, row) => {
    const s = new THREE.Shape();
    const x0 = -16, x1 = 18;
    s.moveTo(x0, -0.2);
    for (let x = x0; x <= x1; x += 0.25) {
      const y = 1.2 + row * -0.25 + Math.sin(x * 0.42 + row * 2.1) * 0.7 + Math.sin(x * 0.17 + row) * 0.8 + (2 - row) * 0.9;
      s.lineTo(x, Math.max(0.3, y));
    }
    s.lineTo(x1, -0.2);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.04, bevelSegments: 3, curveSegments: 4 });
    const m = sh(new THREE.Mesh(g, felt(hillCols[row], [0.25, 0.25])));
    m.position.z = z;
    scene.add(m);
  });

  // felt clouds on threads
  const threadMat = yarn(0xeee6d6);
  const cloud = (x: number, y: number, z: number, s: number) => {
    const sh2 = new THREE.Shape();
    sh2.absarc(0, 0, 0.6, Math.PI * 0.9, Math.PI * 2.05, false);
    const path = new THREE.Shape();
    const bumps = [[-0.9, 0, 0.5], [-0.3, 0.35, 0.65], [0.45, 0.3, 0.55], [1.0, 0, 0.45]];
    path.moveTo(-1.4, -0.3);
    path.lineTo(1.45, -0.3);
    for (const [bx, by, r] of [...bumps].reverse()) path.absarc(bx, by, r, 0, Math.PI, false);
    path.lineTo(-1.4, -0.3);
    const g = new THREE.ExtrudeGeometry(path, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.06, bevelSegments: 4, curveSegments: 12 });
    const m = sh(new THREE.Mesh(g, felt(0xf7f4ee, [0.4, 0.4])));
    m.scale.setScalar(s);
    m.position.set(x, y, z);
    scene.add(m);
    for (const tx of [-0.8, 0.8]) {
      const th = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 6, 4), threadMat);
      th.position.set(x + tx * s, y + 3, z + 0.02);
      scene.add(th);
    }
  };
  cloud(-8, 5.4, -5.0, 1.0);
  cloud(1.5, 6.1, -5.3, 1.2);
  cloud(10.5, 5.2, -4.9, 0.9);

  // felt rainbow behind the hills
  [0xd94b3f, 0xf2a43a, 0xf2d24e, 0x6fae5a, 0x3d7ea6].forEach((col, i) => {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(4.2 - i * 0.26, 0.14, 10, 80, Math.PI), felt(col, [6, 0.3]));
    arc.scale.z = 0.35;
    arc.position.set(-4.5, 1.6, -6.05 + i * 0.012);
    scene.add(sh(arc));
  });

  // felt sun on a cardboard stick
  const sun = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.08, 48), felt(0xf2b83b, [0.5, 0.5]));
  disc.rotation.x = Math.PI / 2;
  sun.add(disc);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const st = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.08, 3, 6), yarn(0x8a4b16));
    st.position.set(Math.cos(a) * 0.78, Math.sin(a) * 0.78, 0.05);
    st.rotation.z = a;
    sun.add(st);
  }
  const ray = felt(0xe9a32c);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const r = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.45, 3), ray);
    r.scale.z = 0.25;
    r.position.set(Math.cos(a) * 1.15, Math.sin(a) * 1.15, -0.02);
    r.rotation.z = a - Math.PI / 2;
    sun.add(r);
  }
  sun.position.set(7.5, 5.8, -5.8);
  scene.add(sh(sun));

  // ---------- grass mat + popsicle fence + flowers ----------
  const grass = sh(new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.06, 4.4), felt(0x6f9e44, [2.5, 1.2])), false, true);
  grass.position.set(-8.2, 0.03, -0.1);
  scene.add(grass);
  fixed(-8.2, 0.03, 0, 4.3, 0.03, 2.2);
  const grass2 = grass.clone();
  grass2.position.set(5.6, 0.03, -0.1);
  grass2.scale.x = 0.8;
  scene.add(grass2);
  fixed(5.6, 0.03, 0, 3.44, 0.03, 2.2);

  const stick = pbr("plywood", { repeat: [0.3, 1], color: 0xf0dcbc });
  for (let i = 0; i < 12; i++) {
    const x = -11.6 + i * 0.55;
    const p = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.9, 4, 10), stick);
    p.scale.z = 0.25;
    p.position.set(x, 0.55, -2.15);
    p.rotation.z = (Math.sin(i * 7.3) * 0.05);
    scene.add(sh(p));
  }
  for (const y of [0.35, 0.8]) {
    const r = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 6.2, 4, 10), stick);
    r.scale.z = 0.25;
    r.rotation.z = Math.PI / 2 + 0.01;
    r.position.set(-8.6, y, -2.08);
    scene.add(sh(r));
  }

  const btnCols = [0xd94b3f, 0xf2c14e, 0x3d7ea6, 0xf3ead8, 0x8e5bb5, 0xe07a5f];
  const button = (r: number, col: number, holes = 4) => {
    const g = new THREE.Group();
    const m = plastic(col);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.03, r * 0.28, 40), m);
    g.add(b);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.88, r * 0.09, 10, 40), m);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = r * 0.14;
    g.add(rim);
    const hm = new THREE.MeshStandardMaterial({ color: new THREE.Color(col).multiplyScalar(0.25), roughness: 1 });
    for (let i = 0; i < holes; i++) {
      const a = (i / holes) * Math.PI * 2 + Math.PI / 4;
      const h = new THREE.Mesh(new THREE.CircleGeometry(r * 0.1, 12), hm);
      h.rotation.x = -Math.PI / 2;
      h.position.set(Math.cos(a) * r * 0.25, r * 0.142, Math.sin(a) * r * 0.25);
      g.add(h);
    }
    return sh(g);
  };

  const flower = (x: number, z: number, h: number, col: number, center: number) => {
    const g = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.06, h * 0.5, 0), new THREE.Vector3(-0.03, h, 0),
    ]), 12, 0.025, 6), yarn(0x4f7d2e));
    g.add(stem);
    const head = new THREE.Group();
    const pm = felt(col, [0.3, 0.3]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.025, 20), pm);
      p.scale.x = 1.5;
      p.rotation.set(Math.PI / 2, 0, 0);
      p.rotation.z = a;
      p.position.set(Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0);
      head.add(p);
    }
    const c = button(0.09, center, 2);
    c.rotation.x = Math.PI / 2;
    c.position.z = 0.03;
    head.add(c);
    head.position.set(-0.03, h, 0);
    head.rotation.y = Math.sin(x) * 0.3;
    g.add(head);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), felt(0x5e8f3e));
    leaf.scale.set(1.6, 0.5, 0.15);
    leaf.position.set(0.12, h * 0.4, 0);
    leaf.rotation.z = 0.5;
    g.add(leaf);
    g.position.set(x, 0.05, z);
    scene.add(sh(g));
  };
  const fl: [number, number, number, number, number][] = [
    [-11, -2.0, 1.1, 0xe76f51, 0xf2c14e], [-9.7, -2.3, 1.5, 0xf4a6c0, 0xf3ead8], [-7.6, -1.95, 0.9, 0xf2c14e, 0xd94b3f],
    [-6.2, -2.2, 1.3, 0xb8a1e3, 0xf2c14e], [3.6, -2.1, 1.2, 0xe76f51, 0x3d7ea6], [6.4, -2.3, 1.6, 0xf3ead8, 0xf2c14e],
    [8.1, -2.0, 1.0, 0xf4a6c0, 0xd94b3f], [-10.3, 2.2, 0.7, 0xf2c14e, 0xe07a5f], [-5.4, 2.4, 0.8, 0xe76f51, 0xf3ead8],
    [3.4, 2.3, 0.6, 0xb8a1e3, 0xf2c14e], [12.6, 2.2, 0.9, 0xf4a6c0, 0xf3ead8], [13.6, -2.1, 1.4, 0xe76f51, 0xf2c14e],
  ];
  for (const f of fl) flower(...f);

  // ---------- spools ----------
  const woodLight = pbr("plywood", { repeat: [0.6, 0.6], color: 0xe8cfa6, roughness: 0.8 });
  const spool = (r: number, h: number, col: number) => {
    const g = new THREE.Group();
    const fl = new THREE.CylinderGeometry(r, r, h * 0.1, 40);
    for (const y of [h * 0.05, h * 0.95]) {
      const f = new THREE.Mesh(fl, woodLight);
      f.position.y = y;
      g.add(f);
    }
    const bump = stripes(90, 0.6);
    bump.repeat.set(1, 1);
    const tm = yarn(col);
    tm.bumpMap = bump;
    tm.bumpScale = 1.5;
    const th = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r * 0.82, h * 0.8, 48, 1), tm);
    th.position.y = h / 2;
    g.add(th);
    return sh(g);
  };

  // ---------- cardboard boxes (platforms) ----------
  const boxMats = (w: number, h: number, d: number) => {
    const face = (a: number, b: number) => pbr("cardboard003", { repeat: [a / 3, b / 3], color: 0xe8dccf });
    const side = (a: number, b: number) => pbr("cardboard003", { repeat: [a / 3, b / 3], color: 0xe8dccf, rotation: Math.PI / 2 });
    return [side(d, h), side(d, h), face(w, d), face(w, d), face(w, h), face(w, h)];
  };
  const cardBox = (x: number, y0: number, z: number, w: number, h: number, d: number) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, 1, 1, 1), boxMats(w, h, d));
    g.add(m);
    // packing tape across the top and down the front
    const tape = new THREE.MeshPhysicalMaterial({ color: 0xc9a46a, roughness: 0.25, transmission: 0, clearcoat: 1, clearcoatRoughness: 0.15, transparent: true, opacity: 0.7 });
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.006, d + 0.004), tape);
    t1.position.set(w * 0.1, h / 2 + 0.003, 0);
    g.add(t1);
    const t2 = new THREE.Mesh(new THREE.BoxGeometry(0.42, h * 0.45, 0.006), tape);
    t2.position.set(w * 0.1, h / 2 - h * 0.225, d / 2 + 0.003);
    g.add(t2);
    // flap seam
    const seam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.004, 0.012, 0.012), new THREE.MeshStandardMaterial({ color: 0x5a4027, roughness: 1 }));
    seam.position.set(0, h / 2 - 0.004, 0);
    g.add(seam);
    g.position.set(x, y0 + h / 2, z);
    scene.add(sh(g));
    fixed(x, y0 + h / 2, z, w / 2, h / 2, d / 2);
  };
  cardBox(0.7, 0, 0, 3.4, 1.5, 4.2);
  cardBox(-11.4, 0.06, -1.1, 1.4, 2.4, 2.0); // left edge tower (back+mid)

  // ---------- grabbable crate ----------
  const crateG = new THREE.Group();
  crateG.add(new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.78, 0.78), (() => {
    const c = pbr("cardboard001", { repeat: [0.45, 0.45], color: 0xf3d9ae });
    return c;
  })()));
  const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.18, 4, 10), new THREE.MeshStandardMaterial({ color: 0x2a1d12, roughness: 1 }));
  handle.rotation.z = Math.PI / 2;
  handle.position.set(0, 0.2, 0.392);
  handle.scale.z = 0.3;
  crateG.add(handle);
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.2), felt(0xd94b3f));
  label.position.set(0, -0.08, 0.392);
  crateG.add(label);
  scene.add(sh(crateG));
  const crateBody = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(-3.2, 0.5, LZ[1]).setLinearDamping(0.3));
  crateBody.setEnabledTranslations(true, true, false, true);
  crateBody.setEnabledRotations(false, false, true, true);
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.39, 0.39, 0.39).setDensity(0.6).setFriction(0.7), crateBody);

  // ---------- seesaw: wooden ruler on a spool ----------
  const pivotSpool = spool(0.34, 0.5, 0xd94b3f);
  pivotSpool.rotation.x = Math.PI / 2;
  pivotSpool.position.set(5.4, 0.3, LZ[1] + 0.25);
  scene.add(pivotSpool);
  const rulerMat = pbr("plywood", { repeat: [3, 0.3], color: 0xf2d9a8, roughness: 0.7 });
  const plankG = new THREE.Group();
  plankG.add(new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.09, 0.7), rulerMat));
  const tick = new THREE.MeshStandardMaterial({ color: 0x2b2117, roughness: 0.8 });
  for (let i = 0; i <= 40; i++) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.0025, i % 10 === 0 ? 0.2 : i % 5 === 0 ? 0.14 : 0.08), tick);
    t.position.set(-2.1 + i * 0.105, 0.046, 0.35 - (i % 10 === 0 ? 0.1 : i % 5 === 0 ? 0.07 : 0.04));
    plankG.add(t);
  }
  scene.add(sh(plankG));
  const pivot = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(5.4, 0.64, LZ[1]));
  const plankBody = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(5.4, 0.64, LZ[1]).setAngularDamping(0.6));
  world.createCollider(RAPIER.ColliderDesc.cuboid(2.2, 0.045, 0.35).setDensity(0.5).setFriction(0.9), plankBody);
  world.createImpulseJoint(RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), pivot, plankBody, true);
  plankBody.setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.14), true);

  // ---------- button stairs to the prize (back plane) + tall spool ----------
  const stairs: [number, number, number][] = [[8.9, 0.55, 0], [9.9, 1.1, 1], [10.9, 1.65, 2]];
  for (const [x, top, i] of stairs) {
    // stack of buttons as a step
    const n = Math.round(top / 0.18);
    for (let k = 0; k < n; k++) {
      const b = button(0.46 - (k % 2) * 0.03, btnCols[(i * 2 + k) % btnCols.length]);
      b.position.set(x + Math.sin(k * 3.1) * 0.03, 0.065 + k * 0.183 * (top / (n * 0.183)), LZ[2]);
      b.rotation.y = k * 0.7;
      scene.add(b);
    }
    world.createCollider(RAPIER.ColliderDesc.cylinder(top / 2, 0.46).setTranslation(x, top / 2, LZ[2]).setFriction(0.8));
  }
  const tall = spool(0.55, 2.2, 0x3d7ea6);
  tall.position.set(12.2, 0, LZ[2]);
  scene.add(tall);
  world.createCollider(RAPIER.ColliderDesc.cylinder(1.1, 0.55).setTranslation(12.2, 1.1, LZ[2]).setFriction(0.8));

  // ---------- foreground props (out of focus, no collision) ----------
  const fgSpool = spool(0.6, 1.4, 0xc8743f);
  fgSpool.position.set(-5.2, 0, 3.6);
  scene.add(fgSpool);
  const tapeRoll = new THREE.Group();
  const tapeOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.5, 48, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xd8c08a, roughness: 0.2, clearcoat: 1, side: THREE.DoubleSide }));
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 40, 1, true), pbr("cardboard003", { repeat: [1, 0.3] }));
  (core.material as THREE.Material).side = THREE.DoubleSide;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.62, 48), new THREE.MeshPhysicalMaterial({ color: 0xc8a868, roughness: 0.35, bumpMap: (() => { const s = stripes(30); s.rotation = Math.PI / 2; return s; })(), side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.25;
  tapeRoll.add(tapeOuter, core, ring);
  tapeRoll.position.set(3.8, 0.25, 3.3);
  scene.add(sh(tapeRoll));
  const scattered: [number, number, number, number][] = [[-2.4, 3.0, 0.16, 0], [-1.7, 3.5, 0.11, 2], [8.2, 3.2, 0.18, 4], [9.0, 2.8, 0.1, 1], [-9.4, 3.1, 0.14, 5], [1.6, 3.6, 0.13, 3]];
  for (const [x, z, r, c] of scattered) {
    const b = button(r, btnCols[c]);
    b.position.set(x, r * 0.14, z);
    b.rotation.y = x;
    scene.add(b);
  }
  // pin cushion-ish felt mushroom in the foreground right
  const cushion = new THREE.Mesh(new THREE.SphereGeometry(0.7, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2), felt(0xd94b3f, [1, 1]));
  cushion.position.set(11.8, 0, 3.4);
  scene.add(sh(cushion));
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    const pin = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 6), new THREE.MeshStandardMaterial({ color: 0xcfd3d6, metalness: 1, roughness: 0.25 }));
    shaft.position.y = 0.25;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), plastic(btnCols[i % btnCols.length], 0.2));
    ball.position.y = 0.5;
    pin.add(shaft, ball);
    pin.position.set(11.8 + Math.cos(a) * 0.3, 0.45, 3.4 + Math.sin(a) * 0.3);
    pin.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
    scene.add(sh(pin));
  }

  // yarn ball with a knitting needle, extra foreground flowers (these blur when the doll is deeper in)
  const yb = new THREE.Group();
  const ybm = yarn(0x8e5bb5);
  const ybBump = stripes(70, 0.5);
  ybBump.rotation = 0.5;
  ybm.bumpMap = ybBump;
  ybm.bumpScale = 2;
  yb.add(new THREE.Mesh(new THREE.SphereGeometry(0.55, 48, 32), ybm));
  for (let i = 0; i < 5; i++) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.555, 0.018, 8, 64), ybm);
    band.rotation.set(i * 0.7, i * 1.3, i * 0.4);
    yb.add(band);
  }
  const loose = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.3, -0.45, 0.2), new THREE.Vector3(0.9, -0.53, 0.3), new THREE.Vector3(1.6, -0.54, -0.1), new THREE.Vector3(2.4, -0.54, 0.4),
  ]), 40, 0.02, 6), ybm);
  yb.add(loose);
  const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 10), new THREE.MeshStandardMaterial({ color: 0xbfc4c8, metalness: 1, roughness: 0.3 }));
  needle.rotation.set(0.3, 0, 1.0);
  needle.position.set(-0.1, 0.25, 0.1);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), plastic(0xd94b3f));
  cap.position.set(-1.0, 0.85, 0.42);
  yb.add(needle, cap);
  yb.position.set(-8.4, 0.55, 3.2);
  scene.add(sh(yb));
  for (const [x, z, h, c] of [[8.3, 2.6, 1.3, 0xf2c14e], [10.7, 2.75, 1.0, 0xe76f51], [-1.2, 2.7, 1.1, 0xf4a6c0], [6.0, 2.8, 0.9, 0xb8a1e3]] as const) flower(x, z, h, c, 0xf3ead8);

  // ---------- bubbles ----------
  const bubbleMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.04, metalness: 0, transmission: 1, thickness: 0.05, ior: 1.15,
    iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessRange: [180, 520], clearcoat: 1, transparent: true, envMapIntensity: 1.6,
  });
  const bubbles: Bubble[] = [];
  const addBubble = (x: number, y: number, z: number, prize: boolean) => {
    const g = new THREE.Group();
    const r = prize ? 0.48 : 0.27;
    const s = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 28), bubbleMat);
    s.renderOrder = 2;
    g.add(s);
    if (prize) {
      const star = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
        const rr = i % 2 ? 0.13 : 0.3;
        if (i === 0) star.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else star.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      const sg = new THREE.ExtrudeGeometry(star, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 3 });
      sg.center();
      const st = new THREE.Mesh(sg, felt(0xf2c14e, [2, 2]));
      st.castShadow = true;
      st.name = "inner";
      g.add(st);
    } else {
      const b = button(0.12, btnCols[bubbles.length % btnCols.length]);
      b.rotation.x = Math.PI / 2;
      b.name = "inner";
      g.add(b);
    }
    g.position.set(x, y, z);
    scene.add(g);
    bubbles.push({ mesh: g, prize, taken: false, t: 0, base: g.position.clone() });
  };
  addBubble(-6.6, 0.95, LZ[1], false);
  addBubble(-0.2, 2.2, LZ[1], false);
  addBubble(1.6, 2.2, LZ[0], false);
  addBubble(7.2, 2.5, LZ[1], false);
  addBubble(12.2, 2.95, LZ[2], true);

  const dyn: Dyn[] = [{ body: crateBody, mesh: crateG }, { body: plankBody, mesh: plankG }];
  return {
    crate: dyn[0],
    plank: dyn[1],
    bubbles,
    dyn,
    tick(t) {
      for (const b of bubbles) {
        if (b.taken) continue;
        b.mesh.position.y = b.base.y + Math.sin(t * 1.6 + b.base.x) * 0.06;
        const inner = b.mesh.getObjectByName("inner")!;
        inner.rotation.y = t * (b.prize ? 0.9 : 1.4);
      }
    },
  };
}
