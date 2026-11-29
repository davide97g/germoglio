// Scripted bot routes for G.sim(): each step holds some actions until a condition (JS over g = Game, p = position).
export type Step = { hold?: string[]; press?: string[]; frames?: number; until?: string; max?: number; log?: boolean };

export const go = (x: number, d = "right", extra: string[] = [], max = 900, ground = false): Step => ({
  hold: [d, ...extra],
  until: (d === "right" ? `p.x>${x}` : `p.x<${x}`) + (ground ? " && g.grounded" : ""),
  max,
  log: true,
});
export const jump = (d: string | null = "right", extra: string[] = []): Step[] => {
  const h = [...(d ? [d] : []), "jump", ...extra];
  return [{ hold: h, press: ["jump"], frames: 8 }, { hold: h, until: "g.grounded", max: 150 }];
};
export const wait = (until: string, hold: string[] = [], max = 600): Step => ({ hold, until, max, log: true });
export const frames = (n: number, hold: string[] = [], press?: string[]): Step => ({ hold, frames: n, press });
export const layer = (up: boolean, hold: string[] = []): Step => ({ hold, press: [up ? "up" : "down"], frames: 14, log: true });
/** jump while holding grab until something is caught */
export const catchIt = (d = "right", max = 90): Step[] => [{ hold: [d, "jump", "grab"], press: ["jump"], until: "g.grab", max, log: true }];

export const ROUTES: Record<number, Step[]> = {
  0: [
    go(-7.4), ...jump(),
    go(-3.7, "right", [], 900, true), ...jump(),
    go(6.5), layer(false, ["right"]),
    go(10.8), frames(4), layer(true), layer(true),
    go(11.4), ...jump(),
    go(13.6, "right", [], 900, true), ...jump(),
    go(16.0), layer(false), wait("g.grounded"),
    wait("g.level.props[0].body.translation().x>22.4", ["right"], 400),
    frames(14, ["left"]), ...jump(), frames(4), ...jump(),
    go(34.3, "right", [], 400), ...jump(),
    go(39.2, "right", [], 200),
    ...catchIt(),
    wait("g.grab && g.grab.rope && g.grab.rope.angle>0.7", ["right", "grab"], 400),
    wait("g.grounded", ["right"], 120),
    go(50, "right", [], 200),
    wait("g.level.props[2].body.translation().x>55.75", ["right"], 400),
    frames(10, ["left"]), ...jump(), go(63.6, "right", [], 600),
  ],
  1: [
    go(-7.2), ...jump(),
    go(-3.0, "right", [], 900, true), ...jump(),
    go(1.5, "right", [], 300, true),
    ...catchIt(),
    wait("p.x>5.0", ["right", "grab"], 300),
    frames(6, ["right", "grab", "jump"], ["jump"]),
    wait("g.grounded", ["right", "jump"], 150),
    go(8.6, "right", [], 300),
    wait("g.level.kin[0].pos.y<0.2", [], 400),
    go(11.2, "right", [], 100),
    frames(3, ["left"]),
    wait("g.level.kin[1].pos.y<0.2", [], 400),
    go(12.3, "right", [], 60),
    wait("g.level.kin[1].pos.y>2.4", [], 400),
    ...jump(),
    go(15.0, "right", [], 200),
    frames(6, ["grab"], ["grab"]),
    frames(4),
    go(33.6, "right", [], 900),
    wait("g.level.kin[2].pos.x<35.8 && g.level.kin[2].prev.x>g.level.kin[2].pos.x", [], 900),
    ...jump("right"),
    frames(2),
    wait("g.level.kin[2].pos.x>42.9", [], 900),
    ...jump("right"),
    go(49.4, "right", [], 400),
    wait("g.level.kin[3].pos.y<0.3", [], 600),
    go(50.7, "right", [], 60),
    wait("g.level.kin[3].pos.y>2.8", [], 600),
    ...jump(),
    go(55.6, "right", [], 300),
    ...jump(),
    go(66.2, "right", [], 900),
  ],
};
