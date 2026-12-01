// Assembles _site/ from site/ plus the canonical scripts, so nothing is copied into the repo.
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = root + "_site/";
rmSync(out, { recursive: true, force: true });
cpSync(root + "site", out, { recursive: true });
mkdirSync(out + "glass");
for (const file of ["glass.css", "glass.js", "contrast-core.mjs"])
  cpSync(`${root}skills/glass-everywhere/scripts/${file}`, `${out}glass/${file}`);
console.log("Built _site/");
