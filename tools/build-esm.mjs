// Builds dist/glass.mjs from the canonical glass.js.
//   node tools/build-esm.mjs           write it
//   node tools/build-esm.mjs --check   fail if it is out of date
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const source = new URL("../skills/glass-everywhere/scripts/glass.js", import.meta.url);
const target = new URL("../dist/glass.mjs", import.meta.url);
const text = readFileSync(source, "utf8");

const banner = /^\/\*![\s\S]*?\*\/\n/.exec(text)[0];
const open = /\}\)\(typeof globalThis[^\n]*, function \(\) \{\n/.exec(text);
const close = text.lastIndexOf("});");
if (!open || close === -1) throw new Error("glass.js no longer has the wrapper this build expects.");
const body = text.slice(open.index + open[0].length, close);
const names = /\n {2}return \{ ([\w, ]+) \};\n$/.exec(body);
if (!names) throw new Error("glass.js no longer ends with a plain return { ... }.");

const output = `${banner}// Generated from skills/glass-everywhere/scripts/glass.js by tools/build-esm.mjs. Do not edit.
const GlassEverywhere = /* @__PURE__ */ (function () {
${body}})();

export const { ${names[1]} } = GlassEverywhere;
export default GlassEverywhere;
`;

if (process.argv.includes("--check")) {
  if (!existsSync(target) || readFileSync(target, "utf8") !== output) {
    console.error("dist/glass.mjs is out of date. Run: npm run build");
    process.exit(1);
  }
  console.log("dist/glass.mjs is up to date.");
} else {
  writeFileSync(target, output);
  console.log("Wrote dist/glass.mjs");
}
