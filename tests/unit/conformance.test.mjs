import { phpDriver, runPHP } from "../../packages/workers/php/src/engine.mjs";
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
import {
  runWasmify,
  bootWasmifySession,
  restoreWasmifySession,
} from "@sandbox-workers/interpreter/wasmify";
import {
  runJavaScript,
  createJavaScriptSession,
  restoreJavaScriptSession,
} from "../../packages/workers/javascript/src/engine.mjs";
import { pythonDriver } from "../../packages/workers/python/src/engine.mjs";
import { perlDriver } from "../../packages/workers/perl/src/engine.mjs";
import { rubyDriver } from "../../packages/workers/ruby/src/engine.mjs";

// Each engine's own resource limits (packages/workers/<lang>/src/metadata.ts
// `limits`), inlined rather than importing the built dist/metadata.js -- see
// the module comment above.
const LIMITS = {
  javascript: {
    codeBytes: 65536,
    requestBytes: 98304,
    fuel: 50_000_000,
    memoryBytes: 67108864,
  },
  python: {
    codeBytes: 65536,
    requestBytes: 98304,
    fuel: 100_000_000,
    memoryBytes: 67108864,
  },
  perl: {
    codeBytes: 65536,
    requestBytes: 98304,
    fuel: 10_000_000,
    memoryBytes: 67108864,
  },
  ruby: {
    codeBytes: 65536,
    requestBytes: 98304,
    fuel: 30_000_000,
    memoryBytes: 67108864,
  },
};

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
  const limits = LIMITS.javascript;
  const engine = {
    language: "javascript",
    engineName: "SpiderMonkey 162 / goccy spidermonkey-wasm v0.3.0",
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
  const limits = LIMITS.python;
  const engine = {
    language: "python",
    engineName: "CPython 3.14.6 / goccy v0.3.0",
    build: loadBuild("python"),
    limits,
    run: (payload) => runWasmify(wasm, archive, pythonDriver, payload, limits),
    sessions: {
      boot: (options) =>
        bootWasmifySession(wasm, archive, pythonDriver, options, limits),
      restore: (options, snapshot) =>
        restoreWasmifySession(
          wasm,
          archive,
          pythonDriver,
          options,
          snapshot,
          limits,
        ),
    },
  };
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
  const limits = LIMITS.perl;
  const engine = {
    language: "perl",
    engineName: "Perl 5.44.0 / goccy v0.3.2",
    build: loadBuild("perl"),
    limits,
    run: (payload) => runWasmify(wasm, archive, perlDriver, payload, limits),
    sessions: {
      boot: (options) =>
        bootWasmifySession(wasm, archive, perlDriver, options, limits),
      restore: (options, snapshot) =>
        restoreWasmifySession(
          wasm,
          archive,
          perlDriver,
          options,
          snapshot,
          limits,
        ),
    },
  };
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
  const limits = LIMITS.ruby;
  const engine = {
    language: "ruby",
    engineName: "CRuby 4.1.0 / syumai/ruby-wasm (WASI)",
    build: loadBuild("ruby"),
    limits,
    run: (payload) => runWasmify(wasm, archive, rubyDriver, payload, limits),
    sessions: {
      boot: (options) =>
        bootWasmifySession(wasm, archive, rubyDriver, options, limits),
      restore: (options, snapshot) =>
        restoreWasmifySession(
          wasm,
          archive,
          rubyDriver,
          options,
          snapshot,
          limits,
        ),
    },
  };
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
  const limits = phpRuntime.limits;
  const engine = {
    language: "php",
    engineName: phpRuntime.engine,
    build: loadBuild("php"),
    limits,
    run: (payload) => runPHP(wasm, payload, limits),
    sessions: {
      boot: (options) =>
        bootWasmifySession(wasm, null, phpDriver, options, limits),
      restore: (options, snapshot) =>
        restoreWasmifySession(wasm, null, phpDriver, options, snapshot, limits),
    },
  };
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
