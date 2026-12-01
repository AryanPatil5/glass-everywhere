import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, mkdirSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const bin = root + "bin/glass-everywhere.mjs";
const canonical = (n) => readFileSync(`${root}skills/glass-everywhere/scripts/${n}`, "utf8");
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), "glass-cli-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (...args) => spawnSync(process.execPath, [bin, ...args], { cwd: dir, encoding: "utf8" });
  return { dir, run };
}

test("--help, no command and --version", (t) => {
  const { run } = temp(t);
  for (const args of [["--help"], ["-h"], ["help"], [], ["init", "--help"]]) {
    const r = run(...args);
    assert.equal(r.status, 0);
    for (const word of ["init", "audit", "contrast", "--version"]) assert.ok(r.stdout.includes(word));
  }
  assert.equal(run("--version").stdout.trim(), JSON.parse(readFileSync(root + "package.json")).version);
  const bad = run("wat");
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /Unknown command "wat"/);
});

test("init copies, prints tags, and never overwrites without --force", (t) => {
  const { dir, run } = temp(t);
  const first = run("init");
  assert.equal(first.status, 0);
  assert.equal(readFileSync(join(dir, "glass/glass.js"), "utf8"), canonical("glass.js"));
  assert.equal(readFileSync(join(dir, "glass/glass.css"), "utf8"), canonical("glass.css"));
  assert.ok(first.stdout.includes('<link rel="stylesheet" href="glass/glass.css">'));
  assert.ok(first.stdout.includes('<script src="glass/glass.js"></script>'));
  assert.equal(run("init").status, 0, "identical files are fine");

  writeFileSync(join(dir, "glass/glass.css"), "mine");
  rmSync(join(dir, "glass/glass.js"));
  const blocked = run("init");
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /Nothing copied\. glass\.css already exists/);
  assert.equal(readFileSync(join(dir, "glass/glass.css"), "utf8"), "mine");
  assert.ok(!existsSync(join(dir, "glass/glass.js")), "refuses before copying anything");
  assert.equal(run("init", "--force").status, 0);
  assert.equal(readFileSync(join(dir, "glass/glass.css"), "utf8"), canonical("glass.css"));

  assert.equal(run("init", "public/ui").status, 0);
  assert.ok(existsSync(join(dir, "public/ui/glass.js")));
  writeFileSync(join(dir, "file"), "");
  assert.equal(run("init", "file").status, 2);
  assert.equal(run("init", "--wat").status, 2);
  assert.equal(run("init", "a", "b").status, 2);
});

test("audit and contrast pass arguments and exit codes through", (t) => {
  const { dir, run } = temp(t);
  mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "src/a.css"), ".a{backdrop-filter:blur(4px)}");
  assert.match(run("audit", ".").stdout, /0 errors, 1 warning/);
  assert.equal(run("audit").status, 0);
  assert.equal(run("audit", "src", "--strict").status, 1);
  assert.equal(JSON.parse(run("audit", ".", "--json").stdout).summary.warn, 1);
  assert.equal(run("audit", "nope").status, 2);
  const args = ["contrast", "--fg", "#0b0b0f", "--bg", "white, rgb(0, 0, 0)", "--fill"];
  assert.equal(run(...args, "rgb(255 255 255 / .5)").status, 0);
  assert.equal(run(...args, "rgb(255 255 255 / .2)").status, 1);
  assert.equal(run("contrast").status, 2);
});

test("a fresh init passes its own audit", (t) => {
  const { run } = temp(t);
  run("init");
  assert.match(run("audit", ".", "--strict").stdout, /0 errors, 0 warnings, 0 info/);
});

test("runs through a symlink, as npm installs it", (t) => {
  const { dir } = temp(t);
  symlinkSync(bin, join(dir, "glass-everywhere"));
  const r = spawnSync(join(dir, "glass-everywhere"), ["audit", dir], { encoding: "utf8" });
  assert.match(r.stdout, /0 errors/);
});
