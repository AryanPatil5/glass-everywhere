// Records docs/demo.gif from the site: drag the lens, switch tiers, run the audit.
// Needs ffmpeg. Run after npm run site.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { serve } from "../test/tools/serve.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "glass-gif-"));
const FPS = 12;
const server = await serve(root + "_site");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, colorScheme: "light" });
let n = 0;
const shot = (times = 1) => page.screenshot().then((data) => {
  for (let i = 0; i < times; i++) writeFileSync(join(dir, `${String(n++).padStart(4, "0")}.png`), data);
});
const top = (selector, gap) => page.$eval(selector, (e, g) => scrollTo({ top: e.getBoundingClientRect().top + scrollY - g, behavior: "instant" }), gap);

await page.goto(server.url);
await top("#playground .stage", 80);
await page.waitForSelector("#lens[data-glass-tier=refract]");
await page.waitForTimeout(300);
const box = await page.locator("#lens").boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
for (let i = 0; i <= 46; i++) {
  const t = (i / 46) * Math.PI * 2;
  await page.mouse.move(box.x + box.width / 2 + Math.sin(t) * 180 + Math.sin(t * 2) * 40, box.y + box.height / 2 + (1 - Math.cos(t)) * 90);
  await page.waitForTimeout(30);
  await shot();
}
await page.mouse.up();
await page.evaluate(() => scrollTo({ top: 40, behavior: "instant" }));
await page.waitForTimeout(200);
for (const tier of ["refract", "frost", "tint", "solid", "refract"]) {
  await page.click(`[data-tier=${tier}]`);
  await page.waitForTimeout(150);
  await shot(FPS * 0.85);
}

// The audit's real output, revealed line by line.
const { stdout } = spawnSync(process.execPath, [root + "bin/glass-everywhere.mjs", "audit", root + "test/fixtures/bad"], { encoding: "utf8" });
const parts = stdout.trim().split("\n\n");
const lines = ["$ npx glass-everywhere audit .", "", ...[...parts.slice(0, 5), parts.at(-1)].join("\n\n").split("\n")];
await page.setContent(`<!doctype html><style>body{margin:0;background:#0b0b0f;color:#f4f5f8;font:15px/1.55 ui-monospace,Menlo,monospace;padding:30px 34px}pre{margin:0;font:inherit;white-space:pre-wrap}</style><pre></pre>`);
const show = (k) => page.$eval("pre", (e, t) => (e.textContent = t), lines.slice(0, k).join("\n"));
await show(1);
await shot(FPS * 0.8);
for (let k = 2; k <= lines.length; k++) { await show(k); await shot(); }
await shot(FPS * 2);
await browser.close();
server.close();

execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", String(FPS), "-i", join(dir, "%04d.png"),
  "-vf", "scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=200:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle", root + "docs/demo.gif"]);
rmSync(dir, { recursive: true, force: true });
console.log(`Wrote docs/demo.gif (${n} frames)`);
