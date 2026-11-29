// itch.io screenshots (960x720) and cover (630x500), audio muted, from the local build.
// Usage: bun run shots   (builds, serves dist on :5193, writes itch/out/screenshots/*.png and itch/cover.png)
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { ROUTES } from "../test/routes";

const root = new URL("..", import.meta.url).pathname;
const srv = spawn("bunx", ["serve", "dist", "-l", "5193"], { cwd: root, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1500));
const base = "http://localhost:5193/";
const out = `${root}itch/out/screenshots/`;
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 960, height: 720 } });
await page.goto(base + "?muto&tutti");
await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true);
await page.waitForTimeout(1500);
type W = { freeze: boolean; G: Record<string, (...a: unknown[]) => unknown> };
const ev = (f: (w: W, a: unknown) => unknown, a?: unknown) =>
  page.evaluate(([src, a]) => new Function("a", `return (${src})(window, a);`)(a), [f.toString(), a] as const);
await page.screenshot({ path: `${out}01-cassetto.png` });

const act = async (name: string, lv: number, steps: number, hold: string[], press: string[], wait: number) => {
  await ev(
    (w, a) => {
      const [lv, route, hold, press] = a as [number, unknown, string[], string[]];
      w.freeze = true;
      w.G.start(lv);
      w.G.sim(route);
      w.freeze = false;
      w.G.hold(hold);
      for (const p of press) w.G.press(p);
      document.getElementById("help")!.classList.add("hidden");
    },
    [lv, ROUTES[lv].slice(0, steps), hold, press],
  );
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${out}${name}.png` });
  await ev((w) => w.G.hold(null));
};
await act("02-orto-corda", 0, 33, ["right", "grab"], [], 1300);
await act("03-cucina-fornelli", 1, 26, [], [], 1600);
await act("04-bosco-ruota", 2, 31, [], [], 1700);
await act("05-lunapark", 3, 34, [], [], 1600);
await act("06-soffitta-spugna", 4, 69, ["right", "grab", "jump"], ["jump"], 700);
// wardrobe with a few unlocked pieces
await ev((w) => {
  w.G.hub();
  w.G.outfit({ hat: "hat-fungo", scarf: "scarf-rossa", eyes: "eyes-bottoni", color: "color-salvia" });
  const s = JSON.parse(localStorage.getItem("germoglio-save") || "{}");
  void s;
  (document.getElementById("m-wardrobe") as HTMLButtonElement).click();
});
await page.waitForTimeout(2000);
await page.screenshot({ path: `${out}07-armadio.png` });
await page.click('[data-back]:not(.hidden)', { trial: false }).catch(() => {});
await ev((w) => w.G.enterCrea());
await page.waitForTimeout(1800);
await page.screenshot({ path: `${out}08-crea.png` });

// cover: Germoglio close up in the pod with the title
const cov = await browser.newPage({ viewport: { width: 630, height: 500 } });
await cov.goto(base + "?muto");
await cov.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true);
await cov.evaluate(() => {
  const w = window as unknown as W;
  w.G.outfit({ hat: "hat-none", scarf: "scarf-foglie", eyes: "eyes-bottoni", color: "color-salvia" });
  w.G.still(true);
  for (const id of ["menu", "wardrobe"]) document.getElementById(id)!.classList.add("hidden");
  const t = document.createElement("div");
  t.innerHTML = `<div style="position:fixed;left:0;right:0;top:14px;text-align:center;font-family:'Patrick Hand',sans-serif;color:#f3e6c8;font-size:66px;line-height:1;text-shadow:0 5px 0 #6b4a2a,0 10px 24px rgba(0,0,0,.55);transform:rotate(-3deg)">Germoglio</div>
  <div style="position:fixed;left:0;right:0;bottom:22px;text-align:center;font-family:'Patrick Hand',sans-serif;color:#f3e6c8;font-size:26px;text-shadow:0 2px 6px rgba(0,0,0,.7)">un platform fatto di lana, cartone e feltro</div>`;
  document.body.appendChild(t);
});
await cov.waitForTimeout(2200);
await cov.screenshot({ path: `${root}itch/cover.png` });
await browser.close();
srv.kill();
console.log("screenshots in itch/out/screenshots, cover in itch/cover.png");
process.exit(0);
