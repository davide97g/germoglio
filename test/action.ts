// Doll-in-motion screenshots: run, jump, grab, rope swing, sponge hang. Output: shots/act-*.png
import { chromium } from "playwright";
import { ROUTES } from "./routes";
const out = new URL("../shots/", import.meta.url).pathname;
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto((process.env.URL ?? "http://localhost:5192/") + "?muto");
await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true);
type W = { freeze: boolean; G: { start(i: number): void; sim(r: unknown): unknown; hold(a: string[] | null): void; press(a: string): void; shot(on: boolean): void; game: { place(x: number, y: number, l: number): void } } };
const at = async (lv: number, steps: number, hold: string[], press: string[], wait: number, name: string) => {
  await page.evaluate(
    ([lv, route, hold, press]) => {
      const w = window as unknown as W;
      w.freeze = true;
      w.G.start(lv as number);
      w.G.shot(true);
      w.G.sim(route);
      w.freeze = false;
      w.G.hold(hold as string[]);
      for (const p of press as string[]) w.G.press(p);
    },
    [lv, ROUTES[lv].slice(0, steps), hold, press] as const,
  );
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${out}act-${name}.png` });
  await page.evaluate(() => (window as unknown as W).G.hold(null));
};
await at(0, 1, ["right"], [], 700, "run");
await at(0, 1, ["right", "jump"], ["jump"], 350, "jump");
await at(0, 21, ["right", "grab"], [], 600, "grab");
await at(0, 33, ["right", "grab"], [], 1300, "rope");
await at(1, 7, ["grab"], [], 900, "sponge");
await browser.close();
