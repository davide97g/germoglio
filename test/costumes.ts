// Wardrobe check: render Germoglio in several outfits. Output: shots/outfit-*.png
import { chromium } from "playwright";
const out = new URL("../shots/", import.meta.url).pathname;
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto((process.env.URL ?? "http://localhost:5192/") + "?muto");
await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true);
const outfits = [
  { hat: "hat-ghianda", scarf: "scarf-foglie", eyes: "eyes-bottoni", color: "color-salvia" },
  { hat: "hat-fungo", scarf: "scarf-rossa", eyes: "eyes-ricamati", color: "color-muschio" },
  { hat: "hat-berretto", scarf: "scarf-righe", eyes: "eyes-stelline", color: "color-autunno" },
  { hat: "hat-corona", scarf: "scarf-none", eyes: "eyes-assonnati", color: "color-lavanda" },
  { hat: "hat-none", scarf: "scarf-foglie", eyes: "eyes-bottoni", color: "color-neve" },
];
for (const [i, o] of outfits.entries()) {
  await page.evaluate((o) => (window as unknown as { G: { outfit(o: unknown): void } }).G.outfit(o), o);
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${out}outfit-${i}.png`, clip: { x: 160, y: 60, width: 560, height: 600 } });
}
await browser.close();
