import { checkWorker, checkDevWorker } from "./worker-output.mjs";
import { mkdtempDisposable, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const root = resolve(".");
await using temp = await mkdtempDisposable(
  join(tmpdir(), "sandbox-language-packages-"),
);
const dir = temp.path;
const run = (args, cwd = dir) =>
  execFileSync(process.execPath, args, {
    cwd,
    encoding: "utf8",
    stdio: "pipe",
    timeout: 120000,
  });
const npmRun = (args, cwd) =>
  execFileSync("npm", args, {
    cwd,
    encoding: "utf8",
    stdio: "pipe",
    timeout: 120000,
  });
for (const language of ["python", "perl", "ruby", "php"]) {
  const { version } = JSON.parse(
    await readFile(`packages/workers/${language}/package.json`, "utf8"),
  );
  const tarball = join(root, `dist/sandbox-workers-${language}-${version}.tgz`);
  const worker = join(dir, language);
  run([
    join(root, `packages/workers/cli/bin/cli.mjs`),
    "init",
    language,
    worker,
  ]);
  assert.throws(
    () =>
      run([
        join(root, `packages/workers/cli/bin/cli.mjs`),
        "init",
        language,
        worker,
      ]),
    /Refusing to overwrite/,
  );
  try {
    npmRun(
      ["install", "--ignore-scripts", "--no-audit", "--no-fund", tarball],
      worker,
    );
    const pkg = JSON.parse(
      await readFile(
        join(worker, `node_modules/@sandbox-workers/${language}/package.json`),
        "utf8",
      ),
    );
    assert.equal(pkg.dependencies, undefined);
    npmRun(["run", "dry-run"], worker);
    await checkWorker(worker, language);
    checkDevWorker(worker, language);
    console.log(language, "cf dry-run passed");
  } catch (error) {
    console.error(error.stdout?.toString(), error.stderr?.toString());
    throw error;
  }
}
console.log("Independent runtime tarballs verified in " + dir);
