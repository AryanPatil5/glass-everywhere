import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { serve } from "./tools/serve.mjs";
import { audit } from "../skills/glass-everywhere/scripts/audit.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const shots = root + "test-results/site/";
let browser, server;
before(async () => {
  execFileSync(process.execPath, [root + "tools/build-site.mjs"]);
  mkdirSync(shots, { recursive: true });
  server = await serve(root + "_site");
  browser = await chromium.launch();
});
after(async () => { await browser.close(); server.close(); });

async function open(query = "", context = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, ...context });
  page.problems = [];
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && page.problems.push(m.text()));
  page.on("pageerror", (e) => page.problems.push(String(e)));
  page.on("response", (r) => r.status() >= 400 && page.problems.push(`${r.status()} ${r.url()}`));
  await page.goto(server.url + "/" + query);
  return page;
}
const tier = (page, id) => page.$eval(id, (e) => e.dataset.glassTier);
const filters = (page) => page.$$eval("[data-glass-filters] filter", (f) => f.length);
const done = async (page) => { assert.deepEqual(page.problems, []); await page.close(); };
async function nearPlayground(page) {
  await page.$eval("#playground", (e) => e.scrollIntoView({ behavior: "instant" }));
  await page.waitForSelector("#lens[data-glass-tier]");
}

test("auto: refract, right badge and filter counts, lazy playground", async () => {
  const page = await open();
  assert.equal(await tier(page, "#hero-glass"), "refract");
  assert.equal(await page.textContent("#badge"), "You're seeing: refract (Chromium)");
  await nearPlayground(page);
  assert.equal(await tier(page, "#lens"), "refract");
  assert.equal(await filters(page), 4);
  await done(page);
});

test("?tier=frost: frost everywhere, no filters", async () => {
  const page = await open("?tier=frost");
  await nearPlayground(page);
  for (const id of ["#bar", "#hero-glass", "#lens", "#card"]) assert.equal(await tier(page, id), "frost");
  assert.equal(await page.textContent("#badge"), "You're seeing: frost (Safari/Firefox)");
  assert.equal(await filters(page), 0);
  await done(page);
});

test("more contrast: solid, even when a tier is chosen", async () => {
  const page = await open("", { contrast: "more" });
  assert.equal(await tier(page, "#hero-glass"), "solid");
  assert.equal(await page.textContent("#badge"), "You're seeing: solid (reduce transparency on)");
  await page.click('[data-tier="refract"]');
  assert.equal(await tier(page, "#hero-glass"), "solid");
  assert.match(await page.textContent("#tier-note"), /stays solid/);
  assert.equal(await filters(page), 0);
  await done(page);
});

test("the tier switcher re-applies the hero", async () => {
  const page = await open();
  for (const t of ["frost", "tint", "solid", "refract"]) {
    await page.click(`[data-tier="${t}"]`);
    assert.equal(await tier(page, "#hero-glass"), t);
    assert.equal(await page.textContent("#badge"), `You're seeing: ${t} (chosen below)`);
    assert.equal(await page.getAttribute(`[data-tier="${t}"]`, "aria-pressed"), "true");
  }
  await done(page);
});

test("playground: code follows controls, size sliders rebuild on release only", async () => {
  const page = await open();
  await nearPlayground(page);
  const js = () => page.textContent("#code-js");
  const filter = (id) => page.$eval(id, (e) => e.style.backdropFilter);
  assert.match(await js(), /variant: "clear"[\s\S]*bezel: 40/);
  const before = await filter("#lens");
  await page.$eval("#c-bezel", (e) => { e.value = 52; e.dispatchEvent(new Event("input", { bubbles: true })); });
  assert.match(await js(), /bezel: 52/);
  assert.equal(await page.textContent("#o-bezel"), "52px");
  await page.waitForTimeout(60);
  assert.equal(await filter("#lens"), before, "no rebuild while dragging");
  await page.$eval("#c-bezel", (e) => e.dispatchEvent(new Event("change", { bubbles: true })));
  assert.notEqual(await filter("#lens"), before);

  await page.$eval("#c-radius", (e) => { e.value = 20; e.dispatchEvent(new Event("change", { bubbles: true })); });
  assert.match(await page.textContent("#code-html"), /--glass-radius: 20px/);
  assert.equal(await page.$eval("#lens", (e) => getComputedStyle(e).borderTopLeftRadius), "20px");

  await page.selectOption("#c-variant", "regular");
  assert.equal(await page.getAttribute("#lens", "data-glass-variant"), "regular");
  assert.equal(await page.textContent("#o-blur"), "6px");
  await page.click("text=Card >> nth=0");
  await page.check('[value="card"]', { force: true });
  assert.match(await js(), /getElementById\("card"\)/);
  assert.match(await js(), /apply\(el\);/, "defaults need no options");
  await page.click("text=Reset");
  await page.check('[value="lens"]', { force: true });
  assert.match(await js(), /bezel: 40/);
  await done(page);
});

test("playground: the copied code runs and gives the same options", async () => {
  const page = await open();
  await nearPlayground(page);
  const html = await page.textContent("#code-html"), js = await page.textContent("#code-js");
  const copy = await browser.newPage();
  await copy.route("**/glass/*", async (route) => route.fulfill({ response: await copy.request.get(server.url + new URL(route.request().url()).pathname) }));
  await copy.route("**/run.html", (route) => route.fulfill({ contentType: "text/html", body: `${html}<script>${js}</script>` }));
  await copy.goto(server.url + "/run.html");
  assert.equal(await copy.$eval("#lens", (e) => e.dataset.glassTier + e.dataset.glassVariant), "refractclear");
  assert.equal(await copy.$eval("#lens", (e) => e.clientHeight), 150);
  await copy.close();
  await done(page);
});

test("playground: pieces move by pointer and keyboard without rebuilding, and stay inside", async () => {
  const page = await open();
  await nearPlayground(page);
  const at = () => page.$eval("#lens", (e) => [e.style.transform, e.style.backdropFilter]);
  const [p0, f0] = await at();
  const box = await page.locator("#lens").boundingBox();
  await page.mouse.move(box.x + 100, box.y + 70);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, box.y + 120, { steps: 4 });
  await page.mouse.up();
  const [p1, f1] = await at();
  assert.notEqual(p1, p0);
  assert.equal(f1, f0);
  await page.focus("#lens");
  await page.keyboard.press("ArrowLeft");
  assert.notEqual((await at())[0], p1);
  for (let i = 0; i < 60; i++) await page.keyboard.press("Shift+ArrowLeft");
  assert.match((await at())[0], /translate\(0px,/);
  await done(page);
});

test("labels, headings, no horizontal scroll, no layout shift", async () => {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    await page.addInitScript(() => { window.shift = 0; new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.shift += e.value))).observe({ type: "layout-shift", buffered: true }); });
    await page.goto(server.url);
    const height = await page.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y < height; y += 500) { await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), y); await page.waitForTimeout(40); }
    const r = await page.evaluate(() => ({
      shift: window.shift,
      overflow: document.documentElement.scrollWidth - innerWidth,
      unnamed: [...document.querySelectorAll("button, a, input, select, textarea")].filter((e) => !(e.textContent.trim() || e.getAttribute("aria-label") || (e.labels && e.labels.length))).map((e) => e.outerHTML),
      noAlt: document.querySelectorAll("img:not([alt])").length,
      h1: document.querySelectorAll("h1").length,
    }));
    assert.ok(r.shift < 0.01, `layout shift ${r.shift} at ${width}`);
    assert.ok(r.overflow <= 0, `overflow ${r.overflow} at ${width}`);
    assert.deepEqual(r.unnamed, []);
    assert.equal(r.noAlt, 0);
    assert.equal(r.h1, 1);
    await page.close();
  }
});

test("the built site passes its own audit", () => {
  for (const dir of ["site", "_site"]) {
    const { summary, findings } = audit(root + dir);
    assert.deepEqual([summary.error, summary.warn], [0, 0], JSON.stringify(findings));
  }
});

test("screenshots", async () => {
  for (const width of [1280, 390])
    for (const [name, query, context] of [["refract", "", {}], ["frost", "?tier=frost", {}], ["solid", "", { contrast: "more" }], ["dark", "", { colorScheme: "dark" }]]) {
      const page = await open(query, { viewport: { width, height: 800 }, ...context });
      const height = await page.evaluate(() => document.body.scrollHeight);
      for (let y = 0; y < height; y += 400) { await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), y); await page.waitForTimeout(30); }
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await page.waitForTimeout(120);
      await page.screenshot({ path: `${shots}${name}-${width}-top.png` });
      await page.screenshot({ path: `${shots}${name}-${width}-full.png`, fullPage: true });
      await nearPlayground(page);
      await page.$eval(".bench", (e) => scrollBy({ top: e.getBoundingClientRect().top - 90, behavior: "instant" }));
      await page.waitForTimeout(120);
      await page.screenshot({ path: `${shots}${name}-${width}-play.png` });
      await done(page);
    }
});
