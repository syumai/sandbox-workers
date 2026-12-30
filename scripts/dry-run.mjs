import { execFileSync } from "node:child_process";

for (const worker of [
  "javascript",
  "python",
  "perl",
  "ruby",
  "php",
  "gateway",
]) {
  execFileSync("pnpm", ["exec", "cf", "deploy", "--dry-run"], {
    cwd: `apps/playground/workers/${worker}`,
    stdio: "inherit",
  });
}
