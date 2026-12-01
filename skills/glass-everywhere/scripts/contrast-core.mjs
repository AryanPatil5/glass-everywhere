/*! glass-everywhere | MIT License | Copyright (c) 2026 Aryan Patil */
// WCAG 2 contrast for text on translucent fills. Pure functions with no
// dependencies, shared by contrast.mjs (Node) and the website (browser).

const NAMED = {
  white: [255, 255, 255, 1],
  black: [0, 0, 0, 1],
  transparent: [0, 0, 0, 0],
};

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(%?)$/;
const limit = (v, max) => Math.min(max, Math.max(0, v));

function number(token, max, input) {
  const m = NUMBER.exec(token);
  if (!m) throw new Error(`Can't read color "${input}"`);
  const value = parseFloat(token);
  return limit(m[2] ? (value / 100) * max : value, max);
}

/** Parse a color to { r, g, b, a } with r/g/b in 0..255 and a in 0..1. */
export function parseColor(input) {
  const text = String(input).trim().toLowerCase();
  if (Object.hasOwn(NAMED, text)) {
    const [r, g, b, a] = NAMED[text];
    return { r, g, b, a };
  }

  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(text);
  if (hex) {
    let h = hex[1];
    if (h.length < 6) h = h.replace(/./g, "$&$&");
    const at = (i) => parseInt(h.slice(i, i + 2), 16);
    return { r: at(0), g: at(2), b: at(4), a: h.length === 8 ? at(6) / 255 : 1 };
  }

  const fn = /^rgba?\(([^()]*)\)$/.exec(text);
  if (fn) {
    const body = fn[1].trim();
    let parts;
    if (body.includes(",")) {
      parts = body.split(",").map((p) => p.trim());
    } else {
      const [color, alpha, extra] = body.split("/").map((p) => p.trim());
      if (extra !== undefined) throw new Error(`Can't read color "${input}"`);
      parts = color.split(/\s+/);
      if (parts.length !== 3) throw new Error(`Can't read color "${input}"`);
      if (alpha !== undefined) parts.push(alpha);
    }
    if (parts.length === 3 || parts.length === 4) {
      const [r, g, b] = parts.slice(0, 3).map((p) => number(p, 255, input));
      const a = parts.length === 4 ? number(parts[3], 1, input) : 1;
      return { r, g, b, a };
    }
  }

  throw new Error(
    `Can't read color "${input}". Use hex, rgb(), rgba(), white, black or transparent.`
  );
}

/** Split on commas that aren't inside parentheses. */
export function splitColors(list) {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i <= list.length; i++) {
    const c = list[i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (i === list.length || (c === "," && depth === 0)) {
      const item = list.slice(start, i).trim();
      if (item) out.push(item);
      start = i + 1;
    }
  }
  return out;
}

/** Paint `top` over an opaque `under`. */
export function composite(top, under) {
  const mix = (k) => top[k] * top.a + under[k] * (1 - top.a);
  return { r: mix("r"), g: mix("g"), b: mix("b"), a: 1 };
}

/** WCAG 2 relative luminance, 0..1. */
export function luminance({ r, g, b }) {
  const channel = (v) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG 2 contrast ratio, 1..21. */
export function contrastRatio(one, two) {
  const a = luminance(one);
  const b = luminance(two);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** Required ratio: AA 4.5 (3 large), AAA 7 (4.5 large). */
export function target(level = "AA", large = false) {
  if (level === "AAA") return large ? 4.5 : 7;
  if (level === "AA") return large ? 3 : 4.5;
  throw new Error(`Unknown level "${level}". Use AA or AAA.`);
}

/** Cut, don't round: 4.499 must never be shown as a passing 4.50. */
export const formatRatio = (ratio) => (Math.floor(ratio * 100 + 1e-9) / 100).toFixed(2);

const toCSS = ({ r, g, b }) => `rgb(${[r, g, b].map(Math.round).join(" ")})`;

/**
 * Check text on a translucent fill over each background.
 * minOpacity is the lowest opacity (to 0.01) at which the same fill color
 * passes over every background, or null when no opacity does.
 */
export function checkContrast({ fg, fill, backgrounds, level = "AA", large = false }) {
  const need = target(level, large);
  const text = parseColor(fg);
  const glass = parseColor(fill);
  const list = Array.isArray(backgrounds) ? backgrounds : splitColors(backgrounds);
  if (!list.length) throw new Error("Give at least one background color.");
  const unders = list.map((input) => {
    const color = parseColor(input);
    if (color.a < 1) throw new Error(`Background "${input}" must be opaque.`);
    return color;
  });

  const ratioOver = (under, a) => {
    const surface = composite({ ...glass, a }, under);
    return { surface, ratio: contrastRatio(composite(text, surface), surface) };
  };

  const rows = unders.map((under, i) => {
    const { surface, ratio } = ratioOver(under, glass.a);
    return { background: list[i], surface: toCSS(surface), ratio, pass: ratio >= need };
  });

  let minOpacity = null;
  for (let step = 0; step <= 100 && minOpacity === null; step++)
    if (unders.every((u) => ratioOver(u, step / 100).ratio >= need)) minOpacity = step / 100;

  const worst = rows.reduce((a, b) => (b.ratio < a.ratio ? b : a));
  return { fg, fill, level, large, target: need, rows, worst, pass: rows.every((r) => r.pass), minOpacity };
}
