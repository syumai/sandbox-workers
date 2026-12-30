import { checkWorker } from "../tests/packages/worker-output.mjs";
import { cp, mkdtempDisposable, readdir, readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const root = process.cwd();
const { phpContexts = false, rubyContexts = false } = JSON.parse(
  await readFile("scripts/template-pin.json", "utf8"),
);
await using temp = await mkdtempDisposable(
  resolve(tmpdir(), "sandbox-deploy-templates-"),
);
const dir = temp.path;
console.log("Isolated validation directory:", dir);
for (const language of process.argv.slice(2).length
  ? process.argv.slice(2)
  : (await readdir("templates", { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)) {
  const target = resolve(dir, language);
  await cp(resolve(root, "templates", language), target, { recursive: true });
  const run = (command, args) =>
    execFileSync(command, args, { cwd: target, stdio: "inherit" });
  run("pnpm", ["install", "--frozen-lockfile"]);
  run(process.execPath, [
    "build.mjs",
    ...(process.env.SANDBOX_SOURCE_ARCHIVE
      ? ["--source-archive", process.env.SANDBOX_SOURCE_ARCHIVE]
      : []),
  ]);
  run("pnpm", ["run", "dry-run"]);
  const config = await checkWorker(
    target,
    language,
    language === "php"
      ? phpContexts
      : language === "ruby"
        ? rubyContexts
        : undefined,
  );
  assert.equal(config.limits.cpuMs, 2000);
  console.log(language, "isolated build and dry-run passed");
}
