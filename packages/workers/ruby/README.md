# @sandbox-workers/ruby

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fsyumai%2Fsandbox-workers%2Ftree%2Fmain%2Ftemplates%2Fruby)

Use the source template as an alternative to the npm package. It creates a private Worker; configure your caller’s Service Binding after deployment. The source repository must be public for the button to work.

A Cloudflare Workers Service Binding runtime containing CRuby 4.1.0 compiled to Wasm by [syumai/ruby-wasm](https://github.com/syumai/ruby-wasm).

## Quick start

```sh
pnpm dlx @sandbox-workers/cli init ruby my-ruby
cd my-ruby
pnpm install
pnpm run dry-run
pnpm run deploy
```

Before publication, install the local tarball produced by the repository's `pnpm run pack`.

The initializer refuses to overwrite existing files. Choose a Worker name in `ruby.config.ts` that fits your account. Public URLs are disabled. Use a Paid plan for execution: interpreter initialization can exceed the Free plan's CPU allowance.

## Existing Worker project

Use this entrypoint in a dedicated Worker:

```js
export { default } from "@sandbox-workers/ruby";
```

Disable `workersDev` and `previewUrls`, deploy the runtime, and add a Service Binding to the calling application's configuration:

```ts
// Import { bindings } from "cf/config" and add to worker.env in cloudflare.config.ts
RUBY: bindings.worker({ worker: "sandbox-ruby" }),
```

The service name must match the deployed Worker. Install `@sandbox-workers/core` in the calling application:

```js
import { runCode } from "@sandbox-workers/core";
const output = await runCode(env.RUBY, 'x = ENV["X"].to_i\nx ** 2', {
  envVars: { X: "12" },
});
// output.results[0].text === "144"
```

## Stateful Ruby

Deploy the runtime with its SQLite-backed `Interpreter` Durable Object and bind it as `RUBY`. In the caller, use the same context for related evaluations.

```ts
const context = await sandbox.interpreter.createCodeContext({ binding: "RUBY" });
await sandbox.interpreter.runCode("x = 40; def add(n) = n + 2", { context });
const result = await sandbox.interpreter.runCode("add(x)", { context });
// result.results[0].text === "42"
```

The same context retains local variables, methods, classes, and loaded libraries. Each call refreshes `ENV`. Other contexts have separate Ruby state and can share files through `/workspace` when the File API is enabled. Close open files before the end of a call to allow a snapshot. The free `runCode` helper and `POST /execute` still start fresh on every call.

For an existing stateless deployment, export `Interpreter` alongside `default`, declare it with SQLite storage, and bind it as `INTERPRETER`. Older releases such as 0.2.2 report `contexts: false`. Check `GET /interpreter` after upgrading.

## Execution contract

`POST /execute` accepts `{ code, envVars }`. This runtime Worker always executes Ruby; the runtime is chosen by the Service Binding, not by the request. Code is a **script**: the value of the last top-level expression is the result. Env vars are available as `ENV["NAME"]`. Standard output is captured in the response's `logs.stdout`. Hash/Array results are returned as `{ json }`; everything else is returned as `{ text: v.inspect }`.

Each stateless execution creates a fresh Wasm instance; no context persists between calls. Host environment variables, networking, and files are unavailable — only the key/value pairs passed in `envVars` are visible. Limits include 64 KiB of code, a 96 KiB request, 32 KiB of combined stdout/stderr, 64 MiB of Wasm linear memory, a 64 KiB serialized result, and a fuel budget. Installing external packages or arbitrary native extensions is unsupported.

Ruby has no JavaScript bridge. APIs such as `JS.global` cannot access the Worker host.

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for licenses and upstream sources.
