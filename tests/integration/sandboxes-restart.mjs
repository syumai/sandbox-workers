// End-to-end acceptance test for phase 2 (memory snapshots): a sandbox must
// survive a Durable Object eviction across a full `cf dev` process
// restart, not just quick in-memory reuse. Unlike tests/integration/sandboxes.mjs (which
// runs entirely against one `cf dev` process and never exercises a
// restore from storage), this file is meant to be run TWICE against two
// separate `cf dev` processes that share the same local state:
//
//   PHASE=1 node tests/integration/sandboxes-restart.mjs   # while cf dev #1 is up
//   <stop cf dev #1>
//   <start cf dev #2, same state directory>
//   PHASE=2 node tests/integration/sandboxes-restart.mjs   # while cf dev #2 is up
//
// PHASE=1 defines a variable, a function, and (for JavaScript and Python) a
// class in one sandbox's default context per language, and writes a file.
// PHASE=2 -- run against a brand-new cf dev process, so every Sandbox
// Durable Object instance's in-memory interpreter is gone -- checks that the
// variable, the function, a class method call, and the file are all still
// there, restored from the snapshot taken during PHASE=1.
import assert from "node:assert/strict";

const base = process.env.SANDBOX_URL ?? "http://localhost:8787";
const phase = process.env.PHASE ?? "1";
if (phase !== "1" && phase !== "2") throw new Error("PHASE must be 1 or 2");

// Fixed (not time-random) ids: phase 2 must address the exact same sandboxes
// phase 1 created.
const ids = {
  javascript: "restart-js",
  python: "restart-py",
  perl: "restart-pl",
  php: "restart-php",
  ruby: "restart-ruby",
};

function sandboxUrl(language, id, subpath = "") {
  return `${base}/languages/${language}/sandboxes/${id}${subpath}`;
}

// Both phases address the *default* context: executing without a
// `contextId` (see docs/sdk-parity-design.md, "Default context").
async function execute(language, id, body) {
  const res = await fetch(sandboxUrl(language, id, "/execute"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal(res.status, 200, `execute ${language}/${id}: unexpected status`);
  return res.json();
}

async function readFile(language, id, path) {
  const res = await fetch(sandboxUrl(language, id, "/files"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ op: "read", path }),
  });
  assert.equal(
    res.status,
    200,
    `read ${language}/${id}${path}: unexpected status`,
  );
  return res.json();
}

async function filesOp(language, id, body, status = 200) {
  const res = await fetch(sandboxUrl(language, id, "/files"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal(
    res.status,
    status,
    `files ${language}/${id}: unexpected status`,
  );
  return res.json();
}

async function info(language, id) {
  const res = await fetch(sandboxUrl(language, id));
  assert.equal(res.status, 200);
  return res.json();
}

let checks = 0;
function check(condition, message) {
  assert.ok(condition, message);
  checks++;
  console.log(`  ok - ${message}`);
}

// GET / reports fileApi (SandboxInfo); the Playground's own apps/playground/workers/gateway/cloudflare.config.ts
// now sets SANDBOX_FILE_API=disabled, so this probe determines which branch
// below to run in each phase. To exercise the enabled branch, start both
// servers with pnpm run dev:workspace (see tests/integration/sandboxes.mjs for the
// full command).
const probeInfo = await info("javascript", ids.javascript);
const fileApi = probeInfo.fileApi !== false;
console.log(
  `file API ${fileApi ? "enabled" : "disabled"} on ${base} (PHASE=${phase})`,
);

if (phase === "1") {
  console.log(
    `PHASE 1: defining state in sandboxes ${JSON.stringify(ids)} against ${base}`,
  );

  const php = await execute("php", ids.php, {
    code: 'class Box { public int $value = 41; } function inc($box) {return ++$box->value;} $box = new Box; @file_put_contents("/workspace/marker.txt", "phase1");',
  });
  assert.deepEqual(
    php.results,
    [{ text: fileApi ? "6" : "false" }],
    JSON.stringify(php),
  );
  check(typeof php.context.snapshotMs === "number", "php: state snapshotted");
  const ruby = await execute("ruby", ids.ruby, {
    code: 'counter = 41; def inc(n) = n + 1; File.write("marker.txt", "phase1") if ENV["WRITE"] == "yes"; counter',
    envVars: { WRITE: fileApi ? "yes" : "" },
  });
  assert.deepEqual(ruby.results, [{ text: "41" }], JSON.stringify(ruby));
  check(typeof ruby.context.snapshotMs === "number", "ruby: state snapshotted");
  const jsCode = fileApi
    ? "var counter = 41; function inc(n) { return n + 1; } " +
      "class Greeter { hello(name) { return 'hello ' + name; } } " +
      "fs.writeFileSync('/workspace/marker.txt', 'phase1'); 'defined'"
    : "var counter = 41; function inc(n) { return n + 1; } " +
      "class Greeter { hello(name) { return 'hello ' + name; } } " +
      "let fsCode; try { fs.writeFileSync('/workspace/marker.txt', 'phase1'); fsCode = 'wrote'; } catch (e) { fsCode = e.code; } fsCode";
  const js = await execute("javascript", ids.javascript, { code: jsCode });
  if (fileApi) {
    check(
      js.results?.[0]?.text === "'defined'",
      "javascript: definitions + file write executed",
    );
  } else {
    check(
      js.results?.[0]?.text === "'EACCES'",
      "javascript: definitions executed; guest file write is EACCES with the File API disabled",
    );
  }
  check(
    typeof js.context.snapshotMs === "number",
    "javascript: execute() reports context.snapshotMs",
  );

  const pyCode = fileApi
    ? "class Box:\n    def __init__(self, v):\n        self.v = v\n    def get(self):\n        return self.v\n" +
      "counter = 41\ndef inc(n):\n    return n + 1\nb = Box(9)\n" +
      "open('/workspace/marker.txt', 'w').write('phase1')\n'defined'"
    : "class Box:\n    def __init__(self, v):\n        self.v = v\n    def get(self):\n        return self.v\n" +
      "counter = 41\ndef inc(n):\n    return n + 1\nb = Box(9)\n" +
      "try:\n    open('/workspace/marker.txt', 'w')\n    r = 'wrote'\nexcept PermissionError as e:\n    r = 'perm'\nr";
  const py = await execute("python", ids.python, { code: pyCode });
  if (fileApi) {
    check(
      py.results?.[0]?.text === "'defined'",
      "python: definitions + file write executed",
    );
  } else {
    check(
      py.results?.[0]?.text === "'perm'",
      "python: definitions executed; guest file write raises PermissionError with the File API disabled",
    );
  }
  check(
    typeof py.context.snapshotMs === "number",
    "python: execute() reports context.snapshotMs",
  );

  const plCode = fileApi
    ? "our $counter = 41; sub inc { return $_[0] + 1; } " +
      "open(my $fh, '>', '/workspace/marker.txt') or die $!; print $fh 'phase1'; close($fh); " +
      "'defined';"
    : "our $counter = 41; sub inc { return $_[0] + 1; } " +
      "open(my $fh, '>', '/workspace/marker.txt') ? 'wrote' : $!;";
  const pl = await execute("perl", ids.perl, { code: plCode });
  if (fileApi) {
    check(
      pl.results?.[0]?.text === "defined",
      "perl: definitions + file write executed",
    );
  } else {
    check(
      /Permission denied/.test(pl.results?.[0]?.text ?? ""),
      "perl: definitions executed; guest file write fails with Permission denied with the File API disabled",
    );
  }
  check(
    typeof pl.context.snapshotMs === "number",
    "perl: execute() reports context.snapshotMs",
  );

  for (const [language, id] of Object.entries(ids)) {
    const snapshotInfo = await info(language, id);
    const snapshot = snapshotInfo.contexts?.[0]?.snapshot;
    check(
      !!snapshot && snapshot.pages > 0,
      `${language}: GET info reports a snapshot before restart`,
    );
  }

  console.log(
    `PHASE 1 complete: ${checks} checks passed. Stop cf dev, start a new instance, then run PHASE=2.`,
  );
} else {
  console.log(
    `PHASE 2: verifying state survived a cf dev restart in sandboxes ${JSON.stringify(ids)} against ${base}`,
  );

  const ruby = await execute("ruby", ids.ruby, { code: "inc(counter)" });
  assert.deepEqual(ruby.results, [{ text: "42" }], JSON.stringify(ruby));
  check(!ruby.error, "ruby: local variable and method survived restart");
  const php = await execute("php", ids.php, { code: "inc($box)" });
  assert.deepEqual(php.results, [{ text: "42" }], JSON.stringify(php));
  check(!php.error, "php: function, object and class survived restart");
  const js = await execute("javascript", ids.javascript, {
    code: "counter + '/' + inc(1) + '/' + new Greeter().hello('world')",
  });
  check(
    !js.error,
    `javascript: execution after restart did not error (${js.error ? JSON.stringify(js.error) : ""})`,
  );
  check(
    JSON.stringify(js.results) ===
      JSON.stringify([{ text: "'41/2/hello world'" }]),
    `javascript: variable, function, and a class method call all survived the restart (got ${JSON.stringify(js.results)})`,
  );

  const py = await execute("python", ids.python, {
    code: "str(counter) + '/' + str(inc(1)) + '/' + str(b.get())",
  });
  check(
    !py.error,
    `python: execution after restart did not error (${py.error ? JSON.stringify(py.error) : ""})`,
  );
  check(
    JSON.stringify(py.results) === JSON.stringify([{ text: "'41/2/9'" }]),
    `python: variable, function, and a class method call all survived the restart (got ${JSON.stringify(py.results)})`,
  );

  const pl = await execute("perl", ids.perl, {
    code: "$counter . '/' . inc(1);",
  });
  check(
    !pl.error,
    `perl: execution after restart did not error (${pl.error ? JSON.stringify(pl.error) : ""})`,
  );
  check(
    JSON.stringify(pl.results) === JSON.stringify([{ text: "41/2" }]),
    `perl: our variable and a sub survived the restart (got ${JSON.stringify(pl.results)})`,
  );

  for (const [language, id] of Object.entries(ids)) {
    if (fileApi) {
      const file = await readFile(language, id, "/workspace/marker.txt");
      check(
        file.content === "phase1",
        `${language}: /workspace/marker.txt survived the restart`,
      );
    } else {
      const denied = await filesOp(
        language,
        id,
        { op: "read", path: "/workspace/marker.txt" },
        403,
      );
      check(
        denied.code === "NOT_SUPPORTED",
        `${language}: /files stays 403 NOT_SUPPORTED after restart with the File API disabled`,
      );
    }
  }

  console.log(
    `PHASE 2 complete: ${checks} checks passed. Durable sandboxes survived a full cf dev restart.`,
  );
}
