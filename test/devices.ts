// Viewport checks: itch embed 960x720 and a phone in landscape (touch UI, low quality).
import { chromium, devices } from "playwright";
const out = new URL("../shots/", import.meta.url).pathname;
const base = process.env.URL ?? "http://localhost:5192/";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
const errors: string[] = [];
const run = async (name: string, ctxOpts: Parameters<typeof browser.newContext>[0]) => {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(base + "?muto");
  await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}dev-${name}-hub.png` });
  await page.evaluate(() => (window as unknown as { G: { start(i: number): void } }).G.start(2));
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}dev-${name}-play.png` });
  const fps = await page.evaluate(
    () =>
      new Promise<number>((r) => {
        let n = 0;
        const t0 = performance.now();
        const f = () => (++n < 120 ? requestAnimationFrame(f) : r((n * 1000) / (performance.now() - t0)));
        requestAnimationFrame(f);
      }),
  );
  console.log(`${name}: ${fps.toFixed(0)} fps (headless Chrome, indicative only)`);
  await ctx.close();
};
await run("itch", { viewport: { width: 960, height: 720 } });
await run("phone", { ...devices["iPhone 13 landscape"] });
await run("hd", { viewport: { width: 1920, height: 1080 } });
console.log(errors.length ? errors.join("\n") : "no page errors");
await browser.close();
