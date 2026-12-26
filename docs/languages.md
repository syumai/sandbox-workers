# Language runtimes

| Package                     | Engine                         | Uncompressed Worker size (approx.) | Wasm memory cap | Fuel        |
| --------------------------- | ------------------------------ | ---------------------------------- | --------------- | ----------- |
| @sandbox-workers/javascript | SpiderMonkey 162 / goccy spidermonkey-wasm v0.3.0 | 25.76 MiB        | 64 MiB          | 50,000,000  |
| @sandbox-workers/python     | CPython 3.14.6 / goccy v0.3.0  | 8.02 MiB                           | 64 MiB          | 100,000,000 |
| @sandbox-workers/perl       | Perl 5.44.0 / goccy v0.3.2     | 19.35 MiB                          | 64 MiB          | 10,000,000  |
| @sandbox-workers/ruby       | CRuby 4.0.0 / ruby.wasm 2.10.1 | 31.27 MiB                          | 96 MiB          | 30,000,000  |

Sizes were measured with `cf deploy --dry-run` using Cloudflare Vite plugin 2.2.3 on December 26, 2026. The gateway is approximately 84 KiB. Each engine lives in its own Worker behind a Service Binding. Cloudflare's [64 MiB limit](https://developers.cloudflare.com/changelog/post/2026-09-04-increased-worker-size-limit/) applies to the uncompressed bundle and replaces the previous gzip limits. Standard libraries shipped as zip assets count toward bundle size as well.

Perl uses wasm64 with a 64 MiB memory cap. The host adapts wasmify’s 64-bit pointers to the same virtual filesystem used by the wasm32 engines. Deploying this version invalidates snapshots from the previous Perl engine. Workspace files remain in the caller’s Sandbox Durable Object.

## Execution contract

Send `{ code, envVars }` to `POST /execute` on a runtime Worker; the Service Binding determines which runtime runs it. Only the Playground gateway chooses a runtime, and it does so from the URL path: `POST /execute/<language>`, where `<language>` is `javascript`, `python`, `perl`, or `ruby`. `POST /execute` on the gateway is an alias for `/execute/javascript`.

Code is a **script**: the value of the last top-level expression is the result; a top-level `return` is not part of the supported contract in any language. Data is passed with `envVars` (string values only) and read as `process.env.NAME` (JavaScript), `os.environ["NAME"]` (Python), `$ENV{NAME}` (Perl), or `ENV["NAME"]` (Ruby). No context persists between calls — every call boots a fresh Wasm instance.

The JavaScript runtime also accepts TypeScript with no `language` option and no separate mode: the host parses code as JavaScript first (so valid JavaScript never changes meaning), and only falls back to stripping TypeScript-only syntax (types, `interface`, generics, `as`/`satisfies`, `enum`, `namespace`) when that parse fails. Types are stripped, not checked — a TypeScript type error still runs and produces a result, like any other JavaScript mistake. `import`/`export` remain unsupported in both dialects.

Code is limited to 64 KiB and the request to 96 KiB. Python, Perl, and Ruby stdout/stderr is limited to 32 KiB and 200 log chunks combined; JavaScript console capture uses the same limits. The serialized result is capped at 64 KiB. Every execution — success, guest error, or a fuel/output/result limit — returns HTTP 200 with `{ code, language, engine, durationMs, logs: { stdout, stderr }, results, error?, usage? }`; check the `error` field through the shared client. Only request/transport failures (bad JSON, an unsupported gateway path, invalid `envVars`, an `input` or `language` key, wrong method, oversized payload, wrong content type, or a gateway failure) use non-200 statuses with `{ error: { name: "ApiError", message } }`.

## Isolation and compatibility

Each execution creates a fresh Wasm instance and memory. Host environment variables and secrets are never passed to the guest. The WASI adapter exposes a virtual standard library and `/dev/null`, without host files, sockets, or process creation. Python and Perl libraries are read-only. Ruby's embedded filesystem stays inside its instance. Ruby's JavaScript bridge is disabled, and its asynchronous initialization is serialized to avoid overlapping guest memories within one isolate.

Binaryen inserts fuel callbacks at function entries and loops and caps Wasm memory pages. This stops synchronous infinite loops that timers alone cannot interrupt. Fuel includes interpreter startup and standard-library loading, so fuel values and execution speeds cannot be compared directly across languages.

Python and Perl use goccy's protobuf ABI; Ruby uses the official RubyVM ABI. Unimplemented host capabilities fail explicitly. Installing pip, CPAN, or gem packages, adding arbitrary native extensions, and accessing network or OS services are unsupported.

Python and Perl's upstream ABI captures stdout until execution completes. Wasm memory and fuel bound that accumulation, and the host checks output limits afterward. Ruby output is limited as it is written. Result serialization and parsing also have size bounds.

## Sandboxes and code contexts

`POST /execute` boots a fresh Wasm instance every call. A **sandbox** is a `Sandbox` Durable Object hosted by the caller's own Worker instead, owning a shared `/workspace` and one or more named **code contexts**, each bound to a runtime Worker by the name of a Service Binding — durable, stateful REPLs: top-level variables, functions, and imported modules persist across calls to the same context, and survive Durable Object eviction, hibernation, and redeploys via a linear-memory snapshot taken after each execution on that binding's `Interpreter` Durable Object (see `docs/sandbox-1-0-design.md`, `docs/sessions-design.md`, and the [sandboxes and code contexts guide](../website/content/guides/code-contexts.md) for when a snapshot is skipped and how deleting a context compacts one). Code contexts are supported for JavaScript, Python, and Perl; a Ruby runtime Worker (or any runtime Worker deployed `--stateless`) reports `contexts: false` from `GET /interpreter`, and every `/interpreters/:key/*` route on it answers 400, except the context-less `POST /execute`, which runs statelessly. See the guide for the client API, the files API, and per-language REPL semantics.

## PHP evaluation

The PHP 8.5 Emscripten build in `php-wasm@0.1.0` was evaluated. Its Wasm is approximately 17 MiB, but it requires 128 MiB of initial linear memory. The Workers isolate also needs memory for the JavaScript host and other overhead, so this build was not adopted. An adapter would also need to block Emscripten's host JavaScript evaluation, network access, and dynamic-library paths.

A build with smaller initial memory, fewer extensions, and a restricted WASI or Emscripten host remains a possible next step. The archived PHP 8.2.6 build was not adopted as a substitute. Currently, `php` is absent from `/languages` and is rejected as unsupported by the API.

## Validation scope

Tests execute real Wasm under Node and cover JSON, Unicode, stdout, errors, fuel limits, denied host access, and shipped examples. Validation also covers HTTP execution through all four Service Bindings in local workerd, type checking, the UI build, browser sample execution, independent package installation, and dry-run builds for every Worker.

The packages are published on npm, but production CPU usage, concurrent workloads, and long-running operations still require measurement. A Paid plan is intended for execution because interpreter startup can exceed the Free plan's CPU budget.
