---
title: Limits and errors
description: Bound source size, execution, output, and results, and decide when to replace a handle.
---

Pass a partial `limits` object to `createSandbox`. Each override must be a positive safe integer. The engine applies budgets per evaluation.

| Option | Default | What it bounds |
| --- | ---: | --- |
| `fuel` | [Per language](/languages) | Metered work inside WebAssembly |
| `codeBytes` | 65,536 | UTF-8 source bytes |
| `outputBytes` | 32,768 | Combined stdout and stderr bytes |
| `outputChunks` | 200 | Captured output chunks, which may combine several writes |
| `resultBytes` | 65,536 | Encoded value or error message |
| `interpreterResponseBytes` | 131,072 | Perl bridge response, configurable only in Perl |

Fuel does not measure elapsed time. Host-side size checks can run after guest code has executed. Guest-side limits can still truncate or reject output even if you raise a host limit.

## Handle both failure paths

1. For a guest exception, inspect `result.ok`. An error result includes `error.name`, `error.message`, and captured streams.
2. For a rejected promise, catch the exception. Traps, some limit violations, and attempts to reuse a closed handle can reject. Check `invalid` before submitting another program.

The following example triggers both paths. Install `@sandbox-engines/core` alongside `@sandbox-engines/python` to import the error class directly.

```js
import { createSandbox, ExecutionLimitError } from "@sandbox-engines/core";
import { python } from "@sandbox-engines/python";

using sandbox = await createSandbox(python, { limits: { codeBytes: 16 } });
const result = await sandbox.evaluate("1 / 0");
if (!result.ok) console.log(result.error.name); // ZeroDivisionError

try {
  await sandbox.evaluate("12345678901234567");
} catch (error) {
  if (!(error instanceof ExecutionLimitError)) throw error;
  console.log(error.message); // Code limit exceeded
}
console.log(sandbox.invalid); // false
```

The host checks source length before execution. You can shorten the code and retry on the same handle. If the interpreter becomes invalid, [create a fresh handle](/sessions).
