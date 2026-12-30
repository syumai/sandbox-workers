---
title: API reference
description: Factory options, Sandbox methods, and the EvaluationResult union shared by the five engines.
---

## createSandbox(options?)

Import the named factory from a [language package](/languages). It returns a promise for a ready interpreter. The shared TypeScript declarations come from `@sandbox-engines/core`. Install core directly if you import its types or error classes.

```ts
import type { SandboxFactory, EvaluationResult } from "@sandbox-engines/core";

export async function runOnce(
  factory: SandboxFactory,
  code: string,
): Promise<EvaluationResult> {
  using sandbox = await factory();
  return await sandbox.evaluate(code);
}
```

Await the result inside the `using` scope so the handle stays alive through evaluation.

| SandboxOptions field | Type | Meaning |
| --- | --- | --- |
| `env` | `Record<string, string>` | Guest environment |
| `cwd` | `string` | Absolute guest working directory for Python and Perl |
| `mounts` | `Record<string, ReadonlyMount \| Workspace>` | [Read-only and writable file trees](/files) for Python and Perl |
| `limits` | `Partial<ExecutionLimits>` | [Per-call budgets](/limits) |

All fields are optional. A `ReadonlyMount` has `readonly: true` and a `files` map of relative paths to `Uint8Array` contents. Use `createWorkspace(files)` from `@sandbox-engines/core` for a writable mount. Its `files()` method returns a detached snapshot. Unsupported filesystem options reject during creation.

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
