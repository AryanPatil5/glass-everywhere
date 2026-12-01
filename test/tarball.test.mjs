import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync, existsSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

test("the packed tarball installs and everything in it works", (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "glass-tarball-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const sh = (cmd, args, options) => execFileSync(cmd, args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...options });

  const [packed] = JSON.parse(sh("npm", ["pack", "--json", "--ignore-scripts", "--pack-destination", dir], { cwd: root }));
  const files = packed.files.map((f) => f.path);
  for (const f of files)
    assert.match(f, /^(skills\/glass-everywhere\/|bin\/|react\/|dist\/|package\.json$|README\.md$|LICENSE$)/, f);
  assert.ok(!files.some((f) => /test|fixture|gitkeep/.test(f)));
  assert.ok(files.includes("skills/glass-everywhere/SKILL.md"));

  writeFileSync(join(dir, "package.json"), '{"name":"throwaway","private":true}');
  sh("npm", ["install", "--no-audit", "--no-fund", "--ignore-scripts", "--omit=peer", join(dir, packed.filename)]);
  assert.ok(!existsSync(join(dir, "node_modules/react")), "React is not pulled in");
  const node = (code, type) => sh(process.execPath, ["--input-type=" + type, "-e", code]).trim();

  assert.equal(node('console.log(typeof require("glass-everywhere").apply)', "commonjs"), "function");
  assert.equal(node('import g, { apply } from "glass-everywhere"; console.log(g.apply === apply)', "module"), "true");
  assert.equal(node('import { checkContrast } from "glass-everywhere/contrast"; console.log(checkContrast({ fg: "black", fill: "white", backgrounds: "black" }).pass)', "module"), "true");
  assert.match(node('console.log(require.resolve("glass-everywhere/glass.css"))', "commonjs"), /scripts\/glass\.css$/);

  for (const p of ["react", "react-dom", "scheduler"]) if (existsSync(root + "node_modules/" + p)) symlinkSync(root + "node_modules/" + p, join(dir, "node_modules", p));
  const render = 'renderToString(createElement(Glass, null, "x"))';
  assert.equal(node(`import { createElement } from "react"; import { renderToString } from "react-dom/server"; import { Glass } from "glass-everywhere/react"; console.log(${render})`, "module"), '<div class="glass" data-glass-variant="regular">x</div>');
  assert.equal(node(`const { createElement } = require("react"), { renderToString } = require("react-dom/server"), { Glass } = require("glass-everywhere/react"); console.log(${render})`, "commonjs"), '<div class="glass" data-glass-variant="regular">x</div>');

  const cli = (...args) => spawnSync("npx", ["--no-install", "glass-everywhere", ...args], { cwd: dir, encoding: "utf8" });
  assert.equal(cli("--version").stdout.trim(), packed.version);
  assert.match(cli("--help").stdout, /Usage:/);
  assert.equal(cli("init").status, 0);
  assert.ok(existsSync(join(dir, "glass/glass.js")));
  assert.match(cli("audit", ".").stdout, /0 errors, 0 warnings/);
  assert.equal(cli("contrast", "--fg", "#0b0b0f", "--fill", "rgb(255 255 255 / .5)", "--bg", "white,black").status, 0);
  assert.equal(cli("contrast", "--fg", "white", "--fill", "rgb(255 255 255 / .5)", "--bg", "white").status, 1);
});
