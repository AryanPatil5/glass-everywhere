import { checkContrast, formatRatio, parseColor } from "./glass/contrast-core.mjs";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const { apply, watch } = window.GlassEverywhere;

/* ---------- glass ---------- */

// ?tier=frost forces a tier across the page, for testing.
const forced = new URLSearchParams(location.search).get("tier") || undefined;
const watchers = new Map();

function glass(el, options = {}) {
  const old = watchers.get(el);
  if (old) {
    old.stop();
    old.handles.forEach((h) => h.destroy());
  }
  watchers.set(el, watch([apply(el, { tier: forced, ...options })], null));
}

function whenNear(el, start) {
  const seen = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      start();
    },
    { rootMargin: "400px" }
  );
  seen.observe(el);
}

/* ---------- hero and tiers ---------- */

const hero = $("#hero-glass");
const WHO = { refract: "Chromium", frost: "Safari/Firefox", tint: "no backdrop-filter", solid: "reduce transparency on" };
let chosen;

function showTier() {
  const tier = hero.dataset.glassTier;
  $("#badge").textContent = `You're seeing: ${tier} (${chosen && chosen === tier ? "chosen below" : WHO[tier]})`;
  for (const b of $$("#tier-switch button")) b.setAttribute("aria-pressed", String(b.dataset.tier === tier));
}

const HERO = { bezel: 44, thickness: 80 };
glass($("#bar"), { bezel: 18, thickness: 40 });
glass(hero, HERO);
showTier();
new MutationObserver(showTier).observe(hero, { attributes: true, attributeFilter: ["data-glass-tier"] });

$("#tier-switch").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  chosen = button.dataset.tier;
  glass(hero, { ...HERO, tier: chosen });
  showTier();
  if (hero.dataset.glassTier !== chosen)
    $("#tier-note").textContent = "Your device asks for reduced transparency, more contrast or forced colors, so this page stays solid.";
});

/* ---------- playground ---------- */

const stage = $("#stage");
const form = $("#controls");
const START = {
  lens: { variant: "clear", profile: "circle", bezel: 40, thickness: 100, ior: 1.5, blur: 0.4, saturation: 1.6, specular: 0.6, lightAngle: -60, radius: 75 },
  card: { variant: "regular", profile: "squircle", bezel: 24, thickness: 60, ior: 1.5, blur: 6, saturation: 1.6, specular: 0.6, lightAngle: -60, radius: 32 },
};
const pieces = { lens: $("#lens"), card: $("#card") };
const state = structuredClone(START);
const NUMBERS = ["bezel", "thickness", "ior", "blur", "saturation", "specular", "lightAngle", "radius"];
const target = () => form.elements.target.value;

function applyPiece(name) {
  const { radius, ...options } = state[name];
  pieces[name].style.setProperty("--glass-radius", radius + "px");
  glass(pieces[name], options);
}

function showControls() {
  const s = state[target()];
  form.elements.variant.value = s.variant;
  form.elements.profile.value = s.profile;
  for (const n of NUMBERS) form.elements[n].value = s[n];
  showNumbers();
  showCode();
}

function showNumbers() {
  for (const n of NUMBERS) $("#o-" + n).value = form.elements[n].value + form.elements[n].dataset.unit;
}

// Only what differs from the defaults, so the copied code stays short.
function showCode() {
  const name = target();
  const { radius, ...s } = state[name];
  const { defaults } = window.GlassEverywhere;
  const changed = Object.entries(s).filter(([k, v]) => (k === "blur" ? v !== (s.variant === "clear" ? 0.4 : 6) : v !== defaults[k]));
  const body = name === "card" ? "Your text" : "";
  const size = name === "card" ? "padding: 32px 36px" : "width: 230px; height: 150px";
  $("#code-html").textContent =
    `<link rel="stylesheet" href="glass/glass.css">\n<div class="glass" id="${name}"\n     style="--glass-radius: ${radius}px;\n            ${size}">${body}</div>\n<script src="glass/glass.js"></` + "script>";
  const options = changed.map(([k, v]) => `  ${k}: ${JSON.stringify(v)},\n`).join("");
  $("#code-js").textContent =
    `const el = document.getElementById("${name}");\nconst handle = GlassEverywhere.apply(el${options ? `, {\n${options}}` : ""});\nGlassEverywhere.watch([handle], null);`;
}

function readControls() {
  const s = state[target()];
  s.profile = form.elements.profile.value;
  for (const n of NUMBERS) s[n] = Number(form.elements[n].value);
  const variant = form.elements.variant.value;
  if (variant !== s.variant) {
    s.variant = variant;
    s.blur = variant === "clear" ? 0.4 : 6;
    form.elements.blur.value = s.blur;
  }
  showNumbers();
  showCode();
}

// Blur and saturation reuse the cached maps, so they can follow the slider.
// Everything else redraws the maps and waits for release.
const LIVE = new Set(["blur", "saturation"]);
let frame = 0;
form.addEventListener("input", (event) => {
  if (event.target.name === "target") return showControls();
  readControls();
  if (!LIVE.has(event.target.name)) return;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => applyPiece(target()));
});
form.addEventListener("change", (event) => {
  if (event.target.name === "target") return;
  cancelAnimationFrame(frame);
  readControls();
  applyPiece(target());
});
form.addEventListener("reset", (event) => {
  event.preventDefault();
  Object.assign(state, structuredClone(START));
  for (const n in pieces) applyPiece(n);
  showControls();
});
form.addEventListener("submit", (event) => event.preventDefault());

// Pieces move by transform only, so their maps are never rebuilt.
const where = { lens: { x: 0, y: 0 }, card: { x: 0, y: 0 } };
function place(name, x, y) {
  const el = pieces[name];
  where[name] = {
    x: Math.max(0, Math.min(x, stage.clientWidth - el.offsetWidth)),
    y: Math.max(0, Math.min(y, stage.clientHeight - el.offsetHeight)),
  };
  el.style.transform = `translate(${Math.round(where[name].x)}px, ${Math.round(where[name].y)}px)`;
}
function settle() {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  place("card", w * 0.07, h * 0.62);
  place("lens", w * 0.5 - 40, h * 0.18);
}
settle();
let lastWidth = stage.clientWidth;
new ResizeObserver(() => {
  if (stage.clientWidth === lastWidth) return;
  lastWidth = stage.clientWidth;
  for (const n in where) place(n, where[n].x, where[n].y);
}).observe(stage);

for (const [name, el] of Object.entries(pieces)) {
  let grab = null;
  el.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    el.setPointerCapture(event.pointerId);
    grab = { x: event.clientX - where[name].x, y: event.clientY - where[name].y };
  });
  el.addEventListener("pointermove", (event) => grab && place(name, event.clientX - grab.x, event.clientY - grab.y));
  for (const end of ["pointerup", "pointercancel"]) el.addEventListener(end, () => (grab = null));
  el.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? 40 : 10;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!move) return;
    event.preventDefault();
    place(name, where[name].x + move[0], where[name].y + move[1]);
  });
}

showControls();
whenNear(stage, () => Object.keys(pieces).forEach(applyPiece));

/* ---------- copy buttons ---------- */

document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-copy]");
  if (!button) return;
  const text = document.getElementById(button.dataset.copy).textContent;
  let message = "Copied";
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    message = "Select and copy";
    getSelection().selectAllChildren(document.getElementById(button.dataset.copy));
  }
  button.textContent = message;
  $("#copied").textContent = message;
  setTimeout(() => {
    button.textContent = "Copy";
    $("#copied").textContent = "";
  }, 1800);
});

/* ---------- contrast checker ---------- */

const checker = $("#checker");

function check() {
  const { fg, fill, alpha, bg } = Object.fromEntries(new FormData(checker));
  $("#o-alpha").value = Number(alpha).toFixed(2);
  const rows = $("#k-rows");
  const verdict = $("#k-verdict");
  let result;
  try {
    const { r, g, b } = parseColor(fill);
    result = checkContrast({ fg, fill: `rgb(${r} ${g} ${b} / ${alpha})`, backgrounds: bg });
  } catch (error) {
    rows.replaceChildren();
    verdict.textContent = error.message;
    return;
  }
  rows.replaceChildren(
    ...result.rows.map((row) => {
      const li = document.createElement("li");
      const sample = document.createElement("span");
      sample.className = "sample";
      sample.style.background = row.surface;
      sample.style.color = fg.trim();
      sample.textContent = "Readable?";
      const name = document.createElement("span");
      name.textContent = "over " + row.background;
      const score = document.createElement("strong");
      score.textContent = `${formatRatio(row.ratio)}:1 ${row.pass ? "PASS" : "FAIL"}`;
      li.append(sample, name, score);
      return li;
    })
  );
  const minimum =
    result.minOpacity === null
      ? "No opacity of this fill passes over every background."
      : `Minimum fill opacity that passes: ${result.minOpacity}.`;
  verdict.textContent = `${result.pass ? "PASS" : "FAIL"}. Worst case ${formatRatio(result.worst.ratio)}:1 over ${result.worst.background} (AA needs ${result.target}:1). ${minimum}`;
}
checker.addEventListener("input", check);
checker.addEventListener("submit", (event) => event.preventDefault());
check();

/* ---------- platform tabs ---------- */

const tabs = $$("#tabs [role=tab]");
function selectTab(tab) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute("aria-selected", String(on));
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
  }
}
selectTab(tabs[0]);
$("#tabs [role=tablist]").addEventListener("click", (event) => {
  const tab = event.target.closest("[role=tab]");
  if (tab) selectTab(tab);
});
$("#tabs [role=tablist]").addEventListener("keydown", (event) => {
  const i = tabs.indexOf(document.activeElement);
  const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[event.key];
  if (i === -1 || next === undefined) return;
  event.preventDefault();
  const tab = tabs[(next + tabs.length) % tabs.length];
  selectTab(tab);
  tab.focus();
});
