import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkContrast } from "../skills/glass-everywhere/scripts/contrast-core.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (f) => readFileSync(root + f, "utf8");
const readme = read("README.md").replace(/<!--[\s\S]*?-->/g, "");
const pkg = JSON.parse(read("package.json"));
const APPLE = "Liquid Glass is Apple's design language. This project is not affiliated with or endorsed by Apple.";

test("local links and images exist", () => {
  for (const [, path] of readme.matchAll(/\]\((?!https?:)([^)#]+)\)/g)) assert.ok(existsSync(root + path), path);
});

test("CDN links name the current version and published files", () => {
  const links = [...readme.matchAll(/npm\/glass-everywhere@([\d.]+)\/([^"]+)/g)];
  assert.equal(links.length, 2);
  for (const [, version, path] of links) {
    assert.equal(version, pkg.version);
    assert.ok(existsSync(root + path), path);
  }
});

test("install commands and required notices are on the README and the site", () => {
  const site = read("site/index.html");
  for (const text of ["npx skills add AryanPatil5/glass-everywhere", "/plugin marketplace add AryanPatil5/glass-everywhere", "/plugin install glass-everywhere@glass-everywhere", "~/.claude/skills/", "npm i glass-everywhere", "kube.io/blog/liquid-glass-css-svg", "winaviation/liquid-glass-demo", APPLE]) {
    assert.ok(readme.includes(text), `README: ${text}`);
    assert.ok(site.includes(text), `site: ${text}`);
  }
});

test("the legibility claim holds for both themes", () => {
  const css = read("skills/glass-everywhere/scripts/glass.css");
  const fills = [...css.matchAll(/--glass-fill: (rgb[^;]+);/g)].map((m) => m[1]);
  for (const [fg, fill] of [["#0b0b0f", fills[0]], ["white", fills[1]]])
    assert.ok(checkContrast({ fg, fill, backgrounds: "white,black" }).worst.ratio > 5.8, fill);
});

test("the changelog covers the current version", () => assert.ok(read("CHANGELOG.md").includes(`## ${pkg.version} - `)));
