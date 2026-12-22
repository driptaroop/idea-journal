import { readFileSync } from "node:fs";
import { zipSync } from "fflate";
import type { Plugin } from "vite";

const name = "idea-journal-research";
const fileName = `skills/${name}.skill`;

// Only distribute reviewed resources. Exclude local configuration, temporary
// notes and Python bytecode even when building from a developer's checkout.
const resources = [
  "SKILL.md",
  "agents/openai.yaml",
  "assets/capture.json",
  "assets/finding.json",
  "references/api.md",
  "references/attachments.md",
  "references/capture.md",
  "references/library.md",
  "references/market.md",
  "references/planning.md",
  "references/research.md",
  "references/transfer.md",
  "scripts/read.py",
];

function pack() {
  const files = resources.map((path) => {
    const entry = `${name}/${path}`;
    return [
      entry,
      readFileSync(new URL(`../skills/${entry}`, import.meta.url)),
    ];
  });
  // ZIP stores local calendar time. Use a fixed date across hosts and builds.
  return zipSync(Object.fromEntries(files), { mtime: new Date(2000, 0, 1) });
}

export function companion(): Plugin {
  return {
    name: "idea-journal-companion",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split("?")[0] !== server.config.base + fileName)
          return next();
        res.setHeader("Content-Type", "application/zip");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${name}.skill"`,
        );
        res.end(pack());
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName, source: pack() });
    },
  };
}
