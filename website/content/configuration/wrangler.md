---
title: Wrangler configuration
description: Your Sandbox Durable Object binding and its migration, the runtime Service Bindings, and the runtime Worker's own configuration.
---

Configuration is split across two `wrangler.jsonc` files: **your own Worker** (the caller), configured differently depending on the mode you use, and the private **runtime Worker** that runs guest code (deployed from a [deploy button or the CLI](/deploy)). Deploy the runtime Worker first — your binding needs its Worker name.

## Your own `wrangler.jsonc`

### Stateless mode

A `services` entry per runtime Worker is all you need — no Durable Object configuration on your side:

```jsonc
{
  "services": [
    { "binding": "PYTHON", "service": "sandbox-python" },
    { "binding": "JAVASCRIPT", "service": "sandbox-javascript" },
  ],
}
```

Call a runtime Worker's Service Binding directly with the free `runCode` function (see [Execute code](/stateless/execute-code)); `binding` is the name `runCode(env.PYTHON, code)` refers to, not something the client selects.

### Stateful mode

Add the `Sandbox` Durable Object binding and its migration, plus a `services` entry per runtime Worker:

```jsonc
{
  "durable_objects": { "bindings": [{ "name": "Sandbox", "class_name": "Sandbox" }] },
  "migrations": [{ "tag": "v1", "new_sqlite_classes": ["Sandbox"] }],
  "services": [
    { "binding": "PYTHON", "service": "sandbox-python" },
    { "binding": "JAVASCRIPT", "service": "sandbox-javascript" },
  ],
  "vars": {
    "SANDBOX_IDLE_TTL_MS": "86400000", // optional; "0" disables expiry
    // "SANDBOX_FILE_API": "disabled", // optional; turns the File API off (see Environment variables)
  },
}
```

And re-export the `Sandbox` class from your Worker's entry point:

```ts
export { Sandbox } from "@sandbox-workers/core";
```

The `durable_objects`/`migrations` block is required for stateful mode, since `Sandbox` is what makes `getSandbox()` work at all. Each `services` entry names a runtime Worker; `binding` is the name `createCodeContext({ binding })` and `runCode({ binding })` refer to, not something the client selects — see [Bindings](/configuration/bindings). A Service Binding targets a Worker in the same Cloudflare account. Installing `@sandbox-workers/core` alone does not create a Worker or a binding — each runtime Worker must already be deployed under the name used above.

## The runtime Worker's Cloudflare configuration

The CLI creates `<runtime>.config.ts` for each runtime and selects it from `cloudflare.config.ts` using `--mode`. Standalone templates use `cloudflare.config.ts` directly. Wrangler handles bundling, including binary module rules.

- `worker.env.INTERPRETER` binds the local `Interpreter` Durable Object. The matching `worker.exports.Interpreter` declares SQLite storage. Ruby and projects generated with `--stateless` omit both.
- `workersDev: false` and `previewUrls: false` keep the runtime private. Connect through a Service Binding.
- Standalone templates set `limits.cpuMs` to 2000 and require a [Paid plan](https://developers.cloudflare.com/workers/platform/pricing/). CLI projects leave the limit unset.
- Set `INTERPRETER_IDLE_TTL_MS` in `worker.env` with `bindings.text("86400000")`. See [Environment variables](/configuration/environment-variables).

## Related resources

- [Deploy a runtime Worker](/deploy) — deploy buttons and the CLI initializer.
- [Bindings](/configuration/bindings) — binding-name rules and how `createCodeContext({ binding })` resolves them.
- [Environment variables](/configuration/environment-variables) — guest `envVars` and both idle-TTL settings.
- [Runtime licenses](/platform/licenses) — review before deploying or redistributing a runtime Worker.
