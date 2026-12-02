import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium, webkit } from "playwright";
import { serve } from "./tools/serve.mjs";

// The copy engine is what Safari uses. Forcing it in Chromium lets it be compared with native refraction.
const root = fileURLToPath(new URL("..", import.meta.url));
let browser, server;
before(async () => { server = await serve(root); browser = await chromium.launch(); });
after(async () => { await browser.close(); server.close(); });
async function open() {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  page.problems = [];
  page.on("console", (m) => m.type() === "error" && page.problems.push(m.text()));
  page.on("pageerror", (e) => page.problems.push(String(e)));
  await page.goto(server.url + "/test/pages/copy.html");
  return page;
}
const apply = (page, options) => page.evaluate((o) => { window.h = GlassEverywhere.apply(document.getElementById("one"), o); return h.tier; }, options);
const COPY = { engine: "copy", source: "#back" };
const done = async (page) => { assert.deepEqual(page.problems, []); await page.close(); };
const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));

test("looks the same as native refraction", async () => {
  const page = await open();
  for (const options of [{ variant: "clear", profile: "circle", bezel: 50, thickness: 90 }, { variant: "regular", bezel: 30 }]) {
    const shot = async (extra) => {
      // The whole scene is the native backdrop, so copy the part that is behind.
      await page.evaluate(() => { document.querySelector(".back").style.background = getComputedStyle(document.querySelector(".scene")).background; });
      await apply(page, { ...options, ...extra });
      await frames(page);
      await page.waitForTimeout(150);
      return (await page.screenshot({ clip: { x: 160, y: 120, width: 320, height: 200 } })).toString("base64");
    };
    const a = await shot({}), b = await shot(COPY);
    const diff = await page.evaluate(async ([a, b]) => {
      const px = async (s) => { const i = new Image(); i.src = "data:image/png;base64," + s; await i.decode(); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const x = c.getContext("2d"); x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
      const [p, q] = [await px(a), await px(b)];
      let sum = 0;
      for (let i = 0; i < p.length; i++) sum += Math.abs(p[i] - q[i]);
      return sum / p.length;
    }, [a, b]);
    assert.ok(diff < 3, `mean difference ${diff.toFixed(2)} of 255 (${options.variant})`);
  }
  await done(page);
});

test("needs a source, and only copies where it should", async () => {
  const page = await open();
  assert.equal(await apply(page, COPY), "refract");
  assert.equal(await page.getAttribute("#one", "data-glass-engine"), "copy");
  for (const source of [undefined, "#missing", "###", "#one", "body"]) {
    await apply(page, { engine: "copy", source });
    assert.equal(await page.locator("[data-glass-copy]").count(), 0, String(source));
  }
  await apply(page, { source: "#back" });
  assert.equal(await page.getAttribute("#one", "data-glass-engine"), "backdrop", "Chromium doesn't need a copy");
  await apply(page, { ...COPY, tier: "frost" });
  assert.equal(await page.locator("[data-glass-copy]").count(), 0);
  await done(page);
});

test("WebKit refracts with a source and keeps frost without one", async () => {
  const page = await open();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "userAgentData", { value: undefined });
    Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1" });
    Object.defineProperty(navigator, "vendor", { value: "Apple Computer, Inc." });
  });
  assert.equal(await apply(page, { source: "#back" }), "refract");
  assert.equal(await apply(page, { source: "#back", tier: "refract" }), "refract");
  assert.equal(await apply(page, {}), "frost");
  assert.equal(await apply(page, { source: "#back", engine: "backdrop" }), "frost");
  await done(page);
});

test("copies are inert: no ids, names, focus or duplicated state", async () => {
  const page = await open();
  await apply(page, COPY);
  const r = await page.evaluate(() => {
    const box = document.querySelector("[data-glass-copy]");
    return { ids: box.querySelectorAll("[id], [name]").length, inert: box.inert, hidden: box.getAttribute("aria-hidden"), checked: document.querySelector("#back input").checked, text: document.querySelector("#one").innerText.trim().split("\n").length };
  });
  assert.deepEqual([r.ids, r.inert, r.hidden, r.checked], [0, true, "true", true]);
  await done(page);
});

test("follows movement, scrolling, resizing and changes to the source", async () => {
  const page = await open();
  await apply(page, COPY);
  const offset = () => page.evaluate(() => {
    const c = document.querySelector("[data-glass-copy] > div > *").getBoundingClientRect(), s = document.querySelector("#back").getBoundingClientRect();
    return Math.max(Math.abs(c.left - s.left), Math.abs(c.top - s.top));
  });
  assert.ok((await offset()) < 0.2);
  await page.evaluate(() => { document.querySelector("#one").style.transform = "translate(70px, 33px)"; });
  await frames(page);
  assert.ok((await offset()) < 0.2, "moved");
  await page.evaluate(() => { document.querySelector("#one").style.position = "fixed"; scrollTo(0, 140); });
  await frames(page);
  assert.ok((await offset()) < 0.2, "scrolled");
  await page.evaluate(() => { document.querySelector("#one").style.position = "absolute"; scrollTo(0, 0); document.querySelector("#dot").style.background = "rgb(1, 2, 3)"; });
  await frames(page);
  assert.equal(await page.$eval("[data-glass-copy] i", (e) => e.style.background), "rgb(1, 2, 3)");
  const filter = () => page.$eval("[data-glass-copy] > div", (e) => e.style.filter);
  const before = await filter();
  await page.$eval("#one", (e) => { e.style.width = "280px"; });
  await page.waitForFunction((b) => document.querySelector("[data-glass-copy] > div").style.filter !== b, before);
  assert.equal(await page.locator("[data-glass-copy]").count(), 1);
  await page.$eval("#one", (e) => { e.textContent = "new"; });
  await frames(page);
  assert.equal(await page.locator("[data-glass-copy]").count(), 1, "survives its parent's children being replaced");
  await done(page);
});

test("destroy restores the element, and user settings remove the copy", async () => {
  const page = await open();
  await page.$eval("#one", (e) => { e.style.position = ""; e.style.cssText = ""; });
  const clean = await page.$eval("#one", (e) => e.outerHTML);
  await apply(page, COPY);
  await page.evaluate(() => h.destroy());
  assert.equal((await page.$eval("#one", (e) => e.outerHTML)).replace(' style=""', "").replace(' class="one"', ""), clean.replace(' style=""', "").replace(' class="one"', ""));
  assert.equal(await page.locator("filter").count(), 0);
  await apply(page, COPY);
  await page.evaluate(() => { window.w = GlassEverywhere.watch([h], null); });
  await page.emulateMedia({ contrast: "more" });
  await page.waitForSelector('#one[data-glass-tier="solid"]');
  assert.equal(await page.locator("[data-glass-copy]").count(), 0);
  assert.equal(await page.getAttribute("#one", "data-glass-engine"), null);
  await done(page);
});

test("real WebKit draws a bending copy", async () => {
  const wk = await webkit.launch();
  const render = async (b, options) => {
    const page = await b.newPage({ viewport: { width: 800, height: 600 } });
    await page.goto(server.url + "/test/pages/copy.html");
    await page.evaluate((o) => {
      document.querySelector(".back").style.background = getComputedStyle(document.querySelector(".scene")).background;
      document.querySelector("#one").textContent = "";
      document.querySelectorAll("#back input, #back span").forEach((n) => n.remove());
      GlassEverywhere.apply(document.getElementById("one"), o);
    }, options);
    await page.waitForTimeout(600);
    const png = await page.screenshot({ clip: { x: 160, y: 120, width: 320, height: 200 } });
    await page.close();
    return png.toString("base64");
  };
  const lens = { variant: "clear", profile: "circle", bezel: 50, thickness: 90 };
  const native = await render(browser, lens);
  const copy = await render(wk, { ...lens, source: "#back" });
  const flat = await render(wk, { ...lens, tier: "frost" });
  await wk.close();
  if (process.env.SAVE_SHOTS) for (const [n, b] of [["native", native], ["copy", copy], ["flat", flat]]) (await import("node:fs")).writeFileSync(`${root}test-results/wk-${n}.png`, Buffer.from(b, "base64"));
  const page = await browser.newPage();
  const [toNative, toFlat] = await page.evaluate(async ([a, b, c]) => {
    const px = async (s) => { const i = new Image(); i.src = "data:image/png;base64," + s; await i.decode(); const k = document.createElement("canvas"); k.width = i.width; k.height = i.height; const x = k.getContext("2d"); x.drawImage(i, 0, 0); return x.getImageData(0, 0, k.width, k.height).data; };
    const [p, q, r] = [await px(a), await px(b), await px(c)];
    const diff = (u, v) => { let s = 0; for (let i = 0; i < u.length; i++) s += Math.abs(u[i] - v[i]); return s / u.length; };
    return [diff(p, q), diff(r, q)];
  }, [native, copy, flat]);
  await page.close();
  // WebKit's feDisplacementMap is weaker than Chromium's, so this only checks
  // that the copy is drawn, lined up, and really bends (unlike frost).
  assert.ok(toFlat > 6, `WebKit copy looks like frost: ${toFlat.toFixed(2)} of 255 from it`);
  assert.ok(toNative < 45, `WebKit copy is far from native: ${toNative.toFixed(2)} of 255`);
});
