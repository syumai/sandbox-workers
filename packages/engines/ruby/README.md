# @sandbox-engines/ruby

Run Ruby in a metered WebAssembly sandbox on Node.js or workerd.

```sh
npm install @sandbox-engines/core @sandbox-engines/ruby
```

```js
import { createSandbox } from "@sandbox-engines/core";
import { ruby } from "@sandbox-engines/ruby";

using sandbox = await createSandbox(ruby);
await sandbox.evaluate("x = 6");
const result = await sandbox.evaluate('puts "Hello"; x * 7');
if (!result.ok) throw new Error(result.error.message);
console.log(result.value, result.stdout); // 42, Hello
```

The same handle keeps local variables, methods and classes across evaluations. Create a new handle for each independent user. CRuby 4.1.0 runs on syumai/ruby-wasm with selected standard libraries. Guest access to the JavaScript host is disabled.

Await each evaluation before starting another. Use `close()` in a `finally` block
when your tooling lacks `using` support. The workerd entry point needs a bundler
that loads Wasm modules and any binary data imports.

See the [shared API and language support](https://github.com/syumai/sandbox-workers/tree/main/packages/engines#readme).
