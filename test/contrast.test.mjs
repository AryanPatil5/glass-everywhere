import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseColor, splitColors, contrastRatio, checkContrast, formatRatio } from "../skills/glass-everywhere/scripts/contrast-core.mjs";

const cli = fileURLToPath(new URL("../skills/glass-everywhere/scripts/contrast.mjs", import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });

test("parses every supported color syntax", () => {
  const same = (c, r, g, b, a = 1) => {
    const p = parseColor(c);
    for (const [k, v] of Object.entries({ r, g, b, a })) assert.ok(Math.abs(p[k] - v) < 0.01, `${c} ${k}=${p[k]}`);
  };
  same("#f80", 255, 136, 0);
  same("#f808", 255, 136, 0, 0.5333);
  same("#FF8800", 255, 136, 0);
  same("#ff880080", 255, 136, 0, 0.502);
  same("rgb(1, 2, 3)", 1, 2, 3);
  same("rgba(1,2,3,.25)", 1, 2, 3, 0.25);
  same("rgb(1 2 3 / 40%)", 1, 2, 3, 0.4);
  same("rgb(100% 0% 50% / .5)", 255, 0, 127.5, 0.5);
  same("white", 255, 255, 255);
  same("black", 0, 0, 0);
  same("transparent", 0, 0, 0, 0);
  for (const bad of ["#12", "#12345", "hsl(1 2% 3%)", "red", "rgb(1 2)", "rgb(1 2 3 4)", "rgb(a b c)", "rgb(1 2 3 / 1 / 1)", "constructor", ""])
    assert.throws(() => parseColor(bad), /Can't read color/, bad);
});

test("splits backgrounds outside parentheses only", () => {
  assert.deepEqual(splitColors("white, rgb(1, 2, 3) ,#000,"), ["white", "rgb(1, 2, 3)", "#000"]);
});

test("known WCAG ratios", () => {
  const c = (a, b) => contrastRatio(parseColor(a), parseColor(b));
  assert.equal(c("white", "black"), 21);
  assert.equal(formatRatio(c("#777", "white")), "4.47");
  assert.equal(formatRatio(c("#767676", "white")), "4.54");
  assert.equal(formatRatio(4.499), "4.49");
});

test("translucent text is composited over the surface", () => {
  const r = checkContrast({ fg: "rgb(0 0 0 / .5)", fill: "white", backgrounds: ["black"] });
  assert.equal(formatRatio(r.worst.ratio), formatRatio(contrastRatio(parseColor("rgb(127.5 127.5 127.5)"), parseColor("white"))));
});

test("minimum opacity is the tightest passing step", () => {
  const at = (a) => checkContrast({ fg: "#0b0b0f", fill: `rgb(255 255 255 / ${a})`, backgrounds: "white,black" });
  assert.equal(at(0.32).pass, false);
  const min = at(0.32).minOpacity;
  assert.equal(min, 0.48);
  assert.equal(at(min).pass, true);
  assert.equal(at(min - 0.01).pass, false);
});

test("CLI pass, fail, AAA, large and bad input exit codes", () => {
  const args = ["--fg", "#0b0b0f", "--bg", "white,black"];
  const pass = run(...args, "--fill", "rgb(255 255 255 / .5)");
  assert.equal(pass.status, 0, pass.stdout + pass.stderr);
  assert.match(pass.stdout, /PASS\n$/);
  const fail = run(...args, "--fill", "rgb(255 255 255 / .2)");
  assert.equal(fail.status, 1);
  assert.match(fail.stdout, /FAIL {2}black[\s\S]*Minimum fill opacity that passes: 0.48/);
  assert.equal(run(...args, "--fill", "rgb(255 255 255 / .5)", "--level", "AAA").status, 1);
  assert.equal(run(...args, "--fill", "rgb(255 255 255 / .5)", "--level", "AAA", "--large").status, 0);
  assert.equal(run(...args, "--fill", "rgb(255 255 255 / .4)", "--large").status, 0);
  const none = run("--fg", "#888", "--fill", "rgb(128 128 128 / .5)", "--bg", "white,black");
  assert.equal(none.status, 1);
  assert.match(none.stdout, /No opacity of this fill passes/);
  for (const bad of [[], ["--fg", "red", "--fill", "#fff", "--bg", "#000"], ["--wat"], ["--fg"], [...args, "--fill", "#fff", "--level", "B"], ["--fg", "#000", "--fill", "#fff", "--bg", "#0008"]]) {
    const r = run(...bad);
    assert.equal(r.status, 2, bad.join(" "));
    assert.ok(r.stderr && !r.stderr.includes("at "), r.stderr);
  }
  assert.equal(run("--help").status, 0);
});

test("CLI --json", () => {
  const r = run("--fg=white", "--fill=rgba(20, 20, 24, .62)", "--bg=white,rgb(0, 0, 0)", "--json");
  assert.equal(r.status, 0);
  const j = JSON.parse(r.stdout);
  assert.equal(j.rows.length, 2);
  assert.equal(j.worst.background, "white");
  assert.equal(j.target, 4.5);
});

test("glass.css default regular fills pass AA over black and white in both themes", () => {
  const css = readFileSync(new URL("../skills/glass-everywhere/scripts/glass.css", import.meta.url), "utf8");
  const blocks = [...css.matchAll(/:where\(:root, :host\) \{([^}]*)\}/g)].map((m) => m[1]);
  assert.equal(blocks.length, 2);
  for (const block of blocks) {
    const get = (n) => new RegExp(`${n}:\\s*([^;]+);`).exec(block)[1];
    for (const fill of ["--glass-fill", "--glass-fill-tint", "--glass-fill-solid"]) {
      const r = checkContrast({ fg: get("--glass-fg"), fill: get(fill), backgrounds: "white,black" });
      assert.ok(r.pass, `${fill} ${get(fill)}: ${formatRatio(r.worst.ratio)}`);
    }
  }
});
