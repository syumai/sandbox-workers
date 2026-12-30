# @sandbox-engines/core

Shared TypeScript interfaces, resource limits and WebAssembly host utilities
for sandbox-engines. Install a language package to run code.

```ts
import { createSandbox, type SandboxEngine } from "@sandbox-engines/core";

export async function run(engine: SandboxEngine, code: string) {
  using sandbox = await createSandbox(engine);
  return await sandbox.evaluate(code);
}
```

The root export provides the sandbox contract and shared error classes.
Engine authors can import the WASI host from `@sandbox-engines/core/wasi`
and the Wasmify bridge from `@sandbox-engines/core/protobuf`.

See the [language compatibility table](https://github.com/syumai/sandbox-workers/tree/main/packages/engines#readme).

The optional `@sandbox-engines/core/bundle` entry contains the child JavaScript for portable hosts, including browser_wasi_shim and fflate (MIT, see `licenses/`). Use `resolveBundleModules` from `@sandbox-engines/core/bundles` to flatten an engine bundle graph.
