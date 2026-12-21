import { bundleSpec } from "../bundle.mjs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const require = createRequire(import.meta.url);
const assets = new Map([
  ["init.js", fileURLToPath(new URL("./init.js", import.meta.url))],
  ["index.html", fileURLToPath(new URL("./index.html", import.meta.url))],
  ...[
    "swagger-ui-bundle.js",
    "swagger-ui.css",
    "swagger-ui-bundle.js.LICENSE.txt",
    "LICENSE",
    "NOTICE",
  ].map((name) => [name, require.resolve("swagger-ui-dist/" + name)] as const),
]);

async function spec() {
  return JSON.stringify(await bundleSpec(), null, 2);
}

// The dev viewer re-reads the split contract on refresh. The build is self-contained.
export function apiViewer(): Plugin {
  return {
    name: "idea-journal-api-reference",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url?.split("?")[0];
        if (path === "/api") {
          res.writeHead(302, { Location: "/api/" }).end();
          return;
        }
        if (!path?.startsWith("/api/")) return next();
        const name = path.slice(5) || "index.html";
        const file = assets.get(name);
        if (!file && name !== "openapi.json") return next();
        try {
          const content = file ? await readFile(file) : await spec();
          const type = !file
            ? "application/json"
            : name.endsWith(".js")
              ? "text/javascript"
              : name.endsWith(".css")
                ? "text/css"
                : name.endsWith(".html")
                  ? "text/html"
                  : "text/plain";
          res.setHeader("Content-Type", type + "; charset=utf-8");
          res.setHeader("Cache-Control", "no-store");
          res.end(content);
        } catch (error) {
          next(error);
        }
      });
    },
    async generateBundle() {
      for (const [name, file] of assets) {
        this.emitFile({
          type: "asset",
          fileName: "api/" + name,
          source: await readFile(file),
        });
      }
      this.emitFile({
        type: "asset",
        fileName: "api/openapi.json",
        source: await spec(),
      });
    },
  };
}
