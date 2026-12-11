import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { audit } from "../skills/glass-everywhere/scripts/audit.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const cli = join(here, "../skills/glass-everywhere/scripts/audit.mjs");
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });

function project(t, files) {
  const dir = mkdtempSync(join(tmpdir(), "glass-audit-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), body);
  }
  return dir;
}
const rules = (t, files) => audit(project(t, files)).findings.map((f) => f.rule);
const SAFE = "@media (prefers-reduced-transparency: reduce) {} @media (forced-colors: active) {}";

const EXPECTED = {
  "compat/svg-backdrop-only": ["error", "style.css:2"],
  "compose/lens-shape": ["error", "app/Glass.kt:4"],
  "perf/large-blur": ["warn", "style.css:4"],
  "perf/too-many-surfaces": ["warn", "style.css:2"],
  "perf/animated-map-size": ["warn", "map.html:2"],
  "a11y/reduced-transparency": ["warn", "many.css:1"],
  "swiftui/missing-container": ["warn", "app/View.swift:7"],
  "react-native/no-fallback": ["warn", "app/App.tsx:2"],
  "a11y/forced-colors": ["info", "many.css:1"],
  "a11y/white-text-on-glass": ["info", "style.css:4"],
  "compat/webkit-prefix": ["info", "style.css:8"],
  "swiftui/too-many-prominent": ["info", "app/View.swift:10"],
  "swiftui/clear-legibility": ["info", "app/View.swift:7"],
  "swiftui/availability": ["info", "app/View.swift:6"],
  "flutter/experimental": ["info", "app/main.dart:1"],
  "a11y/text-on-clear-glass": ["warn", "clear.html:1"],
  "swiftui/glass-on-content": ["warn", "app/Feed.swift:7"],
  "swiftui/glass-on-glass": ["warn", "app/Feed.swift:16"],
  "swiftui/reduce-transparency": ["warn", "app/Feed.swift:20"],
  "swiftui/widget-glass": ["warn", "app/Widget.swift:9"],
  "swiftui/interactive-static": ["warn", "app/Widget.swift:9"],
};

test("every rule fires on the bad fixtures at the right place", () => {
  const { findings } = audit(join(here, "fixtures/bad"));
  for (const [rule, [severity, where]] of Object.entries(EXPECTED)) {
    const hits = findings.filter((f) => f.rule === rule);
    assert.ok(hits.length, `${rule} did not fire`);
    assert.equal(hits[0].severity, severity, rule);
    assert.ok(hits.some((f) => `${f.file}:${f.line}` === where), `${rule}: ${hits.map((f) => f.file + ":" + f.line)}`);
    assert.ok(hits.every((f) => f.message && f.fix), rule);
  }
  assert.deepEqual([...new Set(findings.map((f) => f.rule))].sort(), Object.keys(EXPECTED).sort());
  assert.equal(findings.filter((f) => f.rule === "compat/svg-backdrop-only").length, 1);
  assert.equal(findings.filter((f) => f.rule === "perf/large-blur").length, 1, "a prefixed pair is one finding");
});

test("good fixtures are completely clean", () => {
  assert.deepEqual(audit(join(here, "fixtures/good")).findings, []);
});

test("skips dependency, build, minified, huge and ignored files, and symlinks", (t) => {
  const bad = ".n{backdrop-filter:url(#g)}";
  const dir = project(t, {
    "node_modules/x/a.css": bad, "dist/a.css": bad, ".next/a.css": bad, "vendor/a.css": bad, "Pods/a.css": bad,
    ".claude/skills/x/a.css": bad, "a.min.css": bad, "huge.css": bad + " ".repeat(1100000), "long.css": bad + ".a{b:c}".repeat(2000),
    "old/a.css": bad, "pkg/gen/deep/a.css": bad, "x.gen.css": bad, ".glass-everywhere-ignore": "# note\n/old/\n**/gen\n*.gen.css\n", "notes.md": bad,
  });
  symlinkSync(join(dir, "old"), join(dir, "link"));
  const r = audit(dir);
  assert.deepEqual([r.files, r.findings], [0, []]);
});

test("svg-backdrop-only is judged per rule block", (t) => {
  const hit = (css, name = "a.css") => rules(t, { [name]: css + SAFE }).includes("compat/svg-backdrop-only");
  assert.ok(hit(".nav { backdrop-filter: url(#g) } .card { backdrop-filter: blur(8px) }"));
  assert.ok(hit(".card { backdrop-filter: blur(8px) } .nav { backdrop-filter: url(#g) }"));
  assert.ok(hit(".a { .nav { backdrop-filter: url(#g) } backdrop-filter: blur(8px); }", "a.scss"), "nested child is its own block");
  assert.ok(hit(".a { backdrop-filter: url(#g); .b { backdrop-filter: blur(8px); } }", "a.scss"), "parent does not borrow from a child");
  assert.ok(hit(".nav\n  backdrop-filter: url(#g)\n.card\n  backdrop-filter: blur(8px)\n", "a.sass"));
  assert.ok(hit(".nav { backdrop-filter: url(#g) blur(4px) }"), "one declaration is all or nothing");
  assert.ok(hit('<div style="backdrop-filter: url(#g)"></div><p style="backdrop-filter: blur(2px)"></p>'.replace("><p", ">\n<p"), "a.html"));
  assert.ok(hit('const s = { backdropFilter: "url(#g)" }; const b = { backdropFilter: "blur(4px)" };', "a.tsx"));
  assert.ok(hit('el.style.backdropFilter = "url(#g)";', "a.js"));
  assert.ok(!hit(".nav { -webkit-backdrop-filter: blur(8px); backdrop-filter: url('#g') }"));
  assert.ok(!hit('const s = { WebkitBackdropFilter: "blur(4px)", backdropFilter: "url(#g)" };', "a.tsx"));
  assert.ok(!hit('.nav[data-glass-tier="refract"] { backdrop-filter: url(#g) }'));
  assert.ok(!hit("@supports (x: y) { .nav { backdrop-filter: url(#g) } }"));
  assert.ok(!hit("// .nav { backdrop-filter: url(#g) }\n", "a.scss"));
  assert.ok(hit("/* handled with @supports, honest */ .nav { backdrop-filter: url(#g) }"), "a comment is not a fallback");
});

test("@supports conditions are not surfaces and prefix pairs count once", (t) => {
  const pair = (i) => `.s${i}{-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}`;
  const many = (n) => rules(t, { "a.css": SAFE + "@supports (backdrop-filter: blur(1px)) {}" + Array.from({ length: n }, (_, i) => pair(i)).join("\n") });
  assert.ok(!many(12).includes("perf/too-many-surfaces"));
  assert.ok(many(13).includes("perf/too-many-surfaces"));
});

test("smaller rules", (t) => {
  assert.ok(rules(t, { "a.css": SAFE + ".a{-webkit-backdrop-filter:blur(3rem);backdrop-filter:blur(3rem)}" }).includes("perf/large-blur"));
  assert.deepEqual(rules(t, { "a.css": SAFE + ".a{-webkit-backdrop-filter:blur(40px);backdrop-filter:blur(40px)}" }), []);
  assert.deepEqual(rules(t, { "a.css": ".a { color: white }" }), []);
  assert.deepEqual(rules(t, { "a.html": "<feDisplacementMap/><style>.a{transition:line-height 1s}</style>" }), []);
  assert.ok(rules(t, { "a.html": "<feDisplacementMap/><style>@keyframes k { from { width: 1px } }</style>" }).includes("perf/animated-map-size"));
  const tw = rules(t, { "a.tsx": '<div className="backdrop-blur text-white" />' });
  assert.ok(tw.includes("a11y/reduced-transparency") && tw.includes("a11y/white-text-on-glass"));
  assert.deepEqual(rules(t, { "a.js": 'import "glass-everywhere/glass.css"; el.style.backdropFilter = "blur(4px)"' }), []);
  assert.ok(rules(t, { "a.kt": "class Star : Shape {}\nModifier.drawBackdrop(backdrop = b, shape = { Star() }, effects = { lens(1f, 2f) })" }).includes("compose/lens-shape"));
  assert.ok(!rules(t, { "a.swift": "@available(iOS 26.0, *)\nstruct V { let v = Text(\"\").glassEffect() }" }).includes("swiftui/availability"));
});

test("SwiftUI content, nesting and reduce-transparency rules", (t) => {
  const swift = (body) => rules(t, { "a.swift": "@available(iOS 26, *)\n" + body });
  const has = (body, rule) => swift(body).includes(rule);
  assert.ok(has("List { ForEach(items) { i in Text(i).padding().glassEffect() } }", "swiftui/glass-on-content"));
  assert.ok(has("ScrollView { LazyVStack { Row().glassEffect() } }", "swiftui/glass-on-content"));
  assert.ok(!has("List { Text(\"a\") }.toolbar { ToolbarItem { Button(\"b\") {}.glassEffect() } }", "swiftui/glass-on-content"), "toolbar is chrome");
  assert.ok(!has("ForEach(tabs) { t in GlassEffectContainer { Icon(t).glassEffect() } }", "swiftui/glass-on-content"), "nearest block wins");
  assert.ok(has("HStack {\n  Icon().glassEffect()\n}\n.padding()\n.glassEffect(in: .capsule)", "swiftui/glass-on-glass"));
  assert.ok(!has("HStack {\n  Icon().glassEffect()\n}\n.padding()\nText(\"x\").glassEffect()", "swiftui/glass-on-glass"));
  assert.ok(!has("GlassEffectContainer {\n  A().glassEffect()\n  B().glassEffect()\n}", "swiftui/glass-on-glass"));
  assert.ok(has("Text(\"a\").background(.blur(radius: 8))", "swiftui/reduce-transparency") || has("Image(\"a\").blur(radius: 8)", "swiftui/reduce-transparency"));
  assert.ok(has("Text(\"a\").background(Color.white.opacity(0.4))", "swiftui/reduce-transparency"));
  assert.ok(!has("@Environment(\\.accessibilityReduceTransparency) var r\nText(\"a\").background(Color.white.opacity(r ? 1 : 0.4))", "swiftui/reduce-transparency"));
  assert.ok(!has("Text(\"a\").background(.ultraThinMaterial)", "swiftui/reduce-transparency"), "system materials adapt");
  const sib = (body) => has(body, "swiftui/missing-container");
  assert.ok(sib("HStack {\n  A().glassEffect()\n  B().glassEffect()\n}"), "siblings in a stack");
  assert.ok(sib("ZStack {\n  A().glassEffect()\n  VStack { Text(\"x\") }\n  B().glassEffect()\n}"));
  assert.ok(!sib("HStack {\n  A().glassEffect()\n  B().glassEffect()\n}".replace("HStack", "GlassEffectContainer")), "container");
  assert.ok(!sib("GlassEffectContainer {\n  HStack {\n    A().glassEffect()\n    B().glassEffect()\n  }\n}"), "container further up");
  assert.ok(!sib("ZStack {\n  Content()\n  VStack { Fab().glassEffect() }\n}\n.toolbar { ToolbarItem { Bar().glassEffect() } }"), "different parts of the hierarchy");
  assert.ok(!sib("VStack {\n  A().glassEffect()\n}\nHStack {\n  B().glassEffect()\n}"), "separate stacks");
  assert.ok(!sib("A().glassEffect()\nB().glassEffect()"), "no block, can't tell");
  const widget = (body) => rules(t, { "w.swift": "import WidgetKit\n@available(iOS 26, *)\n" + body });
  assert.ok(widget("Text(\"a\").glassEffect()").includes("swiftui/widget-glass"));
  assert.ok(!has("Text(\"a\").glassEffect()", "swiftui/widget-glass"), "no WidgetKit import");
  assert.ok(!widget("Text(\"a\").background(.ultraThinMaterial)").includes("swiftui/widget-glass"));
  assert.ok(has("Text(\"a\").glassEffect(.regular.interactive())", "swiftui/interactive-static"));
  assert.ok(has("Image(systemName: \"star\")\n  .padding()\n  .glassEffect(.regular.tint(.blue).interactive(), in: .capsule)", "swiftui/interactive-static"));
  assert.ok(!has("Button(\"a\") {}.glassEffect(.regular.interactive())", "swiftui/interactive-static"));
  assert.ok(!has("Text(\"a\")\n  .glassEffect(.regular.interactive())\n  .onTapGesture { go() }", "swiftui/interactive-static"));
  assert.ok(!has("Text(\"a\").glassEffect(.regular)", "swiftui/interactive-static"));
  assert.ok(!has("HStack {\n  Button(\"a\") {}\n}\n.glassEffect(.regular.interactive())", "swiftui/interactive-static"), "can't tell, so stay quiet");
});

test("text on clear glass, in SwiftUI and markup", (t) => {
  const has = (files) => rules(t, files).includes("a11y/text-on-clear-glass");
  assert.ok(has({ "a.swift": 'Text("Play").padding().glassEffect(.clear)' }));
  assert.ok(has({ "a.swift": 'HStack {\n  Label("Now", systemImage: "play")\n}\n.padding()\n.glassEffect(.clear, in: .capsule)' }));
  assert.ok(has({ "a.swift": 'Button("Play") {}.buttonStyle(.glass(.clear))' }));
  assert.ok(!has({ "a.swift": 'Image(systemName: "play").padding().glassEffect(.clear)' }), "symbols are fine");
  assert.ok(!has({ "a.swift": 'Text("Play").padding().glassEffect()' }), "regular is fine");
  assert.ok(has({ "a.html": '<div class="glass" data-glass data-glass-variant="clear"><span>Play</span></div>' }));
  assert.ok(has({ "a.tsx": 'export const A = () => <Glass variant="clear">{label}</Glass>;' }));
  assert.ok(!has({ "a.html": '<div class="glass" data-glass data-glass-variant="clear"></div><p>Play</p>' }));
  assert.ok(!has({ "a.tsx": '<Glass variant="clear"><Icon /></Glass>' }));
  assert.ok(!has({ "a.html": '<div class="glass" data-glass-variant="regular">Play</div>' }));
});

test("CLI exit codes, --json, --strict and help", (t) => {
  const bad = join(here, "fixtures/bad"), good = join(here, "fixtures/good");
  assert.equal(run(bad).status, 1);
  assert.match(run(bad).stdout, /error {2}app\/Glass\.kt:4 {2}compose\/lens-shape[\s\S]*2 errors, \d+ warnings, \d+ info/);
  assert.equal(run(good, "--strict").status, 0);
  const warnOnly = project(t, { "a.css": ".a{backdrop-filter:blur(4px)}" });
  assert.equal(run(warnOnly).status, 0);
  assert.equal(run(warnOnly, "--strict").status, 1);
  const j = JSON.parse(run(bad, "--json").stdout);
  assert.equal(j.summary.error, 2);
  const order = j.findings.map((f) => ["error", "warn", "info"].indexOf(f.severity));
  assert.deepEqual(order, [...order].sort());
  assert.equal(run(join(bad, "nope")).status, 2);
  assert.equal(run("--wat").status, 2);
  assert.equal(run("--help").status, 0);
});

test("runs through a symlinked command, as npm installs it", (t) => {
  const dir = project(t, { "a.css": ".a{color:red}" });
  symlinkSync(cli, join(dir, "cmd"));
  const r = spawnSync(process.execPath, [join(dir, "cmd"), dir], { encoding: "utf8" });
  assert.match(r.stdout, /0 errors/);
});

test("bad fixtures inside node_modules are never read", (t) => {
  const dir = project(t, {});
  cpSync(join(here, "fixtures/bad"), join(dir, "node_modules/pkg"), { recursive: true });
  assert.equal(audit(dir).files, 0);
});

test("this repository passes with 0 errors and 0 warnings", () => {
  const { summary, findings } = audit(join(here, ".."));
  assert.deepEqual([summary.error, summary.warn], [0, 0], JSON.stringify(findings, null, 1));
});
