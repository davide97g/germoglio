// Debug helper: run the first N route steps of a level, then evaluate a JS snippet (G and g = game in scope).
// Usage: bun test/dbg.ts <level> <steps> '<js returning a value>'
import { chromium } from "playwright";
import { ROUTES } from "./routes";
const [lv, steps, js] = process.argv.slice(2);
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(process.env.URL ?? "http://localhost:5192/?muto");
await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true);
const out = await page.evaluate(
  ([lv, route, js]) => {
    const w = window as unknown as { freeze: boolean; G: { start(i: number): void; sim(r: unknown): unknown; game: unknown } };
    w.freeze = true;
    w.G.start(+lv);
    const r = w.G.sim(route);
    const f = new Function("G", "g", "r", js as string);
    return f(w.G, w.G.game, r);
  },
  [lv, ROUTES[+lv].slice(0, +steps), js] as const,
);
console.log(typeof out === "string" ? out : JSON.stringify(out, null, 1));
await browser.close();
