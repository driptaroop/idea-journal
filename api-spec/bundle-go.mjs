import { mkdir, writeFile } from "node:fs/promises";
import { bundleSpec } from "./bundle.mts";

const document = await bundleSpec();
// Go puts the search Match schema and the Match (If-Match) header in one namespace.
document.components.schemas.Match["x-go-name"] = "SearchMatch";

const directory = new URL("../build/contract/", import.meta.url);
await mkdir(directory, { recursive: true });
await writeFile(new URL("openapi.json", directory), JSON.stringify(document));
// Derive the allowlist from the same document that generates Chi handlers.
// Missing permissions and owner-only operations never grant bearer access.
const grants = {};
for (const [path, methods] of Object.entries(document.paths)) {
  for (const [method, operation] of Object.entries(methods)) {
    const permissions = operation["x-agent-permissions-any-of"];
    if (!permissions?.length) continue;
    if (
      !(operation.security ?? document.security).some((s) => "agentToken" in s)
    )
      throw new Error("Agent permissions on an owner-only operation " + path);
    grants[method.toUpperCase() + " " + path] = permissions;
  }
}
await writeFile(
  new URL("../backend/internal/api/schemas.gen.json", import.meta.url),
  JSON.stringify({
    grants,
    components: { schemas: document.components.schemas },
  }),
);
