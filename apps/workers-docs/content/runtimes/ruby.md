---
title: Ruby
description: Execute code with CRuby 4.1.0 (syumai/ruby-wasm) inside a dedicated Wasm Worker.
---

Package: `@sandbox-workers/ruby`. Code is a script: the value of the last expression is the result. Supports Enumerable and the bundled standard library. The JavaScript bridge is disabled. gem installation and arbitrary native extensions are unavailable.

Engine: CRuby 4.1.0 compiled to Wasm by [syumai/ruby-wasm](https://github.com/syumai/ruby-wasm).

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


## Deploy

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fsyumai%2Fsandbox-workers%2Ftree%2Fmain%2Ftemplates%2Fruby)

Or, with the CLI:

```sh
pnpm dlx @sandbox-workers/cli init ruby my-sandbox
```

See [deployment setup](/deploy) and [Service Bindings](/configuration/cloudflare). The template requires a Paid plan and creates no public URL.

## Example

Env vars:

```json
{ "NAME": "world" }
```

Code:

```ruby
name = ENV.fetch("NAME", "world")
puts "Hello from Ruby!"
{message: "Hello, #{name}!", squares: (0..5).map { |x| x*x }}
```

Every request gets a fresh engine instance. State does not persist between executions. Consult [limits](/platform/limits) for fuel, memory, and output budgets.

## License notice

Before use or redistribution, review this runtime's [LICENSE](https://github.com/syumai/sandbox-workers/blob/main/packages/workers/ruby/LICENSE) and [THIRD_PARTY_NOTICES.md](https://github.com/syumai/sandbox-workers/blob/main/packages/workers/ruby/THIRD_PARTY_NOTICES.md). Bundled interpreters retain their upstream licenses. The package includes the applicable notices in its `licenses/` directory.
