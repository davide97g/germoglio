// Screenshot tour: hub, wardrobe, each level at a few spots, Crea. Output: shots/tour-*.png
// Usage: bun test/tour.ts [w=1280] [h=720]
import { chromium } from "playwright";
const [W, H] = [+(process.argv[2] ?? 1280), +(process.argv[3] ?? 720)];
const out = new URL("../shots/", import.meta.url).pathname;
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto((process.env.URL ?? "http://localhost:5192/") + "?muto&tutti");
await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true);
await page.waitForTimeout(1500);
const shot = async (name: string) => page.screenshot({ path: `${out}tour-${name}.png` });
await shot("hub");
const spots: Record<number, [number, number, number][]> = {
  0: [[21, 0.6, 1], [32, 1.3, 1], [43, 2.5, 1], [56, 0.6, 1]],
  1: [[3.5, 3, 1], [12, 0.6, 1], [20, 3.6, 1], [38, 1.0, 1]],
  2: [[10, 2.5, 1], [32, 3.0, 1], [42, 1.6, 0], [60, 2.5, 1]],
  3: [[5, 0.6, 2], [21, 1.2, 1], [35, 4.5, 1], [47, 0.6, 1]],
  4: [[3, 0.6, 1], [15, 3, 1], [28, 4, 1], [37, 1.7, 1]],
};
const which = (process.env.LV ?? "0,1,2,3,4").split(",").map(Number);
for (const i of which) {
  for (const [k, [x, y, l]] of spots[i].entries()) {
    await page.evaluate(([i, x, y, l, k]) => {
      const G = (window as unknown as { G: { start(i: number): void; game: { place(x: number, y: number, l: number): void } } }).G;
      if (k === 0) G.start(i);
      G.game.place(x, y, l);
      (window as unknown as { G: { shot(on: boolean): void } }).G.shot(true);
    }, [i, x, y, l, k]);
    await page.waitForTimeout(1600);
    await shot(`${i}-${k}`);
  }
}
console.log(errors.length ? errors.join("\n") : "no page errors");
await browser.close();
