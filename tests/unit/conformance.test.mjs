import { perlRuntime } from "../../packages/workers/perl/src/metadata.ts";
import { rubyRuntime } from "../../packages/workers/ruby/src/metadata.ts";
import { pythonRuntime } from "../../packages/workers/python/src/metadata.ts";
import { javascriptRuntime } from "../../packages/workers/javascript/src/metadata.ts";
import { phpDriver, runPHP } from "../../packages/engines/php/src/engine.mjs";
import { phpRuntime } from "../../packages/workers/php/src/metadata.ts";
// Runs @sandbox-workers/interpreter's `runEngineConformance` (packages/workers/
// interpreter/src/testing.ts) against the real `Engine` each of this repo's
// five language packages builds -- constructed exactly the way each
// packages/workers/<lang>/src/worker.ts does (see tmp/interpreter-core-split-design.md
// section 5.1/8 phase 5). This both exercises the conformance suite itself
// against real Wasm engines and gives the five in-repo packages the same
// contract check a third-party runtime is meant to run.
//
// Like tests/unit/sessions.test.mjs/tests/unit/languages.test.mjs, engine.wasm/
// stdlib.bin are read from each package's `dist/` (built by
// `build:languages`), and engine-build.json/metadata are read straight from
// `src/` so this file doesn't require `build:packages` to have run first --
// only `@sandbox-workers/interpreter` itself needs to be built (`pnpm test`'s
// own pre-step already does that).
import { test } from "vite-plus/test";
import { readFileSync } from "node:fs";
import { runEngineConformance } from "@sandbox-workers/interpreter/testing";
import { createWasmifyEngine } from "@sandbox-workers/interpreter/wasmify";
import {
  runJavaScript,
  createJavaScriptSession,
  restoreJavaScriptSession,
} from "../../packages/engines/javascript/src/engine.mjs";
import { pythonDriver } from "../../packages/engines/python/src/engine.mjs";
import { perlDriver } from "../../packages/engines/perl/src/engine.mjs";
import { rubyDriver } from "../../packages/engines/ruby/src/engine.mjs";

function loadBuild(language) {
  return JSON.parse(
    readFileSync(`packages/workers/${language}/src/engine-build.json`, "utf8"),
  ).sha256;
}
function loadWasm(language) {
  return new WebAssembly.Module(
    readFileSync(`packages/workers/${language}/dist/engine.wasm`),
  );
}
function loadArchive(language) {
  return readFileSync(`packages/workers/${language}/dist/stdlib.bin`);
}

test("javascript engine passes runEngineConformance", async () => {
  const wasm = loadWasm("javascript");
  const limits = javascriptRuntime.limits;
  const engine = {
    language: "javascript",
    engineName: javascriptRuntime.engine,
    build: loadBuild("javascript"),
    limits,
    run: (payload) => runJavaScript(wasm, payload, limits),
    sessions: {
      boot: (options) => createJavaScriptSession(wasm, options, limits),
      restore: (options, snapshot) =>
        restoreJavaScriptSession(wasm, options, snapshot, limits),
    },
  };
  await runEngineConformance(engine, {
    programs: {
      simple: { code: "1 + 1", expectResultText: "2" },
      // Top-level `return` is rejected like the Cloudflare Sandbox SDK
      // (tests/unit/engine.test.mjs) -- a guest SyntaxError, not a throw.
      error: { code: "return 1" },
      stateful: {
        define: "var counter = 1;",
        use: "counter + 1",
        expectResultText: "2",
      },
    },
  });
});

test("python engine passes runEngineConformance", async () => {
  const wasm = loadWasm("python");
  const archive = loadArchive("python");
  const engine = createWasmifyEngine(
    wasm,
    archive,
    pythonRuntime,
    loadBuild("python"),
    { driver: pythonDriver },
  );
  await runEngineConformance(engine, {
    programs: {
      simple: { code: "1 + 1", expectResultText: "2" },
      error: { code: 'raise ValueError("broken")' },
      stateful: {
        define: "counter = 1",
        use: "counter + 1",
        expectResultText: "2",
      },
    },
  });
});

test("perl engine passes runEngineConformance", async () => {
  const wasm = loadWasm("perl");
  const archive = loadArchive("perl");
  const engine = createWasmifyEngine(
    wasm,
    archive,
    perlRuntime,
    loadBuild("perl"),
    { driver: perlDriver },
  );
  await runEngineConformance(engine, {
    programs: {
      simple: { code: "1 + 1", expectResultText: "2" },
      error: { code: 'die "broken";' },
      stateful: {
        define: "our $counter = 1; 1;",
        use: "$counter + 1",
        expectResultText: "2",
      },
    },
  });
});

test("ruby engine passes runEngineConformance", async () => {
  const wasm = loadWasm("ruby");
  const archive = loadArchive("ruby");
  const engine = createWasmifyEngine(
    wasm,
    archive,
    rubyRuntime,
    loadBuild("ruby"),
    { driver: rubyDriver },
  );
  await runEngineConformance(engine, {
    programs: {
      simple: { code: "1 + 1", expectResultText: "2" },
      error: { code: 'raise "broken"' },
      stateful: {
        define: "counter = 1; def inc(x) = x+1",
        use: "inc(counter)",
        expectResultText: "2",
      },
    },
  });
});

test("php engine passes runEngineConformance", async () => {
  const wasm = loadWasm("php");
  const engine = createWasmifyEngine(wasm, null, phpRuntime, loadBuild("php"), {
    driver: phpDriver,
    run: (payload) => runPHP(wasm, payload, phpRuntime.limits),
  });
  await runEngineConformance(engine, {
    programs: {
      simple: { code: "1 + 1", expectResultText: "2" },
      error: { code: 'throw new Exception("boom");' },
      stateful: {
        define: "$counter=1;",
        use: "$counter + 1",
        expectResultText: "2",
      },
    },
  });
});
