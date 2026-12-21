import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import lib from "istanbul-lib-coverage";
import reports from "istanbul-reports";
import report from "istanbul-lib-report";

const { COVER_WORK: work, JOURNAL_COVERAGE: dir } = process.env;
const read = (name) => readFileSync(join(work, name), "utf8").trim();
const metrics = [];
function measure(name, covered, total, target) {
  assert(
    total > 0 && covered > 0 && covered <= total,
    "Invalid or missing coverage: " + name,
  );
  metrics.push({
    name,
    covered,
    total,
    target,
    pass: 100 * covered >= target * total,
  });
}

// Package test binaries and multiple server runs can report the same block.
// Use the union of locations, weighting each by the number of statements.
function profile(name) {
  const [mode, ...rows] = read(name).split("\n");
  assert.equal(mode, "mode: atomic");
  const blocks = new Map();
  for (const row of rows) {
    const [key, count, hits] = row.split(" ");
    if (
      key.startsWith("example.com/idea-journal/internal/api/contract.gen.go:")
    )
      continue;
    const existing = blocks.get(key);
    if (existing) assert.equal(existing.count, Number(count));
    blocks.set(key, {
      count: Number(count),
      hits: (existing?.hits ?? 0) + Number(hits),
    });
  }
  return blocks;
}
const tests = profile("tests.out"),
  runtime = profile("runtime.out");
assert.equal(tests.size, runtime.size);
let total = 0,
  covered = 0,
  profileText = "mode: atomic\n";
for (const [key, block] of tests) {
  const other = runtime.get(key);
  assert.equal(other?.count, block.count, "Go profiles differ at " + key);
  const hits = block.hits + other.hits;
  total += block.count;
  if (hits) covered += block.count;
  profileText += key + " " + block.count + " " + hits + "\n";
}
measure("Handwritten Go statements", covered, total, 85);
const out = join(dir, "backend.out");
writeFileSync(out, profileText);
execFileSync(
  "go",
  ["tool", "cover", "-html=" + out, "-o", join(dir, "backend.html")],
  { cwd: join(work, "backend") },
);

const baseline = JSON.parse(read("baseline.json"));
const pages = new Map(
  read("pages.jsonl")
    .split("\n")
    .map((line) => JSON.parse(line)),
);
for (const files of pages.values()) {
  for (const [name, counts] of Object.entries(files)) {
    const file = baseline[name];
    assert(file, "Unexpected module " + name);
    for (const kind of ["s", "f", "b"]) {
      assert.deepEqual(Object.keys(counts[kind]), Object.keys(file[kind]));
      for (const [index, value] of Object.entries(counts[kind])) {
        if (kind === "b") value.forEach((v, i) => (file.b[index][i] += v));
        else file[kind][index] += value;
      }
    }
  }
}
const coverageMap = lib.createCoverageMap(baseline);
const context = report.createContext({
  dir: join(dir, "frontend"),
  coverageMap,
  sourceFinder: (path) => readFileSync(path, "utf8"),
});
for (const format of ["html", "json-summary", "lcovonly"])
  reports.create(format).execute(context);
const summary = coverageMap.getCoverageSummary();
for (const [kind, target] of [
  ["statements", 85],
  ["branches", 80],
]) {
  measure(
    "Frontend " + kind,
    summary[kind].covered,
    summary[kind].total,
    target,
  );
}
const md = [
  "## Idea Journal coverage",
  "",
  "| Metric | Covered | Coverage | Minimum | Result |",
  "| --- | ---: | ---: | ---: | --- |",
  ...metrics.map(
    (m) =>
      "| " +
      [
        m.name,
        m.covered + "/" + m.total,
        ((100 * m.covered) / m.total).toFixed(2) + "%",
        m.target + "%",
        m.pass ? "Pass" : "Fail",
      ].join(" | ") +
      " |",
  ),
  "",
].join("\n");
console.log(md);
writeFileSync(join(dir, "summary.md"), md);
writeFileSync(join(dir, "summary.json"), JSON.stringify(metrics, null, 2));
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
if (metrics.some((m) => !m.pass)) process.exitCode = 1;
