import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { serve } from "./tools/serve.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const shots = root + "test-results/tiers/";
let browser, server;
before(async () => { mkdirSync(shots, { recursive: true }); server = await serve(root); browser = await chromium.launch(); });
after(async () => { await browser.close(); server.close(); });

async function open(query = "", context = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 640 }, ...context });
  page.problems = [];
  page.on("console", (m) => m.type() === "error" && page.problems.push(m.text()));
  page.on("pageerror", (e) => page.problems.push(String(e)));
  await page.goto(`${server.url}/test/pages/tiers.html${query}`);
  return page;
}
const tiers = (page) => page.$$eval("[data-glass]", (els) => els.map((e) => e.dataset.glassTier));
const filters = (page) => page.$$eval("[data-glass-filters] filter", (f) => f.length);
const done = async (page) => { assert.deepEqual(page.problems, []); await page.close(); };

test("auto picks refract in Chromium with one filter per element", async () => {
  const page = await open();
  assert.deepEqual(await tiers(page), ["refract", "refract", "refract"]);
  assert.equal(await filters(page), 3);
  assert.match(await page.$eval("#card", (e) => getComputedStyle(e).backdropFilter), /url\("#glass-everywhere-\d+"\)/);
  await done(page);
});

for (const tier of ["frost", "tint", "solid"])
  test(`forced ${tier} builds no filters`, async () => {
    const page = await open(`?tier=${tier}`);
    assert.deepEqual(await tiers(page), [tier, tier, tier]);
    assert.equal(await filters(page), 0);
    const bf = await page.$eval("#card", (e) => getComputedStyle(e).backdropFilter);
    if (tier === "frost") assert.match(bf, /blur\(14px\)/); else assert.equal(bf, "none");
    await done(page);
  });

test("clear frost uses blur(3px)", async () => {
  const page = await open("?tier=frost");
  assert.match(await page.$eval("#lens", (e) => getComputedStyle(e).backdropFilter), /blur\(3px\)/);
  await done(page);
});

test("contrast, forced colors and reduced transparency give solid, and watch() follows changes", async () => {
  const page = await open();
  for (const media of [{ contrast: "more" }, { forcedColors: "active" }]) {
    await page.emulateMedia(media);
    await page.waitForFunction(() => document.querySelector("#card").dataset.glassTier === "solid");
    assert.equal(await filters(page), 0);
    assert.equal(await page.$eval("#card", (e) => getComputedStyle(e).backdropFilter), "none");
    await page.emulateMedia({ contrast: null, forcedColors: null });
    await page.waitForFunction(() => document.querySelector("#card").dataset.glassTier === "refract");
  }
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
  await page.waitForFunction(() => document.querySelector("#card").dataset.glassTier === "solid");
  assert.equal(await page.$eval("#card", (e) => getComputedStyle(e).backgroundColor), "rgb(255, 255, 255)");
  await done(page);
});

test("user settings beat a forced tier", async () => {
  const page = await open("?tier=refract", { contrast: "more" });
  assert.deepEqual(await tiers(page), ["solid", "solid", "solid"]);
  await done(page);
});

test("only 8 elements refract, and destroy frees a slot and restores the element", async () => {
  const page = await open("?tier=frost");
  const r = await page.evaluate(() => {
    window.watcher.handles.forEach((h) => h.destroy());
    const restored = document.querySelector("#card").hasAttribute("data-glass-tier");
    const els = Array.from({ length: 10 }, () => { const d = document.createElement("div"); d.style.cssText = "width:80px;height:60px"; document.body.append(d); return d; });
    const hs = els.map((e) => GlassEverywhere.apply(e));
    const first = hs.map((h) => h.tier);
    hs[0].destroy();
    const again = GlassEverywhere.apply(els[9]).tier;
    const clean = els[0].getAttribute("style") + "|" + els[0].className + "|" + els[0].getAttributeNames().filter((n) => n.startsWith("data-")).join();
    return { restored, first, again, clean, filters: document.querySelectorAll("filter").length };
  });
  assert.equal(r.restored, false);
  assert.deepEqual(r.first, [...Array(8).fill("refract"), "frost", "frost"]);
  assert.equal(r.again, "refract");
  assert.match(r.clean, /^width: ?80px; ?height: ?60px;?\|\|$/);
  assert.equal(r.filters, 8);
  await done(page);
});

test("resize rebuilds once, a transform does not, and huge elements drop to frost", async () => {
  const page = await open();
  const id = () => page.$eval("#lens", (e) => e.style.backdropFilter);
  const a = await id();
  await page.$eval("#lens", (e) => { e.style.transform = "scale(1.4)"; });
  await page.waitForTimeout(80);
  assert.equal(await id(), a);
  await page.$eval("#lens", (e) => { e.style.width = "260px"; });
  await page.waitForFunction((old) => document.querySelector("#lens").style.backdropFilter !== old, a);
  assert.equal(await filters(page), 3);
  await page.$eval("#lens", (e) => { e.style.width = "1600px"; e.style.height = "1000px"; });
  await page.waitForFunction(() => document.querySelector("#lens").dataset.glassTier === "frost");
  assert.equal(await filters(page), 2);
  await page.$eval("#lens", (e) => { e.style.width = "200px"; e.style.height = "140px"; });
  await page.waitForFunction(() => document.querySelector("#lens").dataset.glassTier === "refract");
  await done(page);
});

test("attributes beat shared options, percentages work for radius, iOS Chrome is not Chromium", async () => {
  const page = await open();
  const r = await page.evaluate(() => {
    const el = document.querySelector("#lens");
    el.style.borderRadius = "50%";
    el.setAttribute("data-glass-light-angle", "10");
    el.setAttribute("data-glass-blur", "7");
    GlassEverywhere.auto("#lens", { blur: 1 });
    const id = el.style.backdropFilter.match(/#([^")]+)/)[1];
    const blur = document.getElementById(id).querySelector("feGaussianBlur").getAttribute("stdDeviation");
    Object.defineProperty(navigator, "userAgentData", { value: undefined, configurable: true });
    const as = (ua) => { Object.defineProperty(navigator, "userAgent", { value: ua, configurable: true }); return GlassEverywhere.detectTier(); };
    const safari = "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
    return { blur,
      forced: (as(safari), GlassEverywhere.apply(el, { tier: "refract" }).tier),
      ios: as("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1"),
      headless: as("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/130.0.0.0 Safari/537.36"),
      desktop: as("Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"),
      firefox: as("Mozilla/5.0 (Macintosh; rv:130.0) Gecko/20100101 Firefox/130.0") };
  });
  assert.deepEqual(r, { blur: "7", forced: "refract", ios: "refract", headless: "refract", desktop: "refract", firefox: "refract" });
  await done(page);
});

test("screenshots", async () => {
  for (const [name, query, ctx] of [["refract", "", {}], ["frost", "?tier=frost", {}], ["tint", "?tier=tint", {}], ["solid", "?tier=solid", {}], ["refract-dark", "", { colorScheme: "dark" }], ["frost-dark", "?tier=frost", { colorScheme: "dark" }]])
    for (const width of [1280, 390]) {
      const page = await open(query, { ...ctx, viewport: { width, height: 560 }, deviceScaleFactor: 2 });
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${shots}${name}-${width}.png` });
      await done(page);
    }
});
