#!/usr/bin/env node
/*! glass-everywhere | MIT License | Copyright (c) 2026 Aryan Patil */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const scripts = fileURLToPath(new URL("../skills/glass-everywhere/scripts/", import.meta.url));
const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

const HELP = `glass-everywhere ${version}
Liquid glass for every browser and every stack.

Usage:
  glass-everywhere init [dir] [--force]
      Copy glass.js and glass.css into dir (default: ./glass).
      Existing files are kept unless you pass --force.

  glass-everywhere audit [dir] [--json] [--strict]
      Check a project's glass UI for accessibility, browser support and performance.

  glass-everywhere contrast --fg <color> --fill <color> --bg "<c1>,<c2>,..."
                            [--level AA|AAA] [--large] [--json]
      Check that text on a glass fill is readable over each background.

  glass-everywhere --help | --version

Docs: https://aryanpatil5.github.io/glass-everywhere/`;

function run(script, args) {
  const r = spawnSync(process.execPath, [join(scripts, script), ...args], { stdio: "inherit" });
  if (r.error) throw r.error;
  return r.status ?? 1;
}

function init(args) {
  const unknown = args.find((a) => a.startsWith("-") && a !== "--force");
  if (unknown) throw new Error(`Unknown option "${unknown}". Try --help.`);
  const dirs = args.filter((a) => !a.startsWith("-"));
  if (dirs.length > 1) throw new Error("Give one folder.");
  const force = args.includes("--force");
  const dir = resolve(dirs[0] || "glass");
  const names = ["glass.css", "glass.js"];

  if (existsSync(dir) && !statSync(dir).isDirectory()) throw new Error(`"${dir}" is a file, not a folder.`);
  const same = (n) => readFileSync(join(dir, n)).equals(readFileSync(join(scripts, n)));
  const blocked = names.filter((n) => existsSync(join(dir, n)) && !same(n));
  if (blocked.length && !force)
    throw new Error(`Nothing copied. ${blocked.join(" and ")} already exist${blocked.length === 1 ? "s" : ""} in ${show(dir)} and would change. Use --force to overwrite.`);

  mkdirSync(dir, { recursive: true });
  for (const n of names) copyFileSync(join(scripts, n), join(dir, n));
  const at = show(dir);
  console.log(`Copied glass.css and glass.js to ${at}

Paste these, with paths that match where your site serves them:

  <link rel="stylesheet" href="${at}/glass.css">
  <script src="${at}/glass.js"></script>

Then mark an element and start it after it exists:

  <nav class="glass" data-glass>...</nav>
  <script>GlassEverywhere.watch(GlassEverywhere.auto());</script>`);
  return 0;
}

const show = (dir) => relative(process.cwd(), dir).split(sep).join("/") || ".";

const [command, ...args] = process.argv.slice(2);
try {
  if (command === "audit") process.exitCode = run("audit.mjs", args);
  else if (command === "contrast") process.exitCode = run("contrast.mjs", args);
  else if (command === "init" && !args.includes("--help") && !args.includes("-h")) process.exitCode = init(args);
  else if (command === "--version" || command === "-v") console.log(version);
  else if (!command || command === "init" || command === "help" || command === "--help" || command === "-h") console.log(HELP);
  else throw new Error(`Unknown command "${command}". Try --help.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
