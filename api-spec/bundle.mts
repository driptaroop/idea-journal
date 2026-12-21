import { bundle, createConfig } from "@redocly/openapi-core";
import { fileURLToPath } from "node:url";

export async function bundleSpec() {
  const result = await bundle({
    ref: fileURLToPath(new URL("./openapi.yaml", import.meta.url)),
    config: await createConfig({}),
  });
  const errors = result.problems.filter((p) => p.severity === "error");
  if (errors.length) throw new Error(errors.map((p) => p.message).join("\n"));
  return result.bundle.parsed;
}
