import * as THREE from "three";

// Die-cut stickers drawn on a canvas: white border, flat colours, a little print texture. Used as decals in the
// levels, in Crea and in the sticker book.
type G = CanvasRenderingContext2D;

function star(g: G, cx: number, cy: number, r1: number, r2: number, n = 5) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? r2 : r1;
    g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  g.closePath();
}
function heart(g: G, cx: number, cy: number, s: number) {
  g.beginPath();
  g.moveTo(cx, cy + s * 0.75);
  g.bezierCurveTo(cx - s * 1.3, cy - s * 0.1, cx - s * 0.6, cy - s * 1.05, cx, cy - s * 0.4);
  g.bezierCurveTo(cx + s * 0.6, cy - s * 1.05, cx + s * 1.3, cy - s * 0.1, cx, cy + s * 0.75);
  g.closePath();
}
function leaf(g: G, cx: number, cy: number, s: number, a = -0.6) {
  g.save();
  g.translate(cx, cy);
  g.rotate(a);
  g.beginPath();
  g.moveTo(0, s);
  g.quadraticCurveTo(-s * 0.9, 0, 0, -s);
  g.quadraticCurveTo(s * 0.9, 0, 0, s);
  g.closePath();
  g.restore();
}

/** Each sticker: a list of [path builder, fill] layers. The union of all layers gets the white border. */
const ART: Record<string, (g: G) => [() => void, string][]> = {
  "st-stella": (g) => [[() => star(g, 64, 68, 50, 22), "#f2c14e"], [() => star(g, 64, 68, 30, 13), "#f6d77a"]],
  "st-cuore": (g) => [[() => heart(g, 64, 70, 48), "#e05a5a"], [() => { g.beginPath(); g.ellipse(46, 50, 9, 6, -0.6, 0, 7); }, "#f39a9a"]],
  "st-foglia": (g) => [
    [() => leaf(g, 64, 64, 52), "#6f9a45"],
    [() => { g.beginPath(); g.moveTo(38, 92); g.lineTo(90, 36); g.lineTo(92, 38); g.lineTo(40, 94); g.closePath(); }, "#4e7330"],
  ],
  "st-fungo": (g) => [
    [() => { g.beginPath(); g.roundRect(50, 62, 28, 44, 10); }, "#f3ead8"],
    [() => { g.beginPath(); g.ellipse(64, 62, 52, 36, 0, Math.PI, 0); g.closePath(); }, "#d9483b"],
    [() => { g.beginPath(); g.arc(44, 46, 7, 0, 7); g.moveTo(78, 40); g.arc(72, 40, 6, 0, 7); g.moveTo(96, 54); g.arc(90, 54, 5, 0, 7); }, "#fff8ec"],
  ],
  "st-fragola": (g) => [
    [() => { g.beginPath(); g.moveTo(64, 112); g.bezierCurveTo(18, 70, 24, 34, 64, 36); g.bezierCurveTo(104, 34, 110, 70, 64, 112); }, "#e0473f"],
    [() => star(g, 64, 34, 26, 10, 5), "#5f9a3c"],
    [() => { g.beginPath(); for (const [x, y] of [[50, 58], [72, 56], [60, 74], [82, 74], [46, 78], [64, 92]]) { g.moveTo(x + 2.5, y); g.ellipse(x, y, 2.5, 4, 0, 0, 7); } }, "#f6dc7a"],
  ],
  "st-lumaca": (g) => [
    [() => { g.beginPath(); g.roundRect(14, 84, 100, 20, 10); g.moveTo(104, 84); g.lineTo(110, 60); g.lineTo(114, 60); g.lineTo(112, 86); }, "#c8b08a"],
    [() => { g.beginPath(); g.arc(58, 66, 34, 0, 7); }, "#b9773f"],
    [() => { g.beginPath(); g.arc(58, 66, 22, 0, 7); }, "#d49a5c"],
    [() => { g.beginPath(); g.arc(58, 66, 9, 0, 7); }, "#b9773f"],
  ],
  "st-luna": (g) => [
    [() => { g.beginPath(); g.arc(64, 64, 48, 0.9, Math.PI * 2 - 0.9 + Math.PI * 2, false); g.arc(84, 52, 40, Math.PI * 2 - 0.4, 1.9, true); g.closePath(); }, "#f2e3a0"],
    [() => star(g, 92, 92, 10, 4), "#f2c14e"],
  ],
  "st-ghianda": (g) => [
    [() => { g.beginPath(); g.ellipse(64, 74, 30, 38, 0, 0, 7); }, "#c58a4a"],
    [() => { g.beginPath(); g.ellipse(64, 50, 38, 20, 0, Math.PI, 0); g.lineTo(102, 56); g.lineTo(26, 56); g.closePath(); }, "#7a5530"],
    [() => { g.beginPath(); g.roundRect(60, 18, 8, 16, 3); }, "#5c3f22"],
  ],
  "st-sole": (g) => [[() => star(g, 64, 64, 56, 38, 12), "#f2a93b"], [() => { g.beginPath(); g.arc(64, 64, 34, 0, 7); }, "#f6cf4e"]],
  "st-nuvola": (g) => [
    [() => { g.beginPath(); g.arc(40, 74, 22, 0, 7); g.arc(66, 60, 30, 0, 7); g.arc(92, 74, 22, 0, 7); g.rect(40, 74, 52, 22); g.arc(40, 74, 22, 0, 7); }, "#e8eef4"],
  ],
};

const texCache = new Map<string, THREE.CanvasTexture>();
const urlCache = new Map<string, string>();

export function drawSticker(id: string, size = 128): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.scale(size / 128, size / 128);
  const layers = (ART[id] ?? ART["st-stella"])(g);
  // white die-cut border + soft drop shadow
  g.save();
  g.shadowColor = "rgba(0,0,0,0.25)";
  g.shadowBlur = 4;
  g.shadowOffsetY = 2;
  g.lineJoin = "round";
  g.strokeStyle = "#fbf8f1";
  g.fillStyle = "#fbf8f1";
  g.lineWidth = 16;
  for (const [p] of layers) {
    p();
    g.stroke();
    g.fill();
  }
  g.restore();
  for (const [p, fill] of layers) {
    p();
    g.fillStyle = fill;
    g.fill();
  }
  // print grain
  g.globalCompositeOperation = "source-atop";
  for (let i = 0; i < 300; i++) {
    g.fillStyle = `rgba(255,255,255,${Math.random() * 0.08})`;
    g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  return c;
}

export function stickerTex(id: string) {
  let t = texCache.get(id);
  if (!t) {
    t = new THREE.CanvasTexture(drawSticker(id, 256));
    t.colorSpace = THREE.SRGBColorSpace;
    texCache.set(id, t);
  }
  return t;
}
export function stickerUrl(id: string) {
  let u = urlCache.get(id);
  if (!u) {
    u = drawSticker(id, 128).toDataURL();
    urlCache.set(id, u);
  }
  return u;
}

const matCache = new Map<string, THREE.Material>();
export function stickerMesh(id: string, size: number, rot = 0) {
  let m = matCache.get(id);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ map: stickerTex(id), transparent: true, alphaTest: 0.05, roughness: 0.45, clearcoat: 0.8, clearcoatRoughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 });
    matCache.set(id, m);
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m);
  mesh.rotation.z = rot;
  mesh.receiveShadow = true;
  return mesh;
}
