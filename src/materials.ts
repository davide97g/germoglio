import * as THREE from "three";

// CC0 PBR sets in public/tex (see CREDITS.md) + procedural canvas textures (knit, corrugated edge, sponge, foil,
// kraft creases). Materials are cached by key: levels reuse them instead of compiling new shaders.
const loader = new THREE.TextureLoader();
const cache = new Map<string, THREE.Texture>();
let maxAniso = 8;
export function setAniso(n: number) {
  maxAniso = Math.min(8, n);
}
export const manager = THREE.DefaultLoadingManager;

function tex(file: string, srgb: boolean): THREE.Texture {
  let t = cache.get(file);
  if (!t) {
    t = loader.load(`tex/${file}`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = maxAniso;
    cache.set(file, t);
  }
  return t;
}

export type TexSet = "wood_table_worn" | "plywood" | "wool_boucle" | "cardboard001" | "cardboard003" | "fabric034";

interface Opts {
  repeat?: [number, number];
  color?: THREE.ColorRepresentation;
  roughness?: number;
  normal?: number;
  sheen?: number;
  sheenColor?: THREE.ColorRepresentation;
  rotation?: number;
  map?: boolean;
}

const prepCache = new Map<string, THREE.Texture>();
function prep(t: THREE.Texture, r: [number, number], rot: number, key: string) {
  const k = `${key}|${r[0].toFixed(3)}|${r[1].toFixed(3)}|${rot}`;
  let c = prepCache.get(k);
  if (!c) {
    c = t.clone();
    c.repeat.set(r[0], r[1]);
    c.rotation = rot;
    c.needsUpdate = true;
    prepCache.set(k, c);
  }
  return c;
}

export function pbr(set: TexSet, o: Opts = {}): THREE.MeshPhysicalMaterial {
  const r = o.repeat ?? [1, 1];
  const rot = o.rotation ?? 0;
  const m = new THREE.MeshPhysicalMaterial({
    map: o.map === false ? null : prep(tex(`${set}_diff.jpg`, true), r, rot, `${set}d`),
    normalMap: prep(tex(`${set}_nor_gl.jpg`, false), r, rot, `${set}n`),
    roughnessMap: prep(tex(`${set}_rough.jpg`, false), r, rot, `${set}r`),
    roughness: o.roughness ?? 1,
    metalness: 0,
    color: o.color ?? 0xffffff,
  });
  const n = o.normal ?? 1;
  m.normalScale.set(n, n);
  if (o.sheen) {
    m.sheen = o.sheen;
    m.sheenRoughness = 0.7;
    m.sheenColor = new THREE.Color(o.sheenColor ?? 0xffffff);
  }
  return m;
}

// ---------- fuzz: fibres catching the light at grazing angles (felt, wool) ----------
let fuzzOn = true;
export function setFuzz(on: boolean) {
  fuzzOn = on;
}
function addFuzz(m: THREE.MeshPhysicalMaterial, color: THREE.Color, amt: number) {
  if (!fuzzOn) return m;
  m.onBeforeCompile = (s) => {
    s.uniforms.fuzzCol = { value: color };
    s.uniforms.fuzzAmt = { value: amt };
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 fuzzCol; uniform float fuzzAmt;")
      .replace(
        "#include <opaque_fragment>",
        `{
          vec3 vv = normalize(vViewPosition);
          float g = 1.0 - saturate(abs(dot(normal, vv)));
          float n = fract(sin(dot(floor(gl_FragCoord.xy * 0.7), vec2(12.9898, 78.233))) * 43758.5453);
          outgoingLight += fuzzCol * pow(g, 2.2) * fuzzAmt * (0.55 + 0.45 * n);
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => `fuzz${amt.toFixed(2)}`;
  return m;
}

const matCache = new Map<string, THREE.Material>();
function cached<T extends THREE.Material>(key: string, make: () => T): T {
  let m = matCache.get(key) as T | undefined;
  if (!m) {
    m = make();
    matCache.set(key, m);
  }
  return m;
}

/** Felt: grey felt texture tinted, sheen + grazing fibre fuzz. */
export function felt(color: THREE.ColorRepresentation, repeat: [number, number] = [1, 1]) {
  const c = new THREE.Color(color);
  return cached(`felt${c.getHex()}|${repeat}`, () => {
    const m = pbr("fabric034", {
      color: c.clone().multiplyScalar(1.3),
      repeat,
      sheen: 0.6,
      sheenColor: c.clone().lerp(new THREE.Color(0xffffff), 0.25),
      normal: 1.25,
    });
    return addFuzz(m, c.clone().lerp(new THREE.Color(0xfff4e0), 0.5).multiplyScalar(0.55), 1);
  });
}

// ---------- canvas helpers ----------
function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}
function canvasTex(c: HTMLCanvasElement, srgb: boolean) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}
/** Height field (0..1 per pixel, tiling) -> normal map canvas. */
function heightToNormal(h: Float32Array, N: number, M: number, k: number) {
  const [c, g] = canvas(N, M);
  const img = g.createImageData(N, M);
  const H = (x: number, y: number) => h[((y + M) % M) * N + ((x + N) % N)];
  for (let y = 0; y < M; y++)
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      const dx = (H(x + 1, y) - H(x - 1, y)) * k;
      const dy = (H(x, y + 1) - H(x, y - 1)) * k;
      const l = Math.hypot(dx, dy, 1);
      img.data[i] = Math.round((-dx / l) * 127.5 + 127.5);
      img.data[i + 1] = Math.round((dy / l) * 127.5 + 127.5);
      img.data[i + 2] = Math.round((1 / l) * 127.5 + 127.5);
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  return c;
}
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------- knit (procedural stockinette) ----------
let knitMaps: { map: THREE.CanvasTexture; normal: THREE.CanvasTexture } | null = null;
function knitTextures() {
  if (knitMaps) return knitMaps;
  const N = 256,
    cols = 8,
    rows = 8;
  const [c, g] = canvas(N, N);
  g.fillStyle = "#000";
  g.fillRect(0, 0, N, N);
  g.globalCompositeOperation = "lighten";
  const cw = N / cols,
    rh = N / rows;
  for (let r = -1; r <= rows; r++)
    for (let k = -1; k <= cols; k++)
      for (const side of [-1, 1]) {
        const x = (k + 0.5) * cw + side * cw * 0.22,
          y = (r + 0.5) * rh;
        for (const ox of [-N, 0, N])
          for (const oy of [-N, 0, N]) {
            g.save();
            g.translate(x + ox, y + oy);
            g.rotate(side * 0.55);
            g.scale(cw * 0.3, rh * 0.62);
            const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
            gr.addColorStop(0, "#fff");
            gr.addColorStop(0.55, "#bbb");
            gr.addColorStop(1, "#000");
            g.fillStyle = gr;
            g.beginPath();
            g.arc(0, 0, 1, 0, Math.PI * 2);
            g.fill();
            g.restore();
          }
      }
  const d = g.getImageData(0, 0, N, N).data;
  const h = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) h[i] = d[i * 4] / 255;
  const [cc, cg] = canvas(N, N);
  const ci = cg.createImageData(N, N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const fibre = 0.92 + 0.08 * Math.sin(x * 2.1 + y * 0.7) * Math.sin(y * 1.3);
      const col = Math.round(255 * (0.45 + 0.55 * Math.pow(h[i], 0.7)) * fibre);
      ci.data[i * 4] = ci.data[i * 4 + 1] = ci.data[i * 4 + 2] = col;
      ci.data[i * 4 + 3] = 255;
    }
  cg.putImageData(ci, 0, 0);
  void c;
  knitMaps = { map: canvasTex(cc, true), normal: canvasTex(heightToNormal(h, N, N, 3.2), false) };
  return knitMaps;
}

/** Knitted wool: procedural knit tinted, soft sheen, grazing fuzz. Not cached (costume colours change). */
export function knit(color: THREE.ColorRepresentation, repeat: [number, number] = [3, 3]) {
  const k = knitTextures();
  const map = k.map.clone(),
    normal = k.normal.clone();
  for (const t of [map, normal]) {
    t.repeat.set(repeat[0], repeat[1]);
    t.needsUpdate = true;
  }
  const c = new THREE.Color(color);
  const m = new THREE.MeshPhysicalMaterial({ color: c, map, normalMap: normal, roughness: 0.95, sheen: 0.8, sheenRoughness: 0.6 });
  m.sheenColor = c.clone().lerp(new THREE.Color(0xffffff), 0.35);
  m.normalScale.set(1.3, 1.3);
  return addFuzz(m, c.clone().lerp(new THREE.Color(0xffffff), 0.6).multiplyScalar(0.5), 1.1);
}

/** Fibre alpha texture for the fuzz shells around the doll's silhouette. */
let fibreTex: THREE.CanvasTexture | null = null;
export function fibres() {
  if (fibreTex) return fibreTex;
  const N = 256;
  const [c, g] = canvas(N, N);
  g.fillStyle = "#000";
  g.fillRect(0, 0, N, N);
  const r = rng(7);
  g.lineCap = "round";
  for (let i = 0; i < 1400; i++) {
    const x = r() * N,
      y = r() * N,
      a = r() * Math.PI * 2,
      l = 2 + r() * 7;
    const v = Math.round(120 + r() * 135);
    g.strokeStyle = `rgb(${v},${v},${v})`;
    g.lineWidth = 0.6 + r() * 0.9;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a + 0.6) * l * 0.5, y + Math.sin(a + 0.6) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  fibreTex = canvasTex(c, false);
  return fibreTex;
}

export const plastic = (color: THREE.ColorRepresentation, rough = 0.32) =>
  cached(`plastic${new THREE.Color(color).getHex()}|${rough}`, () => new THREE.MeshPhysicalMaterial({ color, roughness: rough, clearcoat: 0.6, clearcoatRoughness: 0.25 }));

export const yarn = (color: THREE.ColorRepresentation) =>
  cached(`yarn${new THREE.Color(color).getHex()}`, () => {
    const c = new THREE.Color(color);
    return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.95, sheen: 1, sheenRoughness: 0.5, sheenColor: c.clone().lerp(new THREE.Color(0xffffff), 0.5) });
  });

export const matte = (color: THREE.ColorRepresentation, rough = 0.85) =>
  cached(`matte${new THREE.Color(color).getHex()}|${rough}`, () => new THREE.MeshStandardMaterial({ color, roughness: rough }));

export const metal = (color: THREE.ColorRepresentation, rough = 0.3) =>
  cached(`metal${new THREE.Color(color).getHex()}|${rough}`, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 1 }));

// ---------- stripes bump (wound thread, ruler grain) ----------
export function stripes(n: number, soft = 0.5): THREE.CanvasTexture {
  const key = `stripes${n}|${soft}`;
  const hit = cache.get(key) as THREE.CanvasTexture | undefined;
  if (hit) return hit.clone();
  const [c, g] = canvas(8, 256);
  for (let y = 0; y < 256; y++) {
    const v = 0.5 + 0.5 * Math.sin((y / 256) * n * Math.PI * 2);
    const k = Math.round(255 * Math.pow(v, soft));
    g.fillStyle = `rgb(${k},${k},${k})`;
    g.fillRect(0, y, 8, 1);
  }
  const t = canvasTex(c, false);
  cache.set(key, t);
  return t;
}

// ---------- cardboard ----------
// Kraft liner: duller tan, fibre speckle, faint water stains. Corrugated cut edge: two liners and the fluted medium
// with dark air pockets, as you see when cutting a box with a craft knife.
let kraftMaps: { map: THREE.CanvasTexture } | null = null;
function kraftTex() {
  if (kraftMaps) return kraftMaps;
  const N = 512;
  const [c, g] = canvas(N, N);
  g.fillStyle = "#a88b66";
  g.fillRect(0, 0, N, N);
  const r = rng(11);
  for (let i = 0; i < 9000; i++) {
    const v = r();
    g.fillStyle = v < 0.5 ? `rgba(70,50,30,${0.05 + r() * 0.08})` : `rgba(235,215,180,${0.05 + r() * 0.08})`;
    g.fillRect(r() * N, r() * N, 1 + r() * 2.5, 0.6 + r());
  }
  for (let i = 0; i < 7; i++) {
    const x = r() * N,
      y = r() * N,
      rad = 30 + r() * 80;
    const gr = g.createRadialGradient(x, y, rad * 0.6, x, y, rad);
    gr.addColorStop(0, "rgba(90,65,40,0)");
    gr.addColorStop(0.9, "rgba(90,65,40,0.10)");
    gr.addColorStop(1, "rgba(90,65,40,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, N, N);
  }
  kraftMaps = { map: canvasTex(c, true) };
  return kraftMaps;
}

let fluteMaps: { map: THREE.CanvasTexture; normal: THREE.CanvasTexture } | null = null;
function fluteTex() {
  if (fluteMaps) return fluteMaps;
  const N = 256,
    M = 64; // one tile: 4 flutes across, edge height = M
  const [c, g] = canvas(N, M);
  const h = new Float32Array(N * M);
  const liner = 9;
  g.fillStyle = "#3b2a19";
  g.fillRect(0, 0, N, M);
  for (let x = 0; x < N; x++) {
    const wave = Math.sin((x / N) * Math.PI * 2 * 4);
    const mid = M / 2 + wave * (M / 2 - liner - 2.5);
    for (let y = 0; y < M; y++) {
      let v = 0.1,
        col = [58, 40, 24];
      if (y < liner || y >= M - liner) {
        v = 0.85;
        col = [178, 148, 108];
      } else if (Math.abs(y - mid) < 2.6) {
        v = 0.7;
        col = [160, 130, 92];
      } else {
        // air pocket: darker deeper inside the flute
        const top = y < mid;
        const d = top ? (mid - y) / (mid - liner) : (y - mid) / (M - liner - mid);
        const s = 1 - Math.min(1, Math.max(0, d));
        v = 0.1 + s * 0.12;
        const k = 35 + s * 40;
        col = [k * 1.15, k * 0.85, k * 0.55];
      }
      h[y * N + x] = v;
      const i = (y * N + x) * 4;
      void i;
      g.fillStyle = `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  fluteMaps = { map: canvasTex(c, true), normal: canvasTex(heightToNormal(h, N, M, 2.5), false) };
  return fluteMaps;
}

/** Kraft cardboard face, tiled per world unit. */
export function cardboard(tint = 0xffffff, rx = 1, ry = 1) {
  const key = `card${tint}|${rx.toFixed(2)}|${ry.toFixed(2)}`;
  return cached(key, () => {
    const k = kraftTex();
    const map = k.map.clone();
    map.repeat.set(rx / 3, ry / 3);
    map.needsUpdate = true;
    const n = prep(tex("cardboard003_nor_gl.jpg", false), [rx / 2.5, ry / 2.5], 0, "c3n");
    const m = new THREE.MeshPhysicalMaterial({ map, normalMap: n, color: tint, roughness: 0.92, sheen: 0.15, sheenColor: new THREE.Color(0xfff0d8) });
    m.normalScale.set(0.9, 0.9);
    return m;
  });
}

/** Corrugated cut edge, `w` world units long and `h` tall: flutes stay round regardless of length. */
export function cardEdge(w: number, h: number) {
  const key = `edge${w.toFixed(2)}|${h.toFixed(2)}`;
  return cached(key, () => {
    const f = fluteTex();
    const tiles = Math.max(1, Math.round(w / (h * 4 * 0.62)));
    const map = f.map.clone(),
      normal = f.normal.clone();
    for (const t of [map, normal]) {
      t.repeat.set(tiles, 1);
      t.needsUpdate = true;
    }
    const m = new THREE.MeshStandardMaterial({ map, normalMap: normal, roughness: 0.95 });
    m.normalScale.set(1.5, 1.5);
    return m;
  });
}

// ---------- sponge (pores) ----------
let spongeMaps: { map: THREE.CanvasTexture; normal: THREE.CanvasTexture } | null = null;
function spongeTex() {
  if (spongeMaps) return spongeMaps;
  const N = 256;
  const h = new Float32Array(N * N).fill(1);
  const r = rng(3);
  for (let i = 0; i < 700; i++) {
    const cx = r() * N,
      cy = r() * N,
      rad = 1.5 + Math.pow(r(), 2) * 7;
    for (let y = Math.floor(cy - rad); y <= cy + rad; y++)
      for (let x = Math.floor(cx - rad); x <= cx + rad; x++) {
        const d = Math.hypot(x - cx, y - cy) / rad;
        if (d < 1) {
          const i2 = ((y + N) % N) * N + ((x + N) % N);
          h[i2] = Math.min(h[i2], d * d * 0.9);
        }
      }
  }
  const [c, g] = canvas(N, N);
  const img = g.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const v = 0.55 + 0.45 * h[i];
    img.data[i * 4] = 255 * v;
    img.data[i * 4 + 1] = 255 * v;
    img.data[i * 4 + 2] = 255 * v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  spongeMaps = { map: canvasTex(c, true), normal: canvasTex(heightToNormal(h, N, N, 2), false) };
  return spongeMaps;
}
export function sponge(color = 0xe8b84a, rx = 1, ry = 1) {
  return cached(`sponge${color}|${rx.toFixed(2)}|${ry.toFixed(2)}`, () => {
    const s = spongeTex();
    const map = s.map.clone(),
      normal = s.normal.clone();
    for (const t of [map, normal]) {
      t.repeat.set(rx * 1.4, ry * 1.4);
      t.needsUpdate = true;
    }
    const m = new THREE.MeshStandardMaterial({ color, map, normalMap: normal, roughness: 1 });
    m.normalScale.set(1.4, 1.4);
    return m;
  });
}

// ---------- tinfoil (crinkled facets) ----------
let foilMaps: { normal: THREE.CanvasTexture; rough: THREE.CanvasTexture } | null = null;
function foilTex() {
  if (foilMaps) return foilMaps;
  const N = 256;
  const r = rng(5);
  const pts = Array.from({ length: 60 }, () => [r() * N, r() * N, r(), r()] as const);
  const h = new Float32Array(N * N);
  const [rc, rg] = canvas(N, N);
  const ri = rg.createImageData(N, N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let best = 1e9,
        bi = 0;
      for (let i = 0; i < pts.length; i++) {
        let dx = Math.abs(x - pts[i][0]),
          dy = Math.abs(y - pts[i][1]);
        dx = Math.min(dx, N - dx);
        dy = Math.min(dy, N - dy);
        const d = dx * dx + dy * dy;
        if (d < best) {
          best = d;
          bi = i;
        }
      }
      const p = pts[bi];
      // each facet a tilted plane
      h[y * N + x] = ((x - p[0]) * (p[2] - 0.5) + (y - p[1]) * (p[3] - 0.5)) * 0.05;
      const v = 60 + p[2] * 90;
      ri.data[(y * N + x) * 4] = ri.data[(y * N + x) * 4 + 1] = ri.data[(y * N + x) * 4 + 2] = v;
      ri.data[(y * N + x) * 4 + 3] = 255;
    }
  rg.putImageData(ri, 0, 0);
  foilMaps = { normal: canvasTex(heightToNormal(h, N, N, 6), false), rough: canvasTex(rc, false) };
  return foilMaps;
}
export function foil(rx = 1, ry = 1) {
  const f = foilTex();
  const normal = f.normal.clone(),
    rough = f.rough.clone();
  for (const t of [normal, rough]) {
    t.repeat.set(rx * 0.8, ry * 0.8);
    t.needsUpdate = true;
  }
  const m = new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 1, roughness: 0.55, roughnessMap: rough, normalMap: normal, emissive: 0x3a7bff, emissiveIntensity: 0 });
  m.normalScale.set(1.2, 1.2);
  return m;
}

// ---------- soft radial sprite (dust motes, fake shadows, glow) ----------
let softTex: THREE.CanvasTexture | null = null;
export function soft() {
  if (softTex) return softTex;
  const [c, g] = canvas(64, 64);
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.4, "rgba(255,255,255,0.5)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  softTex = canvasTex(c, false);
  softTex.wrapS = softTex.wrapT = THREE.ClampToEdgeWrapping;
  return softTex;
}

/** Light beam: vertical gradient for the window/lamp shafts. */
let beamTex: THREE.CanvasTexture | null = null;
export function beam() {
  if (beamTex) return beamTex;
  const [c, g] = canvas(64, 256);
  const gy = g.createLinearGradient(0, 0, 0, 256);
  gy.addColorStop(0, "rgba(255,255,255,0.9)");
  gy.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gy;
  g.fillRect(0, 0, 64, 256);
  g.globalCompositeOperation = "destination-in";
  const gx = g.createLinearGradient(0, 0, 64, 0);
  gx.addColorStop(0, "rgba(0,0,0,0)");
  gx.addColorStop(0.5, "rgba(0,0,0,1)");
  gx.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gx;
  g.fillRect(0, 0, 64, 256);
  beamTex = canvasTex(c, false);
  beamTex.wrapS = beamTex.wrapT = THREE.ClampToEdgeWrapping;
  return beamTex;
}
