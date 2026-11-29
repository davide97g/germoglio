import type { Block, Ent, LevelDef, Mat } from "./level";

// The five story levels. Units: Germoglio is ~0.9 tall, jumps ~1.4 high and ~3 far at full run.
// Layers: 0 front, 1 middle, 2 back. Blocks span l0..l1.
const B = (x: number, y: number, w: number, h: number, m: Mat = "card", l0 = 0, l1 = 2, c?: number): Block => ({ x, y, w, h, m, l0, l1, c });
const bub = (x: number, y: number, l = 1, v?: number): Ent => ({ k: "bubble", x, y, l, v });
const row = (x: number, y: number, n: number, dx = 0.7, l = 1, dy = 0): Ent[] => Array.from({ length: n }, (_, i) => bub(x + i * dx, y + i * dy, l));
const arc = (x: number, y: number, n: number, w: number, h: number, l = 1): Ent[] =>
  Array.from({ length: n }, (_, i) => {
    const u = n === 1 ? 0.5 : i / (n - 1);
    return bub(x + u * w, y + Math.sin(u * Math.PI) * h, l);
  });
const prize = (x: number, y: number, id: string, l = 1): Ent => ({ k: "prize", x, y, l, id });
const deco = (n: string, x: number, y: number, z: number, s?: number, c?: number): Ent => ({ k: "deco", n, x, y, z, s, c });

export const LEVELS: LevelDef[] = [
  // ---------- 1. L'orto sul tavolo: run, jump, planes, crate, seesaw, rope, button + gate ----------
  {
    id: "orto",
    name: "L'orto sul tavolo",
    theme: "orto",
    x0: -12,
    x1: 66,
    par: 80,
    floor: [
      [-12, 39.5],
      [46.5, 66],
    ],
    blocks: [
      B(-6, 0, 1.6, 0.5, "felt"),
      B(-2.5, 0, 3.4, 1.2, "card"),
      // planes: wall on middle+back, go to the front plane (S) to pass; prize up on the back plane
      B(8, 0, 2.2, 2.3, "card", 1, 2),
      B(12.5, 0, 2, 1.0, "wood", 2, 2),
      B(14.8, 0, 2.2, 2.0, "wood", 2, 2),
      // crate puzzle: tall box on all planes
      B(23, 0, 3.4, 1.9, "card"),
      B(26.4, 0, 2.0, 0.9, "felt"),
      // seesaw section: landing shelf
      B(36, 0, 3.5, 1.2, "card"),
      // rope over the gap between the tables
      B(46.5, 0, 3.2, 1.0, "felt"),
      // gate section
      B(57.5, 0, 0.6, 3.2, "card", 0, 0),
      B(57.5, 0, 0.6, 3.2, "card", 2, 2),
    ],
    ents: [
      { k: "start", x: -10, y: 0, l: 1 },
      ...row(-8.4, 0.7, 3),
      ...arc(-5.8, 1.0, 3, 1.2, 0.5),
      ...row(-2.0, 1.9, 4, 0.8),
      ...row(3, 0.7, 5, 0.7, 1),
      ...row(8.4, 0.7, 3, 0.7, 0),
      ...row(12.8, 1.7, 2, 0.8, 2),
      prize(15.9, 2.9, "hat-ghianda", 2),
      { k: "crate", x: 19.5, y: 0, l: 1 },
      ...row(23.4, 2.6, 4, 0.8),
      prize(25.2, 3.9, "st-fragola", 1),
      { k: "checkpoint", x: 29.5, y: 0, l: 1 },
      { k: "seesaw", x: 32.4, y: 0, l: 1, w: 4 },
      ...arc(30.8, 1.4, 5, 3.4, 1.0),
      ...row(36.3, 1.9, 4, 0.8),
      { k: "rope", x: 42.8, y: 5.0, l: 1, len: 3.4 },
      ...arc(40.6, 2.4, 5, 4.6, 1.2),
      prize(42.8, 4.1, "color-muschio", 1),
      { k: "checkpoint", x: 48.6, y: 1.0, l: 1 },
      { k: "crate", x: 52.6, y: 0, l: 1 },
      { k: "button", x: 55.9, y: 0, l: 1, sig: "g1" },
      { k: "gate", x: 57.5, y: 0, w: 0.6, h: 3.2, l0: 1, l1: 1, sig: "g1" },
      ...row(59.2, 0.7, 4, 0.7),
      prize(55.2, 2.3, "st-sole", 2),
      B(54.6, 0, 1.4, 1.3, "felt", 2, 2) as unknown as Ent,
      { k: "finish", x: 63.5, y: 0, l: 1 },
      { k: "sticker", x: -1.4, y: 0.75, z: 2.0, id: "st-foglia", s: 0.55, rot: 0.2 },
      { k: "sticker", x: 24.0, y: 1.2, z: 2.0, id: "st-stella", s: 0.6, rot: -0.15 },
      { k: "sticker", x: 9.2, y: 1.7, z: 0.68, id: "st-cuore", s: 0.5, rot: 0.1 },
      deco("packet", 4.5, 0.5, -2.6),
      deco("pins", 20, 0, -2.9),
    ],
  },
];

// blocks accidentally listed among ents are moved to blocks
for (const L of LEVELS) {
  const extra = L.ents.filter((e) => !("k" in e)) as unknown as Block[];
  L.blocks.push(...extra);
  L.ents = L.ents.filter((e) => "k" in e);
}
