import { execFileSync } from "node:child_process";

for (const worker of ["javascript", "python", "perl", "ruby", "gateway"]) {
  execFileSync("pnpm", ["exec", "cf", "deploy", "--dry-run"], {
    cwd: `deploy/${worker}`,
    stdio: "inherit",
  });
}
