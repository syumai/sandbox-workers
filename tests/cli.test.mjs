import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { mkdtempDisposableSync, readFileSync, symlinkSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
const cli = resolve("packages/cli/bin/cli.mjs");
const run = (...args) =>
  execFileSync(process.execPath, [cli, ...args], {
    encoding: "utf8",
    stdio: "pipe",
  });
for (const runtime of ["javascript", "python", "perl", "ruby", "php"])
  test(`shared CLI: ${runtime} configuration and license guidance`, () => {
    using root = mkdtempDisposableSync(join(tmpdir(), "sandbox-cli-"));
    const dir = join(root.path, runtime);
    const output = run("init", runtime, dir);
    assert.match(output, /LICENSE and THIRD_PARTY_NOTICES/);
    const config = readFileSync(join(dir, `${runtime}.config.ts`), "utf8");
    assert.ok(config.includes(`const name = "sandbox-${runtime}"`));
    assert.ok(config.includes(`entrypoint: "./${runtime}.js"`));
    assert.match(config, /workersDev: false/);
    assert.match(config, /previewUrls: false/);
    const indexSource = readFileSync(join(dir, `${runtime}.js`), "utf8");
    assert.match(indexSource, new RegExp("@sandbox-workers/" + runtime));
    // Code contexts (an Interpreter Durable Object backing memory
    // snapshots) are wired for every language except Ruby; see
    // docs/sandbox-1-0-design.md.
    if (runtime === "ruby") {
      assert.doesNotMatch(config, /Interpreter|durableObject/);
      assert.doesNotMatch(indexSource, /Interpreter\b/);
    } else {
      assert.match(config, /INTERPRETER: bindings.durableObject/);
      assert.match(config, /Interpreter: exports.durableObject/);
      assert.match(indexSource, /Interpreter/);
      const readme = readFileSync(join(dir, "README.md"), "utf8");
      assert.match(
        readme,
        /export \{ Sandbox \} from "@sandbox-workers\/core";/,
      );
      assert.match(readme, /getSandbox<Env>\(env\.Sandbox, "user-42"\)/);
      assert.match(
        readme,
        new RegExp(
          `sandbox\\.interpreter\\.createCodeContext\\(\\{ binding: "${runtime.toUpperCase()}"`,
        ),
      );
      assert.match(readme, /INTERPRETER_IDLE_TTL_MS/);
      assert.match(readme, /SANDBOX_IDLE_TTL_MS/);
    }
    if (runtime === "ruby") {
      const readme = readFileSync(join(dir, "README.md"), "utf8");
      assert.match(readme, /this Worker only serves stateless execution/);
      assert.match(
        readme,
        /import \{ runCode \} from "@sandbox-workers\/core";/,
      );
      assert.ok(
        readme.includes(`runCode(env.${runtime.toUpperCase()}, "1 + 1")`),
      );
    }
    assert.match(
      readFileSync(join(dir, "README.md"), "utf8"),
      new RegExp("packages/" + runtime + "/LICENSE"),
    );
    assert.throws(() => run("init", runtime, dir), /Refusing to overwrite/);
  });
for (const runtime of ["javascript", "python", "perl"])
  test(`shared CLI: --stateless ${runtime} has no durable_objects/migrations and no Interpreter export`, () => {
    using root = mkdtempDisposableSync(
      join(tmpdir(), "sandbox-cli-stateless-"),
    );
    // --stateless may appear before or after the directory argument.
    const beforeDir = join(root.path, `${runtime}-before`);
    run("init", runtime, "--stateless", beforeDir);
    const afterDir = join(root.path, `${runtime}-after`);
    const output = run("init", runtime, afterDir, "--stateless");
    for (const dir of [beforeDir, afterDir]) {
      const config = readFileSync(join(dir, `${runtime}.config.ts`), "utf8");
      assert.doesNotMatch(config, /Interpreter|durableObject/);
      const indexSource = readFileSync(join(dir, `${runtime}.js`), "utf8");
      assert.doesNotMatch(indexSource, /Interpreter\b/);
      assert.match(indexSource, new RegExp("@sandbox-workers/" + runtime));
      const readme = readFileSync(join(dir, "README.md"), "utf8");
      assert.match(readme, /this Worker only serves stateless execution/);
      assert.match(
        readme,
        /import \{ runCode \} from "@sandbox-workers\/core";/,
      );
      assert.match(
        readme,
        new RegExp(`runCode\\(env\\.${runtime.toUpperCase()}, "1 \\+ 1"\\)`),
      );
    }
    assert.match(output, /LICENSE and THIRD_PARTY_NOTICES/);
  });

test("shared CLI: rejects unknown engines and dangling symlink overwrites", () => {
  assert.throws(() => run("init", "unknown"), /Command failed/);
  using root = mkdtempDisposableSync(join(tmpdir(), "sandbox-cli-symlink-"));
  symlinkSync("/nonexistent-sandbox-target", join(root.path, "python.js"));
  assert.throws(
    () => run("init", "python", root.path),
    /Refusing to overwrite/,
  );
});

test("shared CLI: init javascript,python generates one config pair per runtime", () => {
  using root = mkdtempDisposableSync(join(tmpdir(), "sandbox-cli-multi-"));
  const dir = join(root.path, "runtimes");
  run("init", "javascript,python", dir);
  const jsConfig = readFileSync(join(dir, "javascript.config.ts"), "utf8");
  const pyConfig = readFileSync(join(dir, "python.config.ts"), "utf8");
  assert.match(jsConfig, /sandbox-javascript/);
  assert.match(pyConfig, /sandbox-python/);
  readFileSync(join(dir, "javascript.js"), "utf8");
  readFileSync(join(dir, "python.js"), "utf8");
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const workspace = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(pkg.packageManager, workspace.packageManager);
  assert.equal(pkg.devDependencies.cf, workspace.devDependencies.cf);
  assert.equal(
    pkg.devDependencies["@cloudflare/vite-plugin"],
    workspace.devDependencies["@cloudflare/vite-plugin"],
  );
  assert.match(
    readFileSync(join(dir, "vite.config.ts"), "utf8"),
    /@cloudflare\/vite-plugin/,
  );
  const permissions = readFileSync(join(dir, "pnpm-workspace.yaml"), "utf8");
  assert.match(permissions, /workerd: true/);
  assert.deepEqual(pkg.dependencies, {
    "@sandbox-workers/javascript":
      pkg.dependencies["@sandbox-workers/javascript"],
    "@sandbox-workers/python": pkg.dependencies["@sandbox-workers/python"],
  });
  assert.match(
    pkg.scripts.dev,
    /cf dev --mode javascript.*cf dev --mode python/,
  );
  assert.equal(
    pkg.scripts.deploy,
    "cf deploy --mode javascript && cf deploy --mode python",
  );
  assert.equal(
    pkg.scripts["dry-run"],
    "cf deploy --mode javascript --dry-run && cf deploy --mode python --dry-run",
  );
  const config = readFileSync(join(dir, "cloudflare.config.ts"), "utf8");
  assert.match(config, /case "javascript": return javascript/);
  assert.match(config, /case "python": return python/);
  const readme = readFileSync(join(dir, "README.md"), "utf8");
  assert.match(readme, /JAVASCRIPT: bindings\.worker.*"sandbox-javascript"/);
  assert.match(readme, /PYTHON: bindings\.worker.*"sandbox-python"/);
  assert.match(readme, /createCodeContext\(\{ binding: "JAVASCRIPT" \}\)/);
  assert.match(readme, /createCodeContext\(\{ binding: "PYTHON" \}\)/);
  assert.match(readme, /\/workspace\/result\.json/);
  assert.match(
    readme,
    /fs\.readFileSync\('\/workspace\/result\.json', 'utf8'\)/,
  );
});

test("shared CLI: init javascript,ruby documents contexts for javascript and stateless runCode for ruby", () => {
  using root = mkdtempDisposableSync(join(tmpdir(), "sandbox-cli-multi-"));
  const dir = join(root.path, "runtimes");
  run("init", "javascript,ruby", dir);
  const readme = readFileSync(join(dir, "README.md"), "utf8");
  assert.match(readme, /export \{ Sandbox \} from "@sandbox-workers\/core";/);
  assert.match(readme, /createCodeContext\(\{ binding: "JAVASCRIPT" \}\)/);
  assert.match(readme, /runCode\(env\.RUBY, "1 \+ 1"\)/);
  assert.match(readme, /this Worker only serves stateless execution/);
  const rubyConfig = readFileSync(join(dir, "ruby.config.ts"), "utf8");
  assert.doesNotMatch(rubyConfig, /Interpreter|durableObject/);
});

test("shared CLI: rejects a duplicate runtime in the list", () => {
  using root = mkdtempDisposableSync(join(tmpdir(), "sandbox-cli-multi-"));
  const dir = join(root.path, "runtimes");
  assert.throws(() => run("init", "python,python", dir), /Command failed/);
});

test("shared CLI: rejects an unknown runtime in the list", () => {
  using root = mkdtempDisposableSync(join(tmpdir(), "sandbox-cli-multi-"));
  const dir = join(root.path, "runtimes");
  assert.throws(() => run("init", "python,unknown", dir), /Command failed/);
});

test("shared CLI: --stateless before or after the directory disables contexts for every runtime in the list", () => {
  using root = mkdtempDisposableSync(
    join(tmpdir(), "sandbox-cli-multi-stateless-"),
  );
  const beforeDir = join(root.path, "before");
  run("init", "javascript,python", "--stateless", beforeDir);
  const afterDir = join(root.path, "after");
  run("init", "javascript,python", afterDir, "--stateless");
  for (const dir of [beforeDir, afterDir]) {
    for (const runtime of ["javascript", "python"]) {
      const config = readFileSync(join(dir, `${runtime}.config.ts`), "utf8");
      assert.doesNotMatch(config, /Interpreter|durableObject/);
      const source = readFileSync(join(dir, `${runtime}.js`), "utf8");
      assert.doesNotMatch(source, /Interpreter\b/);
    }
    const readme = readFileSync(join(dir, "README.md"), "utf8");
    assert.doesNotMatch(readme, /Interpreter\b/);
  }
});

test("shared CLI: refuses to overwrite when only one generated file already exists", () => {
  using root = mkdtempDisposableSync(
    join(tmpdir(), "sandbox-cli-multi-symlink-"),
  );
  const dir = join(root.path, "runtimes");
  // Plant a dangling symlink at the path of just one of the files the
  // multi-runtime init would write; the CLI's own mkdir(recursive) creates
  // the directory first.
  execFileSync("mkdir", ["-p", dir]);
  symlinkSync("/nonexistent-sandbox-target", join(dir, "python.js"));
  assert.throws(
    () => run("init", "javascript,python", dir),
    /Refusing to overwrite/,
  );
});
