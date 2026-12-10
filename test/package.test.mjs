import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, cpSync, readFileSync, rmSync, appendFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const json = (f) => JSON.parse(readFileSync(root + f, "utf8"));
const pkg = json("package.json");

test("every exported, main and module path exists", () => {
  const paths = [];
  const walk = (v) => (typeof v === "string" ? paths.push(v) : Object.values(v).forEach(walk));
  walk(pkg.exports);
  walk(pkg.bin || {});
  paths.push(pkg.main, pkg.module);
  for (const p of paths) assert.ok(existsSync(join(root, p)), p);
});

test("no runtime dependencies", () => assert.equal(pkg.dependencies, undefined));

test("versions and names agree across manifests", () => {
  const [plugin] = json(".claude-plugin/marketplace.json").plugins;
  assert.equal(plugin.version, pkg.version);
  assert.equal(plugin.name, pkg.name);
  // Only the skill folder: pointing at the root would make installs run npm install.
  assert.ok(existsSync(join(root, plugin.source, "SKILL.md")));
  assert.ok(!existsSync(join(root, plugin.source, "package.json")));
});

test("require and import give the same API, and load without a DOM", async () => {
  const cjs = createRequire(import.meta.url)("glass-everywhere");
  const esm = await import("glass-everywhere");
  assert.deepEqual(Object.keys(esm.default), Object.keys(cjs));
  assert.deepEqual(Object.keys(esm).filter((k) => k !== "default").sort(), Object.keys(cjs).sort());
  assert.equal(cjs.detectTier(), "frost");
  assert.deepEqual(cjs.auto(), []);
  const { checkContrast } = await import("glass-everywhere/contrast");
  assert.equal(typeof checkContrast, "function");
});

test("the script works as a plain global", () => {
  const src = readFileSync(root + "skills/glass-everywhere/scripts/glass.js", "utf8");
  const check = 'if (typeof globalThis.GlassEverywhere?.apply !== "function") process.exit(1);';
  const r = spawnSync(process.execPath, ["--input-type=module"], { input: src + "\n" + check, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
});

test("the drift check passes now and fails after an edit to glass.js", (t) => {
  const run = (dir) => spawnSync(process.execPath, [join(dir, "tools/build.mjs"), "--check"], { encoding: "utf8" });
  assert.equal(run(root).status, 0);
  const dir = mkdtempSync(join(tmpdir(), "glass-drift-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const d of ["tools", "dist", "skills", "react"]) cpSync(root + d, join(dir, d), { recursive: true });
  const file = join(dir, "skills/glass-everywhere/scripts/glass.js");
  const edited = readFileSync(file, "utf8").replace("ior: 1.5", "ior: 1.6");
  rmSync(file);
  appendFileSync(file, edited);
  const r = run(dir);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /out of date/);
});
