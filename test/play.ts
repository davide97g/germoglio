// Plays every level with the scripted bot in real Chrome (headless, GPU) and saves screenshots.
// Usage: bun test/play.ts [levels=0,1,2,3,4] [--shots]   (needs `bun run build` and a server on :5192)
import { chromium } from "playwright";
import { ROUTES } from "./routes";

const PAGE = process.env.URL ?? "http://localhost:5192/?muto";
const args = process.argv.slice(2);
const levels = (args.find((a) => /^[\d,]+$/.test(a)) ?? "0,1,2,3,4").split(",").map(Number);
const shots = args.includes("--shots");
const out = new URL("../shots/", import.meta.url).pathname;

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => m.type() === "error" && !/8790|net::ERR_FAILED/.test(m.text()) && errors.push(`console: ${m.text()} ${m.location().url}`));
page.on("requestfailed", (r) => !r.url().includes(":8790") && errors.push(`request failed: ${r.url()}`));
await page.goto(PAGE);
await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true, null, { timeout: 60000 });
let fail = 0;
for (const i of levels) {
  const route = process.env.STEPS ? ROUTES[i]?.slice(0, +process.env.STEPS) : ROUTES[i];
  if (!route) {
    console.log(`level ${i}: no route`);
    fail++;
    continue;
  }
  const t0 = Date.now();
  const r = await page.evaluate(
    ([i, route]) => {
      const w = window as unknown as { freeze: boolean; G: { start(i: number): void; sim(r: unknown): unknown } };
      w.freeze = true;
      w.G.start(i as number);
      const res = w.G.sim(route);
      w.freeze = false;
      return res as { state: string; time: number; x: number; deaths: number; score: number; prizes: string[]; bubbles: number; log: string[] };
    },
    [i, route] as const,
  );
  const ok = r.state === "finished";
  if (!ok) fail++;
  console.log(`level ${i}: ${ok ? "FINISHED" : "STUCK"} in ${r.time}s game time (${Date.now() - t0} ms) deaths=${r.deaths} score=${r.score} bubbles=${r.bubbles} prizes=${r.prizes.join(",")}`);
  if (!ok || process.env.V) console.log("  " + r.log.join("\n  "));
  if (shots) {
    await page.waitForTimeout(2200);
    await page.screenshot({ path: `${out}bot-${i}-end.png` });
  }
}
console.log(errors.length ? `ERRORS:\n${errors.join("\n")}` : "no console errors");
await browser.close();
process.exit(fail ? 1 : 0);
