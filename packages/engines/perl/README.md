# @sandbox-engines/perl

An experimental Perl 5.44 sandbox for Node.js and workerd. The package
exports the named `perl` engine in both environments. Node.js loads the adjacent
assets from disk. Workers bundlers must load `.wasm` as a compiled module and
`.bin` as data. The engine requires Wasm memory64.

```sh
npm install @sandbox-engines/core @sandbox-engines/perl
```

```js
import { createSandbox } from "@sandbox-engines/core";
import { perl } from "@sandbox-engines/perl";

using sandbox = await createSandbox(perl, {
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
import { createSandbox, createWorkspace } from "@sandbox-engines/core";
import { perl } from "@sandbox-engines/perl";

const app = createWorkspace();
using sandbox = await createSandbox(perl, { cwd: "/app", mounts: { "/app": app } });
const result = await sandbox.evaluate('open my $f, ">", "count" or die $!; print $f 1; close $f or die $!; 1');
if (!result.ok) throw new Error(result.error.message);
const saved = app.files();
```

Pass `saved` to `createWorkspace(saved)` to resume with a fresh interpreter.
The default limit is 1 MiB per file. For an 8 MiB limit, use
`createWorkspace(files, { maxFileBytes: 8 * 1024 * 1024 })` when creating
and restoring the workspace. Persistence and concurrency control
belong to the host.

## Legacy CGI compatibility

Use this optional prelude only if your host serializes the entire read, run
and save cycle for each app and controls file access independently. Evaluate
it once in a fresh sandbox before loading the script.

```js
import { exclusiveCgiPrelude } from "@sandbox-engines/perl/legacy-cgi";

const setup = await sandbox.evaluate(exclusiveCgiPrelude);
if (!setup.ok) throw new Error(setup.error.message);
```

This changes unqualified calls in subsequently compiled Perl code for the
life of this interpreter. Explicit `CORE::` calls bypass the overrides.
Neither operation acquires a lock or changes permissions. Read-only files
stay read-only. Keep the default behavior if the app depends on OS semantics.

| Call | Default on an existing file | With the prelude |
| --- | --- | --- |
| `flock` | 0, function not implemented | 1 for an open handle and shared, exclusive or unlock requests (1, 2 or 8, optionally plus 4 for nonblocking), otherwise 0 |
| `chmod` | 0, function not implemented | Count of existing paths, ignoring the mode |
| `chown` | Counts existing paths without changing ownership | Unchanged |
| `alarm` | Returns 0 without scheduling a signal | Unchanged |

These results were checked on both read-only and writable mounts. The
overrides do not emulate errno. Enforce timeouts in the host.
