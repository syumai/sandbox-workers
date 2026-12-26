# sandbox-engines

The five experimental packages share a single factory signature. After building
the monorepo with `pnpm run build:languages` and `pnpm run build:packages`, run
this example from the repository root with Node.js 26.

```js
import { createSandbox } from "@sandbox-engines/python";

using sandbox = await createSandbox({ env: { NAME: "Ada" } });
const result = await sandbox.evaluate('import os\nprint(os.environ["NAME"])\n6 * 7');
if (!result.ok) throw new Error(result.error.message);
console.log(result.value, result.stdout); // 42, Ada
```

| Package | sandbox.stateful | cwd and read-only mounts |
| --- | --- | --- |
| @sandbox-engines/javascript | true | No |
| @sandbox-engines/python | true | Yes |
| @sandbox-engines/perl | true | Yes |
| @sandbox-engines/ruby | false | No |
| @sandbox-engines/php | false | No |

A stateful sandbox preserves guest variables between evaluations. Ruby and PHP
start a fresh instance per evaluation. All five factories support repeated
calls to `evaluate` on one handle. Await each evaluation before starting the
next one. Overlapping calls reject. Use separate sandboxes for unrelated users.

Each evaluation returns `stdout`, `stderr`, and either a value or a guest error.
JavaScript console messages are joined with newlines. Scalar conversion and
support for complex values depend on the language. A host failure or trap
can invalidate the sandbox. Check `invalid` before reusing it after rejection.
Both `using` and `await using` release the handle. Explicit `close()` is idempotent.

Unsupported filesystem options throw at creation. The direct API currently
has no writable mounts or snapshot restore. The internal response size override
is specific to Perl. Guest-side limits may cap results and output even if a
higher host budget is supplied.

Node.js loads local assets. The workerd entry point expects a bundler that
imports Wasm as compiled modules and standard library archives as data. Each
package includes its own engine. No Service Binding or Durable Object is needed.
