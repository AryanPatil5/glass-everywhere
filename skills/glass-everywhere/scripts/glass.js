/*! glass-everywhere | MIT License | Copyright (c) 2026 Aryan Patil
 *  https://github.com/AryanPatil5/glass-everywhere */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GlassEverywhere = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /* ------------------------------------------------------------------ *
   * Physics
   *
   * The glass is a rounded slab. Its rim (the "bezel") curves down to the
   * page like the edge of a lens; the middle is flat. Light travels straight
   * down, bends once where it enters the curved surface and then crosses the
   * glass to the page, landing a little to the side of where it started.
   * ------------------------------------------------------------------ */

  const SAMPLES = 128;

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const smootherstep = (t) => {
    t = clamp(t, 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
  };

  // Surface height (0..1) across the bezel. x = 0 is the outer edge, x = 1 is
  // where the flat top starts.
  const profiles = {
    squircle: (x) => Math.pow(1 - Math.pow(1 - x, 4), 0.25),
    circle: (x) => Math.sqrt(1 - Math.pow(1 - x, 2)),
    // Climbs to a raised rim halfway across, then eases into a shallow dip.
    // Both halves have zero slope where they meet, so there is no crease.
    lip: (x) =>
      x < 0.5
        ? Math.sqrt(1 - Math.pow(1 - 2 * x, 2))
        : 1 - 0.07 * smootherstep(2 * x - 1),
  };

  // Sideways shift in px at 128 points across the bezel. Sampling at cell
  // centres avoids x = 0, where squircle and circle are vertical.
  function buildLookup({ bezel, thickness, ior, profile }) {
    const height = profiles[profile] || profiles.squircle;
    const shift = new Float64Array(SAMPLES);
    const steepness = new Float64Array(SAMPLES);
    const eps = 1e-3;
    let maxShift = 0;

    for (let i = 0; i < SAMPLES; i++) {
      const x = (i + 0.5) / SAMPLES;
      const a = Math.max(0, x - eps);
      const b = Math.min(1, x + eps);
      const slope = ((height(b) - height(a)) / (b - a)) * (thickness / bezel);
      const incoming = Math.atan(slope);
      // Snell: sin(incoming) * 1 (air) = sin(refracted) * ior (glass)
      const refracted = Math.asin(clamp(Math.sin(incoming) / ior, -1, 1));
      shift[i] = height(x) * thickness * Math.tan(incoming - refracted);
      // Signed: a slope that falls inward (lip's dip) faces the other way.
      steepness[i] = Math.sign(incoming) * (1 - Math.cos(incoming));
      maxShift = Math.max(maxShift, Math.abs(shift[i]));
    }
    return { shift, steepness, maxShift };
  }

  function sample(table, x) {
    const pos = clamp(x * SAMPLES - 0.5, 0, SAMPLES - 1);
    const i = Math.floor(pos);
    const j = Math.min(SAMPLES - 1, i + 1);
    return table[i] + (table[j] - table[i]) * (pos - i);
  }

  const MAP_DEFAULTS = {
    bezel: 24,
    thickness: 60,
    ior: 1.5,
    profile: "squircle",
    specular: 0.6,
    lightAngle: -60,
  };

  /**
   * Compute the displacement and rim-light maps for one element size.
   * Pure arithmetic: returns plain RGBA arrays and needs no DOM.
   */
  function buildMaps(options) {
    const o = Object.assign({}, MAP_DEFAULTS, options);
    const width = Math.max(1, Math.round(o.width));
    const height = Math.max(1, Math.round(o.height));
    const halfW = width / 2;
    const halfH = height / 2;
    const half = Math.min(halfW, halfH);
    const radius = clamp(o.radius || 0, 0, half);
    const bezel = clamp(o.bezel, 1, Math.max(1, half));
    // A clamped bezel would make the same thickness far steeper and throw
    // samples past the far side of small pills, so keep the lens proportions.
    const thickness = Math.max(0, o.thickness) * (bezel / Math.max(1, o.bezel));
    const ior = Math.max(1, o.ior);
    const { shift, steepness, maxShift } = buildLookup({
      bezel,
      thickness,
      ior,
      profile: o.profile,
    });

    const displacement = new Uint8ClampedArray(width * height * 4);
    const rim = new Uint8ClampedArray(width * height * 4);
    const angle = (o.lightAngle * Math.PI) / 180;
    const lightX = Math.cos(angle);
    const lightY = Math.sin(angle);
    // Distances use the real corner radius. Normals use a radius of at least
    // one bezel, which stops a hard diagonal seam in tight corners.
    const turn = clamp(Math.max(radius, bezel), 0, half);

    for (let py = 0; py < height; py++) {
      for (let px = 0; px < width; px++) {
        const i = (py * width + px) * 4;
        const x = px + 0.5 - halfW;
        const y = py + 0.5 - halfH;
        const ax = Math.abs(x);
        const ay = Math.abs(y);

        // Signed distance to the rounded rectangle (negative inside).
        const qx = ax - halfW + radius;
        const qy = ay - halfH + radius;
        const distance =
          Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
          Math.min(Math.max(qx, qy), 0) -
          radius;
        const depth = -distance;

        let red = 128;
        let green = 128;
        let light = 0;

        if (depth > -1 && depth < bezel) {
          // Outward normal.
          const tx = ax - halfW + turn;
          const ty = ay - halfH + turn;
          let nx;
          let ny;
          if (tx > 0 && ty > 0) {
            const len = Math.hypot(tx, ty) || 1;
            nx = tx / len;
            ny = ty / len;
          } else if (tx > ty) {
            nx = 1;
            ny = 0;
          } else {
            nx = 0;
            ny = 1;
          }
          if (x < 0) nx = -nx;
          if (y < 0) ny = -ny;

          const t = clamp(depth / bezel, 0, 1);
          if (depth > 0) {
            // Convex glass looks toward its centre: sample along -normal.
            const mag = maxShift > 0 ? sample(shift, t) / maxShift : 0;
            red = 128 - nx * mag * 127;
            green = 128 - ny * mag * 127;
          }

          const steep = sample(steepness, t);
          const facing = (nx * lightX + ny * lightY) * Math.sign(steep);
          const front = Math.max(0, facing);
          const back = Math.max(0, -facing);
          const coverage = clamp(depth + 0.5, 0, 1);
          light =
            Math.abs(steep) *
            (front * front + 0.35 * back * back) *
            o.specular *
            coverage;
        }

        displacement[i] = Math.round(red);
        displacement[i + 1] = Math.round(green);
        displacement[i + 2] = 128;
        displacement[i + 3] = 255;
        rim[i] = rim[i + 1] = rim[i + 2] = 255;
        rim[i + 3] = Math.round(clamp(light, 0, 1) * 255);
      }
    }

    // feDisplacementMap moves each sample by scale * (channel / 255 - 0.5).
    // The map stores the shift as a fraction of maxShift, and a full-strength
    // channel is 0.5 away from neutral, so scale must be 2 * maxShift for the
    // strongest pixel to travel exactly maxShift px (to within 8-bit rounding).
    return {
      width,
      height,
      radius,
      bezel,
      maxShift,
      scale: 2 * maxShift,
      displacement,
      rim,
    };
  }

  return { buildMaps, buildLookup, profiles };
});
