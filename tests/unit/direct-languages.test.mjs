import { createSandbox } from "@sandbox-engines/core";
import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { python } from "@sandbox-engines/python";
import { javascript } from "@sandbox-engines/javascript";
import { ruby } from "@sandbox-engines/ruby";
import { php } from "@sandbox-engines/php";

/** @type {[import("@sandbox-engines/core").SandboxEngine, string, string, string][]} */
const cases = [
  [
    javascript,
    "let x = 41; console.log(process.env.MSG); x+1",
    'throw new Error("oops")',
    "++x",
  ],
  [
    python,
    'import os\nx=41\nprint(os.environ["MSG"])\nx+1',
    'raise ValueError("oops")',
    "x+1",
  ],
  [ruby, '$x=41; puts ENV["MSG"]; $x+1', 'raise "oops"', "$x+1"],
  [
    php,
    '$x=41; echo getenv("MSG"); $x+1',
    'throw new Exception("oops");',
    "++$x",
  ],
];
for (const [engine, code, failure, next] of cases) {
  test(
    engine.id + " direct execution, exceptions, state and disposal",
    async () => {
      const sandbox = await createSandbox(engine, { env: { MSG: "hello" } });
      {
        using s = sandbox;
        assert.equal(s.stateful, true);
        const first = await s.evaluate(code);
        assert.equal(first.value, 42, JSON.stringify(first));
        assert.equal(first.stdout.trim(), "hello");
        const failed = await s.evaluate(failure);
        assert.equal(failed.ok, false);
        assert.match(failed.error.message, /oops/);
        assert.deepEqual(await s.evaluate(next), {
          ok: true,
          value: 42,
          stdout: "",
          stderr: "",
        });
      }
      assert.ok(sandbox.invalid);
      await assert.rejects(sandbox.evaluate(code), /closed/);
    },
  );
  test(engine.id + " direct limits and async disposal", async () => {
    await using s = await createSandbox(engine, {
      limits: { codeBytes: 4, resultBytes: 1 },
    });
    await assert.rejects(s.evaluate("12345"), /Code limit/);
    await assert.rejects(s.evaluate("42"), /Result limit/);
    assert.equal(s.invalid, true);
  });
}
test("Python can import a mounted module", async () => {
  using s = await createSandbox(python, {
    cwd: "/app",
    mounts: {
      "/app": {
        readonly: true,
        files: { "answer.py": Buffer.from("value = 42") },
      },
    },
  });
  assert.equal((await s.evaluate("import answer\nanswer.value")).value, 42);
});

test("overlapping Ruby executions are rejected without invalidating the sandbox", async () => {
  await using s = await createSandbox(ruby);
  const first = s.evaluate("42");
  await assert.rejects(s.evaluate("1"), /already evaluating/);
  assert.equal((await first).value, 42);
  assert.equal(s.invalid, false);
});
test("unsupported filesystem options are rejected explicitly", async () => {
  for (const engine of [javascript, ruby, php]) {
    await assert.rejects(
      createSandbox(engine, { cwd: "/app" }),
      /does not support cwd/,
    );
    await assert.rejects(
      createSandbox(engine, { mounts: {} }),
      /does not support mounts/,
    );
  }
});

test("PHP templates preserve whitespace and share the direct sandbox", async () => {
  using s = await createSandbox(php);
  await s.evaluate('$name = "世界";');
  const result = await s.evaluate("\n<p><?= $name ?></p>\n");
  assert.equal(result.stdout, "\n<p>世界</p>\n");
  const indented = await s.evaluate("  <?php echo 1; ?>!");
  assert.equal(indented.stdout, "  1!");
});

test("PHP WASI keeps /tmp private to each direct evaluation", async () => {
  using s = await createSandbox(php);
  const first = await s.evaluate(
    'file_put_contents("/tmp/key","value"); echo "hello\\n"; [PHP_VERSION, file_get_contents("/tmp/key")]',
  );
  assert.deepEqual(first.value, ["8.6.1", "value"]);
  assert.equal(first.stdout, "hello\n");
  assert.equal((await s.evaluate('file_exists("/tmp/key")')).value, false);
});

test("PHP WASI honors direct limits and rejects oversized bridge output", async () => {
  for (const [limits, code] of [
    [{ outputBytes: 2 }, 'echo "abc";'],
    [{ outputChunks: 1 }, 'echo "a\\nb\\n";'],
    [{}, 'echo str_repeat("x",200000);'],
  ]) {
    using s = await createSandbox(php, { limits });
    await assert.rejects(s.evaluate(code), /Output limit/);
    assert.ok(s.invalid);
  }
});
