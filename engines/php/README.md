# @sandbox-engines/php

Run PHP in a metered WebAssembly sandbox on Node.js or workerd.

```sh
npm install @sandbox-engines/php
```

```js
import { createSandbox } from "@sandbox-engines/php";

using sandbox = await createSandbox();
const result = await sandbox.evaluate('echo "Hello"; 6 * 7');
if (!result.ok) throw new Error(result.error.message);
console.log(result.value, result.stdout); // 42, Hello
```

Each evaluation starts a fresh instance. PHP 8.6.1 runs on WASI. Temporary files under `/tmp` are private to one evaluation. The build omits mbstring, SQLite, OpenSSL and zip.

Await each evaluation before starting another. Use `close()` in a `finally` block
when your tooling lacks `using` support. The workerd entry point needs a bundler
that loads Wasm modules and any binary data imports.

See the [shared API and language support](https://github.com/syumai/sandbox-workers/tree/main/engines#readme).
