# sandbox-workers JavaScript runtime

Submit arbitrary JavaScript to `POST /execute` and execute it inside **SpiderMonkey compiled to Wasm** via [goccy/spidermonkey-wasm](https://github.com/goccy/spidermonkey-wasm). The sandbox-workers Playground provides a CodeMirror editor, an env vars pane, console/result/raw JSON tabs, execution metrics, and examples.

## Architecture

```text
Browser / API client
        │ POST /execute/<language> { code, envVars }
        ▼
sandbox-workers                     apps/playground/workers/gateway/worker.ts
  ├── Static Assets / CodeMirror   apps/playground/ui/
  └── URL path → Service Binding
        │ JAVASCRIPT
        ▼
sandbox-engine-javascript          apps/playground/workers/javascript/worker.ts (public URLs disabled)
  ├── Worker/DO base classes       @sandbox-workers/interpreter (InterpreterWorker, Interpreter DO)
  └── Host-side transform + ABI    packages/engines/javascript/src/engine.mjs, packages/engines/javascript/src/transform.mjs
        └── Fresh Wasm instance per request
              └── SpiderMonkey + packages/engines/javascript/src/prelude.mjs
```

`apps/playground/workers/javascript/worker.ts` is a one-line re-export of `packages/workers/javascript`'s public entrypoint (`export { default, Interpreter } from "@sandbox-workers/javascript"`), whose `worker.ts` builds an `Engine` from `packages/engines/javascript/src/engine.mjs` and passes it to `@sandbox-workers/interpreter`'s `defineInterpreterRuntime` -- the same package and pattern the Python, Perl, Ruby, and PHP runtime Workers (and any third-party runtime Worker) use. See `packages/workers/interpreter/README.md` for the `Engine` contract and how to build a runtime Worker of your own.

The runtime embeds a prebuilt SpiderMonkey (Firefox 162.0.2) Wasm module from `goccy/spidermonkey-wasm` v0.3.0, fuel-instrumented at build time by `scripts/instrument.mjs`, and talks to it through the same wasmify protobuf ABI used by the Python and Perl engines (`@sandbox-workers/interpreter/wasmify`). `packages/engines/javascript/src/engine.mjs` transforms the submitted code on the host into an async IIFE with `transformForAsyncExecution` (acorn-based, `packages/engines/javascript/src/transform.mjs`), creates a fresh JS runtime handle (`js_new`) with a 32 MiB heap cap and a 1 MiB native stack quota, evaluates a small prelude (`packages/engines/javascript/src/prelude.mjs`) that installs `console` and a `__sandbox` helper, then evaluates the transformed IIFE text with `js_eval`. There is no Wizer snapshot step and no persistent guest state between requests: every call boots a fresh Wasm instance.

The host denies every Wasm import it does not explicitly implement (randomness, clocks, and the fuel/interrupt hooks used for metering); unimplemented WASI calls and the never-used `thread-spawn`/`go_host_call` bridges are stubbed out. `SharedArrayBuffer` and `Atomics` are deleted from the guest's `globalThis` before any code runs, even though the engine's linear memory is declared shared (for a thread-spawn path this sandbox never enables).

## Run locally

Use the Node.js version in `.node-version` and pnpm 12.31.0.

```sh
pnpm install --frozen-lockfile
pnpm run dev
```

Open [localhost:8787](http://localhost:8787). The command builds the engines, packages, and UI, then starts the gateway and four runtime Workers. The first build can take several minutes (`build:languages` fetches and fuel-instruments all four engine Wasm modules). After UI changes, run `pnpm run build:ui` in another terminal. Engine or transform changes require `pnpm run build:languages` and `pnpm run build:packages`.

The editor supports completion, syntax highlighting, line numbers, folding, bracket matching, search, and undo/redo. Cmd/Ctrl+Enter runs the code. Draft code and env vars are saved in local storage.

```sh
curl http://localhost:8787/execute \
  -H 'Content-Type: application/json' \
  --data '{"code":"console.log(process.env.X);\nawait Promise.resolve(Number(process.env.X) ** 2);","envVars":{"X":"12"}}'
```

```json
{
  "code": "console.log(process.env.X);\nawait Promise.resolve(Number(process.env.X) ** 2);",
  "language": "javascript",
  "engine": "SpiderMonkey 162 / goccy spidermonkey-wasm v0.3.0",
  "durationMs": 8,
  "logs": { "stdout": ["12"], "stderr": [] },
  "results": [{ "text": "144" }],
  "usage": {
    "fuelConsumed": 1800000,
    "fuelLimit": 50000000,
    "memoryBytes": 34668544
  }
}
```

Metric values above are illustrative. Code is a **script**: the value of the last top-level expression is the result (`await` also works, but a top-level `return` is not supported and surfaces as a guest `SyntaxError`). Data is passed with `envVars` and read as `process.env.NAME`; nothing from the host environment leaks in. An `undefined` result produces an empty `results` array. Containers (objects/arrays) are returned as `{ json }`; everything else is returned as `{ text }` using a `util.inspect`-like representation (strings single-quoted, BigInt values rendered as `123n`). Circular references in a JSON-serialized result fail. ES module `import`/`export`, npm resolution, and a Node.js environment are not provided; there are no Web builtins (no `fetch`, `URL`, `Response`, `TextEncoder`, timers), but `Intl` is available and backed by real ICU data.

The runtime also accepts TypeScript automatically: there is no `language` field and no separate mode. The host adapter (`packages/engines/javascript/src/transform.mjs`, running in Workers V8, never inside the guest Wasm) parses the submitted code as JavaScript first with acorn; any code that parses as JavaScript is never touched further, so JavaScript semantics are always preserved (for example `a < b > (c)` is a comparison, never a generic call). Only code that fails to parse as JavaScript — and isn't a plain top-level `return` — is handed to sucrase (`transform(code, { transforms: ["typescript"], disableESTransforms: true })`) to strip TypeScript-only syntax: type annotations, `interface`, generics, `as`/`satisfies`, `enum`, `namespace`, and parameter properties. Sucrase performs no type checking, so a TypeScript type error still runs and produces a result, like any other dynamically-typed JavaScript mistake; only a genuine TypeScript *syntax* error is reported back as a guest `SyntaxError`. `import`/`export` remain unsupported in both dialects, since the guest has no module system.

`GET /languages` lists supported languages, execution modes, capabilities, and limits.

| JavaScript response                                                   | HTTP status         |
| ---------------------------------------------------------------------- | ------------------- |
| Success, guest error, or a fuel/output/result limit exceeded           | 200; check `error`  |
| Invalid JSON, unsupported `/execute/<language>` path, bad `envVars`, or an `input`/`language` key | 400                 |
| Unsupported method                                                     | 405                 |
| Request or code limit exceeded                                         | 413                 |
| Non-JSON Content-Type                                                  | 415                 |
| Service Binding failure                                                | 502                 |

## Size and validation

Validated on December 26, 2026 with workerd 1.20261217.1.

| Component                                          |                        Uncompressed size |
| --------------------------------------------------- | ----------------------------------------: |
| SpiderMonkey engine, bridge, and fuel-instrumented Wasm | Approximately 25.04 MiB               |
| Complete JavaScript Worker, dry-run                |                    Approximately 25.76 MiB |
| Gateway with all four runtime descriptors          |                       Approximately 84 KiB |

UI files are served through Static Assets separately from Worker code. All runtime bundles fit within 64 MiB; see [language runtimes](languages.md) for other engines' sizes. Execution has been verified through local Service Bindings and the browser UI. Production uploads, cold starts, CPU/memory billing, and concurrent workloads have not been validated. Local `durationMs` measurements are not production performance guarantees.

```sh
pnpm run check
pnpm test             # Real Wasm tests across all four languages
pnpm run test:http    # Requires a running localhost:8787 Playground
pnpm run dry-run      # Rebuild and inspect all five Workers
```

Set `SANDBOX_URL` to change the HTTP test target. JavaScript coverage includes normal and async execution, BigInt/private fields, syntax errors, examples, state isolation, infinite loops, recursion, expensive regular expressions, denied networking, `Intl`, `Temporal`, `SharedArrayBuffer`/`Atomics` removal, and console/memory/result limits.

## Limits and boundaries

- Every request creates a fresh Wasm instance and memory.
- `scripts/instrument.mjs` inserts fuel calls at every function entry and loop. Fuel is 50,000,000 for JavaScript, using SpiderMonkey's own interrupt mechanism rather than a synchronous trap: once the budget hits zero the host writes the engine's interrupt words and lets execution continue until SpiderMonkey observes the request at its own periodic check, with a hard backstop that throws `ExecutionLimitError` if ticking continues for another full budget past zero. This covers guest loops and engine operations such as regular expressions. Fuel measures neither instructions nor milliseconds and does not account for all work performed by individual bulk-memory instructions.
- The engine enforces its own 32 MiB heap cap and 1 MiB native stack quota (`js_new`), so GC allocation failures and runaway recursion are catchable guest errors (`InternalError`) instead of trapping the whole instance. Linear memory is additionally capped at 64 MiB by the build's fuel instrumentation. The Workers isolate's memory budget also includes the JavaScript host and compiled Wasm; these caps are not a guarantee about total memory consumption, and concurrent requests need separate load testing.
- The Playground's JavaScript Worker sets `cpu_ms: 2000` for Paid plans. The larger upload limit does not increase CPU or memory budgets. Free plans have a separate CPU allowance and do not use this Paid-only configuration.
- Code is limited to 64 KiB, requests to 96 KiB, console output to 200 entries or 32,768 UTF-16 code units combined across `stdout`/`stderr`, and the serialized result to 64 KiB. These limits are reported as a normal `error: { name: "ExecutionLimitError", ... }` result (HTTP 200), and console output produced before the limit was hit is preserved.
- Outbound fetch, host files, and the Worker's own environment variables are unavailable to the guest. Only the key/value pairs passed in `envVars` are visible to guest code, as `process.env`. Pure promise-based computation is supported; timers and indefinitely pending promises are not.
- JavaScript compatibility depends on the distributed SpiderMonkey version. Full Test262 conformance has not been measured. There are no Web builtins; `Intl` is available and backed by real ICU data.
- The demo API does not include authentication or rate limiting. Add these at the gateway when operating it as a public service.

## Deploy

```sh
pnpm run build
pnpm run dry-run
pnpm exec cf auth login
pnpm run deploy:engines
pnpm run deploy:gateway
```

Deploy engines first. Their `workersDev` and `previewUrls` settings are false, and they have no public routes. Applications call them through Service Bindings. If a name conflicts with an existing Worker in your account, update the runtime configuration and its corresponding binding service name together.

## Other runtimes

Python, Perl, and Ruby have independent `packages/workers/<language>` packages and Workers. See [language runtimes](languages.md) for engines, limits, and build details. All four engines but Ruby (which uses the official RubyVM ABI) share the same wasmify protobuf ABI described here.

## References and dependencies

- [Cloudflare's uncompressed 64 MiB limit](https://developers.cloudflare.com/changelog/post/2026-09-04-increased-worker-size-limit/)
- [goccy/spidermonkey-wasm](https://github.com/goccy/spidermonkey-wasm)
- [StarlingMonkey](https://github.com/bytecodealliance/StarlingMonkey)
- [Static Wasm imports in Workers](https://developers.cloudflare.com/workers/runtime-apis/webassembly/javascript/)

Dependencies are pinned in `pnpm-lock.yaml`. Generated Wasm is excluded from Git and rebuilt with `pnpm run build:languages` (all four engines, including JavaScript). Distributed engines remain subject to their upstream licenses and third-party notices; see `packages/workers/javascript/THIRD_PARTY_NOTICES.md`.
