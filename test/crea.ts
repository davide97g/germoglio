// Crea checks: paint with the mouse, share code round trip through the URL, play-test the level with the bot.
import { chromium } from "playwright";
import { go, jump } from "./routes";
const out = new URL("../shots/", import.meta.url).pathname;
const base = process.env.URL ?? "http://localhost:5192/";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(base + "?muto");
await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true);
type C = { data: unknown; save(): void };
await page.click("#m-crea");
await page.waitForTimeout(1500);
// paint a felt row with a mouse drag on the middle plane, then a bubble
await page.click('[data-t="felt"]');
await page.mouse.move(560, 470);
await page.mouse.down();
await page.mouse.move(700, 470, { steps: 8 });
await page.mouse.up();
await page.click('[data-t="bubble"]');
await page.mouse.click(640, 300);
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}crea-editor.png` });
const code = await page.evaluate(() => {
  const G = (window as unknown as { G: { crea: C } }).G;
  G.crea.save();
  return JSON.parse(localStorage.getItem("germoglio-save")!).crea as string;
});
console.log("code length", code.length, code.slice(0, 60) + "…");
// open the share link in a clean page (no localStorage) and compare
const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const p2 = await ctx2.newPage();
p2.on("pageerror", (e) => errors.push("shared: " + e.message));
await p2.goto(`${base}?muto#crea=${code}`);
await p2.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true);
await p2.waitForTimeout(1500);
const same = await p2.evaluate((code) => {
  const G = (window as unknown as { G: { crea: { data: { cells: Uint8Array[]; items: unknown[] } }; mode: string } }).G;
  const d = G.crea.data;
  // re-encode by saving
  (G.crea as unknown as C).save();
  const again = JSON.parse(localStorage.getItem("germoglio-save")!).crea;
  return { mode: G.mode, roundTrip: again === code, items: d.items.length };
}, code);
console.log("shared link:", JSON.stringify(same));
await p2.screenshot({ path: `${out}crea-shared.png` });
// play-test the shared level with a simple bot: run right, hop the obstacles
const res = await p2.evaluate(
  (route) => {
    const w = window as unknown as { freeze: boolean; G: { crea: { test(): void }; sim(r: unknown): { state: string; time: number; x: number } } };
    w.freeze = true;
    w.G.crea.test();
    const r = w.G.sim(route);
    w.freeze = false;
    return r;
  },
  [go(4.2), ...jump(), go(7.3, "right", [], 300, true), ...jump(), go(9.6, "right", [], 300, true), ...jump(), go(20.6, "right", [], 900)],
);
console.log("play-test:", JSON.stringify(res));
await p2.waitForTimeout(2000);
await p2.screenshot({ path: `${out}crea-test.png` });
console.log(errors.length ? "ERRORS " + errors.join("\n") : "no page errors");
await browser.close();
process.exit(same.roundTrip && res.state === "finished" ? 0 : 1);
