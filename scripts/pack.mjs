import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
await mkdir("dist", { recursive: true });
for (const name of [
  "core",
  "cloudflare",
  "javascript",
  "python",
  "perl",
  "ruby",
  "php",
])
  execFileSync("pnpm", ["pack", "--pack-destination", resolve("dist")], {
    cwd: "packages/engines/" + name,
    stdio: "inherit",
  });
for (const name of [
  "core",
  "interpreter",
  "cli",
  "javascript",
  "python",
  "perl",
  "ruby",
  "php",
])
  execFileSync("pnpm", ["pack", "--pack-destination", resolve("dist")], {
    cwd: `packages/workers/${name}`,
    stdio: "inherit",
  });
