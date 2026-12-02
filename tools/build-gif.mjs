// Records docs/demo.gif from the site: drag the lens, then switch the hero
// through refract, frost and solid. Needs ffmpeg. Run with `npm run gif`.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { serve } from "../test/tools/serve.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "glass-gif-"));
const FPS = 15;
const W = 1000;
const H = 820;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a, b, t) => a + (b - a) * t;

const server = await serve(root + "_site");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H }, colorScheme: "light" });
let n = 0;
const shot = async () => writeFileSync(join(dir, `${String(n++).padStart(4, "0")}.png`), await page.screenshot());
const scrollTo = (selector, gap) =>
  page.$eval(selector, (e, g) => {
    document.documentElement.style.scrollBehavior = "auto";
    scrollTo(0, e.getBoundingClientRect().top + scrollY - g);
  }, gap);

await page.goto(server.url);
// Headless browsers draw no pointer, so draw one.
await page.evaluate(() => {
  const c = document.createElement("div");
  Object.assign(c.style, {
    position: "fixed", left: "0", top: "0", width: "24px", height: "24px", margin: "-12px 0 0 -12px", borderRadius: "50%",
    background: "rgba(14,14,18,.92)", border: "3px solid #fff", boxSizing: "border-box", boxShadow: "0 4px 14px rgba(0,0,0,.38)",
    zIndex: "2147483647", pointerEvents: "none",
  });
  document.documentElement.append(c);
  window.__cur = (x, y, s) => (c.style.transform = `translate(${x}px,${y}px) scale(${s})`);
});
let at = [W * 0.9, H * 0.9];
const cursor = (p, s = 1) => page.evaluate(([x, y, z]) => window.__cur(x, y, z), [p[0], p[1], s]);
async function glide(to, frames, onFrame) {
  const from = at;
  for (let f = 1; f <= frames; f++) {
    const t = ease(f / frames);
    at = [lerp(from[0], to[0], t), lerp(from[1], to[1], t)];
    if (onFrame) await onFrame(at);
    await cursor(at);
    await shot();
  }
}
async function press(times = 3) {
  for (let i = 0; i < times; i++) {
    await cursor(at, 0.8);
    await shot();
  }
}

// 1. Drag the lens across the rings and stripes.
await scrollTo("#playground .stage", 70);
await page.waitForSelector("#lens[data-glass-tier=refract]");
await page.waitForTimeout(300);
const box = await page.locator("#lens").boundingBox();
const stage = await page.locator("#stage").boundingBox();
const lens = [box.x + box.width / 2, box.y + box.height / 2];
await cursor(at);
await glide(lens, 10);
await page.mouse.move(...lens);
await page.mouse.down();
await press(2);
const path = [[stage.x + stage.width * 0.28, stage.y + stage.height * 0.42], [stage.x + stage.width * 0.62, stage.y + stage.height * 0.5], [stage.x + stage.width * 0.7, stage.y + stage.height * 0.22]];
for (const p of path) await glide(p, 18, (q) => page.mouse.move(q[0], q[1]));
await page.mouse.up();
await shot();

// 2. Switch the hero through three tiers.
await scrollTo("#tiers-title", H - 150);
await page.waitForTimeout(250);
for (const tier of ["refract", "frost", "solid"]) {
  const b = await page.locator(`[data-tier=${tier}]`).boundingBox();
  await glide([b.x + b.width * 0.86, b.y + b.height * 0.72], 7);
  await press(2);
  await page.click(`[data-tier=${tier}]`);
  await page.waitForTimeout(120);
  for (let i = 0; i < 12; i++) {
    await cursor(at);
    await shot();
  }
}
await browser.close();
server.close();

execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", String(FPS), "-i", join(dir, "%04d.png"),
  "-vf", "scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=200:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4",
  "-loop", "0", root + "docs/demo.gif"]);
rmSync(dir, { recursive: true, force: true });
console.log(`Wrote docs/demo.gif (${n} frames, ${(n / FPS).toFixed(1)}s)`);
