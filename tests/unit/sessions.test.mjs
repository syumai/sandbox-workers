// Pure-Node tests for phase 2 of durable sessions (memory snapshots): taking
// a snapshot from a live session, restoring a brand-new session instance
// from it (with a fresh Workspace object, as a Durable Object does after
// eviction), and canSnapshot()/page-diff behavior. See
// docs/sessions-design.md and @sandbox-workers/interpreter/snapshot.
//
// Unlike tests/unit/engine.test.mjs / tests/unit/languages.test.mjs (one process-wide
// module per language), this file also measures a snapshot's own cost, so it
// loads each engine.wasm itself rather than sharing state with those files.
import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createJavaScriptSession,
  restoreJavaScriptSession,
} from "../../packages/engines/javascript/src/engine.mjs";
import {
  bootWasmifySession,
  restoreWasmifySession,
} from "@sandbox-workers/interpreter/wasmify";
import { pythonDriver } from "../../packages/engines/python/src/engine.mjs";
import { phpDriver } from "../../packages/engines/php/src/engine.mjs";
import { rubyDriver } from "../../packages/engines/ruby/src/engine.mjs";
import { rubyRuntime } from "../../packages/workers/ruby/src/metadata.ts";
import { phpRuntime } from "../../packages/workers/php/src/metadata.ts";
import { perlDriver } from "../../packages/engines/perl/src/engine.mjs";
import { Workspace } from "@sandbox-workers/core";
import {
  diffPages,
  memoryPageCount,
} from "@sandbox-workers/interpreter/snapshot";

// Each engine's own fuel limit (packages/workers/<lang>/src/metadata.ts `limits.fuel`),
// inlined here rather than importing the built dist/metadata.js so this test
// file doesn't need `build:packages` to have run first.
const JAVASCRIPT_LIMITS = { fuel: 50_000_000 };
const PYTHON_LIMITS = { fuel: 100_000_000 };
const PERL_LIMITS = { fuel: 10_000_000 };

const jsModule = new WebAssembly.Module(
  readFileSync(
    new URL(
      "../../packages/workers/javascript/dist/engine.wasm",
      import.meta.url,
    ),
  ),
);
const pythonModule = new WebAssembly.Module(
  readFileSync("packages/workers/python/dist/engine.wasm"),
);
const pythonArchive = readFileSync("packages/workers/python/dist/stdlib.bin");
const perlModule = new WebAssembly.Module(
  readFileSync("packages/workers/perl/dist/engine.wasm"),
);
const perlArchive = readFileSync("packages/workers/perl/dist/stdlib.bin");

// Full first snapshot: diffPages() against an empty hash map returns every
// non-zero page already copied out, which is exactly what a from-scratch
// restore needs (a Durable Object taking its first snapshot does the same
// thing — see @sandbox-workers/interpreter's server.ts's ensureInstance/executeInContextImpl).
function captureSnapshot(session) {
  const snap = session.snapshot();
  const diff = diffPages(snap.memory, new Map());
  const store = new Map(diff.changed);
  return {
    handle: snap.handle,
    extra: snap.extra,
    memoryPages: memoryPageCount(snap.memory),
    readPage: (page) => store.get(page),
    pageCount: store.size,
  };
}

// ---- JavaScript -----------------------------------------------------------

test("javascript: a snapshot restores into a brand-new session with a fresh workspace", () => {
  const workspace = new Workspace();
  const session = createJavaScriptSession(
    jsModule,
    { workspace, cwd: "/workspace" },
    JAVASCRIPT_LIMITS,
  );
  session.execute({
    code: "var counter = 1; function greet(name) { return 'hi ' + name; } class Box { constructor(v) { this.v = v; } get() { return this.v; } }",
  });
  assert.equal(session.canSnapshot(), true);

  const start = performance.now();
  const snapshot = captureSnapshot(session);
  const snapshotMs = performance.now() - start;
  assert.ok(snapshot.pageCount > 0);

  const freshWorkspace = new Workspace();
  const restored = restoreJavaScriptSession(
    jsModule,
    { workspace: freshWorkspace, cwd: "/workspace" },
    snapshot,
    JAVASCRIPT_LIMITS,
  );
  const result = restored.execute({
    code: "counter + 1 + '/' + greet('world') + '/' + new Box(42).get()",
  });
  assert.deepEqual(result.results, [{ text: "'2/hi world/42'" }]);

  // A further import(), from the fresh workspace, still works after restore.
  freshWorkspace.write(
    "/workspace/lib.mjs",
    "/workspace",
    "export const v = 7;",
  );
  const imported = restored.execute({
    code: 'const m = await import("./lib.mjs"); m.v',
  });
  assert.deepEqual(imported.results, [{ text: "7" }]);

  console.log(
    `javascript: first snapshot took ${snapshotMs.toFixed(2)} ms (${snapshot.pageCount} pages)`,
  );
});

test("javascript: canSnapshot() is true after a fuel interrupt", () => {
  const workspace = new Workspace();
  const session = createJavaScriptSession(
    jsModule,
    { workspace, cwd: "/workspace" },
    JAVASCRIPT_LIMITS,
  );
  session.execute({ code: "var survivor = 1" });
  const looped = session.execute({ code: "while (true) {}" });
  assert.equal(looped.error.name, "ExecutionLimitError");
  assert.equal(session.invalid, false);
  assert.equal(session.canSnapshot(), true);
  const after = session.execute({ code: "survivor" });
  assert.deepEqual(after.results, [{ text: "1" }]);
});

test("javascript: page diff reports only the pages that actually changed", () => {
  const workspace = new Workspace();
  const session = createJavaScriptSession(
    jsModule,
    { workspace, cwd: "/workspace" },
    JAVASCRIPT_LIMITS,
  );
  session.execute({ code: "var a = 1;" });
  const snap1 = session.snapshot();
  const first = diffPages(snap1.memory, new Map());
  assert.ok(first.hashes.size > 0);

  session.execute({ code: "var smallChange = 2;" });
  const snap2 = session.snapshot();
  const second = diffPages(snap2.memory, first.hashes);
  assert.ok(second.changed.length > 0, "at least one page changed");
  assert.ok(
    second.changed.length < first.hashes.size,
    "a small eval should not touch every page that was already hashed",
  );

  const measured = performance.now();
  const incremental = diffPages(session.snapshot().memory, second.hashes);
  const incrementalMs = performance.now() - measured;
  assert.equal(incremental.changed.length, 0); // nothing ran since `second`
  console.log(
    `javascript: incremental (no-op) diff took ${incrementalMs.toFixed(2)} ms`,
  );
});

// ---- Python -----------------------------------------------------------

test("python: a snapshot restores into a brand-new session with a fresh workspace", () => {
  const workspace = new Workspace();
  const session = bootWasmifySession(
    pythonModule,
    pythonArchive,
    pythonDriver,
    { workspace, cwd: "/workspace" },
    PYTHON_LIMITS,
  );
  session.execute({
    code: "counter = 1\ndef greet(name):\n    return 'hi ' + name\n",
  });
  assert.equal(session.canSnapshot(), true);

  const start = performance.now();
  const snapshot = captureSnapshot(session);
  const snapshotMs = performance.now() - start;
  assert.ok(snapshot.pageCount > 0);

  const freshWorkspace = new Workspace();
  const restored = restoreWasmifySession(
    pythonModule,
    pythonArchive,
    pythonDriver,
    { workspace: freshWorkspace, cwd: "/workspace" },
    snapshot,
    PYTHON_LIMITS,
  );
  const result = restored.execute({ code: "counter + 1" });
  assert.deepEqual(result.results, [{ text: "2" }]);
  const called = restored.execute({ code: "greet('world')" });
  assert.deepEqual(called.results, [{ text: "'hi world'" }]);

  // A further `import`, from the fresh workspace, still works after restore.
  freshWorkspace.write("/workspace/lib2.py", "/workspace", "z = 9\n");
  const imported = restored.execute({ code: "import lib2\nlib2.z" });
  assert.deepEqual(imported.results, [{ text: "9" }]);

  console.log(
    `python: first snapshot took ${snapshotMs.toFixed(2)} ms (${snapshot.pageCount} pages)`,
  );
});

test("python: canSnapshot() is false after a fuel trap", () => {
  const workspace = new Workspace();
  const session = bootWasmifySession(
    pythonModule,
    pythonArchive,
    pythonDriver,
    { workspace, cwd: "/workspace" },
    PYTHON_LIMITS,
  );
  session.execute({ code: "x = 1" });
  assert.equal(session.canSnapshot(), true);
  const looped = session.execute({ code: "while True: pass" });
  assert.equal(looped.error.name, "ExecutionLimitError");
  assert.equal(session.canSnapshot(), false);
  assert.equal(session.invalid, true);
});

test("python: Math.random-equivalent caveat — random is re-seeded after restore", () => {
  // random.seed() is called once by restoreWasmifySession's afterRestore
  // hook (pythonDriver.afterRestore); this just checks the restored
  // interpreter is still functional and `random` still imports and produces
  // a value (not that any particular value comes out).
  const workspace = new Workspace();
  const session = bootWasmifySession(
    pythonModule,
    pythonArchive,
    pythonDriver,
    { workspace, cwd: "/workspace" },
    PYTHON_LIMITS,
  );
  session.execute({ code: "import random" });
  const snapshot = captureSnapshot(session);
  const restored = restoreWasmifySession(
    pythonModule,
    pythonArchive,
    pythonDriver,
    { workspace: new Workspace(), cwd: "/workspace" },
    snapshot,
    PYTHON_LIMITS,
  );
  const result = restored.execute({ code: "0 <= random.random() < 1" });
  assert.deepEqual(result.results, [{ text: "True" }]);
});

// ---- Perl -----------------------------------------------------------

test("perl: a snapshot restores into a brand-new session with a fresh workspace", () => {
  const workspace = new Workspace();
  const session = bootWasmifySession(
    perlModule,
    perlArchive,
    perlDriver,
    { workspace, cwd: "/workspace" },
    PERL_LIMITS,
  );
  session.execute({
    code: "our $counter = 1; sub greet { return 'hi ' . $_[0]; } 1;",
  });
  assert.equal(session.canSnapshot(), true);

  const start = performance.now();
  const snapshot = captureSnapshot(session);
  const snapshotMs = performance.now() - start;
  assert.ok(snapshot.pageCount > 0);

  const freshWorkspace = new Workspace();
  const restored = restoreWasmifySession(
    perlModule,
    perlArchive,
    perlDriver,
    { workspace: freshWorkspace, cwd: "/workspace" },
    snapshot,
    PERL_LIMITS,
  );
  const result = restored.execute({ code: "$counter + 1" });
  assert.deepEqual(result.results, [{ text: "2" }]);
  const called = restored.execute({ code: "greet('world')" });
  assert.deepEqual(called.results, [{ text: "hi world" }]);

  // Loading a module after restore still works (a fresh "import").
  const used = restored.execute({
    code: "use List::Util qw(max); max(1, 5, 3);",
  });
  assert.deepEqual(used.results, [{ text: "5" }]);

  console.log(
    `perl: first snapshot took ${snapshotMs.toFixed(2)} ms (${snapshot.pageCount} pages)`,
  );
});

test("perl: canSnapshot() is false after a fuel trap", () => {
  const workspace = new Workspace();
  const session = bootWasmifySession(
    perlModule,
    perlArchive,
    perlDriver,
    { workspace, cwd: "/workspace" },
    PERL_LIMITS,
  );
  session.execute({ code: "our $x = 1;" });
  assert.equal(session.canSnapshot(), true);
  const looped = session.execute({ code: "while(1) {}" });
  assert.equal(looped.error.name, "ExecutionLimitError");
  assert.equal(session.canSnapshot(), false);
  assert.equal(session.invalid, true);
});

// ---- canSnapshot(): open file descriptors ---------------------------------

test("python: canSnapshot() is false while the guest holds an open file descriptor", () => {
  const workspace = new Workspace();
  const session = bootWasmifySession(
    pythonModule,
    pythonArchive,
    pythonDriver,
    { workspace, cwd: "/workspace" },
    PYTHON_LIMITS,
  );
  session.execute({ code: 'open("/workspace/x.txt", "w").write("hi")' }); // closed via GC/refcounting normally, but...
  // Explicitly keep a handle open across the execute() boundary via a global.
  session.execute({ code: '__leaked_fh = open("/workspace/x.txt")' });
  assert.equal(session.canSnapshot(), false);
  session.execute({ code: "__leaked_fh.close()" });
  assert.equal(session.canSnapshot(), true);
});

test("perl: open handles prevent snapshots and UTF-8 output survives restore", () => {
  const options = { workspace: new Workspace(), cwd: "/workspace" };
  const session = bootWasmifySession(
    perlModule,
    perlArchive,
    perlDriver,
    options,
    PERL_LIMITS,
  );
  const opened = session.execute({
    code: 'our $fh; open($fh, ">", "out.txt") or die $!; print $fh "hello"; 1;',
  });
  assert.equal(opened.error, undefined);
  assert.equal(session.canSnapshot(), false);
  assert.equal(
    session.execute({ code: "close($fh) or die $!; 1;" }).error,
    undefined,
  );
  assert.equal(session.canSnapshot(), true);

  const restored = restoreWasmifySession(
    perlModule,
    perlArchive,
    perlDriver,
    options,
    captureSnapshot(session),
    PERL_LIMITS,
  );
  const read = restored.execute({
    code: 'open(my $f, "<", "out.txt") or die $!; print "世界"; [scalar <$f>, $ENV{NAME}];',
    envVars: { NAME: "日本語" },
  });
  assert.equal(read.error, undefined);
  assert.deepEqual(read.logs, { stdout: ["世界"], stderr: [] });
  assert.deepEqual(read.results, [{ json: ["hello", "日本語"] }]);
});

const phpModule = new WebAssembly.Module(
  readFileSync("packages/workers/php/dist/engine.wasm"),
);
function phpSession(workspace = new Workspace(), snapshot) {
  const options = { workspace, cwd: "/workspace" };
  return snapshot
    ? restoreWasmifySession(
        phpModule,
        null,
        phpDriver,
        options,
        snapshot,
        phpRuntime.limits,
      )
    : bootWasmifySession(
        phpModule,
        null,
        phpDriver,
        options,
        phpRuntime.limits,
      );
}

test("php: snapshot restores object identity, functions and state without replay", () => {
  const session = phpSession();
  const first = session.execute({
    code: 'class Box {public $n=41;} function inc($b){return ++$b->n;} $b=new Box; $ref=$b; echo getenv("X"); $value=getenv("X");',
    envVars: { X: "世界" },
  });
  assert.deepEqual(first.logs.stdout, ["世界"]);
  const saved = captureSnapshot(session);
  const restored = phpSession(new Workspace(), saved);
  assert.equal(restored.execute({ code: "echo ;" }).error.name, "ParseError");
  assert.equal(
    restored.execute({ code: 'throw new Exception("oops");' }).error.message,
    "oops",
  );
  const next = restored.execute({
    code: '[inc($ref),$b->n,$value,getenv("X"),isset($_ENV["X"])]',
  });
  assert.deepEqual(next.results, [{ json: [42, 42, "世界", false, false] }]);
  assert.deepEqual(next.logs, { stdout: [], stderr: [] });
  assert.deepEqual(session.execute({ code: "$b->n" }).results, [
    { text: "41" },
  ]);
  assert.deepEqual(
    phpSession().execute({ code: '[isset($b),function_exists("inc")]' })
      .results,
    [{ json: [false, false] }],
  );
});

test("php: a pre-template snapshot gains template support without resetting state", () => {
  const legacy = bootWasmifySession(
    phpModule,
    null,
    {
      ...phpDriver,
      sessionBoot:
        phpDriver.sessionBoot.replaceAll(
          "sandbox_script_v2",
          "sandbox_script",
        ) + "\n$count = 41;",
    },
    { workspace: new Workspace(), cwd: "/workspace" },
    phpRuntime.limits,
  );
  const restored = phpSession(new Workspace(), captureSnapshot(legacy));
  assert.deepEqual(
    restored.execute({ code: "<p><?= ++$count ?></p>" }).logs.stdout,
    ["<p>42</p>"],
  );
});

test("php: templates share variables across cells and snapshots", () => {
  const session = phpSession();
  session.execute({ code: "$count = 41;" });
  const rendered = session.execute({ code: "<p><?= ++$count ?></p>" });
  assert.deepEqual(rendered.logs.stdout, ["<p>42</p>"]);
  assert.deepEqual(rendered.results, []);
  const restored = phpSession(new Workspace(), captureSnapshot(session));
  assert.deepEqual(restored.execute({ code: "$count" }).results, [
    { text: "42" },
  ]);
});

test("php: workspace, cwd, open descriptor and invalidation rules", () => {
  const workspace = new Workspace();
  const s = phpSession(workspace);
  const first = s.execute({
    code: 'mkdir("dir"); chdir("dir"); $f=fopen("hello","w"); fwrite($f,"hello");',
  });
  assert.equal(first.cwd, "/workspace/dir");
  assert.equal(s.canSnapshot(), false);
  assert.deepEqual(
    s.execute({ code: 'fclose($f); file_get_contents("hello")' }).results,
    [{ text: "hello" }],
  );
  assert.equal(s.canSnapshot(), true);
  workspace.disabled = true;
  assert.deepEqual(
    s.execute({ code: '@file_get_contents("/workspace/dir/hello")' }).results,
    [{ text: "false" }],
  );
  s.execute({ code: "exit(2);" });
  assert.ok(s.invalid);
  assert.equal(s.canSnapshot(), false);
  const sparse = phpSession();
  assert.equal(
    sparse.execute({
      code: '$f=fopen("sparse","w"); fseek($f,3000000); fwrite($f,"x");',
    }).error.name,
    "ExecutionLimitError",
  );
  const limited = phpSession();
  assert.equal(
    limited.execute({ code: "while(true){}" }).error.name,
    "ExecutionLimitError",
  );
  assert.ok(limited.invalid);
});

test("ruby: snapshots preserve the binding, methods and objects after a guest exception", () => {
  const wasm = new WebAssembly.Module(
    readFileSync("packages/workers/ruby/dist/engine.wasm"),
  );
  const archive = readFileSync("packages/workers/ruby/dist/stdlib.bin");
  const options = () => ({ workspace: new Workspace(), cwd: "/workspace" });
  const session = bootWasmifySession(
    wasm,
    archive,
    rubyDriver,
    options(),
    rubyRuntime.limits,
  );
  const first = session.execute({
    code: 'require "uri"; class Counter; def step(x) = x + 1; end; counter = Counter.new; x = 40; raise "oops"',
    envVars: { NAME: "first" },
  });
  assert.equal(first.error?.name, "RuntimeError");
  assert.ok(session.canSnapshot());
  const snapshot = captureSnapshot(session);
  session.close();
  const restored = restoreWasmifySession(
    wasm,
    archive,
    rubyDriver,
    options(),
    snapshot,
    rubyRuntime.limits,
  );
  const result = restored.execute({
    code: 'x = counter.step(x); puts "世界"; [x, ENV["NAME"], URI.parse("https://example.org").host]',
  });
  assert.equal(result.error, undefined);
  assert.deepEqual(result.logs.stdout, ["世界"]);
  assert.deepEqual(result.results, [{ json: [41, null, "example.org"] }]);
  assert.deepEqual(restored.execute({ code: "counter.step(x)" }).results, [
    { text: "42" },
  ]);
  assert.equal(
    restored.execute({ code: 'f = File.open("test", "w"); nil' }).error,
    undefined,
  );
  assert.equal(restored.canSnapshot(), false);
  restored.execute({ code: "f.close" });
  assert.equal(restored.canSnapshot(), true);
});
