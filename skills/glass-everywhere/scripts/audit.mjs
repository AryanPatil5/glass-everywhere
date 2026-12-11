#!/usr/bin/env node
/*! glass-everywhere | MIT License | Copyright (c) 2026 Aryan Patil */
// Static audit for glass UI: accessibility, browser support and performance.
// Node built-ins only. Reads source files as text and never runs them.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";

const HELP = `Audit a project's glass UI for accessibility, compatibility and performance.

Usage: audit.mjs [dir] [--json] [--strict]

  dir        project folder (default: current folder)
  --json     machine-readable output
  --strict   warnings fail too

Paths listed in .glass-everywhere-ignore (one per line, * and ** allowed) are skipped.
Exit code: 0 clean, 1 errors (or warnings with --strict), 2 bad input.`;

const SKIP_DIRS = new Set([
  "node_modules", ".git", "dist", "build", ".next", "Pods", "DerivedData", ".gradle", ".dart_tool", "vendor",
  // Installed agent skills are tools, not the project's UI.
  ".claude", ".agents", ".codex", ".cursor", ".opencode",
]);
const MAX_BYTES = 1024 * 1024;
const STYLE = new Set([".css", ".scss", ".sass", ".less"]);
const MARKUP = new Set([".html", ".vue", ".svelte", ".astro"]);
const SCRIPT = new Set([".js", ".mjs", ".cjs", ".ts", ".jsx", ".tsx"]);
const NATIVE = new Set([".swift", ".kt", ".kts", ".dart"]);
const SEVERITIES = ["error", "warn", "info"];
const MAX_SURFACES = 12;
const MAX_BLUR_PX = 40;

/* ---------- files ---------- */

function readIgnore(root) {
  const file = join(root, ".glass-everywhere-ignore");
  if (!existsSync(file)) return () => false;
  const patterns = readFileSync(file, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^\.?\//, "").replace(/\/+$/, ""))
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => {
      const source = line
        .replace(/[.+^${}()|[\]\\?]/g, "\\$&")
        .replace(/\*\*\/|\*\*|\*/g, (m) => (m === "**/" ? "(?:.*/)?" : m === "**" ? ".*" : "[^/]*"));
      return new RegExp(`^${source}(?:/|$)`);
    });
  return (path) => patterns.some((p) => p.test(path));
}

function collect(root) {
  const ignored = readIgnore(root);
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const path = join(dir, entry.name);
      const rel = relative(root, path).split(sep).join("/");
      if (ignored(rel)) continue;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(path);
        continue;
      }
      const ext = extname(entry.name).toLowerCase();
      if (!entry.isFile() || /\.min\.\w+$/i.test(entry.name)) continue;
      if (!STYLE.has(ext) && !MARKUP.has(ext) && !SCRIPT.has(ext) && !NATIVE.has(ext)) continue;
      if (statSync(path).size > MAX_BYTES) continue;
      const raw = readFileSync(path, "utf8");
      // Minified without the name: long text squeezed onto a few lines.
      if (raw.length > 5000 && raw.length / raw.split("\n").length > 1000) continue;
      const text = stripComments(raw, ext);
      files.push({ path: rel, ext, text, web: !NATIVE.has(ext), style: STYLE.has(ext), starts: lineStarts(text) });
    }
  };
  walk(root);
  return files;
}

// Blank comments out, keeping every offset and newline where it was.
function stripComments(source, ext) {
  const blank = (s) => s.replace(/[^\n]/g, " ");
  if (MARKUP.has(ext)) return source.replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, blank);
  if (ext === ".css") return source.replace(/\/\*[\s\S]*?\*\//g, blank);
  const token =
    SCRIPT.has(ext)
      ? /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g
      : /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|url\([^)\n]*\)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;
  return source.replace(token, (m) => (m.startsWith("/*") || m.startsWith("//") ? blank(m) : m));
}

function lineStarts(text) {
  const out = [0];
  for (let i = text.indexOf("\n"); i !== -1; i = text.indexOf("\n", i + 1)) out.push(i + 1);
  return out;
}

function lineAt(file, index) {
  let lo = 0;
  let hi = file.starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (file.starts[mid] <= index) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

/* ---------- web helpers ---------- */

const CSS_DECLARATION = /(?<![\w-])(-webkit-)?backdrop-filter\s*:\s*((?:url\([^)]*\)|[^;{}"'`\n])+)/gi;
const JS_PROPERTY = /\b(Webkit|webkit)?[bB]ackdropFilter\s*[:=]\s*(["'`])((?:(?!\2)[^\n])*)\2/g;
const JS_SET = /setProperty\(\s*["'](-webkit-)?backdrop-filter["']\s*,\s*(["'`])((?:(?!\2)[^\n])*)\2/g;
const OFF = /^\s*(none|initial|inherit|unset|revert|revert-layer)\b/i;

// Every active backdrop-filter declaration, with the rule block it sits in.
function declarations(file) {
  const out = [];
  const add = (index, prefixed, value) => {
    if (OFF.test(value)) return;
    out.push({ file, index, line: lineAt(file, index), prefixed: !!prefixed, value: value.trim(), block: blockAt(file, index) });
  };
  for (const m of file.text.matchAll(CSS_DECLARATION)) {
    // "@supports (backdrop-filter: ...)" is a question, not a declaration.
    if (/\(\s*$/.test(file.text.slice(Math.max(0, m.index - 20), m.index))) continue;
    add(m.index, m[1], m[2]);
  }
  if (!file.style) {
    for (const re of [JS_PROPERTY, JS_SET])
      for (const m of file.text.matchAll(re)) add(m.index, m[1], m[3]);
  }
  return out.sort((a, b) => a.index - b.index);
}

// The innermost { } around an index, without the contents of nested blocks.
// Indented Sass has no braces, so use the run of lines at the same indent.
// A style="" attribute or a bare statement falls back to its own line.
function blockAt(file, index) {
  const { text } = file;
  if (file.ext === ".sass") return sassBlockAt(file, index);

  let depth = 0;
  let start = -1;
  for (let i = index - 1; i >= 0; i--) {
    if (text[i] === "}") depth++;
    else if (text[i] === "{" && depth-- === 0) {
      start = i;
      break;
    }
  }
  const tag = text.lastIndexOf("<", index);
  const inAttribute =
    !file.style && tag > start && /^<[a-z][^<>]*\bstyle\s*=\s*["'][^"'<>]*$/i.test(text.slice(tag, index));
  if (start === -1 || inAttribute) {
    const line = lineAt(file, index);
    return { id: `line ${line}`, text: text.slice(file.starts[line - 1], file.starts[line] ?? text.length) };
  }

  let own = "";
  depth = 0;
  for (let i = start + 1; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}") {
      if (depth === 0) break;
      depth--;
    } else if (depth === 0) own += text[i];
  }
  return { id: `block ${start}`, text: own };
}

function sassBlockAt(file, index) {
  const lines = file.text.split("\n");
  const at = lineAt(file, index) - 1;
  const indent = (s) => /^\s*/.exec(s)[0].length;
  const same = (i) => i >= 0 && i < lines.length && lines[i].trim() && indent(lines[i]) === indent(lines[at]);
  let from = at;
  let to = at;
  while (same(from - 1)) from--;
  while (same(to + 1)) to++;
  return { id: `lines ${from}`, text: lines.slice(from, to + 1).join("\n") };
}

function blursIn(value) {
  return Array.from(value.matchAll(/blur\(\s*([\d.]+)(px|rem|em)?/g), (m) => Number(m[1]) * (m[2] && m[2] !== "px" ? 16 : 1));
}

/* ---------- native helpers ---------- */

// Text of a call's arguments, given the index of its opening parenthesis.
function argumentsAt(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")" && --depth === 0) return text.slice(open + 1, i);
  }
  return text.slice(open + 1);
}

// Names of the calls whose trailing { } blocks enclose an index, innermost first.
function enclosingBlocks(text, index) {
  const out = [];
  let depth = 0;
  for (let i = index - 1; i >= 0; i--) {
    if (text[i] === "}") depth++;
    else if (text[i] === "{" && depth-- === 0) {
      depth = 0;
      const before = text.slice(Math.max(0, i - 200), i);
      const m = /\.?(\w+)\s*(?:\((?:[^()]|\([^()]*\))*\))?\s*$/.exec(before);
      out.push({ name: m ? m[1] : "", open: i });
    }
  }
  return out;
}

function closingBrace(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return i;
  }
  return -1;
}

const CONTENT = new Set(["List", "ForEach", "LazyVStack", "LazyHStack", "LazyVGrid", "LazyHGrid", "Table", "Section"]);
const CHROME = new Set(["toolbar", "ToolbarItem", "ToolbarItemGroup", "safeAreaInset", "overlay", "tabViewBottomAccessory", "GlassEffectContainer"]);
// After a closing brace: optional ")" and other modifiers, then .glassEffect( on the same view.
const PARENT_GLASS = /^\s*\)?(?:\s*\.(?!glassEffect\b)\w+\s*(?:\((?:[^()]|\([^()]*\))*\))?)*\s*\.glassEffect\s*\(/;

// The view a modifier chain is attached to: the line the chain starts on,
// or the body of the { } block it closes.
function chainRoot(text, index) {
  const lines = text.slice(0, index).split("\n");
  let i = lines.length - 1;
  while (i > 0 && /^\s*(?:\.|$)/.test(lines[i])) i--;
  const root = lines[i].replace(/^\s+/, "");
  if (/^[}\)]/.test(root)) {
    const at = text.slice(0, index).lastIndexOf("\n" + lines[i]) + 1;
    const close = text.indexOf("}", at);
    let depth = 0;
    for (let k = close; k >= 0; k--) {
      if (text[k] === "}") depth++;
      else if (text[k] === "{" && --depth === 0) return text.slice(k, close);
    }
  }
  return root;
}
// The whole modifier chain a call belongs to: its root line plus every
// following line that starts with ".". Empty when the chain hangs off a } or ).
function chainStatement(text, index) {
  const lines = text.split("\n");
  let at = 0, n = 0;
  while (n < lines.length - 1 && at + lines[n].length < index) at += lines[n++].length + 1;
  let i = n;
  while (i > 0 && /^\s*(?:\.|$)/.test(lines[i])) i--;
  if (/^\s*[}\)]/.test(lines[i])) return "";
  let end = n;
  while (end + 1 < lines.length && /^\s*\./.test(lines[end + 1])) end++;
  return lines.slice(i, end + 1).join("\n");
}
const STATIC_VIEW = /^\s*(?:Text|Image|Label|Rectangle|Circle|Capsule|RoundedRectangle|Ellipse|Color|Spacer|Divider|VStack|HStack|ZStack)\b/;
const TAPPABLE = /Button|Toggle|Menu|Link|Picker|Slider|Stepper|Gesture|onTap|onLongPress|onHover|\.disabled|\.focusable/;
const SWIFT_TEXT = /\b(?:Text|Label|TextField)\s*\(|\bButton\s*\(\s*"/;

// Visible text directly inside an element: words outside tags, or {expressions}.
function innerText(text, start, tag) {
  const open = new RegExp(`<${tag}(?=[\\s>/])`, "g");
  const close = new RegExp(`</${tag}\\s*>`, "g");
  let depth = 1;
  let at = start;
  while (depth > 0) {
    open.lastIndex = close.lastIndex = at;
    const o = open.exec(text);
    const c = close.exec(text);
    if (!c) return "";
    if (o && o.index < c.index) { depth++; at = o.index + 1; }
    else { depth--; at = c.index + 1; if (!depth) return text.slice(start, c.index); }
  }
  return "";
}
const CLEAR_TAG = /<([A-Za-z][\w.-]*)\b(?=[^>]*\b(?:data-glass-variant|variant)\s*=\s*["'{]*clear["'}])[^>]*[^/]>/g;

/* ---------- rules ---------- */

export function audit(dir) {
  const root = resolve(dir);
  const files = collect(root);
  const findings = [];
  const report = (severity, rule, file, where, message, fix) =>
    findings.push({ severity, rule, file: file.path, line: typeof where === "object" ? where.line : lineAt(file, where), message, fix });

  const web = files.filter((f) => f.web);
  const all = web.flatMap(declarations);
  // A prefixed and an unprefixed line in one block paint one surface.
  const surfaces = [...new Map(all.map((d) => [`${d.file.path}|${d.block.id}`, d]).reverse()).values()].reverse();

  for (const file of web) {
    const decls = all.filter((d) => d.file === file);
    const switches = /data-glass-tier|@supports|userAgentData|glass-everywhere|GlassEverywhere/.test(file.text);

    for (const d of decls) {
      const siblings = decls.filter((o) => o.block.id === d.block.id);
      if (/url\(/i.test(d.value) && !switches) {
        const fallback = siblings.some((o) => /blur\(/i.test(o.value) && !/url\(/i.test(o.value));
        if (!fallback)
          report("error", "compat/svg-backdrop-only", file, d,
            "backdrop-filter: url() only renders in Chromium, and this rule has no fallback, so Safari and Firefox show no glass.",
            "Put a blur() backdrop-filter in this rule and switch to url() only for Chromium, or let glass.js pick the tier.");
      }
      // A prefixed and an unprefixed copy of one blur are one problem.
      const firstInBlock = siblings.find((o) => blursIn(o.value).some((px) => px > MAX_BLUR_PX)) === d;
      if (firstInBlock && blursIn(d.value).some((px) => px > MAX_BLUR_PX))
        report("warn", "perf/large-blur", file, d,
          `Backdrop blur above ${MAX_BLUR_PX}px is expensive, and costs more on every frame that scrolls behind it.`,
          "Use 8-24px. Raise the fill opacity if text still needs more separation.");
      const isStylesheet = file.style || MARKUP.has(file.ext);
      if (isStylesheet && !d.prefixed && !/url\(/i.test(d.value) && d.block.id.startsWith("line ") === false &&
          !siblings.some((o) => o.prefixed) && !/-webkit-backdrop-filter/i.test(d.block.text))
        report("info", "compat/webkit-prefix", file, d,
          "backdrop-filter without -webkit-backdrop-filter. Safari before 18 needs the prefix.",
          "Declare -webkit-backdrop-filter with the same value just before it.");
    }

    for (const d of surfaces.filter((s) => s.file === file)) {
      const m = /(?<![\w-])color\s*:\s*["'`]?\s*(?:white\b|#fff(?:f|fff|fffff)?\b|rgba?\(\s*255[\s,]+255[\s,]+255)/i.exec(d.block.text);
      if (m) whiteText(file, d);
    }
    for (const m of file.text.matchAll(/["'`][^"'`\n]*\bbackdrop-blur\b[^"'`\n]*["'`]/g))
      if (/\btext-white\b/.test(m[0])) whiteText(file, m.index);

    if (MARKUP.has(file.ext) || /\.[jt]sx$/.test(file.ext))
      for (const m of file.text.matchAll(CLEAR_TAG)) {
        const inner = innerText(file.text, m.index + m[0].length, m[1]).replace(/<[^>]*>/g, " ");
        if (/[A-Za-z]{2}|\{\s*[\w."'`]/.test(inner))
          report("warn", "a11y/text-on-clear-glass", file, m.index,
            "Text sits directly on clear glass, which has almost no fill, so nothing keeps it readable over a bright or busy background.",
            "Use the regular variant for anything with text, or raise --glass-fill and check it with contrast.mjs.");
      }

    const map = file.text.indexOf("feDisplacementMap");
    if (map !== -1) {
      const animated =
        /transition(?:-property)?\s*:[^;{}\n]*(?<![\w-])(?:max-|min-)?(?:width|height)\b/i.exec(file.text) ||
        /@keyframes\s+[\w-]+\s*\{(?:[^{}]*\{[^{}]*\})*?[^{}]*\{[^{}]*(?<![\w-])(?:max-|min-)?(?:width|height)\s*:/i.exec(file.text) ||
        /<animate\b[^>]*attributeName=["'](?:width|height)["']/i.exec(file.text) ||
        /\.animate\(\s*[[{][^)]*\b(?:width|height)\s*:/.exec(file.text);
      if (animated)
        report("warn", "perf/animated-map-size", file, animated.index,
          "Animated width or height on a page with a displacement map forces the map to rebuild every frame.",
          "Animate transform or opacity, and rebuild the map once when the size settles.");
    }
  }

  function whiteText(file, where) {
    report("info", "a11y/white-text-on-glass", file, where,
      "White text on glass is unreadable over a bright background.",
      'Check it: contrast.mjs --fg white --fill "<your fill>" --bg "white,black" and raise the fill to the opacity it prints.');
  }

  if (surfaces.length > MAX_SURFACES)
    report("warn", "perf/too-many-surfaces", surfaces[MAX_SURFACES].file, surfaces[MAX_SURFACES],
      `${surfaces.length} backdrop-filter surfaces in this project. More than ${MAX_SURFACES} usually means glass on content.`,
      "Keep glass for the floating navigation and controls, and share one class between them.");

  const tailwind = web
    .map((file) => ({ file, m: /["'`\s]backdrop-blur(?:-[\w[\]]+)?["'`\s]/.exec(file.text) }))
    .find((t) => t.m && !t.file.style);
  const firstGlass = surfaces[0] || (tailwind && { file: tailwind.file, line: lineAt(tailwind.file, tailwind.m.index + 1) });
  if (firstGlass) {
    // The packaged stylesheet handles both settings but lives in node_modules.
    const packaged = web.some((f) => /glass-everywhere[^"'`\s]*\/glass\.css/.test(f.text));
    const handles = (feature) => packaged || web.some((f) => f.text.includes(feature));
    if (!handles("prefers-reduced-transparency"))
      report("warn", "a11y/reduced-transparency", firstGlass.file, firstGlass,
        "Glass is used, but nothing handles prefers-reduced-transparency.",
        "Add @media (prefers-reduced-transparency: reduce) with an opaque background and no backdrop-filter. Safari lacks this query, so offer an in-app switch too.");
    if (!handles("forced-colors"))
      report("info", "a11y/forced-colors", firstGlass.file, firstGlass,
        "Glass is used, but nothing handles forced-colors (Windows high contrast).",
        "Add @media (forced-colors: active) with Canvas, CanvasText, a border, and no blur or shadow.");
  }

  for (const file of files) {
    const { text } = file;
    if (file.ext === ".swift") {
      // Glass views that sit together: two or more glassEffect calls directly inside the
      // same block, with no GlassEffectContainer around them. Views in different parts of
      // the hierarchy, like a toolbar and a floating button, are fine on their own.
      const siblings = new Map();
      for (const m of text.matchAll(/\.glassEffect\(/g)) {
        const blocks = enclosingBlocks(text, m.index);
        if (!blocks.length || blocks.some((b) => b.name === "GlassEffectContainer")) continue;
        const key = blocks[0].open;
        siblings.set(key, [...(siblings.get(key) || []), m.index]);
      }
      const together = [...siblings.values()].filter((v) => v.length > 1).sort((a, b) => a[1] - b[1])[0];
      if (together)
        report("warn", "swiftui/missing-container", file, together[1],
          `${together.length} glassEffect calls side by side without a GlassEffectContainer. Glass can't sample other glass, so neighbours look wrong, cost more, and can't morph into each other.`,
          "Wrap views that sit together in GlassEffectContainer(spacing:).");
      const prominent = [...text.matchAll(/\.glassProminent\b/g)];
      if (prominent.length > 2)
        report("info", "swiftui/too-many-prominent", file, prominent[2].index,
          `${prominent.length} prominent glass buttons in one file.`,
          "Keep one prominent action per view and use .glass for the rest.");
      for (const m of text.matchAll(/\.glassEffect\(\s*(?:Glass)?\.clear\b|\.buttonStyle\(\s*\.glass\(\s*\.clear\b/g))
        if (SWIFT_TEXT.test(chainRoot(text, m.index)))
          report("warn", "a11y/text-on-clear-glass", file, m.index,
            "Text sits directly on clear glass, which has almost no fill, so nothing keeps it readable over a bright or busy background.",
            "Use .regular for anything with text, or put a dimming layer under the clear glass and check it with contrast.mjs.");
      for (const m of text.matchAll(/\.glassEffect\(\s*(?:Glass)?\.clear\b/g))
        report("info", "swiftui/clear-legibility", file, m.index,
          "Clear glass gives text and symbols little separation from what's behind.",
          "Use .regular for anything carrying text, or add a dimming layer behind clear glass.");
      for (const m of text.matchAll(/\.glassEffect\(/g)) {
        const blocks = enclosingBlocks(text, m.index);
        const first = blocks.find((b) => CONTENT.has(b.name) || CHROME.has(b.name));
        if (first && CONTENT.has(first.name))
          report("warn", "swiftui/glass-on-content", file, m.index,
            `glassEffect inside ${first.name} puts glass on content, so every row competes with the controls.`,
            "Keep glass for the floating layer: toolbars, tab bars, sheets and controls over the content.");
        if (blocks.some((b) => { const close = closingBrace(text, b.open); return close !== -1 && PARENT_GLASS.test(text.slice(close + 1, close + 400)); }))
          report("warn", "swiftui/glass-on-glass", file, m.index,
            "glassEffect inside a view that has its own glassEffect. Glass can't sample glass, so the inner one renders flat.",
            "Remove one of them, or make them siblings in a GlassEffectContainer.");
      }
      if (/^\s*import\s+WidgetKit\b/m.test(text)) {
        const g = /\.glassEffect\(|\bGlassEffectContainer\b|\.glassEffectID\(|\.glassProminent\b|\.buttonStyle\(\s*\.glass\b/.exec(text);
        if (g)
          report("warn", "swiftui/widget-glass", file, g.index,
            "This file imports WidgetKit. Home Screen and Lock Screen widgets render as static snapshots, so live glass doesn't run and often falls back or clips under tinted rendering modes.",
            "Use a plain material or an opaque fill in widgets, and check it in the tinted and accented rendering modes. Keep glass for the app itself.");
      }
      for (const m of text.matchAll(/\.glassEffect\(((?:[^()]|\([^()]*\))*)\)/g)) {
        if (!/\.interactive\s*\(/.test(m[1])) continue;
        const chain = chainStatement(text, m.index);
        if (STATIC_VIEW.test(chain) && !TAPPABLE.test(chain))
          report("warn", "swiftui/interactive-static", file, m.index,
            "interactive() on a view with no button or gesture adds touch-tracking shimmer to something that doesn't respond to taps.",
            "Drop .interactive() here, or make the view a Button or give it a tap gesture. Use plain .regular for static badges and headers.");
      }
      const custom = /\.blur\s*\(\s*radius|\.background\s*\((?:[^()]|\([^()]*\))*\.opacity\s*\(\s*0?\.\d/.exec(text);
      if (custom && !/accessibilityReduceTransparency|isReduceTransparencyEnabled/.test(text))
        report("warn", "swiftui/reduce-transparency", file, custom.index,
          "A custom blur or translucent layer ignores Reduce Transparency. System materials and glass adapt by themselves; this doesn't.",
          "Read @Environment(\\.accessibilityReduceTransparency) and draw an opaque background when it's true, or use a system material.");
      const api = /\.glassEffect\(|\bGlassEffectContainer\b|\.glassEffectID\(|\.glassProminent\b|\.buttonStyle\(\s*\.glass\b|\bUIGlassEffect\b/.exec(text);
      if (api && !/[#@]available\s*\([^)]*\biOS\s+(?:2[6-9]|[3-9]\d)/.test(text))
        report("info", "swiftui/availability", file, api.index,
          "Glass APIs need iOS 26, and this file has no availability check.",
          "Use if #available(iOS 26, *) with an .ultraThinMaterial fallback, unless the deployment target is already iOS 26.");
    }
    if (SCRIPT.has(file.ext) && text.includes("@callstack/liquid-glass")) {
      const m = /<LiquidGlassView\b/.exec(text);
      if (m && !text.includes("isLiquidGlassSupported"))
        report("warn", "react-native/no-fallback", file, m.index,
          "LiquidGlassView is a plain View where liquid glass isn't available, so content can end up with no background.",
          "Check isLiquidGlassSupported and give the view a translucent or solid background when it's false.");
    }
    if (file.ext === ".dart") {
      const m = /package:liquid_glass_renderer\//.exec(text);
      if (m)
        report("info", "flutter/experimental", file, m.index,
          "liquid_glass_renderer calls itself experimental.",
          "Pin the version, test on real devices, and keep a BackdropFilter fallback.");
    }
    if (file.ext === ".kt" || file.ext === ".kts") {
      const custom = Array.from(text.matchAll(/(?:(?:class|object)\s+(\w+)[^:{\n]*|val\s+(\w+)\s*):\s*Shape\b/g), (m) => m[1] || m[2]);
      const wrong = new RegExp(`\\b(RectangleShape|GenericShape${custom.map((c) => "|" + c).join("")})\\b|object\\s*:\\s*Shape\\b`);
      for (const m of text.matchAll(/\bdrawBackdrop\s*\(/g)) {
        const args = argumentsAt(text, m.index + m[0].length - 1);
        if (!/\blens\s*\(/.test(args)) continue;
        const shape = /\bshape\s*=\s*\{([^}]*)\}/.exec(args);
        if (shape && wrong.test(shape[1]))
          report("error", "compose/lens-shape", file, m.index,
            "lens() needs a CornerBasedShape. It throws at runtime for this shape.",
            "Use RoundedCornerShape, CircleShape or another CornerBasedShape, or drop lens() for this shape.");
      }
    }
  }

  const rank = (s) => SEVERITIES.indexOf(s);
  findings.sort((a, b) => rank(a.severity) - rank(b.severity) || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) || a.line - b.line || (a.rule < b.rule ? -1 : 1));
  const summary = Object.fromEntries(SEVERITIES.map((s) => [s, findings.filter((f) => f.severity === s).length]));
  return { root, files: files.length, findings, summary };
}

/* ---------- command line ---------- */

function main(argv) {
  const flags = argv.filter((a) => a.startsWith("-"));
  const dirs = argv.filter((a) => !a.startsWith("-"));
  const unknown = flags.find((f) => !["--json", "--strict", "--help", "-h"].includes(f));
  if (unknown || dirs.length > 1) {
    console.error(`${unknown ? `Unknown option "${unknown}"` : "Give one folder"}. Try --help.`);
    return 2;
  }
  if (flags.includes("--help") || flags.includes("-h")) {
    console.log(HELP);
    return 0;
  }
  const dir = dirs[0] || ".";
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    console.error(`"${dir}" is not a folder.`);
    return 2;
  }

  const result = audit(dir);
  const { summary } = result;
  if (flags.includes("--json")) console.log(JSON.stringify(result, null, 2));
  else {
    for (const f of result.findings)
      console.log(`${f.severity.padEnd(5)}  ${f.file}:${f.line}  ${f.rule}\n       ${f.message}\n       Fix: ${f.fix}\n`);
    const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
    console.log(`${count(summary.error, "error")}, ${count(summary.warn, "warning")}, ${summary.info} info (${count(result.files, "file")} scanned)`);
  }
  return summary.error || (flags.includes("--strict") && summary.warn) ? 1 : 0;
}

if (process.argv[1] && isEntry()) process.exitCode = main(process.argv.slice(2));

// True when this file is the command being run, even through a symlink.
function isEntry() {
  try {
    return statSync(process.argv[1]).ino === statSync(new URL(import.meta.url)).ino;
  } catch {
    return false;
  }
}
