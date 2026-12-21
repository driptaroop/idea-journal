import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInstrumenter } from "istanbul-lib-instrument";

const work = process.env.COVER_WORK;
const baseline = {};
// Include unloaded chunks in the denominator, even when a test never opens them.
const sources = ["frontend/app", "frontend/shared"].flatMap((dir) =>
  readdirSync(dir, { recursive: true })
    .filter(
      (name) =>
        /\.tsx?$/.test(name) &&
        !name.endsWith(".d.ts") &&
        name !== "vite.config.ts",
    )
    .map((name) => join(dir, name)),
);
for (const name of [...sources, "frontend/prototype/public/theme.js"]) {
  const instrument = createInstrumenter({
    esModules: true,
    compact: false,
    coverageGlobalScope: "globalThis",
    coverageGlobalScopeFunc: false,
    parserPlugins: ["typescript", ...(name.endsWith(".tsx") ? ["jsx"] : [])],
  });
  const result = instrument.instrumentSync(readFileSync(name, "utf8"), name);
  baseline[name] = instrument.lastFileCoverage();
  writeFileSync(join(work, name), result);
}
writeFileSync(join(work, "baseline.json"), JSON.stringify(baseline));
