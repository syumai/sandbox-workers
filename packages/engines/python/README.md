# @sandbox-engines/python

Run Python in a metered WebAssembly sandbox on Node.js or workerd.

```sh
npm install @sandbox-engines/core @sandbox-engines/python
```

```js
import { createSandbox } from "@sandbox-engines/core";
import { python } from "@sandbox-engines/python";

using sandbox = await createSandbox(python);
const result = await sandbox.evaluate('print("Hello")\n6 * 7');
if (!result.ok) throw new Error(result.error.message);
console.log(result.value, result.stdout); // 42, Hello
```

Variables persist between evaluations on the same handle. Use `cwd` and `mounts` to load modules from a read-only application directory or a writable `createWorkspace(files)` mount from `@sandbox-engines/core`. Read back changes with `workspace.files()`. The standard library archive is included.

Await each evaluation before starting another. Use `close()` in a `finally` block
when your tooling lacks `using` support. The workerd entry point needs a bundler
that loads Wasm modules and any binary data imports.

See the [shared API and language support](https://github.com/syumai/sandbox-workers/tree/main/packages/engines#readme).
