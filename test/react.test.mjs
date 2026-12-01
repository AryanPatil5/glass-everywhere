import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { Glass } from "glass-everywhere/react";

const root = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);

test("renders on the server, without a DOM or warnings, from both formats", (t) => {
  const errors = t.mock.method(console, "error", () => {});
  for (const G of [Glass, require("glass-everywhere/react").Glass]) {
    const html = renderToString(h(G, { as: "nav", variant: "clear", className: "bar", id: "x", tier: "frost", options: { bezel: 9 } }, "Hi"));
    assert.equal(html, '<nav id="x" class="glass bar" data-glass-variant="clear">Hi</nav>');
  }
  assert.equal(errors.mock.callCount(), 0);
});

test("the client directive comes first in both formats", () => {
  for (const f of ["react/index.mjs", "dist/react.cjs"]) assert.ok(readFileSync(root + f, "utf8").startsWith('"use client";'));
});

const APP = `
import { createElement as h, useState, createRef, StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server.browser";
import { Glass } from "glass-everywhere/react";
window.ref = createRef();
let renders = 0;
function App() {
  const [p, set] = useState({ show: true, variant: "regular", tier: undefined, bezel: 24, n: 0, as: "div" });
  window.set = (next) => set((old) => ({ ...old, ...next }));
  return p.show ? h(Glass, { ref: window.ref, as: p.as, id: "g", variant: p.variant, tier: p.tier, options: { bezel: p.bezel }, "data-n": p.n, style: { width: 200, height: 120 } }, "text") : null;
}
const host = document.getElementById("root");
host.innerHTML = renderToString(h(StrictMode, null, h(App)));
hydrateRoot(host, h(StrictMode, null, h(App)));
`;

let browser, code;
before(async () => {
  browser = await chromium.launch();
  const r = await build({ stdin: { contents: APP, resolveDir: root }, bundle: true, write: false, format: "iife", define: { "process.env.NODE_ENV": '"development"' }, logLevel: "error" });
  code = r.outputFiles[0].text;
});
after(() => browser.close());

test("hydrates, updates and cleans up in the browser under StrictMode", async () => {
  const page = await browser.newPage();
  const problems = [];
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(String(e)));
  await page.setContent('<body style="background:linear-gradient(red,blue)"><div id="root"></div>');
  await page.addStyleTag({ path: root + "skills/glass-everywhere/scripts/glass.css" });
  await page.addScriptTag({ content: code });
  const state = () => page.evaluate(() => {
    const el = document.getElementById("g");
    return { tag: el && el.tagName, tier: el && el.dataset.glassTier, variant: el && el.dataset.glassVariant, bf: el && el.style.backdropFilter, filters: document.querySelectorAll("filter").length, ref: window.ref.current === el };
  });
  await page.waitForSelector('#g[data-glass-tier="refract"]');
  const first = await state();
  assert.equal(first.filters, 1);
  assert.ok(first.ref);

  const step = async (next) => { await page.evaluate((n) => window.set(n), next); await page.waitForTimeout(60); return state(); };
  const same = await step({ n: 1 });
  assert.equal(same.bf, first.bf, "an unrelated render must not rebuild");
  const bezel = await step({ bezel: 12 });
  assert.notEqual(bezel.bf, first.bf);
  assert.equal(bezel.filters, 1);
  assert.equal((await step({ variant: "clear" })).variant, "clear");
  const frost = await step({ tier: "frost" });
  assert.deepEqual([frost.tier, frost.filters, frost.variant, frost.bf], ["frost", 0, "clear", ""]);
  const nav = await step({ tier: undefined, as: "nav" });
  assert.deepEqual([nav.tag, nav.tier, nav.filters, nav.ref], ["NAV", "refract", 1, true]);

  await page.emulateMedia({ contrast: "more" });
  await page.waitForSelector('#g[data-glass-tier="solid"]');
  await page.emulateMedia({ contrast: null });
  await page.waitForSelector('#g[data-glass-tier="refract"]');

  assert.equal((await step({ show: false })).filters, 0);
  assert.deepEqual(problems, []);
  await page.close();
});
