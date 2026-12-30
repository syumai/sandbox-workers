import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runPHP } from "../../packages/engines/php/src/engine.mjs";
import { phpRuntime } from "../../packages/workers/php/src/metadata.ts";

const wasm = new WebAssembly.Module(
  readFileSync("packages/workers/php/dist/engine.wasm"),
);
const run = (code, envVars = {}) =>
  runPHP(wasm, { code, envVars }, phpRuntime.limits);

test("PHP: optional tags, UTF-8, arrays, stdout and environment", () => {
  const result = run(
    '<?php $x = getenv("X"); echo "hi; $x\n"; ["x"=>$x,"sum"=>array_sum(range(1,9))]; ?>',
    { X: "世界" },
  );
  assert.deepEqual(result.logs, { stdout: ["hi; 世界"], stderr: [] });
  assert.deepEqual(result.results, [{ json: { x: "世界", sum: 45 } }]);
  assert.ok(
    result.usage.memoryBytes > 0 &&
      result.usage.memoryBytes <= phpRuntime.limits.memoryBytes,
  );
  assert.deepEqual(run('[$_ENV["X"], PHP_SAPI]', { X: "✓" }).results, [
    { json: ["✓", "embed"] },
  ]);
  assert.deepEqual(run('[getenv("X"),getenv("HOME"),getenv("PATH")]').results, [
    { json: [false, false, false] },
  ]);
});
test("PHP: nested blocks, strings, trailing comments and single evaluation", () => {
  assert.deepEqual(
    run('function n(){return 42;} echo "once;"; n(); // comment').results,
    [{ text: "42" }],
  );
  const result = run('echo "once";');
  assert.deepEqual(result.logs.stdout, ["once"]);
  assert.deepEqual(result.results, []);
  assert.deepEqual(run("null").results, []);
});
test("PHP: syntax and runtime errors preserve diagnostics", () => {
  assert.equal(run("echo ;").error.name, "ParseError");
  const r = run('echo "before"; throw new Exception("broken");');
  assert.equal(r.error.message, "broken");
  assert.deepEqual(r.logs.stdout, ["before"]);
});
test("PHP: isolated filesystem and denied capabilities", () => {
  assert.deepEqual(
    run('file_put_contents("/tmp/test","abc"); file_exists("/tmp/test")')
      .results,
    [{ text: "true" }],
  );
  assert.deepEqual(
    run(
      '[file_exists("/tmp/test"), @file_exists("/etc/passwd"), ini_get("open_basedir"), ini_get("memory_limit")]',
    ).results,
    [{ json: [false, false, "/tmp", "48M"] }],
  );
});
test("PHP: upstream functions cannot spawn processes or connect through WASI", () => {
  const result = run(
    '[function_exists("exec"), @exec("echo test"), function_exists("fsockopen"), @fsockopen("127.0.0.1", 1), @file_get_contents("http://127.0.0.1/")]',
  );
  assert.deepEqual(result.results, [
    { json: [true, false, true, false, false] },
  ]);
});
test("PHP: resource limits and recovery", () => {
  assert.throws(() => run("while(true){}"), /fuel exhausted/);
  assert.throws(() => run('echo str_repeat("x",33000);'), /Output limit/);
  assert.throws(() => run('str_repeat("x",66000)'), /Result limit/);
  assert.throws(
    () => run('file_put_contents("/tmp/blob",str_repeat("x",3000000));'),
    /Filesystem limit/,
  );
  assert.deepEqual(run("6*7").results, [{ text: "42" }]);
});

test("PHP: templates render inline HTML and short echoes in a single evaluation", () => {
  const r = run(
    "<?php $n = 0; ?>世界<?php foreach ([1,2] as $x): ?><b><?= ++$n ?></b><?php endforeach; return $n;",
  );
  assert.deepEqual(r.logs.stdout, ["世界<b>1</b><b>2</b>"]);
  assert.deepEqual(r.results, [{ text: "2" }]);
  assert.deepEqual(run("<?= 6*7 ?>").logs.stdout, ["42"]);
  assert.deepEqual(run('Hello <?= "world" ?>!').logs.stdout, ["Hello world!"]);
  assert.deepEqual(run("<?php echo 1; ?>HTML").logs.stdout, ["1HTML"]);
  assert.deepEqual(run('echo "<?= 42 ?>"; /* <?php */ 7').results, [
    { text: "7" },
  ]);
});

test("PHP: templates preserve syntax and runtime errors", () => {
  const invalid = run("<p><?= 1 ?></p><?php echo ; ?>");
  assert.equal(invalid.error.name, "ParseError");
  assert.deepEqual(invalid.logs.stdout, []);
  const failed = run('before<?php throw new Exception("oops"); ?>after');
  assert.equal(failed.error.message, "oops");
  assert.deepEqual(failed.logs.stdout, ["before"]);
});
test("PHP: memory exhaustion and sparse files are bounded", () => {
  assert.throws(() => run('str_repeat("x",60*1024*1024)'), /Memory limit/);
  assert.throws(
    () => run('$f=fopen("/tmp/test","w"); fseek($f, 3000000); fwrite($f,"x");'),
    /Filesystem limit/,
  );
});
test("PHP: sample programs", () => {
  const sample = (name, env) =>
    run(
      readFileSync("apps/playground/examples/php/" + name + ".php", "utf8"),
      env,
    );
  assert.deepEqual(sample("hello", { NAME: "world" }).logs.stdout, [
    "Hello, world!",
  ]);
  assert.deepEqual(sample("template", { ITEMS: "A&B, <C>" }).logs.stdout, [
    "<ul>",
    "  <li>A&amp;B</li>",
    "  <li>&lt;C&gt;</li>",
    "</ul>",
  ]);
  assert.deepEqual(sample("words", { WORDS: "a,b,a" }).results, [
    { json: { a: 2, b: 1 } },
  ]);
});

test("PHP: compiled interpreter matches the pinned stable release", () => {
  const result = run("[PHP_VERSION, PHP_VERSION_ID, PHP_EXTRA_VERSION]");
  assert.deepEqual(result.results, [{ json: ["8.6.1", 80601, ""] }]);
  assert.ok(phpRuntime.engine.startsWith("PHP 8.6.1 /"));
});

test("PHP: WASI separates diagnostics from binary-safe stdout and results", () => {
  const r = run('echo "a\\0✓"; trigger_error("notice"); 42;');
  assert.deepEqual(r.logs.stdout, ["a\0✓"]);
  assert.match(r.logs.stderr[0], /notice/);
  assert.deepEqual(r.results, [{ text: "42" }]);
  assert.throws(() => run('echo str_repeat("x", 200000);'), /Output limit/);
  assert.throws(() => run('echo str_repeat("x\\n", 201);'), /Output limit/);
});

test("PHP: temporary directory quotas cover nested and reopened files", () => {
  assert.throws(
    () => run('mkdir("/tmp/d"); for ($i=0;$i<513;$i++) touch("/tmp/d/".$i);'),
    /Filesystem limit/,
  );
  assert.throws(
    () =>
      run(
        'mkdir("/tmp/d"); for ($i=0;$i<3;$i++) file_put_contents("/tmp/d/f",str_repeat("x",800000));',
      ),
    /Filesystem limit/,
  );
});

test("PHP: Wasmify accepts a script at the request code limit", () => {
  const code = "42;".padStart(phpRuntime.limits.codeBytes);
  assert.deepEqual(run(code).results, [{ text: "42" }]);
});
