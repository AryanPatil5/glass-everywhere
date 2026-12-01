#!/usr/bin/env node
/*! glass-everywhere | MIT License | Copyright (c) 2026 Aryan Patil */
import { checkContrast, formatRatio } from "./contrast-core.mjs";

const HELP = `Check that text on a glass fill is readable over each background (WCAG 2).

Usage: contrast.mjs --fg <color> --fill <color with alpha> --bg "<c1>,<c2>,..."
                    [--level AA|AAA] [--large] [--json]

  --fg      text color
  --fill    glass fill, e.g. "rgb(255 255 255 / .5)"
  --bg      comma-separated backgrounds to test; include the darkest and brightest
  --level   AA (default, 4.5:1) or AAA (7:1)
  --large   large text: 24px+, or 18.66px+ bold (AA 3:1, AAA 4.5:1)
  --json    machine-readable output

Colors: hex (3, 4, 6 or 8 digits), rgb(), rgba(), white, black, transparent.
Exit code: 0 pass, 1 fail, 2 bad input.`;

function parseArgs(argv) {
  const out = { level: "AA", large: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    const [, name, inline] = /^--([a-z]+)(?:=([\s\S]*))?$/.exec(argv[i]) || [];
    if (name === "help" || argv[i] === "-h") out.help = true;
    else if (name === "large" || name === "json") out[name] = true;
    else if (["fg", "fill", "bg", "level"].includes(name)) {
      const value = inline !== undefined ? inline : argv[++i];
      if (value === undefined || value.startsWith("--")) throw new Error(`--${name} needs a value.`);
      out[name] = value;
    } else throw new Error(`Unknown option "${argv[i]}".`);
  }
  return out;
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help) return console.log(HELP);
  const missing = ["fg", "fill", "bg"].filter((k) => !o[k]);
  if (missing.length) throw new Error(`Missing ${missing.map((k) => "--" + k).join(", ")}. Try --help.`);

  const r = checkContrast({ fg: o.fg, fill: o.fill, backgrounds: o.bg, level: o.level.toUpperCase(), large: o.large });
  process.exitCode = r.pass ? 0 : 1;
  if (o.json) return console.log(JSON.stringify(r, null, 2));

  const width = Math.max(10, ...r.rows.map((row) => row.background.length));
  console.log(`Text ${r.fg} on fill ${r.fill}. ${r.level}${r.large ? " large text" : ""} needs ${r.target}:1\n`);
  for (const row of r.rows)
    console.log(`  ${row.pass ? "PASS" : "FAIL"}  ${row.background.padEnd(width)}  ${formatRatio(row.ratio).padStart(5)}:1  surface ${row.surface}`);
  console.log(`\nWorst case: ${formatRatio(r.worst.ratio)}:1 over ${r.worst.background}`);
  console.log(
    r.minOpacity === null
      ? "No opacity of this fill passes over every background. Change the text or fill color."
      : `Minimum fill opacity that passes: ${r.minOpacity}`
  );
  console.log(r.pass ? "PASS" : "FAIL");
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
