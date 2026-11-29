import * as THREE from "three";

// CC0 PBR sets in public/tex (see CREDITS.md). Each material clones the textures so repeat can differ per object.
const loader = new THREE.TextureLoader();
const cache = new Map<string, THREE.Texture>();
let maxAniso = 8;
export function setAniso(n: number) { maxAniso = n; }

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

export type Set = "wood_table_worn" | "plywood" | "wool_boucle" | "cardboard001" | "cardboard003" | "fabric034";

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

export function pbr(set: Set, o: Opts = {}): THREE.MeshPhysicalMaterial {
  const r = o.repeat ?? [1, 1];
  const prep = (t: THREE.Texture) => {
    const c = t.clone();
    c.repeat.set(r[0], r[1]);
    c.rotation = o.rotation ?? 0;
    c.needsUpdate = true;
    return c;
  };
  const m = new THREE.MeshPhysicalMaterial({
    map: o.map === false ? null : prep(tex(`${set}_diff.jpg`, true)),
    normalMap: prep(tex(`${set}_nor_gl.jpg`, false)),
    roughnessMap: prep(tex(`${set}_rough.jpg`, false)),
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

/** Felt: grey felt texture tinted, fuzzy sheen. */
export function felt(color: THREE.ColorRepresentation, repeat: [number, number] = [1, 1]) {
  return pbr("fabric034", { color: new THREE.Color(color).multiplyScalar(1.35), repeat, sheen: 0.5, sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.2), normal: 1.2 });
}

// Procedural stockinette knit (V stitches): height field -> AO-ish colour map + normal map. Readable at doll scale,
// which the 1K scanned knit is not.
let knitMaps: { map: THREE.CanvasTexture; normal: THREE.CanvasTexture } | null = null;
function knitTextures() {
  if (knitMaps) return knitMaps;
  const N = 256, cols = 8, rows = 8;
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, N, N);
  g.globalCompositeOperation = "lighten";
  const cw = N / cols, rh = N / rows;
  for (let r = -1; r <= rows; r++) for (let k = -1; k <= cols; k++) for (const side of [-1, 1]) {
    const x = (k + 0.5) * cw + side * cw * 0.22, y = (r + 0.5) * rh;
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      g.save();
      g.translate(x + ox, y + oy);
      g.rotate(side * 0.55);
      g.scale(cw * 0.3, rh * 0.62);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, "#fff"); gr.addColorStop(0.55, "#bbb"); gr.addColorStop(1, "#000");
      g.fillStyle = gr;
      g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill();
      g.restore();
    }
  }
  const h = g.getImageData(0, 0, N, N).data;
  const H = (x: number, y: number) => h[(((y + N) % N) * N + ((x + N) % N)) * 4] / 255;
  const cc = document.createElement("canvas"); cc.width = cc.height = N;
  const nc = document.createElement("canvas"); nc.width = nc.height = N;
  const ci = cc.getContext("2d")!.createImageData(N, N), ni = nc.getContext("2d")!.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, v = H(x, y);
    const fibre = 0.92 + 0.08 * Math.sin(x * 2.1 + y * 0.7) * Math.sin(y * 1.3);
    const col = Math.round(255 * (0.45 + 0.55 * Math.pow(v, 0.7)) * fibre);
    ci.data[i] = ci.data[i + 1] = ci.data[i + 2] = col; ci.data[i + 3] = 255;
    const dx = (H(x + 1, y) - H(x - 1, y)) * 3.2, dy = (H(x, y + 1) - H(x, y - 1)) * 3.2;
    const l = Math.hypot(dx, dy, 1);
    ni.data[i] = Math.round((-dx / l * 0.5 + 0.5) * 255);
    ni.data[i + 1] = Math.round((dy / l * 0.5 + 0.5) * 255);
    ni.data[i + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
    ni.data[i + 3] = 255;
  }
  cc.getContext("2d")!.putImageData(ci, 0, 0);
  nc.getContext("2d")!.putImageData(ni, 0, 0);
  const map = new THREE.CanvasTexture(cc), normal = new THREE.CanvasTexture(nc);
  for (const t of [map, normal]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso; }
  map.colorSpace = THREE.SRGBColorSpace;
  knitMaps = { map, normal };
  return knitMaps;
}

/** Knitted wool: procedural knit tinted, soft sheen. */
export function knit(color: THREE.ColorRepresentation, repeat: [number, number] = [3, 3]) {
  const k = knitTextures();
  const map = k.map.clone(), normal = k.normal.clone();
  for (const t of [map, normal]) { t.repeat.set(repeat[0], repeat[1]); t.needsUpdate = true; }
  const m = new THREE.MeshPhysicalMaterial({ color, map, normalMap: normal, roughness: 0.95, sheen: 0.8, sheenRoughness: 0.6 });
  m.sheenColor = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35);
  m.normalScale.set(1.3, 1.3);
  return m;
}

export const plastic = (color: THREE.ColorRepresentation, rough = 0.32) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: rough, clearcoat: 0.6, clearcoatRoughness: 0.25 });

export const yarn = (color: THREE.ColorRepresentation) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.95, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.5) });
