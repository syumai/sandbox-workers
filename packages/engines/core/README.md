# @sandbox-engines/core

Shared TypeScript interfaces, resource limits and WebAssembly host utilities
for sandbox-engines. Install a language package to run code.

```ts
import type { SandboxFactory } from "@sandbox-engines/core";

export async function run(factory: SandboxFactory, code: string) {
  using sandbox = await factory();
  return await sandbox.evaluate(code);
}
```

The root export provides the sandbox contract and shared error classes.
Engine authors can import the WASI host from `@sandbox-engines/core/wasi`
and the Wasmify bridge from `@sandbox-engines/core/protobuf`.

See the [language compatibility table](https://github.com/syumai/sandbox-workers/tree/main/packages/engines#readme).
