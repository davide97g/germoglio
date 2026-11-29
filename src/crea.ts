import * as THREE from "three";
import type { Gfx } from "./gfx";
import type { Input } from "./input";
import { Level, LZ, zMax, type Block, type Ent, type LevelDef, type Mat } from "./level";
import { THEME_DEFS } from "./decor";
import { STICKERS } from "./costumes";
import { stickerUrl } from "./stickers";
import { load, persist, unlocked } from "./save";

// Crea: a light level editor on a 0.5-unit grid, three planes deep. Levels encode to a compact base64url string
// (run-length cells + a short item list) that lives in localStorage and in the share link (#crea=...).

export const CELL = 0.5;
export const GW = 96,
  GH = 16;
const MATS: Mat[] = ["card", "felt", "wood", "sponge"];
type ItemT = "start" | "finish" | "bubble" | "crate" | "spool" | "ball" | "seesaw" | "rope" | "sticker" | "checkpoint" | "fire";
const ITEM_TYPES: ItemT[] = ["start", "finish", "bubble", "crate", "spool", "ball", "seesaw", "rope", "sticker", "checkpoint", "fire"];
export interface Item {
  t: ItemT;
  c: number;
  r: number;
  l: number;
  p: number;
}
export interface CreaData {
  cells: Uint8Array[]; // per layer, GW*GH, 0 empty, 1..4 material
  items: Item[];
}

// ---------- codec ----------
function b64u(bytes: Uint8Array) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64u(s: string) {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
export function encode(d: CreaData): string {
  const out: number[] = [2, GW, GH];
  for (let l = 0; l < 3; l++) {
    const c = d.cells[l];
    let i = 0;
    while (i < c.length) {
      const v = c[i];
      let n = 1;
      while (i + n < c.length && c[i + n] === v && n < 1024) n++;
      if (v === 0 && n >= 32) {
        // long empty stretch: marker 7 counts blocks of 32 cells
        const k = Math.floor(n / 32);
        out.push((7 << 5) | (k - 1));
        i += k * 32;
        continue;
      }
      n = Math.min(n, 32);
      out.push((v << 5) | (n - 1));
      i += n;
    }
  }
  const items = d.items.slice(0, 255);
  out.push(items.length);
  for (const it of items) out.push(ITEM_TYPES.indexOf(it.t), it.c, it.r, (it.l & 3) | (Math.min(63, it.p) << 2));
  return b64u(Uint8Array.from(out));
}
export function decode(code: string): CreaData | null {
  try {
    const b = unb64u(code);
    if (b[0] !== 2) return null;
    const W = b[1],
      H = b[2];
    if (W !== GW || H !== GH) return null;
    let k = 3;
    const cells: Uint8Array[] = [];
    for (let l = 0; l < 3; l++) {
      const c = new Uint8Array(W * H);
      let i = 0;
      while (i < c.length) {
        if (k >= b.length) return null;
        const byte = b[k++];
        let v = byte >> 5,
          n = (byte & 31) + 1;
        if (v === 7) {
          v = 0;
          n *= 32;
        } else if (v > 4) return null;
        c.fill(v, i, Math.min(c.length, i + n));
        i += n;
      }
      cells.push(c);
    }
    const n = b[k++] ?? 0;
    const items: Item[] = [];
    for (let i = 0; i < n; i++) {
      const t = ITEM_TYPES[b[k++]];
      const c = b[k++],
        r = b[k++],
        lp = b[k++];
      if (!t || c === undefined) return null;
      items.push({ t, c, r, l: lp & 3, p: lp >> 2 });
    }
    return { cells, items };
  } catch {
    return null;
  }
}

export function blankData(): CreaData {
  const cells = [0, 1, 2].map(() => new Uint8Array(GW * GH));
  const d: CreaData = { cells, items: [] };
  const set = (l: number, c0: number, r0: number, w: number, h: number, v: number) => {
    for (let r = r0; r < r0 + h; r++) for (let c = c0; c < c0 + w; c++) d.cells[l][r * GW + c] = v;
  };
  // a tiny starter layout
  set(1, 10, 0, 4, 1, 2);
  set(1, 16, 0, 4, 2, 1);
  set(2, 18, 0, 6, 4, 3);
  set(1, 26, 3, 4, 1, 4);
  d.items.push({ t: "start", c: 3, r: 0, l: 1, p: 0 }, { t: "finish", c: 40, r: 0, l: 1, p: 0 });
  for (let i = 0; i < 4; i++) d.items.push({ t: "bubble", c: 10 + i, r: 2, l: 1, p: 0 });
  d.items.push({ t: "crate", c: 7, r: 0, l: 1, p: 0 });
  return d;
}

/** Greedy-merge cells into rectangles and turn items into level ents. */
export function toLevel(d: CreaData): LevelDef {
  const blocks: Block[] = [];
  for (let l = 0; l < 3; l++) {
    const used = new Uint8Array(GW * GH);
    const c = d.cells[l];
    for (let r = 0; r < GH; r++)
      for (let x = 0; x < GW; x++) {
        const v = c[r * GW + x];
        if (!v || used[r * GW + x]) continue;
        let w = 1;
        while (x + w < GW && c[r * GW + x + w] === v && !used[r * GW + x + w]) w++;
        let h = 1;
        outer: while (r + h < GH) {
          for (let i = 0; i < w; i++) if (c[(r + h) * GW + x + i] !== v || used[(r + h) * GW + x + i]) break outer;
          h++;
        }
        for (let rr = r; rr < r + h; rr++) for (let i = 0; i < w; i++) used[rr * GW + x + i] = 1;
        blocks.push({ x: x * CELL, y: r * CELL, w: w * CELL, h: h * CELL, l0: l, l1: l, m: MATS[v - 1] });
      }
  }
  const ents: Ent[] = [];
  let hasStart = false,
    hasFinish = false;
  for (const it of d.items) {
    const x = it.c * CELL,
      y = it.r * CELL,
      cx = x + CELL / 2,
      cy = y + CELL / 2;
    switch (it.t) {
      case "start":
        hasStart = true;
        ents.push({ k: "start", x: cx, y, l: it.l });
        break;
      case "finish":
        hasFinish = true;
        ents.push({ k: "finish", x: cx, y, l: it.l });
        break;
      case "checkpoint":
        ents.push({ k: "checkpoint", x: cx, y, l: it.l });
        break;
      case "bubble":
        ents.push({ k: "bubble", x: cx, y: cy, l: it.l });
        break;
      case "crate":
        ents.push({ k: "crate", x: cx + 0.15, y, l: it.l });
        break;
      case "spool":
        ents.push({ k: "spool", x: cx, y, l: it.l });
        break;
      case "ball":
        ents.push({ k: "ball", x: cx, y, l: it.l, r: 0.35 });
        break;
      case "seesaw":
        ents.push({ k: "seesaw", x: cx, y, l: it.l, w: 3.5 });
        break;
      case "rope":
        ents.push({ k: "rope", x: cx, y: y + CELL, l: it.l, len: Math.max(1.5, (it.p || 5) * CELL) });
        break;
      case "fire":
        ents.push({ k: "fire", x, y, w: CELL * 2, l0: it.l, l1: it.l });
        break;
      case "sticker": {
        const id = STICKERS[it.p % STICKERS.length].id;
        // stick it on the face of the block in that cell if there is one, else on the backdrop of that plane
        const z = zMax(it.l) + 0.012;
        ents.push({ k: "sticker", x: cx, y: cy, z, id, s: 0.55, rot: ((it.c * 7) % 5) * 0.08 - 0.16 });
        break;
      }
    }
  }
  void hasStart;
  void hasFinish;
  return { id: "crea", name: "Il tuo livello", theme: "crea", x0: -1, x1: GW * CELL + 1, blocks, ents, lives: 5, par: 120 };
}

// ---------- editor ----------
type Tool = { id: string; kind: "mat" | "item" | "erase"; v: number | ItemT; p?: number; label: string; swatch?: string; img?: string };

export class Crea {
  data: CreaData = blankData();
  private preview: Level | null = null;
  private decor: THREE.Group | null = null;
  private grid = new THREE.Group();
  private hover: THREE.Mesh;
  private layer = 1;
  private tool: Tool;
  private tools: Tool[] = [];
  private camX = 12;
  private camPos = new THREE.Vector3(12, 4, 15);
  private dirty = false;
  private lastBuild = 0;
  private painting: 0 | 1 | 2 = 0; // 1 place, 2 erase
  private lastCell = "";
  visible = false;
  onTest: (def: LevelDef) => void = () => {};
  onExit: () => void = () => {};
  onToast: (m: string) => void = () => {};
  onShare: (url: string) => void = () => {};
  private ray = new THREE.Raycaster();

  constructor(
    private gfx: Gfx,
    private input: Input,
  ) {
    this.hover = new THREE.Mesh(new THREE.BoxGeometry(CELL, CELL, 1.3), new THREE.MeshBasicMaterial({ color: 0xfff1c0, transparent: true, opacity: 0.25, depthWrite: false }));
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(CELL, CELL, 1.3)), new THREE.LineBasicMaterial({ color: 0xfff1c0 }));
    this.hover.add(edges);
    this.grid.add(this.hover);
    this.tools = [
      { id: "card", kind: "mat", v: 1, label: "Cartone", swatch: "#b89a72" },
      { id: "felt", kind: "mat", v: 2, label: "Feltro", swatch: "#7da352" },
      { id: "wood", kind: "mat", v: 3, label: "Legno", swatch: "#d9b98a" },
      { id: "sponge", kind: "mat", v: 4, label: "Spugna", swatch: "#e8b84a" },
      { id: "crate", kind: "item", v: "crate", label: "Cassa" },
      { id: "spool", kind: "item", v: "spool", label: "Rocchetto" },
      { id: "ball", kind: "item", v: "ball", label: "Gomitolo" },
      { id: "seesaw", kind: "item", v: "seesaw", label: "Altalena" },
      { id: "rope", kind: "item", v: "rope", label: "Corda", p: 5 },
      { id: "bubble", kind: "item", v: "bubble", label: "Bolla" },
      { id: "start", kind: "item", v: "start", label: "Partenza" },
      { id: "finish", kind: "item", v: "finish", label: "Arrivo" },
      { id: "checkpoint", kind: "item", v: "checkpoint", label: "Controllo" },
      { id: "fire", kind: "item", v: "fire", label: "Fuoco" },
      ...STICKERS.map((s, i) => ({ id: s.id, kind: "item" as const, v: "sticker" as ItemT, p: i, label: s.name, img: s.id })),
      { id: "erase", kind: "erase", v: 0, label: "Gomma" },
    ];
    this.tool = this.tools[0];
    this.bindUi();
  }

  private bindUi() {
    const tools = document.getElementById("crea-tools")!;
    const sec = (t: string) => `<h4>${t}</h4>`;
    const btn = (t: Tool) =>
      `<button class="tool" data-t="${t.id}">${t.swatch ? `<i style="background:${t.swatch}"></i>` : t.img ? `<img src="${stickerUrl(t.img)}" alt="">` : ""}${t.label}</button>`;
    tools.innerHTML =
      sec("Materiali") +
      this.tools.filter((t) => t.kind === "mat").map(btn).join("") +
      sec("Oggetti") +
      this.tools.filter((t) => ["crate", "spool", "ball", "seesaw", "rope"].includes(t.id)).map(btn).join("") +
      sec("Gioco") +
      this.tools.filter((t) => ["bubble", "start", "finish", "checkpoint", "fire"].includes(t.id)).map(btn).join("") +
      sec("Adesivi") +
      this.tools.filter((t) => t.img).map(btn).join("") +
      sec("") +
      btn(this.tools[this.tools.length - 1]);
    for (const b of tools.querySelectorAll<HTMLButtonElement>("[data-t]"))
      b.onclick = () => {
        const t = this.tools.find((x) => x.id === b.dataset.t)!;
        if (t.img && !unlocked(t.img)) {
          this.onToast("Adesivo da trovare nei livelli");
          return;
        }
        this.tool = t;
        this.refreshTools();
      };
    for (const b of document.querySelectorAll<HTMLButtonElement>("#c-layer button")) b.onclick = () => this.setLayer(+b.dataset.l!);
    document.getElementById("c-test")!.onclick = () => this.test();
    document.getElementById("c-save")!.onclick = () => {
      this.save();
      this.onToast("Livello salvato");
    };
    document.getElementById("c-share")!.onclick = () => {
      this.save();
      this.onShare(`${location.origin}${location.pathname}#crea=${encode(this.data)}`);
    };
    document.getElementById("c-new")!.onclick = () => {
      if (!confirm("Ricominciare da un tavolo nuovo?")) return;
      this.data = blankData();
      this.rebuild(true);
    };
    document.getElementById("c-exit")!.onclick = () => {
      this.save();
      this.onExit();
    };
    const cv = this.gfx.renderer.domElement;
    cv.addEventListener("contextmenu", (e) => this.visible && e.preventDefault());
    cv.addEventListener("pointerdown", (e) => {
      if (!this.visible) return;
      this.painting = e.button === 2 || this.tool.kind === "erase" ? 2 : 1;
      this.lastCell = "";
      this.paintAt(e.clientX, e.clientY);
    });
    addEventListener("pointermove", (e) => {
      if (!this.visible) return;
      this.hoverAt(e.clientX, e.clientY);
      if (this.painting) this.paintAt(e.clientX, e.clientY);
    });
    addEventListener("pointerup", () => {
      if (!this.visible) return;
      if (this.painting) this.rebuild(true);
      this.painting = 0;
    });
    cv.addEventListener(
      "wheel",
      (e) => {
        if (!this.visible) return;
        this.camX += (e.deltaX + e.deltaY) * 0.01;
      },
      { passive: true },
    );
    addEventListener("keydown", (e) => {
      if (!this.visible) return;
      if (e.code === "Digit1") this.setLayer(0);
      if (e.code === "Digit2") this.setLayer(1);
      if (e.code === "Digit3") this.setLayer(2);
    });
  }

  private refreshTools() {
    for (const b of document.querySelectorAll<HTMLButtonElement>("#crea-tools [data-t]")) {
      b.classList.toggle("on", b.dataset.t === this.tool.id);
      const t = this.tools.find((x) => x.id === b.dataset.t)!;
      b.classList.toggle("locked", !!t.img && !unlocked(t.img));
    }
  }
  private setLayer(l: number) {
    this.layer = l;
    for (const b of document.querySelectorAll<HTMLButtonElement>("#c-layer button")) b.classList.toggle("on", +b.dataset.l! === l);
    this.drawGrid();
  }

  show(code?: string) {
    this.visible = true;
    const fromLink = code ? decode(code) : null;
    if (code && !fromLink) this.onToast("Codice del livello non valido");
    const saved = load().crea ? decode(load().crea!) : null;
    this.data = fromLink ?? saved ?? (this.data || blankData());
    if (fromLink) this.onToast("Livello condiviso caricato");
    document.getElementById("crea-ui")!.classList.remove("hidden");
    this.refreshTools();
    const def = toLevel(this.data);
    const th = THEME_DEFS.crea;
    this.decor = new THREE.Group();
    th.build(def, this.decor);
    this.gfx.scene.add(this.decor, this.grid);
    this.setLayer(this.layer);
    this.rebuild(true);
    const st = this.data.items.find((i) => i.t === "start");
    this.camX = st ? st.c * CELL + 6 : 12;
    this.camPos.set(this.camX, 4.2, 15);
  }
  hide() {
    if (!this.visible) return;
    this.visible = false;
    document.getElementById("crea-ui")!.classList.add("hidden");
    if (this.preview) {
      this.gfx.scene.remove(this.preview.group);
      this.preview.dispose();
      this.preview = null;
    }
    if (this.decor) this.gfx.scene.remove(this.decor);
    this.decor = null;
    this.gfx.scene.remove(this.grid);
  }
  save() {
    const s = load();
    s.crea = encode(this.data);
    persist();
  }
  test() {
    if (!this.data.items.some((i) => i.t === "start")) return this.onToast("Metti una Partenza");
    if (!this.data.items.some((i) => i.t === "finish")) return this.onToast("Metti un Arrivo");
    this.save();
    this.onTest(toLevel(this.data));
  }
  center() {
    return new THREE.Vector3(this.camX, 2, 0);
  }

  private drawGrid() {
    for (const c of [...this.grid.children]) if (c !== this.hover) this.grid.remove(c);
    const z = LZ[this.layer] + 0.66;
    const pts: number[] = [];
    for (let c = 0; c <= GW; c++) pts.push(c * CELL, 0, z, c * CELL, GH * CELL, z);
    for (let r = 0; r <= GH; r++) pts.push(0, r * CELL, z, GW * CELL, r * CELL, z);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xfff4dc, transparent: true, opacity: 0.18, depthWrite: false }));
    this.grid.add(lines);
    this.hover.position.z = LZ[this.layer];
  }

  private cellAt(x: number, y: number): [number, number] | null {
    const ndc = new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
    this.ray.setFromCamera(ndc, this.gfx.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -LZ[this.layer]);
    const hit = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(plane, hit)) return null;
    const c = Math.floor(hit.x / CELL),
      r = Math.floor(hit.y / CELL);
    if (c < 0 || c >= GW || r < 0 || r >= GH) return null;
    return [c, r];
  }
  private hoverAt(x: number, y: number) {
    const cr = this.cellAt(x, y);
    this.hover.visible = !!cr;
    if (cr) this.hover.position.set((cr[0] + 0.5) * CELL, (cr[1] + 0.5) * CELL, LZ[this.layer]);
  }
  private paintAt(x: number, y: number) {
    const cr = this.cellAt(x, y);
    if (!cr) return;
    const key = cr.join(",");
    if (key === this.lastCell) return;
    this.lastCell = key;
    const [c, r] = cr;
    const L = this.layer;
    const cells = this.data.cells[L];
    if (this.painting === 2) {
      const i = this.data.items.findIndex((it) => it.c === c && it.r === r && it.l === L);
      if (i >= 0) this.data.items.splice(i, 1);
      else cells[r * GW + c] = 0;
    } else if (this.tool.kind === "mat") {
      cells[r * GW + c] = this.tool.v as number;
    } else if (this.tool.kind === "item") {
      const t = this.tool.v as ItemT;
      if (this.painting === 1 && this.lastCell && !["bubble"].includes(t) && this.dirty && t !== "sticker") {
        /* single placement per click for props */
      }
      if (t === "start" || t === "finish") this.data.items = this.data.items.filter((it) => it.t !== t);
      this.data.items = this.data.items.filter((it) => !(it.c === c && it.r === r && it.l === L));
      if (this.data.items.length < 250) this.data.items.push({ t, c, r, l: L, p: this.tool.p ?? 0 });
      if (t !== "bubble" && t !== "sticker") this.painting = 0;
    }
    this.dirty = true;
  }

  rebuild(force = false) {
    if (!this.visible) return;
    const now = performance.now();
    if (!force && now - this.lastBuild < 120) return;
    this.lastBuild = now;
    this.dirty = false;
    if (this.preview) {
      this.gfx.scene.remove(this.preview.group);
      this.preview.dispose();
    }
    this.preview = new Level(toLevel(this.data), THEME_DEFS.crea.tints);
    this.gfx.scene.add(this.preview.group);
    // markers for start (the doorway is built by Level) — nothing else to add
  }

  update(dt: number, t: number, camera: THREE.PerspectiveCamera, focus: THREE.Vector3) {
    if (this.dirty) this.rebuild();
    const ax = this.input.axisX();
    this.camX = THREE.MathUtils.clamp(this.camX + ax * dt * 9, 4, GW * CELL - 4);
    const target = new THREE.Vector3(this.camX, 4.4, 15.5);
    this.camPos.lerp(target, Math.min(1, dt * 6));
    camera.position.copy(this.camPos);
    camera.lookAt(this.camPos.x, 3.6, 0);
    this.preview?.sync(t, dt);
    focus.set(this.camX, 2, LZ[this.layer]);
  }
}
