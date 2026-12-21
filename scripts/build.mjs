import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

const targets = ["linux-amd64", "linux-arm64", "darwin-arm64", "windows-amd64"];
const target = process.argv[2];
if (target && target !== "all" && !targets.includes(target))
  throw new Error("Unknown target: " + target);

const web = "backend/cmd/idea-journal/web";
for (const name of readdirSync(web, { recursive: true })) {
  if (!/\.(js|css|svg|json)$/.test(name)) continue;
  const path = resolve(web, name);
  const bytes = readFileSync(path);
  if (bytes.length > 1024)
    writeFileSync(path + ".gz", gzipSync(bytes, { level: 9 }));
}

const out = resolve(target ? "build/release" : "build/m6");
mkdirSync(out, { recursive: true });
const sums = [];
for (const platform of target === "all" ? targets : [target]) {
  const env = { ...process.env, CGO_ENABLED: "0" };
  if (platform) [env.GOOS, env.GOARCH] = platform.split("-");
  let name = platform ? "idea-journal-" + platform : "idea-journal";
  if (
    (env.GOOS ?? (process.platform === "win32" ? "windows" : "")) === "windows"
  )
    name += ".exe";
  const path = resolve(out, name);
  const result = spawnSync(
    "go",
    [
      "build",
      "-trimpath",
      "-tags",
      "timetzdata",
      "-ldflags",
      "-s -w",
      "-o",
      path,
      "./cmd/idea-journal",
    ],
    { cwd: "backend", stdio: "inherit", env },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
  const sum =
    createHash("sha256").update(readFileSync(path)).digest("hex") +
    "  " +
    name +
    "\n";
  console.log(sum.trim());
  sums.push(sum);
  if (platform) writeFileSync(path + ".sha256", sum);
}
if (target === "all") writeFileSync(resolve(out, "SHA256SUMS"), sums.join(""));

// Make the host binary easy to identify after a cross-platform build.
const hostOS = process.platform === "win32" ? "windows" : process.platform;
const hostArch = process.arch === "x64" ? "amd64" : process.arch;
const host = hostOS + "-" + hostArch;
if (
  !target ||
  (targets.includes(host) && (target === "all" || target === host))
) {
  const name = target ? "release/idea-journal-" + host : "m6/idea-journal";
  const suffix = hostOS === "windows" ? ".exe" : "";
  console.log("Run on this computer with ./build/" + name + suffix);
}
