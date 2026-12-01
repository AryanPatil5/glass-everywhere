// Generates the module formats that aren't written by hand.
//   node tools/build.mjs           write them
//   node tools/build.mjs --check   fail if any is out of date
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const at = (path) => new URL("../" + path, import.meta.url);
const read = (path) => readFileSync(at(path), "utf8");
const must = (value, what) => {
  if (!value) throw new Error(`The source changed shape: can't find ${what}.`);
  return value;
};
const note = (from) => `// Generated from ${from} by tools/build.mjs. Do not edit.\n`;

function glassModule() {
  const from = "skills/glass-everywhere/scripts/glass.js";
  const text = read(from);
  const banner = must(/^\/\*![\s\S]*?\*\/\n/.exec(text), "the license banner")[0];
  const open = must(/\}\)\(typeof globalThis[^\n]*, function \(\) \{\n/.exec(text), "the module wrapper");
  const body = text.slice(open.index + open[0].length, text.lastIndexOf("});"));
  const names = must(/\n {2}return \{ ([\w, ]+) \};\n$/.exec(body), "the returned API")[1];
  return `${banner}${note(from)}const GlassEverywhere = /* @__PURE__ */ (function () {
${body}})();

export const { ${names} } = GlassEverywhere;
export default GlassEverywhere;
`;
}

function reactCommonJS() {
  const from = "react/index.mjs";
  const swap = (text, find, replace) => {
    must(text.split(find).length === 2, find);
    return text.replace(find, () => replace);
  };
  let text = read(from);
  const react = must(/^import (\{[^}]+\}) from "react";$/m.exec(text), "the React import");
  text = swap(text, react[0], `const ${react[1]} = require("react");`);
  text = swap(text, 'import { apply, watch } from "../dist/glass.mjs";', 'const { apply, watch } = require("../skills/glass-everywhere/scripts/glass.js");');
  text = swap(text, "export const Glass =", "const Glass =");
  text = swap(text, "export default Glass;", "exports.Glass = Glass;\nexports.default = Glass;\nObject.defineProperty(exports, \"__esModule\", { value: true });");
  return swap(text, '"use client";\n', '"use client";\n' + note(from));
}

const outputs = { "dist/glass.mjs": glassModule(), "dist/react.cjs": reactCommonJS() };
const check = process.argv.includes("--check");
for (const [path, content] of Object.entries(outputs)) {
  const current = existsSync(at(path)) && read(path) === content;
  if (!check) {
    writeFileSync(at(path), content);
    console.log(`Wrote ${path}`);
  } else if (current) console.log(`${path} is up to date.`);
  else {
    console.error(`${path} is out of date. Run: npm run build`);
    process.exitCode = 1;
  }
}
