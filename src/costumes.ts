// Germoglio's wardrobe and the stickers. Prize bubbles in the levels unlock these by id.

export type Slot = "hat" | "scarf" | "eyes" | "color";
export interface Piece {
  id: string;
  slot: Slot;
  name: string;
  free?: boolean; // unlocked from the start
}

export interface Palette {
  head: number;
  body: number;
  cream: number;
  stripe: number;
  leaf: number;
}
export const PALETTES: Record<string, Palette> = {
  salvia: { head: 0x9cb386, body: 0x86a06e, cream: 0xefe4c8, stripe: 0xefe4c8, leaf: 0x6f9a45 },
  muschio: { head: 0x6f8c4a, body: 0x5c773c, cream: 0xe9dcbc, stripe: 0xc9a44e, leaf: 0x86b04e },
  autunno: { head: 0xcf8d55, body: 0xb06f3e, cream: 0xf1dfbd, stripe: 0x7a4a2a, leaf: 0xd4a23c },
  lavanda: { head: 0xb4a5cf, body: 0x9a8bba, cream: 0xf2e9da, stripe: 0x7f9a6a, leaf: 0x7da35a },
  neve: { head: 0xeee6d3, body: 0xddd3bd, cream: 0x9cb386, stripe: 0x9cb386, leaf: 0x6f9a45 },
};

export const PIECES: Piece[] = [
  { id: "hat-none", slot: "hat", name: "Niente", free: true },
  { id: "hat-ghianda", slot: "hat", name: "Cappello di ghianda" },
  { id: "hat-fungo", slot: "hat", name: "Cappello a fungo" },
  { id: "hat-berretto", slot: "hat", name: "Berretto col pompon" },
  { id: "hat-corona", slot: "hat", name: "Coroncina di fiori" },
  { id: "scarf-none", slot: "scarf", name: "Niente", free: true },
  { id: "scarf-foglie", slot: "scarf", name: "Sciarpa di foglie", free: true },
  { id: "scarf-rossa", slot: "scarf", name: "Sciarpa rossa" },
  { id: "scarf-righe", slot: "scarf", name: "Sciarpa a righe" },
  { id: "eyes-bottoni", slot: "eyes", name: "Occhi a bottone", free: true },
  { id: "eyes-ricamati", slot: "eyes", name: "Occhi ricamati" },
  { id: "eyes-assonnati", slot: "eyes", name: "Occhi assonnati" },
  { id: "eyes-stelline", slot: "eyes", name: "Bottoni a stella" },
  { id: "color-salvia", slot: "color", name: "Salvia", free: true },
  { id: "color-muschio", slot: "color", name: "Muschio" },
  { id: "color-autunno", slot: "color", name: "Autunno" },
  { id: "color-lavanda", slot: "color", name: "Lavanda" },
  { id: "color-neve", slot: "color", name: "Neve" },
];

export interface Outfit {
  hat: string;
  scarf: string;
  eyes: string;
  color: string;
}
export const DEFAULT_OUTFIT: Outfit = { hat: "hat-none", scarf: "scarf-foglie", eyes: "eyes-bottoni", color: "color-salvia" };

export interface StickerDef {
  id: string;
  name: string;
  free?: boolean;
}
export const STICKERS: StickerDef[] = [
  { id: "st-stella", name: "Stella", free: true },
  { id: "st-cuore", name: "Cuore", free: true },
  { id: "st-foglia", name: "Foglia", free: true },
  { id: "st-fungo", name: "Fungo" },
  { id: "st-fragola", name: "Fragola" },
  { id: "st-lumaca", name: "Lumaca" },
  { id: "st-luna", name: "Luna" },
  { id: "st-ghianda", name: "Ghianda" },
  { id: "st-sole", name: "Sole" },
  { id: "st-nuvola", name: "Nuvola" },
];

export const pieceName = (id: string) => PIECES.find((p) => p.id === id)?.name ?? STICKERS.find((s) => s.id === id)?.name ?? id;
