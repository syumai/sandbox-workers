# @sandbox-engines/perl

An experimental Perl 5.44 sandbox for Node.js and workerd. The package
exports the same factory in both environments. Node.js loads the adjacent
assets from disk. Workers bundlers must load `.wasm` as a compiled module and
`.bin` as data. The engine requires Wasm memory64.

```js
import { createSandbox } from "@sandbox-engines/perl";

using sandbox = await createSandbox({
  mounts: {
    "/app": {
      readonly: true,
      files: { "answer.pl": new TextEncoder().encode("sub { 42 }") },
    },
  },
  cwd: "/app",
});

const result = await sandbox.evaluate('my $app = do "./answer.pl"; $app->()');
if (!result.ok) throw new Error(result.error.message);
console.log(result.value); // 42
```

Both `using` and `await using` dispose the sandbox on scope exit, including
when an exception escapes. Perl cleanup is synchronous, so prefer `using`.
For a sandbox shared across requests, keep a regular `const` and call
`sandbox.close()` when its owner is done. Repeated disposal is safe.

A sandbox preserves Perl state between calls. Use a separate sandbox for each
independent application. Evaluation runs synchronously inside the returned
promise. The result includes `stdout` and `stderr`. Scalar values are supported,
including integers outside the safe number range as bigint. Convert complex
values to strings in Perl. A Perl `die` returns an error result. A trap,
unsupported result type or output limit rejects the promise and invalidates
the instance. Overlong source is rejected before evaluation.

Each evaluation resets fuel and output counters. Defaults are 10,000,000
fuel, 64 KiB of source, 32 KiB of combined output, 200 captured chunks,
64 KiB for the result and 128 KiB for the complete bridge response.
The engine captures Perl streams in aggregate. A chunk does not necessarily
correspond to one Perl print. The host checks sizes after guest execution.
Fuel is not a wall-clock timeout.

Mount paths are single-component absolute paths. The paths `/dev`, `/stdlib`
and `/workspace` are reserved. Use relative file names within each mount.
For writable files, install `@sandbox-engines/core` and pass a workspace.

```js
import { createWorkspace } from "@sandbox-engines/core";
import { createSandbox } from "@sandbox-engines/perl";

const app = createWorkspace();
using perl = await createSandbox({ cwd: "/app", mounts: { "/app": app } });
const result = await perl.evaluate('open my $f, ">", "count" or die $!; print $f 1; close $f or die $!; 1');
if (!result.ok) throw new Error(result.error.message);
const saved = app.files();
```

Pass `saved` to `createWorkspace(saved)` to resume with a fresh interpreter.
Each writable file can hold up to 1 MiB. Persistence and concurrency control
belong to the host.
