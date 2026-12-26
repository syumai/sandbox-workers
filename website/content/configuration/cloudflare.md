---
title: Cloudflare configuration
description: Your Sandbox Durable Object binding and its SQLite export, the runtime Service Bindings, and the runtime Worker's own configuration.
---

Configuration is split across two `cloudflare.config.ts` files: **your own Worker** (the caller), configured differently depending on the mode you use, and the private **runtime Worker** that runs guest code (deployed from a [deploy button or the CLI](/deploy)). Deploy the runtime Worker first — your binding needs its Worker name.

## Using Cloudflare Vite plugin v2

The deployment templates and CLI initializer include the plugin. In an existing Vite project, install `cf` and `@cloudflare/vite-plugin@2` as development dependencies, then add the plugin to `vite.config.ts`.

```ts
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [cloudflare()],
});
```

Run `pnpm exec cf dev` locally and `pnpm exec cf deploy --dry-run` to inspect the bundle. If you import a prebuilt runtime from npm, exclude it from dependency optimization in the Worker environment. For example, add `environments: { ssr: { optimizeDeps: { exclude: ["@sandbox-workers/python"] } } }` alongside `plugins`. This lets the Cloudflare plugin load the binary standard library.

## Your own `cloudflare.config.ts`

### Stateless mode

A `bindings.worker()` entry per runtime Worker is all you need — no Durable Object configuration on your side:

```ts
// Import { bindings } from "cf/config" and add to worker.env in cloudflare.config.ts
PYTHON: bindings.worker({ worker: "sandbox-python" }),
JAVASCRIPT: bindings.worker({ worker: "sandbox-javascript" }),
```

Call a runtime Worker's Service Binding directly with the free `runCode` function (see [Execute code](/stateless/execute-code)); `binding` is the name `runCode(env.PYTHON, code)` refers to, not something the client selects.

### Stateful mode

Add the `Sandbox` Durable Object binding and its SQLite export, plus a `bindings.worker()` entry per runtime Worker:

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
      JAVASCRIPT: bindings.worker({ worker: "sandbox-javascript" }),
      SANDBOX_IDLE_TTL_MS: bindings.text("86400000"),
    },
    exports: {
      Sandbox: exports.durableObject({ storage: "sqlite" }),
    },
  },
});
```

And re-export the `Sandbox` class from your Worker's entry point:

```ts
export { Sandbox } from "@sandbox-workers/core";
```

The Durable Object binding and SQLite export block is required for stateful mode, since `Sandbox` is what makes `getSandbox()` work at all. Each `bindings.worker()` entry names a runtime Worker; `binding` is the name `createCodeContext({ binding })` and `runCode({ binding })` refer to, not something the client selects — see [Bindings](/configuration/bindings). A Service Binding targets a Worker in the same Cloudflare account. Installing `@sandbox-workers/core` alone does not create a Worker or a binding — each runtime Worker must already be deployed under the name used above.

## The runtime Worker's Cloudflare configuration

The CLI creates `<runtime>.config.ts` for each runtime and selects it from `cloudflare.config.ts` using `--mode`. Standalone templates use `cloudflare.config.ts` directly. Cloudflare Vite plugin v2 automatically bundles Wasm and binary modules.

- `worker.env.INTERPRETER` binds the local `Interpreter` Durable Object. The matching `worker.exports.Interpreter` declares SQLite storage. Ruby and projects generated with `--stateless` omit both.
- `workersDev: false` and `previewUrls: false` keep the runtime private. Connect through a Service Binding.
- Standalone templates set `limits.cpuMs` to 2000 and require a [Paid plan](https://developers.cloudflare.com/workers/platform/pricing/). CLI projects leave the limit unset.
- Set `INTERPRETER_IDLE_TTL_MS` in `worker.env` with `bindings.text("86400000")`. See [Environment variables](/configuration/environment-variables).

## Related resources

- [Deploy a runtime Worker](/deploy) — deploy buttons and the CLI initializer.
- [Bindings](/configuration/bindings) — binding-name rules and how `createCodeContext({ binding })` resolves them.
- [Environment variables](/configuration/environment-variables) — guest `envVars` and both idle-TTL settings.
- [Runtime licenses](/platform/licenses) — review before deploying or redistributing a runtime Worker.
