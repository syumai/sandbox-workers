---
title: API reference
description: Factory options, Sandbox methods, and the EvaluationResult union shared by the five engines.
---

## createSandbox(engine, options?)

Install `@sandbox-engines/core` and the language packages you need at the same version. The exports are `javascript`, `python`, `perl`, `ruby` and `php`. Each call creates an independent sandbox. You can select an engine at runtime from a set of explicit imports.

```ts
import { createSandbox, type SandboxEngine } from "@sandbox-engines/core";
import { perl } from "@sandbox-engines/perl";
import { ruby } from "@sandbox-engines/ruby";

const engines = { perl, ruby } satisfies Record<string, SandboxEngine>;

export async function run(language: keyof typeof engines, code: string) {
  using sandbox = await createSandbox(engines[language], {
    limits: { fuel: 100_000_000 },
  });
  return await sandbox.evaluate(code);
}
```

Await the result inside the `using` scope so the handle stays alive through evaluation. Importing core alone loads no interpreter assets. Each imported engine brings its own Wasm and any standard library archive into a workerd bundle.

### Migrating from 0.2.x

The 0.3 API removes the language packages’ `createSandbox` export and the `SandboxFactory` type. Import `createSandbox` from core, import the engine from its language package and pass it as the first argument. Replace factory parameters with `SandboxEngine`. The existing evaluation, workspace and disposal APIs stay the same.

### Options

| SandboxOptions field | Type | Meaning |
| --- | --- | --- |
| `env` | `Record<string, string>` | Guest environment |
| `cwd` | `string` | Absolute guest working directory for Python and Perl |
| `mounts` | `Record<string, ReadonlyMount \| Workspace>` | [Read-only and writable file trees](/files) for Python and Perl |
| `limits` | `Partial<ExecutionLimits>` | [Per-call budgets](/limits) |

All fields are optional. A `ReadonlyMount` has `readonly: true` and a `files` map of relative paths to `Uint8Array` contents. Use `createWorkspace(files, options?)` from `@sandbox-engines/core` for a writable mount. Set `options.maxFileBytes` to a positive safe integer to override the 1 MiB limit per file. Its `files()` method returns a detached snapshot. Pass the options again when restoring it. Unsupported filesystem options reject during creation.

## Sandbox

| Member | Behavior |
| --- | --- |
| `stateful: boolean` | Indicates whether guest variables survive across evaluations |
| `invalid: boolean` | True once closed or invalidated |
| `evaluate(code: string)` | Returns `Promise<EvaluationResult>`. Await it before calling again. |
| `close(): void` | Releases the handle. Safe to call repeatedly. |
| `[Symbol.dispose]()` | Synchronous cleanup for `using` |
| `[Symbol.asyncDispose]()` | Cleanup for `await using` |

## EvaluationResult

```ts
type EvaluationResult = { stdout: string; stderr: string } & (
  | { ok: true; value: unknown }
  | { ok: false; error: { name: string; message: string } }
);
```

Check `ok` before reading the matching field. The conversion of the final expression depends on the engine. Narrow `value` before using it in application code. Captured streams belong to the current evaluation only. See [Limits and errors](/limits) for rejections and recovery.
