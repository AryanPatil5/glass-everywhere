// Runs node --check on every script in the repo.
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const skip = new Set(["node_modules", ".git", "_site", "test-results", "fixtures"]);
const files = [];
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) skip.has(e.name) || walk(join(dir, e.name));
    // Browser modules use .js here, which node would read as CommonJS.
    else if (/\.(mjs|cjs|js)$/.test(e.name) && !dir.startsWith("site")) files.push(join(dir, e.name));
  }
})(".");
let bad = 0;
for (const f of files) bad += spawnSync(process.execPath, ["--check", f], { stdio: "inherit" }).status ? 1 : 0;
bad += spawnSync(process.execPath, ["--check", "--input-type=module", "-"], { input: readFileSync("site/site.js"), stdio: ["pipe", "inherit", "inherit"] }).status ? 1 : 0;
console.log(`${files.length + 1} scripts checked, ${bad} with errors`);
process.exitCode = bad ? 1 : 0;
