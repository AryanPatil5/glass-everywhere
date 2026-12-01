import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../skills/glass-everywhere/", import.meta.url));
const read = (f) => readFileSync(root + f, "utf8");
const skill = read("SKILL.md");
const glass = createRequire(import.meta.url)("../skills/glass-everywhere/scripts/glass.js");

test("frontmatter is valid and names every stack", () => {
  const [, front] = /^---\n([\s\S]*?)\n---\n/.exec(skill);
  assert.match(front, /^name: glass-everywhere$/m);
  const description = /^description: (.*)$/m.exec(front)[1];
  assert.ok(description.length <= 1024, `${description.length} characters`);
  assert.ok(!description.includes(": "), "unquoted YAML must not contain a colon and space");
  for (const word of ["liquid glass", "glassmorphism", "frosted", "iOS 26", "SwiftUI", "React Native", "Flutter", "Compose", "web", "legibility", "browser support", "performance"])
    assert.ok(description.includes(word), word);
});

test("SKILL.md stays short and its file references exist", () => {
  assert.ok(skill.split("\n").length < 200);
  for (const [path] of skill.matchAll(/(?:references|scripts)\/[\w-]+\.\w+/g)) assert.ok(existsSync(root + path), path);
});

test("documented options and defaults match glass.js", () => {
  const rows = [...read("references/web.md").matchAll(/^\| `(\w+)` \| `(data-glass-[\w-]+)` \| ([^|]+) \|/gm)];
  const documented = Object.fromEntries(rows.map((r) => [r[1], r]));
  for (const [name, value] of Object.entries(glass.defaults)) {
    assert.ok(documented[name], `${name} is undocumented`);
    assert.equal(documented[name][3].trim().replace(/`/g, ""), String(value), name);
  }
  assert.ok(documented.blur);
  for (const [, name, attr] of rows) assert.equal(attr, "data-glass-" + name.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()));
});

test("documented CSS variables exist in glass.css", () => {
  const css = read("scripts/glass.css");
  for (const [v] of read("references/web.md").matchAll(/--glass-[\w-]+/g)) assert.ok(css.includes(v + ":"), v);
});
