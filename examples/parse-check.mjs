// Validate every examples/**/*.sb against the real project parser.
// Run from the smallbang repo root: node examples/parse-check.mjs
// Requires the lib to be built first: npm run build:lib -w smallbang
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";
import { parseProject } from "../packages/smallbang/dist/index.js";

const here = dirname(fileURLToPath(import.meta.url));

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (name.endsWith(".sb")) out.push(p);
  }
  return out;
}

let bad = 0;
for (const file of walk(here)) {
  const text = readFileSync(file, "utf8");
  const { errors } = parseProject(text);
  const rel = relative(here, file);
  if (errors.length) {
    bad++;
    console.error(`FAIL ${rel}`);
    for (const e of errors) console.error(`  line ${e.line}: ${e.message}`);
  } else {
    console.log(`ok   ${rel}`);
  }
}
if (bad) { console.error(`\n${bad} file(s) failed to parse.`); process.exit(1); }
console.log("\nAll .sb files parse cleanly.");
