import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium, webkit, firefox } from "playwright";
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

test("finds what is behind when no usable source is named, and only copies where it should", async () => {
  const page = await open();
  assert.equal(await apply(page, COPY), "refract");
  assert.equal(await page.getAttribute("#one", "data-glass-engine"), "copy");
  assert.equal(await page.evaluate(() => h.source.id), "back");
  // The shared scene, which paints the stripes, not the transparent layer on top of it.
  for (const source of [undefined, "#missing", "###", "#one", "body"]) {
    assert.equal(await apply(page, { engine: "copy", source }), "refract", String(source));
    assert.equal(await page.locator("[data-glass-copy]").count(), 1, String(source));
    assert.equal(await page.evaluate(() => h.source.className), "scene", String(source));
  }
  assert.equal(await apply(page, { engine: "copy", source: "none" }), "frost");
  assert.equal(await page.locator("[data-glass-copy]").count(), 0);
  // Off screen there is nothing to copy yet: frost, then refract once it scrolls into view.
  await page.evaluate(() => { document.querySelector(".scene").style.top = "900px"; });
  assert.equal(await apply(page, { engine: "copy" }), "frost");
  await page.evaluate(() => scrollTo(0, 900));
  await page.waitForFunction(() => h.tier === "refract" && h.source && h.source.className === "scene");
  await page.evaluate(() => { document.querySelector(".scene").style.top = "0px"; scrollTo(0, 0); });
  await apply(page, { source: "#back" });
  assert.equal(await page.getAttribute("#one", "data-glass-engine"), "backdrop", "Chromium doesn't need a copy");
  await apply(page, { ...COPY, tier: "frost" });
  assert.equal(await page.locator("[data-glass-copy]").count(), 0);
  await done(page);
});

test("WebKit refracts with or without a named source", async () => {
  const page = await open();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "userAgentData", { value: undefined });
    Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1" });
    Object.defineProperty(navigator, "vendor", { value: "Apple Computer, Inc." });
  });
  assert.equal(await apply(page, { source: "#back" }), "refract");
  assert.equal(await apply(page, { source: "#back", tier: "refract" }), "refract");
  assert.equal(await apply(page, {}), "refract");
  assert.equal(await page.getAttribute("#one", "data-glass-engine"), "copy");
  assert.equal(await apply(page, { source: "none" }), "frost");
  // WebKit paints nothing for backdrop-filter: url(), so that engine can't refract there.
  assert.equal(await apply(page, { source: "#back", engine: "backdrop" }), "frost");
  await done(page);
});

test("copies are inert: no ids, names, focus or duplicated state", async () => {
  const page = await open();
  await apply(page, COPY);
  const r = await page.evaluate(() => {
    const box = document.querySelector("[data-glass-copy]");
    return { ids: h.copy.querySelectorAll("[id], [name]").length, inert: box.inert, hidden: box.getAttribute("aria-hidden"), checked: document.querySelector("#back input").checked,
      // Out of reach of the page's own queries.
      found: document.querySelectorAll("#back, #back input, i, span").length, shadow: box.firstChild.shadowRoot, inside: box.contains(h.copy) };
  });
  assert.deepEqual([r.ids, r.inert, r.hidden, r.checked, r.found, r.shadow, r.inside], [0, true, "true", true, 4, null, false]);
  assert.equal(await page.locator("input").count(), 1, "Playwright doesn't see the copy either");
  await done(page);
});

test("follows movement, scrolling, resizing and changes to the source", async () => {
  const page = await open();
  await apply(page, COPY);
  const offset = () => page.evaluate(() => {
    const c = h.copy.getBoundingClientRect(), s = document.querySelector("#back").getBoundingClientRect();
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
  assert.equal(await page.evaluate(() => h.copy.querySelector("i").style.background), "rgb(1, 2, 3)");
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

for (const [name, type] of [["WebKit", webkit], ["Firefox", firefox]])
test(`real ${name} bends a copy of what is behind, with no source named`, async () => {
  const other = await type.launch();
  const render = async (b, options) => {
    const page = await b.newPage({ viewport: { width: 800, height: 600 } });
    await page.goto(server.url + "/test/pages/copy.html");
    await page.evaluate((o) => {
      document.querySelector("#one").textContent = "";
      document.querySelectorAll("#back input, #back span").forEach((n) => n.remove());
      window.h = GlassEverywhere.apply(document.getElementById("one"), o);
    }, options);
    await page.waitForTimeout(600);
    const engine = await page.getAttribute("#one", "data-glass-engine");
    const png = await page.screenshot({ clip: { x: 160, y: 120, width: 320, height: 200 } });
    await page.close();
    return [png.toString("base64"), engine];
  };
  const lens = { variant: "clear", profile: "circle", bezel: 50, thickness: 90 };
  const [native] = await render(browser, lens);
  const [copy, engine] = await render(other, lens);
  const [flat] = await render(other, { ...lens, tier: "frost" });
  await other.close();
  assert.equal(engine, "copy");
  if (process.env.SAVE_SHOTS) for (const [n, b] of [["native", native], ["copy", copy], ["flat", flat]]) (await import("node:fs")).writeFileSync(`${root}test-results/${name}-${n}.png`, Buffer.from(b, "base64"));
  const page = await browser.newPage();
  const [toNative, toFlat] = await page.evaluate(async ([a, b, c]) => {
    const px = async (s) => { const i = new Image(); i.src = "data:image/png;base64," + s; await i.decode(); const k = document.createElement("canvas"); k.width = i.width; k.height = i.height; const x = k.getContext("2d"); x.drawImage(i, 0, 0); return x.getImageData(0, 0, k.width, k.height).data; };
    const [p, q, r] = [await px(a), await px(b), await px(c)];
    const diff = (u, v) => { let s = 0; for (let i = 0; i < u.length; i++) s += Math.abs(u[i] - v[i]); return s / u.length; };
    return [diff(p, q), diff(r, q)];
  }, [native, copy, flat]);
  await page.close();
  // Playwright's WebKit bends more weakly than Chromium or Safari, so this
  // checks that the copy is drawn, lined up, and really bends (unlike frost).
  assert.ok(toFlat > 6, `${name} copy looks like frost: ${toFlat.toFixed(2)} of 255 from it`);
  assert.ok(toNative < 45, `${name} copy is far from native: ${toNative.toFixed(2)} of 255`);
});

for (const [name, type] of [["WebKit", webkit], ["Firefox", firefox]])
test(`a fixed bar refracts in ${name} and follows the section under it`, async () => {
  const other = await type.launch();
  try {
    const page = await other.newPage({ viewport: { width: 900, height: 600 } });
    const problems = [];
    page.on("pageerror", (e) => problems.push(String(e)));
    await page.goto(server.url + "/test/pages/nav.html");
    const under = () => page.evaluate(() => h[0].tier + " " + (h[0].source ? h[0].source.textContent : "none"));
    await page.waitForFunction(() => h[0].source, null, { timeout: 5000 });
    assert.equal(await under(), "refract One");
    // In steps, as a person scrolls, so the bar passes over the edge between sections.
    for (let y = 150; y <= 900; y += 150) {
      await page.evaluate((y) => scrollTo(0, y), y);
      await page.waitForTimeout(80);
    }
    await page.waitForFunction(() => h[0].source && h[0].source.textContent === "Two", null, { timeout: 5000 });
    assert.equal(await under(), "refract Two");
    assert.deepEqual(problems, []);
  } finally {
    await other.close();
  }
});
