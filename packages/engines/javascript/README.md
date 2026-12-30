# @sandbox-engines/javascript

Run JavaScript in a metered WebAssembly sandbox on Node.js or workerd.

```sh
npm install @sandbox-engines/core @sandbox-engines/javascript
```

```js
import { createSandbox } from "@sandbox-engines/core";
import { javascript } from "@sandbox-engines/javascript";

using sandbox = await createSandbox(javascript);
const result = await sandbox.evaluate('console.log("Hello"); 6 * 7');
if (!result.ok) throw new Error(result.error.message);
console.log(result.value, result.stdout); // 42, Hello
```

Variables persist between evaluations on the same handle. SpiderMonkey evaluates JavaScript and accepts TypeScript syntax with type stripping. Console messages are joined with newlines.

Await each evaluation before starting another. Use `close()` in a `finally` block
when your tooling lacks `using` support. The workerd entry point needs a bundler
that loads Wasm modules and any binary data imports.

See the [shared API and language support](https://github.com/syumai/sandbox-workers/tree/main/packages/engines#readme).
