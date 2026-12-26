// Maintainer-only build. The normal build and standalone templates use the
// checked-in, compressed bytecode and never require a native toolchain.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

const root = resolve(import.meta.dirname, "../..");
const cache = resolve(root, "engine/.build");
await mkdir(cache, { recursive: true });
const cwd = await mkdtemp(resolve(cache, "build-php-"));
console.log("Building in", cwd);
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const revision = "b8e912bd994ade4bca59ed6fafdd455a1cca46b0";
function run(cmd, ...args) {
  execFileSync(cmd, args, { cwd, stdio: "inherit" });
}
run("git", "init", "-q");
run(
  "git",
  "fetch",
  "--depth=1",
  "https://github.com/syumai/php-wasm.git",
  revision,
);
run("git", "checkout", "--detach", revision);
run("git", "apply", resolve(import.meta.dirname, "wasi.patch"));
run("make", "wasm");
const manifest = resolve(root, "scripts/runtime-sources.json");
const sources = JSON.parse(await readFile(manifest, "utf8"));
await mkdir(resolve(root, "engine/php"), { recursive: true });
const bytes = await readFile(resolve(cwd, "php-wasi.wasm"));
const file = "php.wasm";
const archive = "engine/php/" + file + ".gz";
const index = sources.findIndex((source) => source.file === file);
if (index < 0) throw new Error("Missing manifest entry for " + file);
sources[index] = { file, archive, sha256: digest(bytes) };
await writeFile(resolve(root, archive), gzipSync(bytes, { level: 9 }));
await writeFile(manifest, JSON.stringify(sources, null, 2) + "\n");
