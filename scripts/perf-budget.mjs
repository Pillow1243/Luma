#!/usr/bin/env node
/**
 * Performance budget.
 *
 * The audit flagged that nothing stopped a dependency from quietly doubling the
 * download without anyone noticing. These limits are deliberately loose — they
 * are a tripwire, not a target:
 *
 *   * entry + vendor chunks must stay under 90 kB gzip each (measured: ~51/60);
 *   * any single lazy route under 120 kB gzip (MessengerPage, the biggest);
 *   * the whole JS payload under 650 kB gzip;
 *   * CSS under 40 kB gzip.
 *
 * Run after `npm run build`; exits non-zero on a breach so CI fails loudly.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const DIST = path.resolve("dist/assets");
const LIMITS = { chunk: 120, entry: 90, total: 650, css: 40 };

if (!fs.existsSync(DIST)) {
  console.error("dist/assets is missing — run `npm run build` first.");
  process.exit(1);
}

const files = fs.readdirSync(DIST).filter((f) => /\.(js|css)$/.test(f));
const rows = files.map((file) => {
  const raw = fs.readFileSync(path.join(DIST, file));
  return { file, raw: raw.length, gzip: zlib.gzipSync(raw, { level: 9 }).length };
});

const kb = (n) => n / 1024;
const js = rows.filter((r) => r.file.endsWith(".js"));
const css = rows.filter((r) => r.file.endsWith(".css"));
const totalJs = js.reduce((sum, r) => sum + r.gzip, 0);
const totalCss = css.reduce((sum, r) => sum + r.gzip, 0);

rows.sort((a, b) => b.gzip - a.gzip);
for (const row of rows.slice(0, 12)) {
  console.log(`  ${kb(row.gzip).toFixed(1).padStart(7)} kB gzip  ${row.file}`);
}

const problems = [];
for (const row of js) {
  const name = row.file.replace(/-[A-Za-z0-9_-]{8}\.js$/, "");
  const limit = name === "index" ? LIMITS.entry : LIMITS.chunk;
  if (kb(row.gzip) > limit) {
    problems.push(`${row.file}: ${kb(row.gzip).toFixed(1)} kB gzip exceeds the ${limit} kB budget`);
  }
}
if (kb(totalJs) > LIMITS.total) {
  problems.push(`total JS ${kb(totalJs).toFixed(1)} kB gzip exceeds the ${LIMITS.total} kB budget`);
}
if (kb(totalCss) > LIMITS.css) {
  problems.push(`total CSS ${kb(totalCss).toFixed(1)} kB gzip exceeds the ${LIMITS.css} kB budget`);
}

console.log(
  `\ntotal JS ${kb(totalJs).toFixed(1)} kB gzip · total CSS ${kb(totalCss).toFixed(1)} kB gzip` +
    ` · ${js.length} JS chunks`
);

if (problems.length) {
  console.error("\nPerformance budget exceeded:");
  for (const problem of problems) console.error(`  · ${problem}`);
  process.exit(1);
}
console.log("Performance budget OK.");
