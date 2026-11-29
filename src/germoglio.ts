import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { felt, knit, plastic, yarn, pbr, fibres } from "./materials";
import { PALETTES, type Outfit } from "./costumes";

// Germoglio: an original chibi knitted forest spirit. Big round knitted head with a cream face panel, a tiny striped
// body, stubby soft limbs that bend (deformed tubes, not rigid capsules), a knitted sprout with two felt leaves on top
// that lags and springs behind the head. ~0.95 units tall, origin at the feet, facing +z.

export interface DollState {
  vx: number;
  vy: number;
  grounded: boolean;
  grab: number; // -1/1 direction of a held prop, 0 none
  hang: boolean; // hanging from sponge or rope
  climb: number; // rope climb input
  landed: number;
  pushing: boolean;
}
export interface Doll {
  root: THREE.Group;
  update(dt: number, s: DollState): void;
  wave(): void;
  dispose(): void;
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** A soft limb: a tapered tube along a quadratic bezier with a rounded tip, rebuilt every frame. */
class SoftLimb {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.BufferGeometry();
  private S = 8; // body rings
  private K = 4; // cap rings
  private R = 10; // radial
  private p = V();
  private t = V();
  private n = V();
  private b = V();
  constructor(
    mat: THREE.Material,
    private r0: number,
    private r1: number,
  ) {
    const rings = this.S + 1 + this.K;
    const R = this.R;
    const pos = new Float32Array(rings * (R + 1) * 3);
    const uv = new Float32Array(rings * (R + 1) * 2);
    const idx: number[] = [];
    for (let i = 0; i < rings; i++)
      for (let j = 0; j <= R; j++) {
        uv[(i * (R + 1) + j) * 2] = j / R;
        uv[(i * (R + 1) + j) * 2 + 1] = i / (rings - 1);
        if (i < rings - 1 && j < R) {
          const a = i * (R + 1) + j,
            b = a + R + 1;
          idx.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    this.geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
  }
  set(p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3) {
    const pos = this.geo.attributes.position.array as Float32Array;
    const { S, K, R } = this;
    const ref = V(0, 0, 1);
    let k = 0;
    const ring = (c: THREE.Vector3, T: THREE.Vector3, r: number) => {
      this.n.crossVectors(T, ref);
      if (this.n.lengthSq() < 1e-5) this.n.crossVectors(T, V(1, 0, 0));
      this.n.normalize();
      this.b.crossVectors(T, this.n).normalize();
      for (let j = 0; j <= R; j++) {
        const a = (j / R) * Math.PI * 2;
        pos[k++] = c.x + (this.n.x * Math.cos(a) + this.b.x * Math.sin(a)) * r;
        pos[k++] = c.y + (this.n.y * Math.cos(a) + this.b.y * Math.sin(a)) * r;
        pos[k++] = c.z + (this.n.z * Math.cos(a) + this.b.z * Math.sin(a)) * r;
      }
    };
    for (let i = 0; i <= S; i++) {
      const u = i / S,
        iu = 1 - u;
      this.p.set(0, 0, 0).addScaledVector(p0, iu * iu).addScaledVector(p1, 2 * iu * u).addScaledVector(p2, u * u);
      this.t
        .set(0, 0, 0)
        .addScaledVector(p1.clone().sub(p0), 2 * iu)
        .addScaledVector(p2.clone().sub(p1), 2 * u)
        .normalize();
      // slight bulge in the middle: stuffed wool
      ring(this.p, this.t, (this.r0 + (this.r1 - this.r0) * u) * (1 + Math.sin(u * Math.PI) * 0.08));
    }
    const T = this.t.clone();
    for (let i = 1; i <= K; i++) {
      const a = (i / K) * (Math.PI / 2);
      ring(p2.clone().addScaledVector(T, Math.sin(a) * this.r1), T, Math.max(0.0005, Math.cos(a) * this.r1));
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}

/** Merge many small stitch meshes into one draw call per material. */
class Stitches {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(geo: THREE.BufferGeometry, mat: THREE.Material, m: THREE.Matrix4) {
    const g = geo.clone().applyMatrix4(m);
    g.deleteAttribute("uv");
    const list = this.parts.get(mat) ?? [];
    list.push(g);
    this.parts.set(mat, list);
  }
  stitch(mat: THREE.Material, pos: THREE.Vector3, rot: THREE.Euler, len = 0.024, r = 0.0065) {
    const m = new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromEuler(rot), V(1, 1, 1));
    this.add(new THREE.CapsuleGeometry(r, len, 2, 5), mat, m);
  }
  build(parent: THREE.Object3D) {
    for (const [mat, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), mat);
      mesh.castShadow = true;
      parent.add(mesh);
    }
  }
}

function leafShape(len: number, wid: number) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(-wid, len * 0.45, 0, len);
  s.quadraticCurveTo(wid, len * 0.45, 0, 0);
  return s;
}
function leafGeo(len: number, wid: number) {
  const g = new THREE.ExtrudeGeometry(leafShape(len, wid), { depth: 0.008, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 8 });
  g.translate(0, 0, -0.004);
  return g;
}

/** Fuzz shells: alpha-tested fibre layers just outside the wool so the silhouette reads soft, not CG-smooth. */
function shells(geo: THREE.BufferGeometry, color: number, parent: THREE.Object3D, scale: THREE.Vector3, rep: [number, number]) {
  for (const [k, cut] of [
    [1.025, 0.5],
    [1.05, 0.68],
  ] as const) {
    const a = fibres().clone();
    a.repeat.set(rep[0], rep[1]);
    a.needsUpdate = true;
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.12), roughness: 1, alphaMap: a, alphaTest: cut, side: THREE.FrontSide });
    const s = new THREE.Mesh(geo, m);
    s.userData.shell = true;
    s.scale.copy(scale).multiplyScalar(k);
    parent.add(s);
  }
}

export function makeGermoglio(outfit: Outfit, hq = true): Doll {
  const pal = PALETTES[outfit.color.replace("color-", "")] ?? PALETTES.salvia;
  const root = new THREE.Group();
  const turn = new THREE.Group();
  const pose = new THREE.Group();
  root.add(turn);
  turn.add(pose);

  const headWool = knit(pal.head, [6, 3]);
  const faceWool = knit(pal.cream, [4, 2]);
  const bodyWool = knit(pal.body, [5, 2]);
  const limbWool = knit(pal.head, [2, 1.2]);
  const creamYarn = yarn(pal.cream);
  const darkYarn = yarn(0x3a2a1c);
  const stitches = new Stitches();

  // ---------- body: tiny, with knitted stripes ----------
  const bodyG = new THREE.Group();
  bodyG.position.y = 0.27;
  pose.add(bodyG);
  const bodyGeo = new THREE.SphereGeometry(0.18, 36, 24);
  const bodyScale = V(1, 1.08, 0.92);
  const body = new THREE.Mesh(bodyGeo, bodyWool);
  body.scale.copy(bodyScale);
  bodyG.add(body);
  for (const y of [-0.03, 0.05]) {
    const r = Math.sqrt(Math.max(0, 0.18 * 0.18 - (y / 1.08) * (y / 1.08)));
    const band = new THREE.Mesh(new THREE.TorusGeometry(r * 1.0, 0.018, 8, 40), knit(pal.stripe, [16, 0.5]));
    band.rotation.x = Math.PI / 2;
    band.scale.set(1, 0.92, 1);
    band.position.y = y;
    bodyG.add(band);
  }
  // felt belly heart with running stitch
  const belly = new THREE.Mesh(new THREE.CircleGeometry(0.05, 24), felt(0xe9c46a));
  belly.position.set(0.0, -0.01, 0.167);
  bodyG.add(belly);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    stitches.stitch(darkYarn, V(Math.cos(a) * 0.042, 0.26 + Math.sin(a) * 0.042, 0.171), new THREE.Euler(0, 0, a + Math.PI / 2), 0.014, 0.004);
  }
  if (hq) shells(bodyGeo, pal.body, bodyG, bodyScale, [5, 3]);

  // ---------- head: big, round, cream face panel ----------
  const headG = new THREE.Group();
  headG.position.y = 0.655;
  pose.add(headG);
  const headGeo = new THREE.SphereGeometry(0.3, 48, 32);
  const headScale = V(1.06, 0.95, 0.97);
  const head = new THREE.Mesh(headGeo, headWool);
  head.scale.copy(headScale);
  headG.add(head);
  if (hq) shells(headGeo, pal.head, headG, headScale, [7, 4]);
  // cream face: an ellipsoid pushed through the front of the head, so the patch is a soft oval
  const FC = V(0, -0.035, 0.1),
    FR = V(0.235, 0.175, 0.205);
  const facePanel = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), faceWool);
  facePanel.scale.copy(FR);
  facePanel.position.copy(FC);
  headG.add(facePanel);
  // blanket stitch where the face meets the head (found numerically along each direction)
  const headZ = (x: number, y: number) => Math.sqrt(Math.max(0, 0.3 * 0.3 - (x / 1.06) ** 2 - (y / 0.95) ** 2)) * 0.97;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    let sBest = 1;
    for (let s2 = 0.5; s2 <= 1; s2 += 0.01) {
      const x = Math.cos(a) * FR.x * s2,
        y = FC.y + Math.sin(a) * FR.y * s2;
      const zf = FC.z + FR.z * Math.sqrt(Math.max(0, 1 - s2 * s2));
      if (zf < headZ(x, y)) {
        sBest = s2;
        break;
      }
    }
    const ex = Math.cos(a) * FR.x * sBest,
      ey = FC.y + Math.sin(a) * FR.y * sBest;
    const ez = headZ(ex, ey) + 0.006;
    stitches.stitch(creamYarn, V(ex, 0.655 + ey, ez), new THREE.Euler(0, Math.atan2(ex, ez) * 0.9, a + Math.PI / 2), 0.018, 0.0055);
  }

  // eyes
  const eyes: THREE.Group[] = [];
  const eyeType = outfit.eyes;
  for (const sx of [-1, 1]) {
    const eye = new THREE.Group();
    if (eyeType === "eyes-assonnati") {
      for (let i = 0; i < 4; i++) {
        const t = -0.9 + (i / 3) * 1.8;
        const st = new THREE.Mesh(new THREE.CapsuleGeometry(0.0075, 0.016, 2, 6), darkYarn);
        st.position.set(Math.sin(t) * 0.034, -Math.cos(t) * 0.016 + 0.01, 0);
        st.rotation.z = Math.PI / 2 + t;
        eye.add(st);
      }
    } else if (eyeType === "eyes-ricamati") {
      const o = new THREE.Mesh(new THREE.SphereGeometry(0.042, 20, 14), new THREE.MeshPhysicalMaterial({ color: 0x241810, roughness: 0.7, sheen: 1, sheenColor: new THREE.Color(0x5a4636) }));
      o.scale.set(0.85, 1.15, 0.35);
      eye.add(o);
      const hi = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), creamYarn);
      hi.position.set(0.012, 0.018, 0.012);
      eye.add(hi);
    } else {
      const star = eyeType === "eyes-stelline";
      const mat = star ? plastic(0xe0a92e, 0.25) : plastic(0x2a1a12, 0.22);
      if (star) {
        const s = new THREE.Shape();
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + Math.PI / 2,
            r = i % 2 ? 0.026 : 0.058;
          if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 });
        eye.add(new THREE.Mesh(g, mat));
      } else {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.055, 0.022, 28), mat);
        b.rotation.x = Math.PI / 2;
        eye.add(b);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.008, 8, 28), mat);
        rim.position.z = 0.011;
        eye.add(rim);
        const hole = new THREE.MeshStandardMaterial({ color: 0x050403, roughness: 1 });
        for (const hx of [-0.014, 0.014]) {
          const h = new THREE.Mesh(new THREE.CircleGeometry(0.009, 10), hole);
          h.position.set(hx, 0.003, 0.0118);
          eye.add(h);
        }
      }
      const thread = new THREE.Mesh(new THREE.CapsuleGeometry(0.004, 0.026, 2, 5), creamYarn);
      thread.rotation.z = Math.PI / 2 + sx * 0.2;
      thread.position.set(0, 0.003, star ? 0.02 : 0.014);
      eye.add(thread);
    }
    eye.position.set(sx * 0.095, 0.0, 0.287);
    eye.rotation.set(-0.06, sx * 0.33, 0);
    headG.add(eye);
    eyes.push(eye);
  }
  // little stitched smile
  for (let i = 0; i < 4; i++) {
    const t = -0.6 + (i / 3) * 1.2;
    stitches.stitch(darkYarn, V(Math.sin(t) * 0.04, 0.655 - 0.085 + (1 - Math.cos(t)) * 0.02, 0.301 - Math.abs(t) * 0.014), new THREE.Euler(0, t * 0.4, Math.PI / 2 + t * 0.9), 0.014, 0.0055);
  }
  // felt blush with running stitch
  for (const sx of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.CircleGeometry(0.034, 20), felt(0xe58a80));
    c.scale.set(1.25, 0.8, 1);
    c.position.set(sx * 0.165, -0.06, 0.247);
    c.rotation.y = sx * 0.6;
    headG.add(c);
  }

  // ---------- sprout: knitted stem + two felt leaves on a spring ----------
  const sproutBase = new THREE.Group();
  const hatTop: Record<string, number> = { "hat-none": 0.27, "hat-ghianda": 0.36, "hat-fungo": 0.37, "hat-berretto": 0.38, "hat-corona": 0.28 };
  sproutBase.position.y = hatTop[outfit.hat] ?? 0.27;
  headG.add(sproutBase);
  const sprout = new THREE.Group();
  sproutBase.add(sprout);
  const stemMat = yarn(0x6d8f45);
  const stemCurve = new THREE.CatmullRomCurve3([V(0, -0.03, 0), V(0.006, 0.06, 0), V(-0.012, 0.13, 0), V(0.0, 0.17, 0)]);
  const stem = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 12, 0.017, 8), stemMat);
  stem.castShadow = true;
  sprout.add(stem);
  const leafMat = felt(pal.leaf);
  const leaves: THREE.Group[] = [];
  for (const sx of [-1, 1]) {
    const lg = new THREE.Group();
    const l = new THREE.Mesh(leafGeo(0.15, 0.075), leafMat);
    l.castShadow = true;
    lg.add(l);
    // centre vein stitch
    const vein = new THREE.Mesh(new THREE.CapsuleGeometry(0.0035, 0.09, 2, 4), yarn(0x4c6b2c));
    vein.position.set(0, 0.07, 0.009);
    lg.add(vein);
    lg.position.set(0, 0.165, 0);
    lg.rotation.set(0.15, sx * 0.25, -sx * 1.05);
    sprout.add(lg);
    leaves.push(lg);
  }

  // ---------- hats ----------
  if (outfit.hat === "hat-ghianda") {
    const capMat = knit(0x8a5a32, [14, 3]);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.3, 40, 16, 0, Math.PI * 2, 0, Math.PI * 0.36), capMat);
    cap.scale.set(1.12, 0.95, 1.08);
    cap.position.y = 0.04;
    headG.add(cap);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.032, 10, 44), knit(0x6e4426, [20, 1]));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.155;
    headG.add(rim);
  } else if (outfit.hat === "hat-fungo") {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.36, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), felt(0xc8443a));
    cap.scale.set(1.1, 0.55, 1.05);
    cap.position.y = 0.17;
    headG.add(cap);
    const under = new THREE.Mesh(new THREE.CircleGeometry(0.36, 40), felt(0xf1e6d0));
    under.rotation.x = Math.PI / 2;
    under.scale.set(1.1, 1.05, 1);
    under.position.y = 0.169;
    headG.add(under);
    const dot = felt(0xf8f1e4);
    for (const [a, e, r] of [
      [0.3, 0.5, 0.05],
      [2.0, 0.7, 0.04],
      [3.6, 0.45, 0.055],
      [5.0, 0.8, 0.035],
      [1.2, 1.1, 0.03],
      [4.3, 1.15, 0.03],
    ]) {
      const d = new THREE.Mesh(new THREE.CircleGeometry(r, 16), dot);
      const p = V(Math.sin(e) * Math.cos(a) * 0.36 * 1.1 * 1.025, Math.cos(e) * 0.36 * 0.55 * 1.04 + 0.172, Math.sin(e) * Math.sin(a) * 0.36 * 1.05 * 1.025);
      d.position.copy(p);
      d.lookAt(p.clone().multiply(V(1, 3, 1)).add(V(0, 0.3, 0)).add(headG.position.clone().multiplyScalar(0)));
      d.lookAt(V(p.x * 2, p.y * 2 + 0.5, p.z * 2));
      headG.add(d);
    }
  } else if (outfit.hat === "hat-berretto") {
    const w = knit(0xd9a23a, [10, 3]);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.312, 40, 18, 0, Math.PI * 2, 0, Math.PI * 0.42), w);
    dome.scale.set(1.05, 1.0, 1.0);
    dome.position.y = 0.025;
    headG.add(dome);
    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.288, 0.045, 12, 48), knit(0xc58e2c, [18, 1]));
    brim.rotation.x = Math.PI / 2;
    brim.position.y = 0.1;
    headG.add(brim);
    const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.075, 4), pbr("wool_boucle", { color: 0xf3ead8, repeat: [1.5, 1.5], sheen: 1, normal: 2 }));
    pom.position.set(-0.12, 0.3, -0.1);
    headG.add(pom);
  } else if (outfit.hat === "hat-corona") {
    const cols = [0xf4a6c0, 0xf2c14e, 0xf3ead8, 0xb8a1e3, 0xe76f51, 0xf4a6c0];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const fl = new THREE.Group();
      const pm = felt(cols[i]);
      for (let k = 0; k < 5; k++) {
        const pa = (k / 5) * Math.PI * 2;
        const p = new THREE.Mesh(new THREE.CircleGeometry(0.032, 12), pm);
        p.scale.x = 1.4;
        p.rotation.z = pa;
        p.position.set(Math.cos(pa) * 0.03, Math.sin(pa) * 0.03, 0);
        fl.add(p);
      }
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), plastic(0xf2c14e));
      fl.add(c);
      fl.position.set(Math.sin(a) * 0.25, 0.19, Math.cos(a) * 0.24);
      fl.lookAt(Math.sin(a) * 1, 0.6, Math.cos(a) * 1);
      headG.add(fl);
    }
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.012, 6, 40), yarn(0x6d8f45));
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.18;
    headG.add(band);
  }

  // ---------- scarves ----------
  const tails: THREE.Object3D[] = [];
  const neckY = 0.43;
  if (outfit.scarf === "scarf-foglie") {
    const cord = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.014, 8, 40), creamYarn);
    cord.rotation.x = Math.PI / 2;
    cord.position.y = neckY;
    pose.add(cord);
    const g1 = felt(0x6f9a45),
      g2 = felt(0x8db35c);
    const lg = leafGeo(0.13, 0.06);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const l = new THREE.Mesh(lg, i % 2 ? g1 : g2);
      const holder = new THREE.Group();
      holder.position.set(Math.sin(a) * 0.17, neckY + 0.01, Math.cos(a) * 0.16);
      holder.rotation.y = a;
      l.rotation.set(-0.35, 0, Math.PI + (i % 2 ? 0.25 : -0.25));
      holder.add(l);
      l.castShadow = true;
      pose.add(holder);
    }
  } else if (outfit.scarf === "scarf-rossa" || outfit.scarf === "scarf-righe") {
    const striped = outfit.scarf === "scarf-righe";
    const a = knit(striped ? 0x3d7ea6 : 0xc8443a, [14, 1]);
    const b = knit(striped ? 0xefe4c8 : 0xc8443a, [14, 1]);
    const n = striped ? 8 : 1;
    for (let i = 0; i < n; i++) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.045, 10, 12, (Math.PI * 2) / n + 0.02), i % 2 ? b : a);
      t.rotation.set(Math.PI / 2, 0, (i / n) * Math.PI * 2);
      t.position.y = neckY;
      pose.add(t);
    }
    for (const [sx, len] of [
      [0.07, 0.17],
      [-0.03, 0.14],
    ]) {
      const piv = new THREE.Group();
      piv.position.set(sx, neckY - 0.01, 0.17);
      const tail = new THREE.Group();
      const segs = striped ? 3 : 1;
      for (let i = 0; i < segs; i++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.075, len / segs, 0.025), i % 2 ? b : a);
        m.position.y = -(len / segs) * (i + 0.5);
        m.castShadow = true;
        tail.add(m);
      }
      piv.add(tail);
      pose.add(piv);
      tails.push(piv);
    }
  }

  // ---------- limbs ----------
  const legs = [-1, 1].map(() => new SoftLimb(limbWool, 0.07, 0.078));
  const arms = [-1, 1].map(() => new SoftLimb(limbWool, 0.055, 0.058));
  for (const l of [...legs, ...arms]) pose.add(l.mesh);
  // cream mitten tips
  const mitts = [-1, 1].map(() => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), knit(pal.cream, [2, 1]));
    m.castShadow = true;
    pose.add(m);
    return m;
  });

  stitches.build(pose);
  root.traverse((c) => {
    if ((c as THREE.Mesh).isMesh && !c.userData.shell) c.castShadow = true;
  });

  // ---------- animation state ----------
  let phase = 0,
    squash = 0,
    squashV = 0,
    face = 1,
    t = Math.random() * 10,
    blinkT = 2,
    waveT = 0;
  const spr = { a: 0, v: 0, b: 0, w: 0 }; // sprout spring (z roll, x pitch)
  let lastVx = 0,
    lastVy = 0;
  const hipL = V(-0.085, 0.17, 0),
    hipR = V(0.085, 0.17, 0);
  const shL = V(-0.15, 0.36, 0),
    shR = V(0.15, 0.36, 0);

  return {
    root,
    wave() {
      waveT = 1.6;
    },
    dispose() {
      root.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) (c as THREE.Mesh).geometry.dispose();
      });
    },
    update(dt, s) {
      t += dt;
      waveT = Math.max(0, waveT - dt);
      const sp = Math.min(1, Math.abs(s.vx) / 3.4);
      const walking = s.grounded && !s.hang;
      phase += dt * (5 + 9 * sp) * (walking ? sp : 0.15);

      // squash & stretch spring
      if (s.landed > 0) squashV -= Math.min(1.1, s.landed * 0.13);
      const target = s.grounded || s.hang ? 0 : THREE.MathUtils.clamp(-s.vy * 0.03, -0.16, 0.1);
      squashV += (target - squash) * 170 * dt;
      squashV *= Math.exp(-10 * dt);
      squash += squashV * dt;
      const breathe = walking && sp < 0.1 ? Math.sin(t * 2.4) * 0.012 : 0;
      const sy = 1 - squash + breathe;
      const sxz = 1 / Math.sqrt(Math.max(0.5, sy));
      pose.scale.set(sxz, sy, sxz);

      const wob = walking ? sp : 0;
      pose.rotation.z = Math.sin(phase) * 0.11 * wob + (s.hang ? Math.sin(t * 2) * 0.03 : 0);
      pose.position.y = Math.abs(Math.cos(phase)) * 0.04 * wob;
      pose.rotation.x = s.grab ? -0.16 : 0.07 * wob;

      if (Math.abs(s.vx) > 0.25 && !s.grab) face = Math.sign(s.vx);
      const ty = s.hang ? 0 : s.grab !== 0 ? s.grab * 0.8 : walking && sp < 0.05 ? face * 0.3 : face * 0.6;
      turn.rotation.y += (ty - turn.rotation.y) * Math.min(1, dt * 10);

      // head: sway, look around when idle
      const idle = walking && sp < 0.05;
      headG.rotation.z = -pose.rotation.z * 0.6 + Math.sin(t * 1.3) * 0.035;
      headG.rotation.y = idle ? Math.sin(t * 0.5) * 0.18 : 0;
      headG.rotation.x = s.hang ? -0.15 : idle ? Math.sin(t * 0.37) * 0.05 : 0;

      // blink
      blinkT -= dt;
      if (blinkT < -0.13) blinkT = 1.8 + Math.random() * 3.5;
      const lid = blinkT < 0 ? 0.12 : 1;
      for (const e of eyes) e.scale.y += (lid - e.scale.y) * Math.min(1, dt * 40);

      // sprout spring: driven by acceleration of the body
      const ax = (s.vx - lastVx) / Math.max(dt, 1e-3);
      const ay = (s.vy - lastVy) / Math.max(dt, 1e-3);
      lastVx = s.vx;
      lastVy = s.vy;
      spr.v += (-spr.a * 90 - spr.v * 5 + THREE.MathUtils.clamp(ax, -40, 40) * 0.06 + pose.rotation.z * -30) * dt;
      spr.a += spr.v * dt;
      spr.w += (-spr.b * 80 - spr.w * 5 + THREE.MathUtils.clamp(ay, -60, 60) * 0.02) * dt;
      spr.b += spr.w * dt;
      sprout.rotation.z = THREE.MathUtils.clamp(spr.a, -0.7, 0.7) + Math.sin(t * 1.7) * 0.06;
      sprout.rotation.x = THREE.MathUtils.clamp(spr.b, -0.5, 0.5);
      sprout.position.y = Math.abs(Math.sin(phase)) * 0.012 * wob;
      leaves[0].rotation.z = 1.05 + Math.sin(t * 2.3) * 0.08 + spr.b * 0.6;
      leaves[1].rotation.z = -1.05 - Math.sin(t * 2.3 + 0.7) * 0.08 - spr.b * 0.6;
      for (const tl of tails) tl.rotation.x = THREE.MathUtils.clamp(-Math.abs(s.vx) * 0.12 + s.vy * 0.05, -1, 0.4) + Math.sin(t * 3 + tl.position.x * 30) * 0.05;

      // legs: feet on arcs
      const stride = 0.075 * wob;
      for (let i = 0; i < 2; i++) {
        const hip = i ? hipR : hipL;
        const ph = phase + i * Math.PI;
        let fx = hip.x * 1.05,
          fy = 0.065,
          fz = Math.sin(ph) * stride * 1.4;
        fy += Math.max(0, Math.cos(ph)) * 0.05 * wob;
        if (!s.grounded && !s.hang) {
          fy = 0.1 + (i ? 0.02 : 0.05);
          fz = i ? -0.04 : 0.05;
        }
        if (s.hang) {
          fy = 0.03 + Math.sin(t * 2 + i) * 0.015;
          fz = Math.sin(t * 2.2 + i * 2) * 0.03;
        }
        const foot = V(fx, fy, fz);
        const ctrl = hip.clone().lerp(foot, 0.5).add(V(0, 0, 0.03 + Math.abs(fz) * 0.4));
        legs[i].set(hip, ctrl, foot);
      }
      // arms: soft bend toward the hand target
      for (let i = 0; i < 2; i++) {
        const sx = i ? 1 : -1;
        const sh = i ? shR : shL;
        let hand: THREE.Vector3;
        if (s.hang) hand = V(sx * 0.27, 0.74 + Math.sin(t * 3 + i) * 0.01, 0.07);
        else if (s.grab) hand = V(sx * 0.12, 0.34, 0.27);
        else if (!s.grounded) hand = V(sx * 0.3, 0.52 + Math.sin(t * 9 + i) * 0.02, 0.03);
        else if (i === 1 && waveT > 0) hand = V(0.28, 0.62 + Math.sin(waveT * 14) * 0.05, 0.05 + Math.cos(waveT * 14) * 0.05);
        else {
          const swing = Math.sin(phase + (i ? 0 : Math.PI)) * 0.1 * wob;
          hand = V(sx * (0.22 + Math.sin(t * 2.2) * 0.008), 0.2 + Math.sin(t * 2.4 + i) * 0.006, swing + 0.02);
        }
        const ctrl = sh.clone().lerp(hand, 0.5).add(V(sx * 0.05, -0.04, 0.02));
        if (s.hang) ctrl.set(sx * 0.27, 0.5, 0.06);
        arms[i].set(sh, ctrl, hand);
        mitts[i].position.copy(hand);
      }
    },
  };
}
