import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const glass = require("../skills/glass-everywhere/scripts/glass.js");

const base = { width: 200, height: 120, radius: 40 };
const at = (m, x, y, map = "displacement") => Array.from(m[map].slice((y * m.width + x) * 4, (y * m.width + x) * 4 + 4));

test("profiles run from 0 at the edge and stay within 0..1", () => {
  for (const [name, f] of Object.entries(glass.profiles)) {
    assert.ok(Math.abs(f(0)) < 1e-9, name);
    for (let x = 0; x <= 1; x += 0.01) assert.ok(f(x) >= 0 && f(x) <= 1 + 1e-9, `${name}(${x})`);
  }
  assert.equal(glass.profiles.squircle(1), 1);
  assert.equal(glass.profiles.circle(1), 1);
});

test("lookup matches Snell's law worked by hand", () => {
  const p = { bezel: 24, thickness: 60, ior: 1.5, profile: "circle" };
  const { shift } = glass.buildLookup(p);
  const x = 64.5 / 128;
  const u = 1 - x;
  const h = Math.sqrt(1 - u * u);
  const t1 = Math.atan((u / h) * (60 / 24));
  const want = h * 60 * Math.tan(t1 - Math.asin(Math.sin(t1) / 1.5));
  assert.ok(Math.abs(shift[64] - want) < 0.01, `${shift[64]} vs ${want}`);
});

test("ior 1 bends nothing", () => {
  const m = glass.buildMaps({ ...base, ior: 1 });
  assert.ok(m.maxShift < 1e-9);
});

test("centre is neutral, bezel samples inward", () => {
  const m = glass.buildMaps(base);
  assert.deepEqual(at(m, 100, 60), [128, 128, 128, 255]);
  assert.ok(at(m, 4, 60)[0] > 128, "left edge samples to the right");
  assert.ok(at(m, 195, 60)[0] < 128, "right edge samples to the left");
  assert.ok(at(m, 100, 4)[1] > 128, "top edge samples downward");
  assert.ok(at(m, 100, 115)[1] < 128, "bottom edge samples upward");
});

test("outside the rounded corner stays neutral and dark", () => {
  const m = glass.buildMaps(base);
  assert.deepEqual(at(m, 0, 0), [128, 128, 128, 255]);
  assert.equal(at(m, 0, 0, "rim")[3], 0);
});

test("scale decodes the strongest pixel to maxShift", () => {
  const m = glass.buildMaps(base);
  let peak = 0;
  for (let x = 0; x < 24; x++) peak = Math.max(peak, m.scale * (at(m, x, 60)[0] / 255 - 0.5));
  assert.ok(Math.abs(peak - m.maxShift) < m.maxShift * 0.02, `${peak} vs ${m.maxShift}`);
});

test("maps are mirror-symmetric", () => {
  const m = glass.buildMaps(base);
  for (let y = 0; y < m.height; y += 7)
    for (let x = 0; x < 100; x += 3) {
      const a = at(m, x, y)[0], b = at(m, m.width - 1 - x, y)[0];
      assert.ok(Math.abs(a - 128 + (b - 128)) <= 1);
    }
});

test("rim light is strongest facing the light, with a weaker back rim", () => {
  const m = glass.buildMaps({ ...base, lightAngle: -90 });
  const top = at(m, 100, 0, "rim")[3], bottom = at(m, 100, 119, "rim")[3], side = at(m, 0, 60, "rim")[3];
  assert.ok(top > bottom && bottom > 0 && side === 0, `${top} ${bottom} ${side}`);
});

test("bezel clamps to half the smaller side and no sample leaves a pill", () => {
  for (const profile of Object.keys(glass.profiles)) {
    for (const h of [24, 32, 44, 56]) {
      const m = glass.buildMaps({ width: 160, height: h, radius: 999, profile });
      assert.ok(m.bezel <= h / 2);
      for (let y = 0; y < h; y++) {
        const off = m.scale * (at(m, 80, y)[1] / 255 - 0.5);
        assert.ok(y + off >= -1 && y + off <= h + 1, `${profile} h=${h} y=${y} off=${off}`);
      }
    }
  }
});
