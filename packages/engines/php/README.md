# @sandbox-engines/php

Run PHP in a metered WebAssembly sandbox on Node.js or workerd.

```sh
npm install @sandbox-engines/core @sandbox-engines/php
```

```js
import { createSandbox } from "@sandbox-engines/core";
import { php } from "@sandbox-engines/php";

using sandbox = await createSandbox(php);
await sandbox.evaluate('$n = 6;');
const result = await sandbox.evaluate('echo "Hello"; $n * 7');
if (!result.ok) throw new Error(result.error.message);
console.log(result.value, result.stdout); // 42, Hello
```

You can also evaluate mixed HTML templates. For example, `await sandbox.evaluate('<p><?= $n * 7 ?></p>')` writes `<p>42</p>` to stdout using the variable above. Use an explicit `return` to set the template’s result value.

Each sandbox keeps top-level variables, functions and classes between evaluations. Create a separate sandbox for each independent context. An explicit `exit` or a fatal error ends the interpreter. PHP 8.6.1 runs on WASI. Temporary files under `/tmp` are private to one evaluation. The build omits mbstring, SQLite, OpenSSL and zip.

Await each evaluation before starting another. Use `close()` in a `finally` block
when your tooling lacks `using` support. The workerd entry point needs a bundler
that loads Wasm modules and any binary data imports.

See the [shared API and language support](https://github.com/syumai/sandbox-workers/tree/main/packages/engines#readme).
