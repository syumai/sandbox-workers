# @sandbox-workers/python

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fsyumai%2Fsandbox-workers%2Ftree%2Fmain%2Ftemplates%2Fpython)

Use the source template as an alternative to the npm package. It creates a private Worker; configure your caller’s Service Binding after deployment. The source repository must be public for the button to work.

A Cloudflare Workers Service Binding runtime containing CPython 3.14.6 compiled to Wasm by [goccy/python-wasm](https://github.com/goccy/python-wasm) v0.3.0.

## Quick start

```sh
pnpm dlx @sandbox-workers/cli init python my-python
cd my-python
pnpm install
pnpm run dry-run
pnpm run deploy
```

To use a local build instead, install the tarball produced by the repository's `pnpm run pack`.

The initializer refuses to overwrite existing files. Choose a Worker name in `python.config.ts` that fits your account. Public URLs are disabled. Use a Paid plan for execution: interpreter initialization can exceed the Free plan's CPU allowance.

## Existing Worker project

Use this entrypoint in a dedicated Worker:

```js
export { default, Interpreter } from "@sandbox-workers/python";
```

The Cloudflare Vite plugin v2 packages the standard library as a Data module automatically.

Disable `workersDev` and `previewUrls`, deploy the runtime, and add a Service Binding to the calling application's configuration:

```ts
// Import { bindings } from "cf/config" and add to worker.env in cloudflare.config.ts
PYTHON: bindings.worker({ worker: "sandbox-python" }),
```

The service name must match the deployed Worker. Install `@sandbox-workers/core` in the calling application for stateless, one-shot execution:

```js
import { runCode } from "@sandbox-workers/core";
const output = await runCode(
  env.PYTHON,
  'import os\nint(os.environ["X"]) ** 2',
  { envVars: { X: "12" } },
);
// output.results[0].text === "144"
```

This package's `INTERPRETER` Durable Object binding (`Interpreter`, already
in this Worker's `python.config.ts`) is what backs durable, stateful **code
contexts** (globals persist across calls). To use them, your own Worker (not
this one) hosts a `Sandbox` Durable Object from `@sandbox-workers/core` and
opens contexts bound to this Worker by name, instead of the stateless
`runCode` above:

```ts
// cloudflare.config.ts
import { bindings, defineConfig, exports } from "cf/config";

const name = "my-app";
export default defineConfig({
  worker: {
    name,
    entrypoint: "src/index.ts",
    compatibilityDate: "2026-09-04",
    env: {
      Sandbox: bindings.durableObject({ worker: name, exportName: "Sandbox" }),
      PYTHON: bindings.worker({ worker: "sandbox-python" }),
    },
    exports: {
      Sandbox: exports.durableObject({ storage: "sqlite" }),
    },
  },
});
```

```js
// your Worker's entry
export { Sandbox } from "@sandbox-workers/core";
```

```js
import { getSandbox } from "@sandbox-workers/core";

const sandbox = getSandbox(env.Sandbox, "user-42");
const ctx = await sandbox.interpreter.createCodeContext({ binding: "PYTHON" });
await sandbox.interpreter.runCode("counter = 1", { context: ctx });
await sandbox.interpreter.runCode("counter + 1", { context: ctx }); // 2
```

See the [sandboxes and code contexts guide](https://github.com/syumai/sandbox-workers/blob/main/apps/workers-docs/content/stateful/code-contexts.md)
for the full client API, the files API, and per-language REPL semantics.

## Execution contract

`POST /execute` accepts `{ code, envVars }`. This runtime Worker always executes Python; the runtime is chosen by the Service Binding, not by the request. Code is a **script**: the value of the last top-level expression is the result; an explicit top-level `return` is a SyntaxError. Env vars are available as `os.environ["NAME"]`. Standard output is captured in the response's `logs.stdout`. Container results (`dict`/`list`) are returned as `{ json }`; everything else is returned as `{ text: repr(v) }`.

Each execution creates a fresh Wasm instance; no context persists between calls. Host environment variables, networking, and files are unavailable — only the key/value pairs passed in `envVars` are visible. Limits include 64 KiB of code, a 96 KiB request, 32 KiB of combined stdout/stderr, 64 MiB of Wasm linear memory, a 64 KiB serialized result, and a fuel budget. Installing external packages or arbitrary native extensions is unsupported.

This build includes libmpdec and supports `decimal`, `fractions`, and `statistics`.

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for licenses and upstream sources.
