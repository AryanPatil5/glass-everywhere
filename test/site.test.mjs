import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { serve } from "./tools/serve.mjs";
import { checkContrast, formatRatio } from "../skills/glass-everywhere/scripts/contrast-core.mjs";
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
  assert.equal(await page.textContent("#badge"), "You're seeing: frost (this browser)");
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

test("Safari refracts the hero and the bar with no source named, and frost fades controls that can't work", async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(String(e)));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgentData", { value: undefined });
    Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15" });
  });
  await page.goto(server.url);
  await page.click('[data-tier="refract"]');
  for (const id of ["#hero-glass", "#bar"]) {
    assert.equal(await tier(page, id), "refract", id);
    assert.equal(await page.getAttribute(id, "data-glass-engine"), "copy", id);
  }
  assert.equal(await page.textContent("#badge"), "You're seeing: refract (chosen below)");
  assert.match(await page.textContent("#tier-note"), /Safari and Firefox bend a live copy/);
  await page.goto(server.url + "?tier=frost");
  await nearPlayground(page);
  assert.equal(await filters(page), 0);
  for (const id of ["bezel", "thickness", "ior", "specular", "lightAngle", "profile"]) assert.ok(await page.isDisabled("#c-" + id), id);
  for (const id of ["blur", "saturation", "radius", "variant"]) assert.ok(await page.isEnabled("#c-" + id), id);
  assert.ok(await page.isVisible("#control-note"));
  assert.equal(await page.textContent("#o-blur"), "3px");
  await page.fill("#c-blur", "9");
  await page.waitForFunction(() => getComputedStyle(document.querySelector("#lens")).backdropFilter.includes("blur(9px)"));
  assert.match(await page.textContent("#code-html"), /--glass-blur: 9px/);
  await done(page);
});

test("the badge names the real engine, including Chrome on iOS", async () => {
  const as = async (ua, vendor) => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.addInitScript(([ua, vendor]) => {
      Object.defineProperty(navigator, "userAgentData", { value: undefined });
      Object.defineProperty(navigator, "userAgent", { value: ua });
      Object.defineProperty(navigator, "vendor", { value: vendor });
    }, [ua, vendor]);
    await page.goto(server.url);
    const text = await page.textContent("#badge");
    await page.close();
    return text;
  };
  const ios = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  assert.equal(await as(`${ios} CriOS/140.0 Mobile/15E148 Safari/604.1`, "Apple Computer, Inc."), "You're seeing: refract (Chrome on iOS, which uses Safari's engine)");
  assert.equal(await as(`${ios} Version/26.0 Mobile/15E148 Safari/604.1`, "Apple Computer, Inc."), "You're seeing: refract (Safari on iOS)");
  assert.equal(await as("Mozilla/5.0 (Macintosh; rv:140.0) Gecko/20100101 Firefox/140.0", ""), "You're seeing: refract (Firefox)");
});

test("contrast checker shows correct results", async () => {
  const page = await open();
  const rows = () => page.$$eval("#k-rows li strong", (e) => e.map((x) => x.textContent));
  const verdict = () => page.textContent("#k-verdict");
  const expected = checkContrast({ fg: "#0b0b0f", fill: "rgb(255 255 255 / .55)", backgrounds: "white,black,#1f4bff" });
  assert.deepEqual(await rows(), expected.rows.map((r) => `${formatRatio(r.ratio)}:1 PASS`));
  assert.match(await verdict(), /^PASS\. Worst case 5\.86:1 over black .*Minimum fill opacity that passes: 0\.48\.$/);
  await page.fill("#k-alpha", "0.2");
  assert.match(await verdict(), /^FAIL/);
  assert.equal(await page.getAttribute("#k-verdict", "data-state"), "fail");
  assert.equal(await page.$eval("#k-rows li:nth-child(2) strong", (e) => e.className), "fail");
  assert.match((await rows())[1], /FAIL$/);
  await page.fill("#k-fg", "#888");
  await page.fill("#k-fill", "rgb(128, 128, 128)");
  assert.match(await verdict(), /No opacity of this fill passes/);
  await page.fill("#k-bg", "white, rgb(1, 2, 3)");
  assert.equal((await rows()).length, 2);
  await page.fill("#k-fg", "nope");
  assert.match(await verdict(), /Can't read color "nope"/);
  assert.equal((await rows()).length, 0);
  await done(page);
});

test("platform tabs work by click and keyboard", async () => {
  const page = await open();
  const visible = () => page.$$eval(".panel", (p) => p.filter((e) => !e.hidden).map((e) => e.id));
  assert.deepEqual(await visible(), ["panel-web"]);
  await page.click("#tab-flutter");
  assert.deepEqual(await visible(), ["panel-flutter"]);
  await page.keyboard.press("ArrowRight");
  assert.deepEqual(await visible(), ["panel-compose"]);
  await page.keyboard.press("ArrowRight");
  assert.deepEqual(await visible(), ["panel-web"]);
  assert.equal(await page.evaluate(() => document.activeElement.id), "tab-web");
  await done(page);
});

test("without JavaScript every recipe and the glass fallback still show", async () => {
  const page = await open("", { javaScriptEnabled: false });
  assert.equal(await page.locator(".panel").count(), 5);
  for (const p of await page.locator(".panel").all()) assert.ok(await p.isVisible());
  await done(page);
});

test("copy buttons copy", async () => {
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();
  await page.goto(server.url);
  await page.click('[data-copy="i-npm"]');
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "npm i glass-everywhere");
  assert.equal(await page.textContent("#copied"), "Copied");
  assert.equal(await page.$$eval("[data-copy]", (b) => b.filter((x) => !document.getElementById(x.dataset.copy)).length), 0);
  await context.close();
});

test("CDN paths, sample output and rule list match the real thing", async () => {
  const page = await open();
  const pkg = JSON.parse(readFileSync(root + "package.json"));
  const cdn = [...(await page.textContent("#i-cdn")).matchAll(/npm\/glass-everywhere@([\d.]+)\/([^"]+)/g)];
  assert.equal(cdn.length, 2);
  for (const [, version, path] of cdn) {
    assert.equal(version, pkg.version);
    assert.ok(existsSync(root + path) && pkg.files.some((f) => path.startsWith(f)), path);
  }
  const { stdout } = spawnSync(process.execPath, [root + "skills/glass-everywhere/scripts/audit.mjs", root + "test/fixtures/bad"], { encoding: "utf8" });
  const sample = (await page.textContent("#sample")).split("\n\n").slice(1);
  for (const part of sample) assert.ok(stdout.includes(part.trim()), part);
  const listed = await page.$$eval(".rules dt", (e) => e.map((x) => x.textContent).sort());
  assert.deepEqual(listed, [...new Set(audit(root + "test/fixtures/bad").findings.map((f) => f.rule))].sort());
  await done(page);
});

test("meta tags are complete and og.png is 1200x630", async () => {
  const page = await open();
  const meta = await page.$$eval("meta[name], meta[property]", (m) => Object.fromEntries(m.map((e) => [e.getAttribute("name") || e.getAttribute("property"), e.content])));
  const home = "https://aryanpatil5.github.io/glass-everywhere/";
  for (const k of ["description", "theme-color", "og:title", "og:description", "og:type", "og:image:alt", "twitter:title", "twitter:description"]) assert.ok(meta[k], k);
  assert.equal(await page.getAttribute("link[rel=canonical]", "href"), home);
  assert.equal(meta["og:url"], home);
  assert.equal(meta["og:image"], home + "og.png");
  assert.equal(meta["twitter:image"], home + "og.png");
  assert.equal(meta["twitter:card"], "summary_large_image");
  const png = readFileSync(root + "_site/og.png");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  await done(page);
});

test("labels, headings, no horizontal scroll, no layout shift", async () => {
  // The wide font stands in for systems whose default font is wider than this one's.
  for (const [width, font] of [[1280], [390], [1280, "Verdana"], [390, "Verdana"]]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    if (font) await page.route("**/site.css", async (route) => {
      const body = (await (await route.fetch()).text()).replace("--sans: system-ui", `--sans: ${font}`);
      return route.fulfill({ contentType: "text/css", body });
    });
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
    assert.ok(r.shift < 0.01, `layout shift ${r.shift} at ${width} ${font || ""}`);
    assert.ok(r.overflow <= 0, `overflow ${r.overflow} at ${width} ${font || ""}`);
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
