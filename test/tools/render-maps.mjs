// Writes the displacement and rim maps as PNGs so a person can look at them.
import { deflateSync, crc32 as zcrc } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
const glass = createRequire(import.meta.url)("../../skills/glass-everywhere/scripts/glass.js");
const out = process.argv[2] || "test-results/maps";
mkdirSync(out, { recursive: true });

const crc = zcrc || ((buf) => {
  let c = ~0;
  for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return ~c >>> 0;
});
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const len = Buffer.alloc(4), sum = Buffer.alloc(4);
  len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(body) >>> 0);
  return Buffer.concat([len, body, sum]);
};
function png(w, h, px) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(px.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

// One contact sheet: a row per shape/profile; displacement left, rim (on grey) right.
const rows = [];
for (const profile of Object.keys(glass.profiles)) rows.push({ width: 320, height: 180, radius: 40, profile });
rows.push({ width: 320, height: 56, radius: 999, profile: "squircle" }, { width: 320, height: 120, radius: 8, profile: "squircle" });
const gap = 16, W = 320 * 2 + gap * 3, H = rows.reduce((s, r) => s + r.height + gap, gap);
const sheet = new Uint8ClampedArray(W * H * 4).fill(255);
let y0 = gap;
for (const r of rows) {
  const m = glass.buildMaps(r);
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    const s = (y * m.width + x) * 4, d = ((y0 + y) * W + gap + x) * 4, e = d + (m.width + gap) * 4;
    for (let k = 0; k < 3; k++) {
      sheet[d + k] = m.displacement[s + k];
      sheet[e + k] = 60 + (195 * m.rim[s + 3]) / 255;
    }
  }
  console.log(`${r.profile} ${r.width}x${r.height} r=${r.radius}: maxShift ${m.maxShift.toFixed(2)}px scale ${m.scale.toFixed(2)}`);
  y0 += r.height + gap;
}
writeFileSync(join(out, "maps.png"), png(W, H, sheet));
