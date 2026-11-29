import * as THREE from "three";
import { felt, knit, plastic, yarn, pbr } from "./materials";

// Procedural knitted doll: ~1 unit tall, origin at the feet, face toward +z.
export interface Doll {
  root: THREE.Group; // positioned by the game
  pose: THREE.Group; // squash/stretch + wobble
  update(dt: number, s: { speed: number; vy: number; grounded: boolean; facing: number; grabbing: boolean; landed: number }): void;
}

const shadowy = (o: THREE.Object3D) => o.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } });

export function makeDoll(): Doll {
  const root = new THREE.Group();
  const turn = new THREE.Group();
  const pose = new THREE.Group();
  root.add(turn);
  turn.add(pose);

  const wool = knit(0xd9773a, [5, 3]); // rust orange
  const woolLimb = knit(0xd9773a, [2, 1]);
  const wool2 = knit(0x3d8a8f, [6, 2]); // teal hat
  const cream = yarn(0xf1e3c4);
  const darkYarn = yarn(0x3a2418);

  // body
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.25, 40, 28), wool);
  body.scale.set(1, 1.12, 0.9);
  body.position.y = 0.42;
  pose.add(body);

  // felt belly patch with running stitches
  const patch = new THREE.Mesh(new THREE.CircleGeometry(0.085, 28), felt(0xe9c46a));
  patch.position.set(0.04, 0.4, 0.222);
  patch.rotation.set(-0.05, 0.12, 0);
  pose.add(patch);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const st = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.022, 3, 6), darkYarn);
    st.position.set(0.04 + Math.cos(a) * 0.072, 0.4 + Math.sin(a) * 0.072, 0.226);
    st.rotation.set(-0.05, 0.12, a + Math.PI / 2);
    pose.add(st);
  }

  // head
  const headG = new THREE.Group();
  headG.position.y = 0.83;
  pose.add(headG);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.255, 44, 32), wool);
  head.scale.set(1.06, 0.96, 0.98);
  headG.add(head);

  // cross-stitch seam around the neck
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    for (const tilt of [0.6, -0.6]) {
      const st = new THREE.Mesh(new THREE.CapsuleGeometry(0.007, 0.03, 3, 6), cream);
      st.position.set(Math.sin(a) * 0.205, 0.625, Math.cos(a) * 0.185);
      st.rotation.set(0, a, tilt);
      pose.add(st);
    }
  }
  // vertical seam on the side of the head
  for (let i = 0; i < 9; i++) {
    const t = -0.9 + (i / 8) * 1.6;
    const st = new THREE.Mesh(new THREE.CapsuleGeometry(0.007, 0.028, 3, 6), cream);
    st.position.set(Math.cos(t) * 0.272, Math.sin(t) * 0.25, -0.04);
    st.rotation.z = t;
    st.rotation.y = 0.2;
    headG.add(st);
  }

  // button eyes (two holes + thread)
  const btnMat = plastic(0x1d1612, 0.25);
  const holeMat = new THREE.MeshStandardMaterial({ color: 0x050403, roughness: 1 });
  for (const sx of [-1, 1]) {
    const eye = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.07, 0.028, 28), btnMat);
    b.rotation.x = Math.PI / 2;
    eye.add(b);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.01, 8, 28), btnMat);
    rim.position.z = 0.013;
    eye.add(rim);
    for (const hx of [-0.017, 0.017]) {
      const h = new THREE.Mesh(new THREE.CircleGeometry(0.011, 12), holeMat);
      h.position.set(hx * 1.2, 0.004, 0.0145);
      eye.add(h);
    }
    const thread = new THREE.Mesh(new THREE.CapsuleGeometry(0.0045, 0.032, 3, 6), cream);
    thread.rotation.z = Math.PI / 2 + sx * 0.15;
    thread.position.set(0, 0.004, 0.016);
    eye.add(thread);
    eye.position.set(sx * 0.1, 0.005, 0.236);
    eye.rotation.set(-0.12, sx * 0.38, 0);
    headG.add(eye);
  }
  // stitched smile
  for (let i = 0; i < 5; i++) {
    const t = -0.55 + (i / 4) * 1.1;
    const st = new THREE.Mesh(new THREE.CapsuleGeometry(0.0065, 0.022, 3, 6), darkYarn);
    st.position.set(Math.sin(t) * 0.075, -0.075 - Math.cos(t) * 0.025 + 0.025, 0.238 - Math.abs(t) * 0.03);
    st.rotation.z = Math.PI / 2 + t * 0.9;
    st.rotation.y = t * 0.5;
    headG.add(st);
  }
  // felt cheeks
  for (const sx of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.CircleGeometry(0.03, 20), felt(0xd9665b));
    c.position.set(sx * 0.15, -0.045, 0.2);
    c.rotation.y = sx * 0.6;
    headG.add(c);
  }

  // knit beanie: dome + ribbed brim + bouclé pompom
  const hat = new THREE.Mesh(new THREE.SphereGeometry(0.268, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2.1), wool2);
  hat.position.y = 0.075;
  hat.rotation.z = -0.12;
  headG.add(hat);
  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.262, 0.04, 12, 48), knit(0x2f6f73, [14, 1]));
  brim.rotation.x = Math.PI / 2;
  brim.position.set(-0.012, 0.095, 0);
  brim.rotation.y = -0.12;
  headG.add(brim);
  const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.085, 4), pbr("wool_boucle", { color: 0xf3ead8, repeat: [1.5, 1.5], sheen: 1, normal: 2 }));
  pom.position.set(0.05, 0.345, 0);
  headG.add(pom);

  // limbs on pivots
  const limb = (r: number, len: number, mat: THREE.Material) => {
    const pivot = new THREE.Group();
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 16), mat);
    m.position.y = -len / 2 - r * 0.4;
    pivot.add(m);
    return pivot;
  };
  const legs = [-1, 1].map((sx) => {
    const p = limb(0.075, 0.1, woolLimb);
    p.position.set(sx * 0.11, 0.24, 0);
    pose.add(p);
    return p;
  });
  const arms = [-1, 1].map((sx) => {
    const p = limb(0.062, 0.16, woolLimb);
    p.position.set(sx * 0.225, 0.55, 0);
    p.rotation.z = sx * 0.35;
    pose.add(p);
    return p;
  });

  shadowy(root);

  let phase = 0;
  let squash = 0; // >0 squashed, <0 stretched
  let squashV = 0;
  let face = 1;
  let t = 0;

  return {
    root,
    pose,
    update(dt, s) {
      t += dt;
      const sp = Math.min(1, Math.abs(s.speed) / 3.2);
      phase += dt * (6 + 8 * sp) * (s.grounded ? sp : 0.2);

      // squash & stretch spring: landing impulse squashes, rising stretches
      if (s.landed > 0) squashV -= Math.min(0.9, s.landed * 0.11);
      const target = s.grounded ? 0 : THREE.MathUtils.clamp(-s.vy * 0.035, -0.18, 0.12);
      squashV += (target - squash) * 160 * dt;
      squashV *= Math.exp(-11 * dt);
      squash += squashV * dt;
      const sy = 1 - squash;
      const sxz = 1 / Math.sqrt(Math.max(0.5, sy));
      pose.scale.set(sxz, sy, sxz);

      // walk wobble: waddle roll + bob
      const wob = s.grounded ? sp : 0;
      pose.rotation.z = Math.sin(phase) * 0.12 * wob;
      pose.position.y = Math.abs(Math.cos(phase)) * 0.045 * wob;
      pose.rotation.x = s.grabbing ? -0.18 : 0.06 * wob;

      // turn toward travel, stay 3/4 so the face is readable
      if (Math.abs(s.speed) > 0.2) face = Math.sign(s.speed);
      const ty = s.facing !== 0 ? s.facing * 0.75 : face * 0.55;
      turn.rotation.y += (ty - turn.rotation.y) * Math.min(1, dt * 10);

      // limbs
      const swing = Math.sin(phase) * 0.8 * wob;
      legs[0].rotation.x = swing;
      legs[1].rotation.x = -swing;
      if (!s.grounded) { legs[0].rotation.x = 0.5; legs[1].rotation.x = -0.25; }
      const idle = Math.sin(t * 2.2) * 0.06;
      for (let i = 0; i < 2; i++) {
        const sx = i === 0 ? -1 : 1;
        if (s.grabbing) {
          arms[i].rotation.x = -1.35;
          arms[i].rotation.z = sx * 0.12;
        } else if (!s.grounded) {
          arms[i].rotation.x = -0.4;
          arms[i].rotation.z = sx * 2.3;
        } else {
          arms[i].rotation.x = (i === 0 ? -swing : swing) * 0.9;
          arms[i].rotation.z = sx * (0.35 + idle);
        }
      }
      headG.rotation.z = -pose.rotation.z * 0.5 + Math.sin(t * 1.3) * 0.03;
      pom.position.x = 0.05 - pose.rotation.z * 0.2;
    },
  };
}
