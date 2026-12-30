---
title: Languages
description: Compare the five interpreters and run a small program with each package.
---

Install core and only the engines you use. Each example below runs as its own Node.js 26 `.mjs` file. Replace the language package in `npm install @sandbox-engines/core @sandbox-engines/python` to switch languages.

| Package | Interpreter | Keeps variables | Read-only and writable mounts | Default fuel |
| --- | --- | --- | --- | ---: |
| `@sandbox-engines/javascript` | SpiderMonkey | Yes | No | 50,000,000 |
| `@sandbox-engines/python` | CPython | Yes | Yes | 100,000,000 |
| `@sandbox-engines/perl` | Perl | Yes | Yes | 10,000,000 |
| `@sandbox-engines/ruby` | CRuby | Yes (0.2.3+) | No | 30,000,000 |
| `@sandbox-engines/php` | PHP | Yes (0.2.3+) | No | 10,000,000 |

Fuel measures work inside each instrumented interpreter. The same operation can consume different amounts across languages. Measure representative inputs before choosing a [budget](/limits).

## JavaScript

SpiderMonkey accepts JavaScript and strips supported TypeScript annotations. Console messages appear in the captured output. Guest code runs inside SpiderMonkey even when your host is Node.js.

```js
import { createSandbox } from "@sandbox-engines/core";
import { javascript } from "@sandbox-engines/javascript";

using js = await createSandbox(javascript, { env: { TAX: "5" } });
const result = await js.evaluate(`
  const tax = Number(process.env.TAX);
  console.log("Tax", tax);
  100 + tax
`);
if (!result.ok) throw new Error(result.error.message);
console.log(result.value); // 105
```

## Python

The package includes a standard library archive. You can also [mount your own modules](/files). Python names and imports remain available on the same handle.

```js
import { createSandbox } from "@sandbox-engines/core";
import { python } from "@sandbox-engines/python";

using sandbox = await createSandbox(python);
const result = await sandbox.evaluate("from math import gcd\ngcd(54, 24)");
if (!result.ok) throw new Error(result.error.message);
console.log(result.value); // 6
```

## Perl

The host must support WebAssembly memory64. Use package variables such as `our $total` for state across calls. Return scalars or serialize complex values in Perl. Large integers can arrive as JavaScript `bigint`, so convert them to strings before JSON encoding.

```js
import { createSandbox } from "@sandbox-engines/core";
import { perl } from "@sandbox-engines/perl";

using sandbox = await createSandbox(perl, { env: { WORDS: "a b c" } });
const result = await sandbox.evaluate('my @words = split / /, $ENV{WORDS}; scalar @words');
if (!result.ok) throw new Error(result.error.message);
console.log(result.value); // 3
```

## Ruby

The Ruby engine uses CRuby 4.1.0 with syumai/ruby-wasm. A handle retains local variables, methods and classes across calls. Check `ruby.stateful` before splitting a program across calls.

```js
import { createSandbox } from "@sandbox-engines/core";
import { ruby } from "@sandbox-engines/ruby";

using sandbox = await createSandbox(ruby);
const result = await sandbox.evaluate("[2, 3, 4].map { |n| n * n }.sum");
if (!result.ok) throw new Error(result.error.message);
console.log(result.value); // 29
```

## PHP

Opening tags are optional for PHP snippets. Starting with version 0.2.3, mixed HTML templates such as `<p><?= 6 * 7 ?></p>` write rendered HTML to `result.stdout`. The same handle retains variables, functions, and classes. Check `php.stateful` before splitting a program across calls. An explicit `exit` or a fatal error ends the interpreter. Temporary files under `/tmp` last for one evaluation. The current build omits mbstring, SQLite, OpenSSL, and zip.

```js
import { createSandbox } from "@sandbox-engines/core";
import { php } from "@sandbox-engines/php";

using sandbox = await createSandbox(php);
const result = await sandbox.evaluate('$price = 14; $price * 3');
if (!result.ok) throw new Error(result.error.message);
console.log(result.value); // 42
```
