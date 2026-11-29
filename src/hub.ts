import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { cardboard, felt, knit, pbr, yarn, matte, soft, cardEdge } from "./materials";
import * as K from "./kit";
import { makeGermoglio, type Doll } from "./germoglio";
import type { Outfit } from "./costumes";
import { stickerMesh } from "./stickers";

// The pod: Germoglio's home inside an open cardboard box on the craft table. Menus sit on top of it.
export class Hub {
  group = new THREE.Group();
  doll: Doll | null = null;
  private dollHolder = new THREE.Group();
  private stickerWall = new THREE.Group();
  view: "menu" | "wardrobe" = "menu";
  private camPos = new THREE.Vector3(1.6, 1.5, 5.2);
  private camLook = new THREE.Vector3(1.2, 0.8, 0);
  private lampGlow: THREE.Sprite;
  private turn = 0;
  dragging = false;
  still = false;

  constructor() {
    const g = this.group;
    const table = K.sh(new THREE.Mesh(new THREE.BoxGeometry(40, 1, 20), pbr("wood_table_worn", { repeat: [4, 2], roughness: 0.9 })), false, true);
    table.position.set(0, -0.5, 2);
    g.add(table);
    // box: floor, back, sides, with corrugated cut top edges
    const kr = cardboard(0xc9b393, 1, 1);
    const kraftBox = (w: number, h: number, d: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), kr);
      return K.sh(m);
    };
    const floor = kraftBox(7, 0.08, 4.2);
    floor.position.set(0, 0.04, -0.6);
    g.add(floor);
    const back = kraftBox(7, 4.2, 0.08);
    back.position.set(0, 2.1, -2.7);
    g.add(back);
    for (const sx of [-1, 1]) {
      const side = kraftBox(0.08, 4.2, 4.2);
      side.position.set(sx * 3.5, 2.1, -0.6);
      g.add(side);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 4.2), [cardEdge(4.2, 0.08), cardEdge(4.2, 0.08), kr, kr, kr, kr]);
      edge.position.set(sx * 3.5, 4.2, -0.6);
      g.add(edge);
      // flap folded outward
      const flap = kraftBox(0.06, 1.6, 4.2);
      flap.position.set(sx * 4.2, 4.6, -0.6);
      flap.rotation.z = sx * -0.95;
      g.add(flap);
    }
    // window cut in the back wall, felt curtains, paper moon
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.2), new THREE.MeshBasicMaterial({ color: 0x2f3c66 }));
    win.position.set(-1.9, 2.7, -2.64);
    g.add(win);
    const moon = stickerMesh("st-luna", 0.5);
    moon.position.set(-1.6, 2.9, -2.62);
    g.add(moon);
    for (const sx of [-1, 1]) {
      const c = K.sh(new THREE.Mesh(new RoundedBoxGeometry(0.5, 1.5, 0.06, 2, 0.03), felt(0xc8443a)));
      c.position.set(-1.9 + sx * 0.82, 2.65, -2.58);
      g.add(c);
    }
    // knitted rug
    const rug = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.05, 48), knit(0xd9a23a, [10, 1]));
    rug.position.set(1.2, 0.1, -0.5);
    rug.receiveShadow = true;
    g.add(rug);
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.45 + i * 0.32, 0.04, 6, 48), knit([0x9cb386, 0xc8443a, 0xefe4c8][i], [20, 1]));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(1.2, 0.13, -0.5);
      g.add(ring);
    }
    // matchbox bed with a felt blanket
    const bed = K.sh(new THREE.Mesh(new RoundedBoxGeometry(1.6, 0.4, 0.9, 2, 0.04), pbr("cardboard003", { color: 0xd94b3f, repeat: [1, 1] })));
    bed.position.set(-2.2, 0.28, -1.6);
    g.add(bed);
    const blanket = K.sh(new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.08, 0.95, 2, 0.04), felt(0x3d7ea6)));
    blanket.position.set(-2.0, 0.5, -1.6);
    g.add(blanket);
    const pillow = K.sh(new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 10), felt(0xf3ead8)));
    pillow.scale.set(1.3, 0.5, 1.6);
    pillow.position.set(-2.7, 0.55, -1.6);
    g.add(pillow);
    // thimble lamp on a spool
    const sp = K.spool(0.3, 0.7, 0x8e5bb5);
    sp.position.set(2.8, 0.08, -1.9);
    g.add(sp);
    const shade = K.sh(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 0.4, 20, 1, true), felt(0xf2c14e)));
    (shade.material as THREE.Material).side = THREE.DoubleSide;
    shade.position.set(2.8, 1.25, -1.9);
    g.add(shade);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6), matte(0x5a4027));
    pole.position.set(2.8, 0.95, -1.9);
    g.add(pole);
    this.lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft(), color: 0xffc46a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.lampGlow.scale.setScalar(1.6);
    this.lampGlow.position.set(2.8, 1.15, -1.85);
    g.add(this.lampGlow);
    const bulb = new THREE.PointLight(0xffb45a, 3, 5, 2);
    bulb.position.set(2.8, 1.1, -1.6);
    g.add(bulb);
    // buttons and a yarn ball around
    const yb = K.yarnBall(0.35, 0x9cb386);
    yb.position.set(-0.6, 0.43, -2.0);
    g.add(yb);
    for (let i = 0; i < 7; i++) {
      const b = K.button(0.08 + (i % 3) * 0.03, K.BTN[i % K.BTN.length]);
      b.position.set(-1.0 + Math.sin(i * 2.3) * 1.6, 0.1, 0.6 + Math.cos(i * 1.7) * 0.4);
      b.rotation.y = i;
      g.add(b);
    }
    // bunting along the back
    g.add(K.bunting([new THREE.Vector3(-3.3, 3.9, -2.55), new THREE.Vector3(0, 3.3, -2.5), new THREE.Vector3(3.3, 3.9, -2.55)], 11));
    // yarn hanging thread from above
    const th = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 3, 4), yarn(0xeee6d6));
    th.position.set(0.3, 4.6, -2.0);
    g.add(th);
    this.stickerWall.position.set(0.6, 2.4, -2.64);
    g.add(this.stickerWall);
    this.dollHolder.position.set(1.2, 0.12, -0.5);
    g.add(this.dollHolder);
  }

  setOutfit(o: Outfit, hq: boolean) {
    if (this.doll) {
      this.dollHolder.remove(this.doll.root);
      this.doll.dispose();
    }
    this.doll = makeGermoglio(o, hq);
    this.dollHolder.add(this.doll.root);
  }

  setStickers(ids: string[]) {
    this.stickerWall.clear();
    ids.slice(0, 12).forEach((id, i) => {
      const m = stickerMesh(id, 0.42, Math.sin(i * 2.7) * 0.25);
      m.position.set((i % 6) * 0.48, -Math.floor(i / 6) * 0.5, 0.005 + i * 0.0005);
      this.stickerWall.add(m);
    });
  }

  spin(dx: number) {
    this.turn += dx;
  }

  update(dt: number, t: number, camera: THREE.PerspectiveCamera, focus: THREE.Vector3) {
    const narrow = innerWidth / innerHeight < 1.3;
    const ward = this.view === "wardrobe";
    const tp = this.still ? new THREE.Vector3(1.2, 1.05, 3.9) : ward ? new THREE.Vector3(narrow ? 1.2 : 2.25, 1.0, 3.2) : new THREE.Vector3(narrow ? 1.2 : -0.1, 1.55, narrow ? 6.4 : 5.4);
    const tl = this.still ? new THREE.Vector3(1.2, 0.72, -0.5) : ward ? new THREE.Vector3(narrow ? 1.2 : 2.0, 0.62, -0.5) : new THREE.Vector3(narrow ? 1.2 : 0.2, 1.05, -0.5);
    const k = Math.min(1, dt * 3);
    this.camPos.lerp(tp, k);
    this.camLook.lerp(tl, k);
    camera.position.copy(this.camPos).add(new THREE.Vector3(Math.sin(t * 0.3) * 0.05, Math.sin(t * 0.41) * 0.03, 0));
    camera.lookAt(this.camLook);
    if (!this.dragging) this.turn *= Math.exp(-dt * 1.5);
    this.dollHolder.rotation.y = this.still ? 0.15 : this.turn + (ward ? Math.sin(t * 0.4) * 0.3 : -0.25);
    this.doll?.update(dt, { vx: 0, vy: 0, grounded: true, grab: 0, hang: false, climb: 0, landed: 0, pushing: false });
    this.lampGlow.material.opacity = 0.5 + Math.sin(t * 3) * 0.03;
    focus.set(1.2, 0.6, -0.5);
  }
}
