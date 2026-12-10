/*! glass-everywhere | MIT License | Copyright (c) 2026 Aryan Patil
 *  https://github.com/AryanPatil5/glass-everywhere */
// Generated from skills/glass-everywhere/scripts/glass.js by tools/build.mjs. Do not edit.
const GlassEverywhere = /* @__PURE__ */ (function () {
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

  /* ------------------------------------------------------------------ *
   * Tiers
   * ------------------------------------------------------------------ */

  const TIERS = ["refract", "frost", "tint", "solid"];
  const MAX_REFRACTING = 8;
  const USER_SETTINGS = [
    "(prefers-reduced-transparency: reduce)",
    "(prefers-contrast: more)",
    "(forced-colors: active)",
  ];

  const defaults = Object.assign({}, MAP_DEFAULTS, {
    variant: "regular",
    saturation: 1.6,
    tier: "auto",
    engine: "auto",
    maxPixels: 1.5e6,
  });
  // Blur in px for the refract tier. Frost uses --glass-blur from glass.css.
  const VARIANT_BLUR = { regular: 6, clear: 0.4 };

  const hasDOM = () => typeof window !== "undefined" && typeof document !== "undefined";
  const matches = (query) => {
    try {
      return window.matchMedia(query).matches;
    } catch (_) {
      return false;
    }
  };
  const userWantsSolid = () => USER_SETTINGS.some(matches);

  function isChromium() {
    const data = navigator.userAgentData;
    if (data && Array.isArray(data.brands) && data.brands.length)
      return data.brands.some((b) => b.brand === "Chromium");
    // userAgentData is missing outside secure contexts. Every browser on iOS
    // can be WebKit underneath, so the iOS builds must not match here.
    const ua = navigator.userAgent || "";
    return /Chrom(e|ium)\/\d/.test(ua) && !/CriOS|EdgiOS|FxiOS/.test(ua);
  }

  function supportsBackdrop() {
    return (
      !!window.CSS &&
      (CSS.supports("backdrop-filter", "blur(1px)") ||
        CSS.supports("-webkit-backdrop-filter", "blur(1px)"))
    );
  }

  /** The best tier this browser and this person's settings allow. */
  function detectTier() {
    if (!hasDOM()) return "frost";
    if (userWantsSolid()) return "solid";
    if (!supportsBackdrop()) return "tint";
    // Chromium bends the live backdrop. Safari and Firefox bend a copy.
    return "refract";
  }

  // Accessibility settings beat a forced tier: forcing is for testing and
  // art direction, not for overruling the person reading the page.
  function chooseTier(forced, canRefract) {
    if (userWantsSolid()) return "solid";
    const tier = detectTier();
    // WebKit accepts backdrop-filter: url() and then paints nothing, not even
    // a blur, so refract can't be forced on an engine that doesn't draw it.
    const best = tier === "refract" && !canRefract ? "frost" : tier;
    if (forced === "refract") return best;
    return TIERS.includes(forced) ? forced : best;
  }

  /* ------------------------------------------------------------------ *
   * Options
   * ------------------------------------------------------------------ */

  const NUMBERS = [
    "bezel", "thickness", "ior", "blur", "saturation", "specular", "lightAngle", "maxPixels",
  ];
  const WORDS = ["variant", "profile", "tier", "engine", "source"];
  const attribute = (name) =>
    "data-glass-" + name.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());

  function fromAttributes(el) {
    const out = {};
    for (const name of NUMBERS) {
      const raw = el.getAttribute(attribute(name));
      if (raw !== null && raw.trim() !== "" && Number.isFinite(Number(raw))) out[name] = Number(raw);
    }
    for (const name of WORDS) {
      const raw = el.getAttribute(attribute(name));
      if (raw) out[name] = raw;
    }
    return out;
  }

  // Ignore undefined so `apply(el, { blur: props.blur })` keeps the default.
  const defined = (o) =>
    Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== undefined && v !== null));

  function resolve(el, options) {
    const o = Object.assign({}, defaults, fromAttributes(el), defined(options));
    if (!VARIANT_BLUR[o.variant]) o.variant = defaults.variant;
    if (!profiles[o.profile]) o.profile = defaults.profile;
    if (o.blur === undefined) o.blur = VARIANT_BLUR[o.variant];
    return o;
  }

  // border-top-left-radius computes to "12px", "50%" or "12px 30%".
  function readRadius(el, width, height) {
    const parts = getComputedStyle(el).borderTopLeftRadius.split(" ");
    const px = (value, side) => {
      const n = parseFloat(value) || 0;
      return /%$/.test(value) ? (n / 100) * side : n;
    };
    return Math.min(px(parts[0], width), px(parts[1] || parts[0], height), width / 2, height / 2);
  }

  /* ------------------------------------------------------------------ *
   * SVG filter (refract tier only)
   * ------------------------------------------------------------------ */

  const SVG = "http://www.w3.org/2000/svg";
  let filterCount = 0;

  function node(name, attributes, parent) {
    const n = document.createElementNS(SVG, name);
    for (const key in attributes) n.setAttribute(key, attributes[key]);
    if (parent) parent.appendChild(n);
    return n;
  }

  // Inside a shadow root url(#id) only finds filters in that same root.
  function filterHost(el) {
    const root = el.getRootNode();
    const home = root.host ? root : document.body;
    for (const child of home.children)
      if (child.hasAttribute("data-glass-filters")) return child;
    const svg = node("svg", { "data-glass-filters": "", "aria-hidden": "true", width: 0, height: 0 }, home);
    svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
    return svg;
  }

  function toURL(pixels, width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").putImageData(new ImageData(pixels, width, height), 0, 0);
    return canvas.toDataURL();
  }

  // Elements that share a size and settings share their maps.
  const mapCache = new Map();
  function mapsFor(spec) {
    const key = JSON.stringify(spec);
    let hit = mapCache.get(key);
    if (!hit) {
      const m = buildMaps(spec);
      hit = {
        scale: m.scale,
        displacement: toURL(m.displacement, m.width, m.height),
        rim: toURL(m.rim, m.width, m.height),
      };
      mapCache.set(key, hit);
      if (mapCache.size > 16) mapCache.delete(mapCache.keys().next().value);
    }
    return hit;
  }

  function buildFilter(el, width, height, o, onCopy) {
    const maps = mapsFor({
      width,
      height,
      radius: readRadius(el, width, height),
      bezel: o.bezel,
      thickness: o.thickness,
      ior: o.ior,
      profile: o.profile,
      specular: o.specular,
      lightAngle: o.lightAngle,
    });
    // backdrop-filter measures user space from the element. On an element's
    // own content (the copy engine), WebKit 27 measures it from elsewhere, so
    // there the region is the element's own box and images fill it.
    const box = onCopy ? {} : { x: 0, y: 0, width, height };
    const region = onCopy ? { filterUnits: "objectBoundingBox", x: 0, y: 0, width: 1, height: 1 } : Object.assign({ filterUnits: "userSpaceOnUse" }, box);
    const filter = node(
      "filter",
      Object.assign(
        {
          id: "glass-everywhere-" + ++filterCount,
          primitiveUnits: "userSpaceOnUse",
          "color-interpolation-filters": "sRGB",
        },
        region
      )
    );
    const image = (href, result) =>
      node("feImage", Object.assign({ href, result, preserveAspectRatio: "none" }, box), filter);

    node("feGaussianBlur", { in: "SourceGraphic", stdDeviation: o.blur, result: "soft" }, filter);
    image(maps.displacement, "map");
    node(
      "feDisplacementMap",
      { in: "soft", in2: "map", scale: maps.scale, xChannelSelector: "R", yChannelSelector: "G", result: "bent" },
      filter
    );
    node("feColorMatrix", { in: "bent", type: "saturate", values: o.saturation, result: "vivid" }, filter);
    image(maps.rim, "rim");
    node("feComposite", { in: "rim", in2: "vivid", operator: "over" }, filter);
    return filter;
  }

  /* ------------------------------------------------------------------ *
   * Copy engine
   *
   * WebKit can't filter what is behind an element, but it can filter the
   * element's own content. So the glass holds a copy of a source element,
   * lined up with the original, and bends that. The source is the element
   * named in `source`, or else whatever is behind the glass, found by
   * looking under it.
   * ------------------------------------------------------------------ */

  // A copy duplicates every element in its source, so stop growing it here.
  const MAX_COPY_NODES = 2500;
  const ROOTS = /^(HTML|BODY)$/;
  const covers = (a, b) =>
    a.left <= b.left + 1 && a.top <= b.top + 1 && a.right >= b.right - 1 && a.bottom >= b.bottom - 1;

  /** The element behind `el`, or null when it is off screen or only the page is behind it. */
  function findBehind(el) {
    const r = el.getBoundingClientRect();
    const left = Math.max(r.left, 0);
    const right = Math.min(r.right, window.innerWidth);
    const top = Math.max(r.top, 0);
    const bottom = Math.min(r.bottom, window.innerHeight);
    if (right <= left || bottom <= top || !document.elementsFromPoint) return null;
    const hits = document.elementsFromPoint((left + right) / 2, (top + bottom) / 2);
    // Anything listed before the glass is on top of it, not behind it.
    let i = hits.findIndex((n) => el.contains(n));
    i = i < 0 ? 0 : i;
    for (; i < hits.length; i++) {
      const hit = hits[i];
      if (el.contains(hit) || hit.closest(".glass, [data-glass-copy], [data-glass-filters]")) continue;
      if (ROOTS.test(hit.tagName)) return null;
      // What shows through is the hit and everything painted under it, so
      // grow up to the element the glass and the hit share: a hero, a scene,
      // the page's main column. Stop short of the page itself, or of more
      // than a copy can carry. The glass is hidden inside its own copy.
      let found = hit;
      while (!found.contains(el)) {
        const up = found.parentElement;
        if (!up || ROOTS.test(up.tagName) || up.getElementsByTagName("*").length > MAX_COPY_NODES) break;
        found = up;
      }
      return found;
    }
    return null;
  }

  function findSource(el, source) {
    let found = source;
    if (typeof source === "string") {
      try {
        found = el.getRootNode().querySelector(source);
      } catch (_) {
        found = null;
      }
    }
    const usable = found && found.nodeType === 1 && !el.contains(found) && !ROOTS.test(found.tagName);
    return usable ? found : null;
  }

  // Text styles a source takes from its ancestors, which a copy wouldn't have.
  const INHERITED = [
    "color", "font", "letterSpacing", "wordSpacing", "lineHeight", "textAlign", "textTransform", "direction",
    "whiteSpace", "visibility",
  ];

  function cloneSource(source) {
    const clone = source.cloneNode(true);
    const before = source.querySelectorAll("canvas");
    clone.querySelectorAll("canvas").forEach((canvas, i) => {
      try {
        canvas.getContext("2d").drawImage(before[i], 0, 0);
      } catch (_) {
        // An empty or tainted canvas stays blank.
      }
    });
    clone.querySelectorAll("[data-glass-copy], [data-glass-filters], script, style, link, iframe, object, embed").forEach((n) => n.remove());
    // Copies must not answer to ids, join radio groups or take focus.
    for (const n of [clone, ...clone.querySelectorAll("*")])
      for (const name of ["id", "name", "autofocus", "for", "aria-live", "role"]) n.removeAttribute(name);
    // Keep the space other glass takes up, but never show glass in glass.
    clone.querySelectorAll(".glass").forEach((n) => (n.style.visibility = "hidden"));

    const style = getComputedStyle(source);
    for (const name of INHERITED) clone.style[name] = style[name];
    clone.style.cssText += `;position:absolute;inset:auto;left:0;top:0;right:auto;bottom:auto;margin:0;box-sizing:border-box;
      width:${source.offsetWidth}px;height:${source.offsetHeight}px;max-width:none;max-height:none;min-width:0;min-height:0;transition:none;animation:none;will-change:auto`;
    return clone;
  }

  // One loop keeps every visible copy lined up, and stops when none is visible.
  const visibleCopies = new Set();
  let loop = 0;
  function tick() {
    for (const copy of visibleCopies) copy.align();
    loop = visibleCopies.size ? requestAnimationFrame(tick) : 0;
  }

  function makeCopy(el, source, onUncovered) {
    const box = document.createElement("div");
    box.setAttribute("data-glass-copy", "");
    box.setAttribute("aria-hidden", "true");
    box.setAttribute("inert", "");
    const lens = document.createElement("div");
    const fill = document.createElement("div");
    box.append(lens, fill);

    // The copy lives in a closed shadow root, so the page's own queries, and
    // test tools like Playwright, never find a second copy of its elements.
    // It takes the page's stylesheets with it.
    const root = lens.attachShadow ? lens.attachShadow({ mode: "closed" }) : lens;
    const shadow = root !== lens;
    let sheets = [];
    const copySheets = () => {
      if (!shadow) return;
      const next = Array.from(document.querySelectorAll('link[rel~="stylesheet"], style'), (n) => n.cloneNode(true));
      // Add the new ones before removing the old, so the copy never shows unstyled.
      root.prepend(...next);
      for (const n of sheets) n.remove();
      sheets = next;
      if (document.adoptedStyleSheets) root.adoptedStyleSheets = [...document.adoptedStyleSheets];
    };
    copySheets();

    let clone = null;
    let x = NaN;
    let y = NaN;
    let frame = 0;
    let styling = 0;
    const refresh = () => {
      const next = cloneSource(source);
      if (clone && clone.parentNode === root) clone.replaceWith(next);
      else root.append(next);
      clone = next;
      x = y = NaN;
      align();
    };
    const refreshSoon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refresh);
    };
    function align() {
      // A framework may have replaced the children.
      if (box.parentNode !== el) el.append(box);
      const a = source.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      if (onUncovered && !covers(a, b)) onUncovered();
      const nx = a.left - b.left;
      const ny = a.top - b.top;
      if (Math.abs(nx - x) < 0.1 && Math.abs(ny - y) < 0.1) return;
      x = nx;
      y = ny;
      clone.style.transform = `translate(${x}px, ${y}px)`;
    }

    const position = el.style.position;
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    // The box is placed from the padding edge, so reach out over the border.
    box.style.inset = `${-el.clientTop}px ${-el.clientLeft}px`;
    refresh();

    // Swapping a copy or its filter inside an observer callback can leave
    // WebKit's layer tree stale: the change is laid out but never painted, so
    // the old filter keeps showing. Appending the box again after that frame
    // makes WebKit look again, with no visible change.
    let settle = 0;
    const repaint = () => {
      cancelAnimationFrame(settle);
      settle = requestAnimationFrame(() => {
        settle = requestAnimationFrame(() => el.append(box));
      });
    };
    repaint();

    const copy = { align };
    const seen = new IntersectionObserver((entries) => {
      if (entries[entries.length - 1].isIntersecting) visibleCopies.add(copy);
      else visibleCopies.delete(copy);
      if (visibleCopies.size && !loop) loop = requestAnimationFrame(tick);
    });
    seen.observe(el);
    const sized = new ResizeObserver(refreshSoon);
    sized.observe(source);
    const changed = new MutationObserver((records) => {
      const inGlass = (n) => (n.nodeType === 1 ? n : n.parentElement)?.closest(".glass, [data-glass-filters]");
      if (records.some((r) => !inGlass(r.target))) refreshSoon();
    });
    changed.observe(source, { subtree: true, childList: true, attributes: true, characterData: true });
    // Styles added later, as CSS-in-JS libraries do, reach the copy too.
    const restyled = new MutationObserver(() => {
      cancelAnimationFrame(styling);
      styling = requestAnimationFrame(copySheets);
    });
    if (shadow && document.head) restyled.observe(document.head, { subtree: true, childList: true, characterData: true });

    return {
      get clone() {
        return clone;
      },
      setFilter(value) {
        lens.style.filter = value;
        repaint();
      },
      remove() {
        seen.disconnect();
        sized.disconnect();
        changed.disconnect();
        restyled.disconnect();
        cancelAnimationFrame(styling);
        cancelAnimationFrame(settle);
        cancelAnimationFrame(frame);
        visibleCopies.delete(copy);
        box.remove();
        el.style.position = position;
      },
    };
  }

  /* ------------------------------------------------------------------ *
   * API
   * ------------------------------------------------------------------ */

  const active = new Map(); // element -> handle
  const records = new WeakMap(); // handle -> { el, options, destroyed }
  let refracting = 0;

  function apply(el, options) {
    // Destroying first puts the author's own data attributes back.
    if (active.has(el)) active.get(el).destroy();

    const o = resolve(el, options);
    // Only Chromium can filter the backdrop. Everywhere else the glass bends a
    // copy, of the named source or of whatever is found behind it.
    const copying = hasDOM() && o.engine !== "backdrop" && (o.engine === "copy" || !isChromium());
    const off = o.source === "none" || o.source === false;
    let source = copying && !off ? findSource(el, o.source) : null;
    const finding = copying && !off && !source;
    const saved = ["data-glass-tier", "data-glass-variant", "data-glass-engine"].map((n) => [n, el.getAttribute(n)]);
    const hadClass = el.classList.contains("glass");
    let tier = chooseTier(o.tier, copying ? !off : hasDOM() && isChromium());
    const holdsSlot = tier === "refract" && refracting < MAX_REFRACTING;
    if (tier === "refract" && !holdsSlot) tier = "frost";
    if (holdsSlot) refracting++;

    let filter = null;
    let copy = null;
    let observer = null;
    let waiting = null;
    let frame = 0;
    let looked = 0;
    let lastW = -1;
    let lastH = -1;

    const setTier = (next) => {
      tier = next;
      el.setAttribute("data-glass-tier", next);
      if (next === "refract") el.setAttribute("data-glass-engine", copying ? "copy" : "backdrop");
      else el.removeAttribute("data-glass-engine");
    };
    const clearFilter = () => {
      if (copy) copy.remove();
      copy = null;
      if (waiting) waiting.disconnect();
      waiting = null;
      if (!filter) return;
      el.style.removeProperty("backdrop-filter");
      filter.remove();
      filter = null;
    };

    function rebuild() {
      // Layout size, so a press scale() or other transform never rebuilds.
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      if (!w || !h) return clearFilter();
      if (w * h > o.maxPixels) {
        clearFilter();
        return setTier("frost");
      }
      setTier("refract");
      if (finding && !source) source = findBehind(el);
      if (copying && !source) {
        clearFilter();
        setTier("frost");
        return wait();
      }
      const next = buildFilter(el, w, h, o, copying);
      filterHost(el).appendChild(next);
      const old = filter;
      filter = next;
      // A fresh id each time is what makes Chromium notice the new maps.
      if (copying) {
        if (!copy) copy = makeCopy(el, source, finding ? lookAgain : null);
        if (waiting) waiting.disconnect();
        waiting = null;
        copy.setFilter(`url(#${next.id})`);
      } else el.style.setProperty("backdrop-filter", `url(#${next.id})`);
      if (old) old.remove();
    }

    // Nothing to copy yet: the glass is off screen, or only the page is
    // behind it. Look again when it comes into view.
    function wait() {
      if (waiting) return;
      const retry = () => {
        const now = Date.now();
        if (now - looked < 200) return;
        looked = now;
        if (!findBehind(el)) return;
        lastW = lastH = -1;
        rebuild();
      };
      const seen = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
        if (entries[entries.length - 1].isIntersecting) retry();
      });
      if (seen) seen.observe(el);
      addEventListener("scroll", retry, { passive: true, capture: true });
      waiting = {
        disconnect() {
          if (seen) seen.disconnect();
          removeEventListener("scroll", retry, { capture: true });
        },
      };
    }

    // What is behind moved away, as when a fixed bar scrolls onto the next
    // section. Find it again, at most a few times a second.
    function lookAgain() {
      const now = Date.now();
      if (now - looked < 200) return;
      looked = now;
      const next = findBehind(el);
      if (next === source) return;
      // With nothing behind it any more, rebuild drops to frost and waits.
      source = next;
      if (copy) copy.remove();
      copy = null;
      lastW = lastH = -1;
      rebuild();
    }

    el.classList.add("glass");
    el.setAttribute("data-glass-variant", o.variant);
    setTier(tier);

    if (holdsSlot) {
      rebuild();
      if (typeof ResizeObserver !== "undefined") {
        observer = new ResizeObserver(() => {
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(rebuild);
        });
        observer.observe(el, { box: "border-box" });
      }
    }

    const record = { el, options, destroyed: false };
    const handle = {
      get tier() {
        return tier;
      },
      /** The element the copy engine bends, or null. */
      get source() {
        return copy ? source : null;
      },
      /** The copy of it inside the glass, for tools and tests, or null. */
      get copy() {
        return copy ? copy.clone : null;
      },
      destroy() {
        if (record.destroyed) return;
        record.destroyed = true;
        if (observer) observer.disconnect();
        cancelAnimationFrame(frame);
        clearFilter();
        if (holdsSlot) refracting--;
        for (const [name, value] of saved) {
          if (value === null) el.removeAttribute(name);
          else el.setAttribute(name, value);
        }
        if (!hadClass) el.classList.remove("glass");
        if (active.get(el) === handle) active.delete(el);
      },
    };
    records.set(handle, record);
    active.set(el, handle);
    return handle;
  }

  /** Apply to everything matching. Shared options lose to an element's own attributes. */
  function auto(selector, options) {
    if (!hasDOM()) return [];
    return Array.from(document.querySelectorAll(selector || "[data-glass]"), (el) => {
      if (active.has(el)) active.get(el).destroy();
      return apply(el, Object.assign({}, defined(options), fromAttributes(el)));
    });
  }

  /**
   * Re-apply when the reduced transparency, contrast or forced colors setting
   * changes. `handles` is updated in place, so it always holds live handles.
   * Pass selector = null to watch only the given handles.
   */
  function watch(handles, selector, options) {
    const list = handles || [];
    if (!hasDOM() || !window.matchMedia) return { handles: list, stop() {} };
    const queries = USER_SETTINGS.map((q) => window.matchMedia(q));

    const update = () => {
      const live = list.map((h) => records.get(h)).filter((r) => r && !r.destroyed);
      for (const r of live) active.get(r.el).destroy();
      const next = live.map((r) => apply(r.el, r.options));
      if (selector !== null) {
        for (const el of document.querySelectorAll(selector || "[data-glass]"))
          if (!active.has(el)) next.push(apply(el, Object.assign({}, defined(options), fromAttributes(el))));
      }
      list.splice(0, list.length, ...next);
    };
    for (const q of queries) q.addEventListener("change", update);
    return {
      handles: list,
      stop() {
        for (const q of queries) q.removeEventListener("change", update);
      },
    };
  }

  return { apply, auto, watch, detectTier, buildMaps, buildLookup, defaults, profiles };
})();

export const { apply, auto, watch, detectTier, buildMaps, buildLookup, defaults, profiles } = GlassEverywhere;
export default GlassEverywhere;
