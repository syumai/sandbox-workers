import { createSandbox } from "@sandbox-engines/core";
import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { perl } from "@sandbox-engines/perl";

test("direct Perl isolates state, resets output and survives die", async () => {
  const a = await createSandbox(perl, { env: { GREETING: "hello" } });
  const b = await createSandbox(perl);
  try {
    const first = await a.evaluate(
      'our $counter = 1; print $ENV{GREETING}; warn "msg\\n"; $counter',
    );
    assert.deepEqual(first, {
      ok: true,
      value: 1,
      stdout: "hello",
      stderr: "msg\n",
    });
    const failure = await a.evaluate('die "recoverable\\n"');
    assert.equal(failure.error.message, "recoverable");
    assert.equal(a.invalid, false);
    assert.deepEqual(await a.evaluate("++$counter"), {
      ok: true,
      value: 2,
      stdout: "",
      stderr: "",
    });
    assert.equal((await b.evaluate("$counter")).value, undefined);
    assert.equal((await b.evaluate("1.25")).value, 1.25);
    assert.equal((await b.evaluate('print "x"')).value, true);
    assert.equal(
      (await b.evaluate("9007199254740993")).value,
      9007199254740993n,
    );
  } finally {
    a.close();
    a.close();
    b.close();
  }
  assert.equal(a.invalid, true);
  await assert.rejects(a.evaluate("1"), /closed/);
});

test("Perl reads a private copy of the mounted app and cannot modify it", async () => {
  const bytes = Buffer.from('sub { "loaded" }');
  const s = await createSandbox(perl, {
    cwd: "/app",
    mounts: { "/app": { readonly: true, files: { "lib/app.pl": bytes } } },
  });
  bytes.fill(0);
  try {
    assert.equal(
      (await s.evaluate('my $app=do "./lib/app.pl"; $app->()')).value,
      "loaded",
    );
    for (const file of ["lib/app.pl", "new"]) {
      assert.equal(
        (await s.evaluate(`open(my $f, ">", "${file}") ? "bad" : "denied"`))
          .value,
        "denied",
      );
    }
  } finally {
    s.close();
  }
});

test("Perl checks UTF-8 input, output and result limits separately", async () => {
  await assert.rejects(
    createSandbox(perl, { limits: { fuel: NaN } }),
    /Invalid limit/,
  );
  const s = await createSandbox(perl, {
    limits: { codeBytes: 4, resultBytes: 2 },
  });
  await assert.rejects(s.evaluate('"あ"'), /Code limit/);
  assert.equal((await s.evaluate('"ab"')).value, "ab");
  s.close();
  for (const [limits, code, reason] of [
    [{ resultBytes: 2 }, '"abc"', /Result limit/],
    [{ outputBytes: 2 }, 'print "abc"', /Output limit/],
    [{ interpreterResponseBytes: 64 }, '"a" x 70', /response limit/],
    [{}, "1 while 1", /fuel/],
  ]) {
    const sandbox = await createSandbox(perl, { limits });
    await assert.rejects(sandbox.evaluate(code), reason);
    assert.ok(sandbox.invalid);
    await assert.rejects(sandbox.evaluate("1"), /invalid/);
  }
});

test("using closes a sandbox on block exit and tolerates explicit close", async () => {
  const sandbox = await createSandbox(perl);
  {
    using active = sandbox;
    assert.equal((await active.evaluate("42")).value, 42);
  }
  assert.ok(sandbox.invalid);
  await assert.rejects(sandbox.evaluate("1"), /closed/);
  {
    using early = await createSandbox(perl);
    early.close();
    assert.ok(early.invalid);
  }
});

test("await using closes a sandbox on exceptions without masking the error", async () => {
  const sandbox = await createSandbox(perl);
  const failure = new Error("application failure");
  await assert.rejects(
    async () => {
      await using active = sandbox;
      assert.equal(active.invalid, false);
      throw failure;
    },
    (error) => error === failure,
  );
  assert.ok(sandbox.invalid);
});
