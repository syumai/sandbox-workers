// Maintainer-only build. The normal build and standalone templates use the
// checked-in, compressed bytecode and never require Docker.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const root = resolve(import.meta.dirname, "../..");
const cache = resolve(root, "engine/.build");
await mkdir(cache, { recursive: true });
const cwd = await mkdtemp(resolve(cache, "build-php-"));
console.log("Building in", cwd);
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const inputs = JSON.parse(
  await readFile(new URL("inputs.json", import.meta.url), "utf8"),
);
for (const { file, url, sha256 } of inputs) {
  const target = resolve(cwd, file);
  await mkdir(dirname(target), { recursive: true });
  execFileSync("curl", [
    "--fail",
    "--silent",
    "--show-error",
    "--location",
    "--retry",
    "3",
    url,
    "--output",
    target,
  ]);
  if (digest(await readFile(target)) !== sha256)
    throw new Error("Checksum mismatch for " + file);
}
execFileSync("patch", ["-s", "Dockerfile"], {
  cwd,
  input: await readFile(new URL("stable.patch", import.meta.url)),
});
execFileSync(
  "docker",
  [
    "buildx",
    "build",
    "--build-arg",
    "PHP_VERSION=8.5",
    "--target",
    "php-artifacts",
    "--output",
    "type=local,dest=out",
    ".",
  ],
  { cwd, stdio: "inherit" },
);
const manifest = resolve(root, "scripts/runtime-sources.json");
const sources = JSON.parse(await readFile(manifest, "utf8"));
await mkdir(resolve(root, "engine/php"), { recursive: true });
for (const ext of ["wasm", "js"]) {
  const bytes = await readFile(resolve(cwd, "out/php-8.5." + ext));
  const file = "php." + ext;
  const archive = "engine/php/" + file + ".gz";
  const index = sources.findIndex((source) => source.file === file);
  if (index < 0) throw new Error("Missing manifest entry for " + file);
  sources[index] = { file, archive, sha256: digest(bytes) };
  await writeFile(resolve(root, archive), gzipSync(bytes, { level: 9 }));
}
await writeFile(manifest, JSON.stringify(sources, null, 2) + "\n");
