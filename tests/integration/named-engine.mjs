// Shared by Node and single-language workerd fixtures.
import { createSandbox, createWorkspace } from "@sandbox-engines/core";

async function rejected(call) {
  try {
    await call();
  } catch (error) {
    return error.name;
  }
  throw new Error("Expected rejection");
}

export async function exercise(engine) {
  const create = (options) => createSandbox(engine, options);
  const perl = engine.id === "perl";
  const app = createWorkspace();
  const options = { mounts: { "/app": app }, cwd: "/app" };
  const first = perl
    ? 'our $x=41; print "out"; warn "err\\n"; $x+1'
    : '$x=41; print "out"; warn "err"; $x+1';
  const s = await create(perl ? options : {});
  const result = {};
  try {
    result.first = await s.evaluate(first);
    result.failure = (
      await s.evaluate(perl ? 'die "oops\\n"' : 'raise "oops"')
    ).ok;
    result.next = await s.evaluate("$x+2");
    if (perl) {
      await s.evaluate(
        'open my $f, ">", "file" or die $!; print $f "saved"; close $f; 1',
      );
      result.files = new TextDecoder().decode(app.files().file);
    } else {
      result.files = await rejected(() => create(options));
    }
  } finally {
    s.close();
  }
  result.closed = s.invalid;
  result.afterClose = await rejected(() => s.evaluate("42"));
  result.badLimit = await rejected(() => create({ limits: { fuel: 0 } }));
  const limited = await create({ limits: { outputBytes: 2 } });
  try {
    result.limit = await rejected(() => limited.evaluate('print "abcd"'));
    result.invalid = limited.invalid;
  } finally {
    await limited[Symbol.asyncDispose]();
  }
  return result;
}
