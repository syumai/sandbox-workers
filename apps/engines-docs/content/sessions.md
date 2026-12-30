---
title: State and cleanup
description: Decide when to reuse an interpreter, how to isolate independent tasks, and when to close it.
---

A sandbox handle owns one sequence of evaluations. Keep that handle while related calls need access to the same guest variables. Give unrelated users or jobs separate handles. A new handle starts with its own state, even if you import the same package once for the entire application.

## Accumulate results across calls

```js
import { createSandbox } from "@sandbox-engines/core";
import { python } from "@sandbox-engines/python";

using session = await createSandbox(python);
for (const code of ["total = 0", "total += 4", "total += 9", "total"]) {
  const result = await session.evaluate(code);
  if (!result.ok) throw new Error(result.error.message);
  if (code === "total") console.log(result.value); // 13
}
```

Await each call before submitting the next one. Overlapping calls on a single handle reject. Separate handles allow independent work, though WebAssembly execution can still occupy the host thread.

Read `sandbox.stateful` if your application accepts several [language engines](/languages). Ruby and PHP retain state starting with version 0.2.3. None of the direct engines offers a snapshot or restore method. Closing a handle or losing its host process discards the session.

## Close a handle explicitly

Use `try` and `finally` when the host cannot parse `using`, or when an application component owns the handle beyond a single block.

```js
import { createSandbox } from "@sandbox-engines/core";
import { javascript } from "@sandbox-engines/javascript";

const sandbox = await createSandbox(javascript);
try {
  const result = await sandbox.evaluate("6 * 7");
  if (!result.ok) throw new Error(result.error.message);
  console.log(result.value); // 42
} finally {
  sandbox.close();
}
```

Wait for any in-flight evaluation before closing. Repeated calls to `close()` are safe. After a [failure](/limits), inspect `sandbox.invalid`. If it is true, create a new handle and run any required setup again. A guest exception can leave earlier mutations in place, so start fresh when a failed task must leave no state behind.
