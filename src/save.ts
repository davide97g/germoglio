import { DEFAULT_OUTFIT, PIECES, STICKERS, type Outfit } from "./costumes";

// Progress in localStorage. Every read/write is guarded: private windows and blocked storage just don't persist.
export interface LevelRec {
  best: number;
  time: number;
  done: boolean;
}
export interface Save {
  v: 1;
  levels: Record<string, LevelRec>;
  prizes: string[];
  outfit: Outfit;
  quality?: "high" | "low";
  crea?: string;
  seenHelp?: boolean;
}
const KEY = "germoglio-save";

let mem: Save | null = null;
export function load(): Save {
  if (mem) return mem;
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null") as Save | null;
    if (s && s.v === 1) {
      mem = { ...s, outfit: { ...DEFAULT_OUTFIT, ...s.outfit }, prizes: s.prizes ?? [], levels: s.levels ?? {} };
      return mem;
    }
  } catch {
    /* niente */
  }
  mem = { v: 1, levels: {}, prizes: [], outfit: { ...DEFAULT_OUTFIT } };
  return mem;
}
export function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(load()));
  } catch {
    /* pazienza */
  }
}
export function unlocked(id: string) {
  const free = PIECES.find((p) => p.id === id)?.free || STICKERS.find((s) => s.id === id)?.free;
  return !!free || load().prizes.includes(id);
}
export function addPrize(id: string) {
  const s = load();
  if (!s.prizes.includes(id)) s.prizes.push(id);
  persist();
}
export function recordLevel(id: string, score: number, time: number) {
  const s = load();
  const r = s.levels[id] ?? { best: 0, time: 0, done: false };
  const better = score > r.best;
  if (better) r.best = score;
  if (!r.done || time < r.time) r.time = time;
  r.done = true;
  s.levels[id] = r;
  persist();
  return better;
}
export function totalScore() {
  return Object.values(load().levels).reduce((a, r) => a + r.best, 0);
}
export function levelsDone() {
  return Object.values(load().levels).filter((r) => r.done).length;
}
