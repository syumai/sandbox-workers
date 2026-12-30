---
title: Get started
description: Run Python inside a Node.js process and read both its return value and printed output.
---


Run JavaScript, Python, Perl, Ruby, or PHP inside your application. Each language package exports a named engine. Pass it to `createSandbox` from `@sandbox-engines/core`. You can use these packages directly in Node.js or [workerd](/workerd). You supply the code and decide how long the interpreter stays alive.

## Python on v0.2

Check the published version with `npm view @sandbox-engines/core version`. If npm still serves v0.2, install `@sandbox-engines/python@0.2` and run this as `demo.mjs` with Node.js 26. The other examples in this guide target v0.3.

```js
import { createSandbox } from "@sandbox-engines/python";

using py = await createSandbox();
const result = await py.evaluate("sum([12, 18, 15])");
if (!result.ok) throw new Error(result.error.message);
console.log(result.value); // 45
```

## Run Python in Node.js with v0.3

Use Node.js 26 for this example. Create an empty directory and install core and the Python package.

```sh
mkdir engine-demo
cd engine-demo
npm init -y
npm install @sandbox-engines/core@0.3 @sandbox-engines/python@0.3
```

Save this as `demo.mjs`. The Python code reads a string supplied by JavaScript, prints a progress message, and returns the sum.

```js
import { createSandbox } from "@sandbox-engines/core";
import { python } from "@sandbox-engines/python";

using sandbox = await createSandbox(python, { env: { PRICES: "12,18,15" } });
const result = await sandbox.evaluate(`
import os
prices = [int(x) for x in os.environ["PRICES"].split(",")]
print(f"{len(prices)} items")
sum(prices)
`);

if (!result.ok) throw new Error(result.error.message);
console.log(result.stdout.trim());
console.log(result.value);
```

Run `node demo.mjs`. You should see the following output.

```text
3 items
45
```

The final expression supplies `value`. Printed text goes to `stdout`, and diagnostics can appear in `stderr`. The `using` declaration releases the interpreter when the module finishes, including when an exception escapes.

## Where to go next

- [Choose a language](/languages) and compare the five engines.
- [Reuse a sandbox](/sessions) for a sequence of evaluations or create a fresh one per task.
- [Load files](/files) to import a Python module or Perl script from bytes.
- [Set limits](/limits) and handle guest exceptions and rejected calls.
- [Look up the API](/api) for factory options, return types, and cleanup methods.

If you need durable code contexts or a shared writable workspace across requests, see the separate [sandbox-workers documentation](https://sandbox-workers.syumai.dev/docs/).
