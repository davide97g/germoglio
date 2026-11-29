// Random-input soak: mash every action for a while on each level to catch hangs, NaNs and page errors.
import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal"] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto((process.env.URL ?? "http://localhost:5192/") + "?muto");
await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true);
const acts = ["left", "right", "up", "down", "jump", "grab"];
for (let lv = 0; lv < 5; lv++)
  for (let seed = 1; seed <= 3; seed++) {
    let s = seed * 7919 + lv;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const route = Array.from({ length: 150 }, () => {
      const hold = acts.filter(() => r() < 0.35);
      if (r() < 0.6) hold.push("right");
      return { hold, press: hold.filter((a) => a !== "left" && a !== "right" && r() < 0.5), frames: 10 + Math.floor(r() * 30) };
    });
    const t0 = Date.now();
    const res = await page.evaluate(
      ([lv, route]) => {
        const w = window as unknown as { freeze: boolean; G: { start(i: number): void; sim(r: unknown): { x: number; y: number; deaths: number; state: string } } };
        w.freeze = true;
        w.G.start(lv as number);
        const out = w.G.sim(route);
        w.freeze = false;
        return out;
      },
      [lv, route] as const,
    );
    const nan = !Number.isFinite(res.x) || !Number.isFinite(res.y);
    console.log(`level ${lv} seed ${seed}: ${Date.now() - t0} ms, x=${res.x} deaths=${res.deaths} ${res.state}${nan ? " NaN!" : ""}`);
  }
console.log(errors.length ? errors.join("\n") : "no page errors");
await browser.close();
