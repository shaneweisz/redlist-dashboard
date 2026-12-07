#!/usr/bin/env node
// Render coverage/coverage-summary.json as Markdown tables, one per layer:
// the application logic (src/) and the sync (scripts/sync/). The two are kept
// apart because they answer different questions, and one blended figure would
// move whenever either did.
// Appends to $GITHUB_STEP_SUMMARY when set (so it shows on the CI run /
// PR checks page), otherwise prints to stdout. Dependency-free on purpose.

import { readFileSync, appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve, relative, sep } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(here, "..", "..");
const summaryPath = resolve(appDir, "coverage", "coverage-summary.json");

let summary;
try {
  summary = JSON.parse(readFileSync(summaryPath, "utf8"));
} catch {
  console.error(
    `No coverage summary at ${summaryPath}. Run \`npm run test:coverage\` first.`,
  );
  process.exit(1);
}

const METRICS = ["statements", "branches", "functions", "lines"];
const LAYERS = [
  { title: "Test coverage (logic layer, src/)", prefix: "src/" },
  { title: "Test coverage (sync, scripts/sync/)", prefix: "scripts/sync/" },
];

/** The files under `prefix`, summed: the summary's own total blends every layer. */
function layerTotal(prefix) {
  const sum = Object.fromEntries(METRICS.map((m) => [m, { covered: 0, total: 0 }]));
  let files = 0;
  for (const [file, entry] of Object.entries(summary)) {
    if (file === "total") continue;
    const rel = relative(appDir, file).split(sep).join("/");
    if (!rel.startsWith(prefix)) continue;
    files++;
    for (const m of METRICS) {
      sum[m].covered += entry[m].covered;
      sum[m].total += entry[m].total;
    }
  }
  return { files, sum };
}

const pct = (m) => `${(m.total ? (100 * m.covered) / m.total : 0).toFixed(2)}% (${m.covered}/${m.total})`;
const label = (m) => m[0].toUpperCase() + m.slice(1);

const md = LAYERS.flatMap(({ title, prefix }) => {
  const { files, sum } = layerTotal(prefix);
  if (files === 0) return [];
  return [
    `## ${title}`,
    "",
    "| Metric | Coverage |",
    "| --- | --- |",
    ...METRICS.map((m) => `| ${label(m)} | ${pct(sum[m])} |`),
    "",
  ];
}).join("\n");

const out = process.env.GITHUB_STEP_SUMMARY;
if (out) {
  appendFileSync(out, md + "\n");
} else {
  process.stdout.write(md + "\n");
}
