---
title: Limits
description: Engine budgets, request and workspace limits, and the PHP runtime.
---

| Package                     | Engine                         | Uncompressed Worker size (approx.) | Wasm memory cap | Fuel        |
| --------------------------- | ------------------------------ | ---------------------------------- | ---------------- | ----------- |
| @sandbox-workers/javascript | SpiderMonkey 162 / goccy spidermonkey-wasm v0.3.0 | 25.76 MiB        | 64 MiB          | 50,000,000  |
| @sandbox-workers/python     | CPython 3.14.6 / goccy v0.3.0  | 8.02 MiB                           | 64 MiB          | 100,000,000 |
| @sandbox-workers/perl       | Perl 5.44.0 / goccy v0.3.2     | 19.35 MiB                          | 64 MiB          | 10,000,000  |
| @sandbox-workers/php | PHP 8.6.1 | ~5.10 MiB | 64 MiB | 10,000,000 |
| @sandbox-workers/ruby       | CRuby 4.1.0 / syumai/ruby-wasm | 14.49 MiB                          | 64 MiB          | 30,000,000  |

Sizes were measured with `cf deploy --dry-run` using Cloudflare Vite plugin 2.2.3 on December 26, 2026. The gateway is approximately 84 KiB. Each engine lives in its own Worker behind a Service Binding. Cloudflare's [64 MiB limit](https://developers.cloudflare.com/changelog/post/2026-09-04-increased-worker-size-limit/) applies to the uncompressed bundle and replaces the previous gzip limits. Standard libraries shipped as zip assets count toward bundle size as well.

## Request, output, and result limits

Code is limited to 64 KiB and the request to 96 KiB. Python, Perl, Ruby, and PHP stdout/stderr is limited to 32 KiB and 200 log chunks combined; JavaScript console capture uses the same limits. The serialized result is capped at 64 KiB. See [HTTP API](/api/http-api) for the full request and response shapes, and [Interpreter](/api/interpreter) for how a fuel, output, or result limit is reported through `ExecutionResult`.

## Sandboxes and code contexts

A sandbox adds limits on top of the execution limits above: at most **8 code contexts per sandbox**, across all bindings — not 8 per binding — with only 1 interpreter resident in memory per runtime Worker (the rest are restored from their snapshot on next use). Code contexts are supported for JavaScript, Python, Perl, Ruby, and PHP (see [Code contexts](/concepts/code-contexts)).

The shared `/workspace` is limited to 1 MiB per file, 16 MiB total, and 4096 entries (files and directories together) — see [Files](/api/files) for the files API. The workspace sync between a sandbox and a runtime Worker's interpreter is a Workers RPC call (`executeInContext`), not an HTTP request, so it has no dedicated request-size cap of its own — Workers RPC's 32 MiB serialized-message limit comfortably covers the 16 MiB workspace, and only file contents the interpreter is actually missing are ever pulled across it — see [HTTP API](/api/http-api#workspace-sync-a-pull-over-rpc).

## Isolation and compatibility

Each stateless execution creates a fresh Wasm instance and memory; no context persists between calls outside a code context. Host environment variables and secrets are never passed to the guest — only the key/value pairs supplied in `envVars` are visible. See [Runtimes](/concepts/runtimes) for engine internals (fuel instrumentation, memory caps, the WASI virtual filesystem, and per-language ABI) and [Security](/concepts/security) for the isolation model and unsupported capabilities.

## PHP runtime

The runtime uses PHP 8.6.1 with [syumai/php-wasm](https://github.com/syumai/php-wasm) and the Embed SAPI. Each code context owns a WASI instance with a 64 MiB linear memory cap and no network access. Stateless calls use a fresh instance with private temporary storage. The build includes ctype and tokenizer. Extensions such as mbstring, SQLite and OpenSSL are unavailable.

## Validation scope

Tests execute real Wasm under Node and cover JSON, Unicode, stdout, errors, fuel limits, denied host access, and shipped examples. Validation also covers HTTP execution through all five Service Bindings in local workerd, type checking, the UI build, browser sample execution, independent package installation, and dry-run builds for every Worker.

The packages are published on npm, but production CPU usage, concurrent workloads, and long-running operations still require measurement. A Paid plan is intended for execution because interpreter startup can exceed the Free plan's CPU budget.
