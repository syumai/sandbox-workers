// Run installed tarballs outside the workspace so missing assets, exports and
// accidentally retained Worker imports cannot resolve from the source tree.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const languages = ["javascript", "python", "perl", "ruby", "php"];
const versions = new Map();
const tarballs = [];
for (const language of ["core", "cloudflare", ...languages]) {
  const { version } = JSON.parse(
    await readFile(`packages/engines/${language}/package.json`, "utf8"),
  );
  versions.set(language, version);
  tarballs.push(resolve(`dist/sandbox-engines-${language}-${version}.tgz`));
}
const dir = await mkdtemp(join(tmpdir(), "sandbox-engines-"));
try {
  await writeFile(
    join(dir, "package.json"),
    '{"private":true,"type":"module"}',
  );
  execFileSync(
    "npm",
    ["install", "--ignore-scripts", "--no-audit", "--no-fund", ...tarballs],
    { cwd: dir, stdio: "inherit", timeout: 120000 },
  );
  for (const [name, version] of versions) {
    const path = join(dir, "node_modules/@sandbox-engines", name);
    const pkg = JSON.parse(await readFile(join(path, "package.json"), "utf8"));
    assert.equal(pkg.name, "@sandbox-engines/" + name);
    assert.equal(pkg.version, version);
    assert.equal(pkg.repository.directory, "packages/engines/" + name);
    assert.ok(
      (await readFile(join(path, "README.md"), "utf8")).includes(pkg.name),
    );
    if (name === "core") continue;
    if (name === "cloudflare") {
      assert.deepEqual(pkg.dependencies, {
        "@sandbox-engines/core": versions.get("core"),
      });
      execFileSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          `
        import assert from "node:assert/strict";
        import { modulesFor } from "@sandbox-engines/cloudflare/dynamic-workers";
        import { bundle } from "@sandbox-engines/perl/bundle";
        const map = modulesFor(bundle);
        assert.equal(Object.keys(map).length,4);
        assert.equal(typeof map[bundle.entrypoint].js,"string");
        assert.ok(map["sandbox-engines/perl/engine.wasm"].wasm instanceof ArrayBuffer);
        assert.ok(map["sandbox-engines/perl/stdlib.bin"].data instanceof ArrayBuffer);
      `,
        ],
        { cwd: dir, stdio: "inherit" },
      );
      continue;
    }
    assert.deepEqual(pkg.dependencies, {
      "@sandbox-engines/core": versions.get("core"),
    });
    assert.deepEqual(
      (await readdir(join(path, "licenses"))).sort(),
      (await readdir(`packages/workers/${name}/licenses`)).sort(),
    );
    const { [name + "Runtime"]: runtime } = await import(
      `../../packages/workers/${name}/dist/metadata.js`
    );
    assert.equal(runtime.version, version);
    const code = `
     import assert from "node:assert/strict";
     import {createSandbox} from "@sandbox-engines/core";
     import * as pkg from "${pkg.name}";
     assert.deepEqual(Object.keys(pkg), ["${name}"]);
     const engine = pkg.${name};
     assert.equal(engine.id, "${runtime.id}");
     assert.equal(engine.defaultFuel, ${runtime.limits.fuel});
     if ("${name}" === "perl") {
       const {createWorkspace}=await import("@sandbox-engines/core");
       const {exclusiveCgiPrelude}=await import("@sandbox-engines/perl/legacy-cgi");
       const app=createWorkspace({count:Uint8Array.of(48)});
       using perl=await createSandbox(engine,{mounts:{"/app":app}});
       assert.equal((await perl.evaluate(exclusiveCgiPrelude)).value,1);
       assert.equal((await perl.evaluate('chmod 0600, "/app/count"')).value,1);
     }
     using sandbox=await createSandbox(engine);
     const result=await sandbox.evaluate("40 + 2");
     assert.equal(result.value,42,JSON.stringify(result));
   `;
    execFileSync(process.execPath, ["--input-type=module", "-e", code], {
      cwd: dir,
      stdio: "inherit",
      timeout: 30000,
    });
    console.log(pkg.name + " verified");
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}
